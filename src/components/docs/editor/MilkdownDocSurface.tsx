/**
 * L4 Unified WYSIWYG Markdown Editor Surface powered by Milkdown (ProseMirror).
 * - Single ProseMirror document tree: native cross-block editing, lossless Markdown paste,
 *   continuous nested ordered/bullet lists, GFM tables, and scoped Ctrl+A full-document selection.
 * - Preserves `id="block-<id>"` DOM anchors via ProseMirror decorations so outline ScrollSpy,
 *   Docs AI selection/inline review, `/ai` slash generation, and `swdoc://` citation highlights work 1:1.
 * - Persistent editor instance uses synchronous `replaceAll` on page switches / external updates
 *   (zero stale-page flash, instant 240-block switch).
 */
import React, {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  forwardRef,
} from 'react';
import {
  Editor,
  defaultValueCtx,
  editorViewCtx,
  editorViewOptionsCtx,
  parserCtx,
  rootCtx,
} from '@milkdown/kit/core';
import {
  commonmark,
  createCodeBlockCommand,
  insertHrCommand,
  toggleEmphasisCommand,
  toggleInlineCodeCommand,
  toggleStrongCommand,
  wrapInBlockquoteCommand,
  wrapInBulletListCommand,
  wrapInHeadingCommand,
  wrapInOrderedListCommand,
} from '@milkdown/kit/preset/commonmark';
import {
  gfm,
  insertTableCommand,
  toggleStrikethroughCommand,
  toggleTaskListCommand,
} from '@milkdown/kit/preset/gfm';
import { history, redoCommand, undoCommand } from '@milkdown/kit/plugin/history';
import { clipboard } from '@milkdown/kit/plugin/clipboard';
import { cursor } from '@milkdown/kit/plugin/cursor';
import { indent } from '@milkdown/kit/plugin/indent';
import { trailing } from '@milkdown/kit/plugin/trailing';
import { listener, listenerCtx } from '@milkdown/kit/plugin/listener';
import { $prose, callCommand, replaceAll } from '@milkdown/kit/utils';
import { AllSelection, Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet, type EditorView } from '@milkdown/kit/prose/view';
import { keymap } from '@milkdown/kit/prose/keymap';
import { Slice, type Node as ProseMirrorNode } from '@milkdown/kit/prose/model';
import { Milkdown, MilkdownProvider, useEditor } from '@milkdown/react';
import '@milkdown/kit/prose/view/style/prosemirror.css';
import '@milkdown/kit/prose/tables/style/tables.css';
import '@milkdown/kit/prose/gapcursor/style/gapcursor.css';
import '../../../styles/milkdown-editor.css';

import type { DocBlock } from '../../../types/docs.ts';
import type { BlockEditorAiActionPayload } from './BlockEditor.tsx';
import {
  DOC_EDITOR_MODE_POLICY,
  DOC_EDITOR_SELECT_ALL_POLICY,
  DOC_MILKDOWN_SLASH_ITEMS,
  DOC_ORDERED_LIST_POLICY,
  type DocEditorCommandId,
  type DocMilkdownSlashItem,
} from './docEditorPolicies.ts';
import { decideSelectAllAction } from '../../../utils/docSelectAllEngine.ts';
import {
  docBlocksToMilkdownMarkdown,
  milkdownMarkdownToDocBlocks,
  safeHrefForHtml,
} from '../../../utils/docMilkdownCodec.ts';
import { countOccurrencesBefore } from '../../../utils/docInlineHtmlEngine.ts';
import {
  MilkdownSelectionBar,
  MilkdownSelectionContextMenu,
  MilkdownSlashMenu,
} from './MilkdownFloatingUi.tsx';
import {
  MilkdownInlineAiBar,
  type MilkdownInlineAiStatus,
} from './MilkdownInlineAiBar.tsx';
import {
  cancelAiStream,
  parseGatewayError,
  streamAiChat,
} from '../../../services/docsAiGateway.ts';

export interface MilkdownDocSurfaceHandle {
  undo(): boolean;
  redo(): boolean;
  flush(): void;
  highlightBlock(blockId: string): void;
  execCommand(cmd: DocEditorCommandId): boolean;
}

export interface MilkdownDocSurfaceProps {
  pageId: string;
  blocks: readonly DocBlock[];
  readOnly?: boolean;
  compact?: boolean;
  onChangeBlocks: (nextBlocks: DocBlock[]) => void;
  onFlushPageBlocks?: (targetPageId: string, nextBlocks: DocBlock[]) => void;
  onNavigatePage?: (pageId: string) => void;
  onAddComment?: (selectedText: string, blockId: string) => void;
  onRequestAiAction?: (payload: BlockEditorAiActionPayload) => void;
  onSelectionCapture?: (
    ctx: { blockId: string; selectedText: string; occurrence: number } | null
  ) => void;
}

interface SelectionState {
  blockId: string;
  selectedText: string;
  occurrence: number;
  top: number;
  left: number;
}

interface SlashMenuState {
  query: string;
  blockId: string;
  from: number;
  to: number;
  top: number;
  left: number;
  activeIndex: number;
}

const blockAnchorPluginKey = new PluginKey<DecorationSet>('sw-milkdown-block-anchors');
const BLOCK_ANCHOR_REFRESH_META = 'sw-refresh-block-anchors';

interface InlineAiPluginState {
  pos: number;
  text: string;
  streaming: boolean;
}

const inlineAiPluginKey = new PluginKey<InlineAiPluginState | null>('sw-milkdown-inline-ai');

function createInlineAiPreviewDom(state: InlineAiPluginState): HTMLElement {
  const box = document.createElement('div');
  box.setAttribute('data-testid', 'milkdown-inline-ai-preview');
  box.setAttribute('contenteditable', 'false');
  box.className =
    'my-2 rounded-lg border border-sky-500/35 bg-sky-500/10 px-3 py-2 text-[13px] leading-relaxed text-fg-primary select-none';

  const header = document.createElement('div');
  header.className = 'text-[11px] font-medium text-sky-300 mb-1';
  header.textContent = state.streaming
    ? 'AI 正在流式预览（未写入正文与撤销栈）…'
    : 'AI 生成预览（Enter 插入 · Esc 放弃）';
  box.appendChild(header);

  const body = document.createElement('div');
  body.className = 'whitespace-pre-wrap break-words text-fg-primary/95';
  body.textContent = state.text || '…';
  box.appendChild(body);
  return box;
}

function collectSemanticBlockPositions(
  doc: ProseMirrorNode
): Array<{ pos: number; size: number; typeName: string }> {
  const out: Array<{ pos: number; size: number; typeName: string }> = [];

  const visit = (parent: ProseMirrorNode, parentContentStart: number, insideListItem: boolean) => {
    let seenFirstParagraphInListItem = false;
    parent.forEach((child, offset) => {
      const pos = parentContentStart + offset;
      const name = child.type.name;

      if (name === 'ordered_list' || name === 'bullet_list') {
        visit(child, pos + 1, false);
        return;
      }

      if (name === 'list_item') {
        out.push({ pos, size: child.nodeSize, typeName: name });
        visit(child, pos + 1, true);
        return;
      }

      if (insideListItem && name === 'paragraph' && !seenFirstParagraphInListItem) {
        seenFirstParagraphInListItem = true;
        return;
      }

      out.push({ pos, size: child.nodeSize, typeName: name });
    });
  };

  visit(doc, 0, false);
  return out;
}

function buildBlockAnchorDecorations(
  doc: ProseMirrorNode,
  blocks: readonly DocBlock[],
  highlightedBlockId: string | null = null
): DecorationSet {
  const positions = collectSemanticBlockPositions(doc);
  const decorations: Decoration[] = [];
  const count = Math.min(positions.length, blocks.length);

  for (let i = 0; i < count; i += 1) {
    const item = positions[i];
    const block = blocks[i];
    if (!block?.id) continue;
    decorations.push(
      Decoration.node(item.pos, item.pos + item.size, {
        id: `block-${block.id}`,
        'data-block-id': block.id,
        'data-block-type': block.blockType,
        ...(highlightedBlockId === block.id ? { class: 'ring-2 ring-sky-400/60' } : {}),
      })
    );
  }

  return DecorationSet.create(doc, decorations);
}

function findEnclosingBlockId(view: EditorView, pos: number, fallbackId: string): string {
  try {
    const domAtPos = view.domAtPos(Math.max(0, Math.min(pos, view.state.doc.content.size)));
    const el =
      domAtPos.node instanceof HTMLElement ? domAtPos.node : domAtPos.node.parentElement;
    const host = el?.closest?.('[id^="block-"]');
    if (host?.id) return host.id.replace(/^block-/, '');
  } catch (err) {
    console.warn('[MilkdownDocSurface] findEnclosingBlockId failed:', err);
  }
  return fallbackId;
}

function findScopedAncestor(
  state: EditorView['state']
): { scopeNodeType: string | null; scopeStart: number; scopeEnd: number } {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth >= 1; depth -= 1) {
    const name = $from.node(depth).type.name;
    if (DOC_EDITOR_SELECT_ALL_POLICY.scopedNodeTypes.includes(name)) {
      return {
        scopeNodeType: name,
        scopeStart: $from.start(depth),
        scopeEnd: $from.end(depth),
      };
    }
  }
  return { scopeNodeType: null, scopeStart: 0, scopeEnd: 0 };
}

function fnv1aHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

function computeBlocksSyncKey(pageId: string, blocks: readonly DocBlock[]): string {
  const parts: string[] = [pageId, String(blocks.length)];
  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    const propsStr = b.properties ? JSON.stringify(b.properties) : '';
    const fmtStr = b.format ? JSON.stringify(b.format) : '';
    parts.push(
      `${b.id}:${b.blockType}:${b.content.length}:${fnv1aHash(b.content)}:${fnv1aHash(propsStr)}:${fnv1aHash(fmtStr)}:${b.updatedAt}`
    );
  }
  return parts.join('|');
}

const MilkdownDocSurfaceInner = forwardRef<MilkdownDocSurfaceHandle, MilkdownDocSurfaceProps>(
  (
    {
      pageId,
      blocks,
      readOnly = false,
      onChangeBlocks,
      onFlushPageBlocks,
      onNavigatePage,
      onAddComment,
      onRequestAiAction,
      onSelectionCapture,
    },
    ref
  ) => {
    const hostRef = useRef<HTMLDivElement>(null);
    const blocksRef = useRef<readonly DocBlock[]>(blocks);
    const pageIdRef = useRef<string>(pageId);
    const readOnlyRef = useRef<boolean>(readOnly);
    const onChangeBlocksRef = useRef(onChangeBlocks);
    const onFlushPageBlocksRef = useRef(onFlushPageBlocks);
    const onNavigatePageRef = useRef(onNavigatePage);
    const onRequestAiActionRef = useRef(onRequestAiAction);
    const onSelectionCaptureRef = useRef(onSelectionCapture);

    blocksRef.current = blocks;
    pageIdRef.current = pageId;
    readOnlyRef.current = readOnly;
    onChangeBlocksRef.current = onChangeBlocks;
    onFlushPageBlocksRef.current = onFlushPageBlocks;
    onNavigatePageRef.current = onNavigatePage;
    onRequestAiActionRef.current = onRequestAiAction;
    onSelectionCaptureRef.current = onSelectionCapture;

    const suppressListenerRef = useRef(false);
    const lastEmittedMarkdownRef = useRef<string | null>(null);
    const lastSyncedKeyRef = useRef<string>('');
    const lastAppliedPageIdRef = useRef<string>(pageId);
    const pendingEditRef = useRef<{
      pageId: string;
      markdown: string;
      baseBlocks: readonly DocBlock[];
    } | null>(null);
    const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const idCounterRef = useRef(0);
    const highlightedBlockIdRef = useRef<string | null>(null);
    const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const getEditorRef = useRef<(() => Editor | undefined) | null>(null);

    const [selectionBar, setSelectionBar] = useState<SelectionState | null>(null);
    const [contextMenu, setContextMenu] = useState<{
      x: number;
      y: number;
      selection: SelectionState;
    } | null>(null);
    const [slashMenu, setSlashMenu] = useState<SlashMenuState | null>(null);
    const slashMenuRef = useRef<SlashMenuState | null>(null);
    slashMenuRef.current = slashMenu;

    const [inlineAi, setInlineAi] = useState<{
      pos: number;
      blockId: string;
      status: MilkdownInlineAiStatus;
      prompt: string;
      text: string;
      errorMessage: string | null;
      top: number;
      left: number;
    } | null>(null);
    const inlineAiRef = useRef(inlineAi);
    inlineAiRef.current = inlineAi;
    const inlineAiReqIdRef = useRef<string | null>(null);
    const inlineAiSeqRef = useRef(0);

    const syncInlineAiDecoration = useCallback((next: InlineAiPluginState | null) => {
      const editor = getEditorRef.current?.();
      if (!editor) return;
      try {
        editor.action((ctx) => {
          const view = ctx.get(editorViewCtx);
          view.dispatch(view.state.tr.setMeta(inlineAiPluginKey, next));
        });
      } catch (err) {
        console.warn('[MilkdownDocSurface] syncInlineAiDecoration failed:', err);
      }
    }, []);

    const discardInlineAi = useCallback(() => {
      inlineAiSeqRef.current += 1;
      const activeReq = inlineAiReqIdRef.current;
      inlineAiReqIdRef.current = null;
      if (activeReq) {
        void cancelAiStream(activeReq);
      }
      syncInlineAiDecoration(null);
      setInlineAi(null);
      const editor = getEditorRef.current?.();
      if (editor) {
        try {
          editor.action((ctx) => {
            ctx.get(editorViewCtx).focus();
          });
        } catch (err) {
          console.warn('[MilkdownDocSurface] discardInlineAi focus failed:', err);
        }
      }
    }, [syncInlineAiDecoration]);

    const startInlineAiStream = useCallback(
      async (promptText: string, pos: number, blockId: string, top: number, left: number) => {
        const cleanPrompt = promptText.trim();
        if (!cleanPrompt) return;
        inlineAiSeqRef.current += 1;
        const seq = inlineAiSeqRef.current;
        const reqId = `inline_${Date.now()}_${seq}`;
        inlineAiReqIdRef.current = reqId;

        setInlineAi({
          pos,
          blockId,
          status: 'streaming',
          prompt: cleanPrompt,
          text: '',
          errorMessage: null,
          top,
          left,
        });
        syncInlineAiDecoration({ pos, text: '', streaming: true });

        const docContext = blocksRef.current
          .slice(0, 24)
          .map((b) => b.content)
          .filter(Boolean)
          .join('\n');

        let accumulated = '';
        try {
          await streamAiChat({
            requestId: reqId,
            request: {
              messages: [
                {
                  role: 'system',
                  content:
                    '你是文档行内写作助手。请直接输出可直接插入当前文档的 Markdown 正文内容，不要寒暄或解释。',
                },
                {
                  role: 'user',
                  content: docContext
                    ? `参考上下文：\n${docContext.slice(0, 2400)}\n\n写作指令：${cleanPrompt}`
                    : cleanPrompt,
                },
              ],
              temperature: 0.5,
              maxTokens: 1200,
            },
            onEvent: (ev) => {
              if (inlineAiSeqRef.current !== seq) return;
              if (ev.type === 'delta' && ev.content) {
                accumulated += ev.content;
                setInlineAi((prev) => (prev ? { ...prev, text: accumulated } : prev));
                syncInlineAiDecoration({ pos, text: accumulated, streaming: true });
              } else if (ev.type === 'error') {
                throw new Error(ev.message || ev.code);
              }
            },
          });
          if (inlineAiSeqRef.current !== seq) return;
          inlineAiReqIdRef.current = null;
          setInlineAi((prev) =>
            prev
              ? {
                  ...prev,
                  status: accumulated.trim() ? 'preview' : 'error',
                  text: accumulated,
                  errorMessage: accumulated.trim() ? null : '模型未返回有效内容',
                }
              : prev
          );
          if (accumulated.trim()) {
            syncInlineAiDecoration({ pos, text: accumulated, streaming: false });
          } else {
            syncInlineAiDecoration(null);
          }
        } catch (err) {
          if (inlineAiSeqRef.current !== seq) return;
          inlineAiReqIdRef.current = null;
          syncInlineAiDecoration(null);
          const info = parseGatewayError(err);
          setInlineAi((prev) =>
            prev
              ? {
                  ...prev,
                  status: 'error',
                  errorMessage: info.message || '生成失败',
                }
              : prev
          );
        }
      },
      [syncInlineAiDecoration]
    );

    const openInlineAi = useCallback(
      (pos: number, blockId: string, initialPrompt?: string) => {
        const editor = getEditorRef.current?.();
        let top = 160;
        let left = 240;
        if (editor) {
          try {
            editor.action((ctx) => {
              const view = ctx.get(editorViewCtx);
              const safePos = Math.max(0, Math.min(pos, view.state.doc.content.size));
              const coords = view.coordsAtPos(safePos);
              top = Math.min(Math.max(64, coords.bottom + 8), window.innerHeight - 180);
              left = Math.min(Math.max(24, coords.left), window.innerWidth - 480);
            });
          } catch (err) {
            console.warn('[MilkdownDocSurface] openInlineAi coords failed:', err);
          }
        }

        if (initialPrompt && initialPrompt.trim()) {
          void startInlineAiStream(initialPrompt, pos, blockId, top, left);
          return;
        }
        syncInlineAiDecoration(null);
        setInlineAi({
          pos,
          blockId,
          status: 'prompt',
          prompt: '',
          text: '',
          errorMessage: null,
          top,
          left,
        });
      },
      [startInlineAiStream, syncInlineAiDecoration]
    );

    const acceptInlineAi = useCallback(() => {
      const cur = inlineAiRef.current;
      const editor = getEditorRef.current?.();
      if (!cur || !cur.text.trim() || !editor) return;
      try {
        editor.action((ctx) => {
          const view = ctx.get(editorViewCtx);
          const safePos = Math.max(0, Math.min(cur.pos, view.state.doc.content.size));
          const text = cur.text.trim();
          const $pos = view.state.doc.resolve(safePos);
          const insertPos = $pos.parent.isTextblock ? safePos : TextSelection.near($pos).from;
          let tr = view.state.tr.setMeta(inlineAiPluginKey, null);
          if (!text.includes('\n')) {
            tr = tr.insertText(text, insertPos);
          } else {
            try {
              const parser = ctx.get(parserCtx);
              const parsed = parser(text);
              if (parsed && parsed.content && parsed.content.size > 0) {
                tr = tr.replaceRange(insertPos, insertPos, new Slice(parsed.content, 0, 0));
              } else {
                tr = tr.insertText(text, insertPos);
              }
            } catch {
              tr = tr.insertText(text, insertPos);
            }
          }
          view.dispatch(tr.scrollIntoView());
          view.focus();
        });
        setInlineAi(null);
      } catch (err) {
        console.warn('[MilkdownDocSurface] acceptInlineAi failed:', err);
      }
    }, []);

    const continueInlineAiInPanel = useCallback(() => {
      const cur = inlineAiRef.current;
      if (!cur) return;
      const { blockId, prompt } = cur;
      discardInlineAi();
      onRequestAiActionRef.current?.({
        blockId,
        mode: 'slash',
        ...(prompt.trim() ? { initialPrompt: prompt.trim(), autoSend: true } : {}),
      });
    }, [discardInlineAi]);

    const openInlineAiRef = useRef(openInlineAi);
    openInlineAiRef.current = openInlineAi;
    const acceptInlineAiRef = useRef(acceptInlineAi);
    acceptInlineAiRef.current = acceptInlineAi;
    const discardInlineAiRef = useRef(discardInlineAi);
    discardInlineAiRef.current = discardInlineAi;

    const initialMarkdown = useMemo(
      () =>
        docBlocksToMilkdownMarkdown(blocks, {
          orderedListPolicy: DOC_ORDERED_LIST_POLICY,
          customBlockTypes: DOC_EDITOR_MODE_POLICY.customBlockTypes,
        }).markdown,
      // eslint-disable-next-line react-hooks/exhaustive-deps
      []
    );

    const createBlockId = useCallback(() => {
      idCounterRef.current += 1;
      return `blk_${Date.now()}_${idCounterRef.current}_${Math.random().toString(36).slice(2, 6)}`;
    }, []);

    const commitMarkdownToBlocks = useCallback(
      (markdown: string) => {
        const nextBlocks = milkdownMarkdownToDocBlocks(markdown, blocksRef.current, {
          pageId: pageIdRef.current,
          now: Date.now(),
          idFactory: createBlockId,
        });
        lastEmittedMarkdownRef.current = markdown;
        blocksRef.current = nextBlocks;
        lastSyncedKeyRef.current = computeBlocksSyncKey(pageIdRef.current, nextBlocks);
        onChangeBlocksRef.current(nextBlocks);

        // Immediately sync ProseMirror block-id decorations with newly created/removed block IDs
        const editor = getEditorRef.current?.();
        if (editor) {
          try {
            editor.action((ctx) => {
              const view = ctx.get(editorViewCtx);
              view.dispatch(view.state.tr.setMeta(BLOCK_ANCHOR_REFRESH_META, true));
            });
          } catch (err) {
            console.warn('[MilkdownDocSurface] commit anchor refresh skipped:', err);
          }
        }
      },
      [createBlockId]
    );

    const flushPendingMarkdown = useCallback(
      (forceDirectPersist = false) => {
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
        const pending = pendingEditRef.current;
        if (!pending) return;
        pendingEditRef.current = null;

        if (!forceDirectPersist && pending.pageId === pageIdRef.current) {
          commitMarkdownToBlocks(pending.markdown);
          return;
        }

        const nextBlocks = milkdownMarkdownToDocBlocks(pending.markdown, pending.baseBlocks, {
          pageId: pending.pageId,
          now: Date.now(),
          idFactory: createBlockId,
        });
        if (onFlushPageBlocksRef.current) {
          onFlushPageBlocksRef.current(pending.pageId, nextBlocks);
        } else if (pending.pageId === pageIdRef.current) {
          commitMarkdownToBlocks(pending.markdown);
        }
      },
      [commitMarkdownToBlocks, createBlockId]
    );

    const flushPendingMarkdownRef = useRef(flushPendingMarkdown);
    flushPendingMarkdownRef.current = flushPendingMarkdown;

    const filteredSlashItems = useMemo(() => {
      if (!slashMenu) return [] as readonly DocMilkdownSlashItem[];
      const q = slashMenu.query.trim().toLowerCase();
      if (!q) return DOC_MILKDOWN_SLASH_ITEMS;
      return DOC_MILKDOWN_SLASH_ITEMS.filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q) ||
          item.keywords.some((k) => k.toLowerCase().includes(q))
      );
    }, [slashMenu]);

    const filteredSlashItemsRef = useRef<readonly DocMilkdownSlashItem[]>(filteredSlashItems);
    filteredSlashItemsRef.current = filteredSlashItems;

    const executeSlashItemRef = useRef<(item: DocMilkdownSlashItem) => void>(() => {});

    const inlineAiPlugin = useMemo(
      () =>
        $prose(() => {
          return new Plugin<InlineAiPluginState | null>({
            key: inlineAiPluginKey,
            state: {
              init() {
                return null;
              },
              apply(tr, prev) {
                const meta = tr.getMeta(inlineAiPluginKey) as
                  | InlineAiPluginState
                  | null
                  | undefined;
                if (meta !== undefined) {
                  return meta;
                }
                if (prev && tr.docChanged) {
                  return {
                    ...prev,
                    pos: tr.mapping.map(prev.pos),
                  };
                }
                return prev;
              },
            },
            props: {
              decorations(state) {
                const pluginState = inlineAiPluginKey.getState(state);
                if (!pluginState) return DecorationSet.empty;
                const safePos = Math.max(0, Math.min(pluginState.pos, state.doc.content.size));
                return DecorationSet.create(state.doc, [
                  Decoration.widget(safePos, () => createInlineAiPreviewDom(pluginState), {
                    side: 1,
                    key: 'sw-inline-ai-preview',
                  }),
                ]);
              },
            },
          });
        }),
      []
    );

    const blockAnchorPlugin = useMemo(
      () =>
        $prose(() => {
          return new Plugin<DecorationSet>({
            key: blockAnchorPluginKey,
            state: {
              init(_config, instance) {
                return buildBlockAnchorDecorations(
                  instance.doc,
                  blocksRef.current,
                  highlightedBlockIdRef.current
                );
              },
              apply(tr, prev, _oldState, newState) {
                if (tr.docChanged || tr.getMeta(BLOCK_ANCHOR_REFRESH_META)) {
                  return buildBlockAnchorDecorations(
                    newState.doc,
                    blocksRef.current,
                    highlightedBlockIdRef.current
                  );
                }
                return prev;
              },
            },
            props: {
              decorations(state) {
                return blockAnchorPluginKey.getState(state) ?? DecorationSet.empty;
              },
            },
          });
        }),
      []
    );

    const interactionKeymapPlugin = useMemo(
      () =>
        $prose(() =>
          keymap({
            'Mod-a': (state, dispatch) => {
              const { scopeNodeType, scopeStart, scopeEnd } = findScopedAncestor(state);
              const scopeSel =
                scopeNodeType !== null
                  ? TextSelection.between(
                      state.doc.resolve(scopeStart),
                      state.doc.resolve(scopeEnd)
                    )
                  : null;
              const isScopeFullySelected =
                scopeSel !== null &&
                state.selection.from <= scopeSel.from &&
                state.selection.to >= scopeSel.to;
              const decision = decideSelectAllAction(
                {
                  targetTag: 'DIV',
                  insideEditor: true,
                  scopeNodeType,
                  isScopeFullySelected,
                  isDocumentFullySelected: state.selection instanceof AllSelection,
                },
                DOC_EDITOR_SELECT_ALL_POLICY
              );

              if (decision === 'ignore') return false;
              if (!dispatch) return true;

              if (decision === 'select_scope' && scopeSel !== null) {
                dispatch(state.tr.setSelection(scopeSel).scrollIntoView());
                return true;
              }

              dispatch(state.tr.setSelection(new AllSelection(state.doc)));
              return true;
            },
            Backspace: (state, dispatch) => {
              if (readOnlyRef.current || !(state.selection instanceof AllSelection)) return false;
              const paragraph = state.schema.nodes.paragraph?.create();
              if (!paragraph) return false;
              if (dispatch) {
                const tr = state.tr.replaceWith(0, state.doc.content.size, paragraph);
                tr.setSelection(TextSelection.create(tr.doc, 1));
                dispatch(tr.scrollIntoView());
              }
              return true;
            },
            Delete: (state, dispatch) => {
              if (readOnlyRef.current || !(state.selection instanceof AllSelection)) return false;
              const paragraph = state.schema.nodes.paragraph?.create();
              if (!paragraph) return false;
              if (dispatch) {
                const tr = state.tr.replaceWith(0, state.doc.content.size, paragraph);
                tr.setSelection(TextSelection.create(tr.doc, 1));
                dispatch(tr.scrollIntoView());
              }
              return true;
            },
            ArrowDown: () => {
              const cur = slashMenuRef.current;
              const list = filteredSlashItemsRef.current;
              if (!cur || list.length === 0) return false;
              setSlashMenu((prev) =>
                prev ? { ...prev, activeIndex: (prev.activeIndex + 1) % list.length } : null
              );
              return true;
            },
            ArrowUp: () => {
              const cur = slashMenuRef.current;
              const list = filteredSlashItemsRef.current;
              if (!cur || list.length === 0) return false;
              setSlashMenu((prev) =>
                prev
                  ? { ...prev, activeIndex: (prev.activeIndex - 1 + list.length) % list.length }
                  : null
              );
              return true;
            },
            Escape: () => {
              if (inlineAiRef.current) {
                discardInlineAiRef.current();
                return true;
              }
              if (!slashMenuRef.current) return false;
              setSlashMenu(null);
              return true;
            },
            Enter: (state, dispatch, view) => {
              if (readOnlyRef.current) return false;

              if (inlineAiRef.current?.status === 'preview') {
                acceptInlineAiRef.current();
                return true;
              }

              // 1. Direct `/ai <instruction>` + Enter (instant inline AI preview)
              const { $from, empty } = state.selection;
              if (empty && $from.parent.type.name === 'paragraph') {
                const paraText = $from.parent.textContent.trim();
                const aiMatch = /^\/ai(?:\s+(.*))?$/i.exec(paraText);
                if (aiMatch) {
                  const instruction = (aiMatch[1] || '').trim();
                  const blockId = view
                    ? findEnclosingBlockId(view, $from.pos, blocksRef.current[blocksRef.current.length - 1]?.id || '')
                    : blocksRef.current[blocksRef.current.length - 1]?.id || '';
                  const start = $from.start();
                  const end = $from.end();
                  if (dispatch) {
                    dispatch(state.tr.delete(start, end));
                  }
                  setSlashMenu(null);
                  openInlineAiRef.current(start, blockId, instruction || undefined);
                  return true;
                }
              }

              // 2. Active slash menu selection
              const cur = slashMenuRef.current;
              const list = filteredSlashItemsRef.current;
              if (cur && list.length > 0) {
                const chosen = list[Math.min(cur.activeIndex, list.length - 1)];
                if (chosen) {
                  executeSlashItemRef.current(chosen);
                  return true;
                }
              }

              return false;
            },
          })
        ),
      []
    );

    const domInteractionPlugin = useMemo(
      () =>
        $prose(
          () =>
            new Plugin({
              props: {
                handleDOMEvents: {
                  click: (_view, event) => {
                    const target = event.target as HTMLElement | null;
                    const anchor = target?.closest?.('a') as HTMLAnchorElement | null;
                    if (!anchor) return false;
                    const rawHref = (anchor.getAttribute('href') || '').trim();
                    const safeHref = safeHrefForHtml(rawHref);
                    if (!safeHref) {
                      event.preventDefault();
                      return true;
                    }
                    const pageMatch = /^#\/page\/([A-Za-z0-9_.:-]+)$/i.exec(safeHref);
                    if (pageMatch) {
                      event.preventDefault();
                      onNavigatePageRef.current?.(pageMatch[1]);
                      return true;
                    }
                    if (/^https?:\/\//i.test(safeHref)) {
                      event.preventDefault();
                      window.open(safeHref, '_blank', 'noopener,noreferrer');
                      return true;
                    }
                    if (/^mailto:/i.test(safeHref)) {
                      return false;
                    }
                    event.preventDefault();
                    return true;
                  },
                },
              },
              view() {
                return {
                  update(view) {
                    // Sync placeholder class on root only (never mutate ProseMirror-owned child attributes)
                    const isEmpty =
                      view.state.doc.childCount === 1 &&
                      view.state.doc.firstChild?.type.name === 'paragraph' &&
                      view.state.doc.firstChild.content.size === 0;
                    const hasEmptyClass = view.dom.classList.contains('sw-milkdown-empty');
                    if (hasEmptyClass !== isEmpty) {
                      view.dom.classList.toggle('sw-milkdown-empty', isEmpty);
                    }

                    // Detect slash `/` trigger at start of paragraph
                    if (readOnlyRef.current) {
                      if (slashMenuRef.current) setSlashMenu(null);
                      return;
                    }
                    const { $from, empty } = view.state.selection;
                    if (empty && $from.parent.type.name === 'paragraph') {
                      const textBefore = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc');
                      const slashMatch = /^\/([^\s]*)$/.exec(textBefore);
                      if (slashMatch) {
                        const query = slashMatch[1] || '';
                        try {
                          const coords = view.coordsAtPos($from.pos);
                          const blockId = findEnclosingBlockId(
                            view,
                            $from.pos,
                            blocksRef.current[blocksRef.current.length - 1]?.id || ''
                          );
                          setSlashMenu((prev) => ({
                            query,
                            blockId,
                            from: $from.start(),
                            to: $from.pos,
                            top: coords.bottom + 6,
                            left: coords.left,
                            activeIndex: prev && prev.query === query ? prev.activeIndex : 0,
                          }));
                          return;
                        } catch (err) {
                          console.warn('[MilkdownDocSurface] slash coords failed:', err);
                        }
                      }
                    }
                    if (slashMenuRef.current) setSlashMenu(null);
                  },
                };
              },
            })
        ),
      []
    );

    const { get, loading } = useEditor(
      (root) => {
        return Editor.make()
          .config((ctx) => {
            ctx.set(rootCtx, root);
            ctx.set(defaultValueCtx, initialMarkdown);
            ctx.update(editorViewOptionsCtx, (prev) => ({
              ...prev,
              editable: () => !readOnlyRef.current,
              attributes: {
                ...(typeof prev.attributes === 'object' && prev.attributes ? prev.attributes : {}),
                'data-testid': 'milkdown-editor-content',
                spellcheck: 'false',
              },
            }));
            ctx.get(listenerCtx).markdownUpdated((_ctx, markdown, prevMarkdown) => {
              if (suppressListenerRef.current || markdown === prevMarkdown) return;
              pendingEditRef.current = {
                pageId: pageIdRef.current,
                markdown,
                baseBlocks: blocksRef.current,
              };
              if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
              debounceTimerRef.current = setTimeout(() => {
                debounceTimerRef.current = null;
                flushPendingMarkdownRef.current(false);
              }, 160);
            });
          })
          .use(commonmark)
          .use(gfm)
          .use(history)
          .use(clipboard)
          .use(cursor)
          .use(indent)
          .use(trailing)
          .use(listener)
          .use(blockAnchorPlugin)
          .use(inlineAiPlugin)
          .use(interactionKeymapPlugin)
          .use(domInteractionPlugin);
      },
      [blockAnchorPlugin, inlineAiPlugin, interactionKeymapPlugin, domInteractionPlugin, initialMarkdown]
    );

    getEditorRef.current = get;

    const executeEditorCommand = useCallback(
      (cmd: DocEditorCommandId): boolean => {
        const editor = get();
        if (!editor) return false;
        try {
          if (cmd === 'selectAll') {
            editor.action((ctx) => {
              const view = ctx.get(editorViewCtx);
              view.focus();
              view.dispatch(view.state.tr.setSelection(new AllSelection(view.state.doc)));
            });
            return true;
          }
          if (cmd === 'copy' || cmd === 'cut') {
            let copied = '';
            editor.action((ctx) => {
              const view = ctx.get(editorViewCtx);
              const { from, to, empty } = view.state.selection;
              if (!empty) {
                copied = view.state.doc.textBetween(from, to, '\n');
                if (cmd === 'cut' && !readOnlyRef.current) {
                  view.dispatch(view.state.tr.deleteSelection().scrollIntoView());
                }
              }
            });
            if (copied && navigator.clipboard?.writeText) {
              void navigator.clipboard.writeText(copied).catch((err) => {
                console.warn('[MilkdownDocSurface] clipboard write failed:', err);
              });
            }
            return Boolean(copied);
          }
          if (cmd === 'paste') {
            if (readOnlyRef.current) return false;
            if (navigator.clipboard?.readText) {
              void navigator.clipboard
                .readText()
                .then((text) => {
                  if (!text) return;
                  const ed = get();
                  ed?.action((ctx) => {
                    const view = ctx.get(editorViewCtx);
                    view.focus();
                    view.dispatch(view.state.tr.insertText(text).scrollIntoView());
                  });
                })
                .catch((err) => {
                  console.warn('[MilkdownDocSurface] clipboard read failed:', err);
                });
            }
            return true;
          }
          if (readOnlyRef.current) return false;

          editor.action((ctx) => {
            const view = ctx.get(editorViewCtx);
            view.focus();
          });

          switch (cmd) {
            case 'paragraph':
              editor.action((ctx) => {
                const view = ctx.get(editorViewCtx);
                const pType = view.state.schema.nodes.paragraph;
                if (!pType) return;
                const { $from } = view.state.selection;
                const range = $from.blockRange();
                if (range) {
                  view.dispatch(
                    view.state.tr.setBlockType(range.start, range.end, pType).scrollIntoView()
                  );
                }
              });
              break;
            case 'h1':
              editor.action(callCommand(wrapInHeadingCommand.key, 1));
              break;
            case 'h2':
              editor.action(callCommand(wrapInHeadingCommand.key, 2));
              break;
            case 'h3':
              editor.action(callCommand(wrapInHeadingCommand.key, 3));
              break;
            case 'bold':
              editor.action(callCommand(toggleStrongCommand.key));
              break;
            case 'italic':
              editor.action(callCommand(toggleEmphasisCommand.key));
              break;
            case 'strike':
              editor.action(callCommand(toggleStrikethroughCommand.key));
              break;
            case 'code':
              editor.action(callCommand(toggleInlineCodeCommand.key));
              break;
            case 'bullet':
              editor.action(callCommand(wrapInBulletListCommand.key));
              break;
            case 'numbered':
              editor.action(callCommand(wrapInOrderedListCommand.key));
              break;
            case 'todo':
              editor.action(callCommand(toggleTaskListCommand.key));
              break;
            case 'quote':
              editor.action(callCommand(wrapInBlockquoteCommand.key));
              break;
            case 'codeBlock':
              editor.action(callCommand(createCodeBlockCommand.key));
              break;
            case 'table':
              editor.action(callCommand(insertTableCommand.key, { row: 3, col: 3 }));
              break;
            case 'divider':
              editor.action(callCommand(insertHrCommand.key));
              break;
          }
          return true;
        } catch (err) {
          console.warn('[MilkdownDocSurface] execCommand failed:', cmd, err);
          return false;
        }
      },
      [get]
    );

    const executeSlashItem = useCallback(
      (item: DocMilkdownSlashItem) => {
        const editor = get();
        const cur = slashMenuRef.current;
        setSlashMenu(null);
        if (!editor || !cur) return;

        editor.action((ctx) => {
          const view = ctx.get(editorViewCtx);
          const { state, dispatch } = view;
          const safeFrom = Math.max(0, Math.min(cur.from, state.doc.content.size));
          const safeTo = Math.max(safeFrom, Math.min(cur.to, state.doc.content.size));
          dispatch(state.tr.delete(safeFrom, safeTo));
          view.focus();
        });

        if (item.kind === 'ai') {
          openInlineAiRef.current(cur.from, cur.blockId);
          return;
        }

        switch (item.kind) {
          case 'h1':
            editor.action(callCommand(wrapInHeadingCommand.key, 1));
            break;
          case 'h2':
            editor.action(callCommand(wrapInHeadingCommand.key, 2));
            break;
          case 'h3':
            editor.action(callCommand(wrapInHeadingCommand.key, 3));
            break;
          case 'bullet':
            editor.action(callCommand(wrapInBulletListCommand.key));
            break;
          case 'numbered':
            editor.action(callCommand(wrapInOrderedListCommand.key));
            break;
          case 'todo':
            editor.action(callCommand(toggleTaskListCommand.key));
            break;
          case 'quote':
            editor.action(callCommand(wrapInBlockquoteCommand.key));
            break;
          case 'code':
            editor.action(callCommand(createCodeBlockCommand.key));
            break;
          case 'table':
            editor.action(callCommand(insertTableCommand.key, { row: 3, col: 3 }));
            break;
          case 'divider':
            editor.action(callCommand(insertHrCommand.key));
            break;
        }
      },
      [get]
    );

    executeSlashItemRef.current = executeSlashItem;

    // Imperative handle for header Undo/Redo buttons & host flush
    useImperativeHandle(
      ref,
      () => ({
        undo: () => {
          const editor = get();
          if (!editor) return false;
          try {
            return Boolean(editor.action(callCommand(undoCommand.key)));
          } catch (err) {
            console.warn('[MilkdownDocSurface] undo failed:', err);
            return false;
          }
        },
        redo: () => {
          const editor = get();
          if (!editor) return false;
          try {
            return Boolean(editor.action(callCommand(redoCommand.key)));
          } catch (err) {
            console.warn('[MilkdownDocSurface] redo failed:', err);
            return false;
          }
        },
        flush: () => {
          flushPendingMarkdown();
        },
        highlightBlock: (blockId: string) => {
          highlightedBlockIdRef.current = blockId;
          if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
          const editor = get();
          if (editor) {
            try {
              editor.action((ctx) => {
                const view = ctx.get(editorViewCtx);
                view.dispatch(view.state.tr.setMeta(BLOCK_ANCHOR_REFRESH_META, true));
              });
            } catch (err) {
              console.warn('[MilkdownDocSurface] highlightBlock failed:', err);
            }
          }
          highlightTimerRef.current = setTimeout(() => {
            highlightTimerRef.current = null;
            if (highlightedBlockIdRef.current === blockId) {
              highlightedBlockIdRef.current = null;
              const ed = get();
              if (ed) {
                try {
                  ed.action((ctx) => {
                    const view = ctx.get(editorViewCtx);
                    view.dispatch(view.state.tr.setMeta(BLOCK_ANCHOR_REFRESH_META, true));
                  });
                } catch (err) {
                  console.warn('[MilkdownDocSurface] highlightBlock clear failed:', err);
                }
              }
            }
          }, 2000);
        },
        execCommand: executeEditorCommand,
      }),
      [get, flushPendingMarkdown, executeEditorCommand]
    );

    // Flush pending edits & clear highlight timer on unmount
    useEffect(() => {
      return () => {
        if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
        flushPendingMarkdownRef.current(true);
      };
    }, []);

    // Synchronize external block changes (page switch, Docs AI apply/undo, snapshot restore, templates)
    const syncKey = useMemo(() => computeBlocksSyncKey(pageId, blocks), [pageId, blocks]);

    useLayoutEffect(() => {
      if (loading) return;
      const editor = get();
      if (!editor) return;

      const pageChanged = lastAppliedPageIdRef.current !== pageId;
      if (!pageChanged && syncKey === lastSyncedKeyRef.current) {
        return;
      }

      // Preserve pending debounced edits from the previous page before switching pages
      if (pageChanged) {
        flushPendingMarkdownRef.current(true);
      }

      const nextMd = docBlocksToMilkdownMarkdown(blocks, {
        orderedListPolicy: DOC_ORDERED_LIST_POLICY,
        customBlockTypes: DOC_EDITOR_MODE_POLICY.customBlockTypes,
      }).markdown;

      if (!pageChanged && nextMd === lastEmittedMarkdownRef.current) {
        lastSyncedKeyRef.current = syncKey;
        try {
          editor.action((ctx) => {
            const view = ctx.get(editorViewCtx);
            view.dispatch(view.state.tr.setMeta(BLOCK_ANCHOR_REFRESH_META, true));
          });
        } catch (err) {
          console.warn('[MilkdownDocSurface] anchor refresh skipped:', err);
        }
        return;
      }

      lastAppliedPageIdRef.current = pageId;
      lastSyncedKeyRef.current = syncKey;
      lastEmittedMarkdownRef.current = nextMd;
      setSelectionBar(null);
      setContextMenu(null);
      setSlashMenu(null);

      suppressListenerRef.current = true;
      try {
        editor.action(replaceAll(nextMd, true));
        editor.action((ctx) => {
          const view = ctx.get(editorViewCtx);
          view.dispatch(view.state.tr.setMeta(BLOCK_ANCHOR_REFRESH_META, true));
        });
      } catch (err) {
        console.warn('[MilkdownDocSurface] external sync replaceAll failed:', err);
      } finally {
        suppressListenerRef.current = false;
      }
    }, [loading, get, pageId, blocks, syncKey]);

    // Update editable state cleanly when readOnly (snapshot preview) toggles
    useEffect(() => {
      if (loading) return;
      const editor = get();
      if (!editor) return;
      try {
        editor.action((ctx) => {
          const view = ctx.get(editorViewCtx);
          view.setProps({ editable: () => !readOnly });
        });
      } catch (err) {
        console.warn('[MilkdownDocSurface] editable toggle failed:', err);
      }
    }, [loading, get, readOnly]);

    // Track text selection inside Milkdown for floating toolbar & Docs AI selection capture
    const captureCurrentSelection = useCallback((): SelectionState | null => {
      const host = hostRef.current;
      if (!host) return null;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
      if (!host.contains(sel.anchorNode) || !host.contains(sel.focusNode)) return null;

      const selectedText = sel.toString().trim();
      if (!selectedText) return null;

      const range = sel.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return null;

      const anchorEl =
        sel.anchorNode instanceof HTMLElement ? sel.anchorNode : sel.anchorNode?.parentElement;
      const blockHost = anchorEl?.closest?.('[id^="block-"]') as HTMLElement | null;
      const blockId =
        blockHost?.id?.replace(/^block-/, '') || blocksRef.current[0]?.id || '';

      let occurrence = 1;
      if (blockHost) {
        try {
          const prefixRange = document.createRange();
          prefixRange.selectNodeContents(blockHost);
          prefixRange.setEnd(range.startContainer, range.startOffset);
          const plain = blockHost.innerText || blockHost.textContent || '';
          const prefixLen = prefixRange.toString().length;
          occurrence = countOccurrencesBefore(plain, selectedText, Math.min(prefixLen, plain.length)) + 1;
        } catch (err) {
          console.warn('[MilkdownDocSurface] occurrence calculation failed:', err);
        }
      }

      return {
        blockId,
        selectedText,
        occurrence,
        top: Math.max(56, rect.top - 10),
        left: Math.min(Math.max(120, rect.left + rect.width / 2), window.innerWidth - 120),
      };
    }, []);

    const refreshSelectionUi = useCallback(() => {
      const next = captureCurrentSelection();
      setSelectionBar(next);
      if (next) {
        onSelectionCaptureRef.current?.({
          blockId: next.blockId,
          selectedText: next.selectedText,
          occurrence: next.occurrence,
        });
      } else {
        onSelectionCaptureRef.current?.(null);
      }
    }, [captureCurrentSelection]);

    useEffect(() => {
      const handleSelChange = () => {
        const host = hostRef.current;
        const sel = window.getSelection();
        if (!host || !sel || sel.isCollapsed || !host.contains(sel.anchorNode)) {
          setSelectionBar((prev) => (prev ? null : prev));
          return;
        }
        refreshSelectionUi();
      };
      document.addEventListener('selectionchange', handleSelChange);
      return () => document.removeEventListener('selectionchange', handleSelChange);
    }, [refreshSelectionUi]);

    const handleFormat = useCallback(
      (cmd: 'bold' | 'italic' | 'strike' | 'code') => {
        const editor = get();
        if (!editor) return;
        if (cmd === 'bold') editor.action(callCommand(toggleStrongCommand.key));
        else if (cmd === 'italic') editor.action(callCommand(toggleEmphasisCommand.key));
        else if (cmd === 'strike') editor.action(callCommand(toggleStrikethroughCommand.key));
        else if (cmd === 'code') editor.action(callCommand(toggleInlineCodeCommand.key));
      },
      [get]
    );

    const handleContextMenu = useCallback(
      (e: React.MouseEvent<HTMLDivElement>) => {
        if (e.shiftKey) return;
        const nextSel = captureCurrentSelection();
        if (!nextSel) return;
        e.preventDefault();
        e.stopPropagation();
        setSelectionBar(null);
        setContextMenu({ x: e.clientX, y: e.clientY, selection: nextSel });
      },
      [captureCurrentSelection]
    );

    return (
      <div
        ref={hostRef}
        data-testid="doc-milkdown-surface"
        className="sw-milkdown-root relative"
        onMouseUp={() => setTimeout(refreshSelectionUi, 10)}
        onKeyUp={() => setTimeout(refreshSelectionUi, 10)}
        onContextMenu={handleContextMenu}
      >
        <Milkdown />

        {selectionBar && !contextMenu && (
          <MilkdownSelectionBar
            position={{ top: selectionBar.top, left: selectionBar.left }}
            readOnly={readOnly}
            onFormat={handleFormat}
            onAddComment={
              onAddComment
                ? () => {
                    onAddComment(selectionBar.selectedText, selectionBar.blockId);
                    setSelectionBar(null);
                  }
                : undefined
            }
            onAskAi={
              onRequestAiAction
                ? () => {
                    onRequestAiAction({
                      blockId: selectionBar.blockId,
                      mode: 'selection',
                      selectedText: selectionBar.selectedText,
                      occurrence: selectionBar.occurrence,
                    });
                    setSelectionBar(null);
                  }
                : undefined
            }
          />
        )}

        {contextMenu && (
          <MilkdownSelectionContextMenu
            x={contextMenu.x}
            y={contextMenu.y}
            readOnly={readOnly}
            onClose={() => setContextMenu(null)}
            onExecCommand={executeEditorCommand}
            onOpenAi={() => {
              onRequestAiAction?.({
                blockId: contextMenu.selection.blockId,
                mode: 'selection',
                selectedText: contextMenu.selection.selectedText,
                occurrence: contextMenu.selection.occurrence,
              });
            }}
            onSelectAiAction={(actionId) => {
              onRequestAiAction?.({
                blockId: contextMenu.selection.blockId,
                mode: 'selection',
                selectedText: contextMenu.selection.selectedText,
                occurrence: contextMenu.selection.occurrence,
                actionId,
              });
            }}
            onAddComment={
              onAddComment
                ? () => onAddComment(contextMenu.selection.selectedText, contextMenu.selection.blockId)
                : undefined
            }
          />
        )}

        {slashMenu && (
          <MilkdownSlashMenu
            position={{ top: slashMenu.top, left: slashMenu.left }}
            items={filteredSlashItems}
            activeIndex={slashMenu.activeIndex}
            onHover={(idx) => setSlashMenu((prev) => (prev ? { ...prev, activeIndex: idx } : null))}
            onSelect={executeSlashItem}
          />
        )}

        {inlineAi && (
          <MilkdownInlineAiBar
            position={{ top: inlineAi.top, left: inlineAi.left }}
            status={inlineAi.status}
            prompt={inlineAi.prompt}
            errorMessage={inlineAi.errorMessage}
            onPromptChange={(v) => setInlineAi((prev) => (prev ? { ...prev, prompt: v } : prev))}
            onSubmit={() => {
              if (!inlineAi) return;
              void startInlineAiStream(
                inlineAi.prompt,
                inlineAi.pos,
                inlineAi.blockId,
                inlineAi.top,
                inlineAi.left
              );
            }}
            onAccept={acceptInlineAi}
            onDiscard={discardInlineAi}
            onRetry={() => {
              if (!inlineAi) return;
              void startInlineAiStream(
                inlineAi.prompt,
                inlineAi.pos,
                inlineAi.blockId,
                inlineAi.top,
                inlineAi.left
              );
            }}
            onContinueInPanel={continueInlineAiInPanel}
          />
        )}
      </div>
    );
  }
);

MilkdownDocSurfaceInner.displayName = 'MilkdownDocSurfaceInner';

export const MilkdownDocSurface = forwardRef<MilkdownDocSurfaceHandle, MilkdownDocSurfaceProps>(
  (props, ref) => (
    <MilkdownProvider>
      <MilkdownDocSurfaceInner {...props} ref={ref} />
    </MilkdownProvider>
  )
);

MilkdownDocSurface.displayName = 'MilkdownDocSurface';
