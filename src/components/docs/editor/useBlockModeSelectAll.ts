/**
 * L4 Hook: Full Ctrl+A / Ctrl+C / Ctrl+X / Backspace / Delete / Paste-replace lifecycle for Block Mode.
 * Delegates scoping and clipboard serialization to L2 `docSelectAllEngine` and `docListNumberingEngine`.
 */
import { useEffect, type RefObject } from 'react';
import type { DocBlock } from '../../../types/docs.ts';
import {
  DOC_EDITOR_SELECT_ALL_POLICY,
  DOC_ORDERED_LIST_POLICY,
} from './docEditorPolicies.ts';
import {
  decideSelectAllAction,
  isIgnoredSelectAllTarget,
  serializeBlocksForClipboard,
} from '../../../utils/docSelectAllEngine.ts';
import { computeOrderedListNumbers } from '../../../utils/docListNumberingEngine.ts';
import { parseMarkdownToDocBlocks } from '../../../utils/docMarkdownBlockEngine.ts';

export interface UseBlockModeSelectAllOptions {
  enabled: boolean;
  compact: boolean;
  readOnly: boolean;
  pageId: string;
  blocks: readonly DocBlock[];
  crossSelectedBlockIds: ReadonlySet<string>;
  setCrossSelectedBlockIds: (next: Set<string>) => void;
  rootContainerRef: RefObject<HTMLDivElement | null>;
  onReplaceAllBlocks: (nextBlocks: DocBlock[], focusBlockId: string | null) => void;
}

function resolveBlockScopeInfo(target: HTMLElement | null): {
  scopeNodeType: string | null;
  isScopeFullySelected: boolean;
  scopeEditable: HTMLElement | null;
} {
  if (!target) return { scopeNodeType: null, isScopeFullySelected: false, scopeEditable: null };
  const tableCell = target.closest('td, th') as HTMLElement | null;
  const codeBlock = target.closest('[data-block-type="code"], pre, code[contenteditable="true"]') as HTMLElement | null;
  const scopeEl = tableCell || codeBlock;
  if (!scopeEl) return { scopeNodeType: null, isScopeFullySelected: false, scopeEditable: null };

  const scopeNodeType = tableCell ? 'table_cell' : 'code_block';
  const editable =
    scopeEl.getAttribute('contenteditable') === 'true'
      ? scopeEl
      : (scopeEl.querySelector('[contenteditable="true"]') as HTMLElement | null) || scopeEl;
  const sel = window.getSelection();
  const fullText = (editable.innerText || editable.textContent || '').trim();
  const selectedText = sel && !sel.isCollapsed ? sel.toString().trim() : '';
  const isScopeFullySelected = fullText.length === 0 || selectedText.length >= fullText.length;

  return { scopeNodeType, isScopeFullySelected, scopeEditable: editable };
}

export function useBlockModeSelectAll({
  enabled,
  compact,
  readOnly,
  pageId,
  blocks,
  crossSelectedBlockIds,
  setCrossSelectedBlockIds,
  rootContainerRef,
  onReplaceAllBlocks,
}: UseBlockModeSelectAllOptions): void {
  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (e.key.toLowerCase() !== 'a') return;

      const root = rootContainerRef.current;
      if (!root) return;
      const target = (e.target as HTMLElement | null) || (document.activeElement as HTMLElement | null);
      const insideEditor = Boolean(target && root.contains(target));
      if (compact && !insideEditor) return;

      const { scopeNodeType, isScopeFullySelected, scopeEditable } = resolveBlockScopeInfo(target);
      const decision = decideSelectAllAction(
        {
          targetTag: target?.tagName || null,
          insideEditor,
          scopeNodeType,
          isScopeFullySelected,
          isDocumentFullySelected: blocks.length > 0 && crossSelectedBlockIds.size >= blocks.length,
        },
        DOC_EDITOR_SELECT_ALL_POLICY
      );

      if (decision === 'ignore') return;

      if (decision === 'select_scope' && scopeEditable) {
        e.preventDefault();
        const range = document.createRange();
        range.selectNodeContents(scopeEditable);
        const sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(range);
        }
        return;
      }

      if (decision === 'select_document' && blocks.length > 0) {
        e.preventDefault();
        const sel = window.getSelection();
        sel?.removeAllRanges();
        setCrossSelectedBlockIds(new Set(blocks.map((b) => b.id)));
      }
    };

    const handleCut = (e: ClipboardEvent) => {
      if (readOnly || crossSelectedBlockIds.size === 0) return;
      const activeTarget = (e.target as HTMLElement | null) || (document.activeElement as HTMLElement | null);
      if (isIgnoredSelectAllTarget(activeTarget?.tagName, DOC_EDITOR_SELECT_ALL_POLICY)) return;
      const root = rootContainerRef.current;
      if (compact && root && !root.contains(document.activeElement)) return;
      const selected = blocks.filter((b) => crossSelectedBlockIds.has(b.id));
      if (selected.length === 0) return;

      const orderedNumbers = computeOrderedListNumbers(blocks, DOC_ORDERED_LIST_POLICY);
      const text = serializeBlocksForClipboard(selected, orderedNumbers);
      e.preventDefault();
      e.clipboardData?.setData('text/plain', text);

      const remaining = blocks.filter((b) => !crossSelectedBlockIds.has(b.id));
      const now = Date.now();
      const blank: DocBlock = {
        id: `blk_${now}_${Math.random().toString(36).slice(2, 7)}`,
        pageId,
        blockType: 'p',
        content: '',
        sortOrder: 1,
        createdAt: now,
        updatedAt: now,
      };
      const nextBlocks = remaining.length > 0 ? remaining : [blank];
      setCrossSelectedBlockIds(new Set());
      onReplaceAllBlocks(
        nextBlocks.map((b, i) => ({ ...b, sortOrder: i + 1 })),
        nextBlocks[0]?.id ?? null
      );
    };

    const handlePaste = (e: ClipboardEvent) => {
      if (readOnly || crossSelectedBlockIds.size < blocks.length || blocks.length === 0) return;
      const activeTarget = (e.target as HTMLElement | null) || (document.activeElement as HTMLElement | null);
      if (isIgnoredSelectAllTarget(activeTarget?.tagName, DOC_EDITOR_SELECT_ALL_POLICY)) return;
      const root = rootContainerRef.current;
      if (compact && root && !root.contains(document.activeElement)) return;
      const pastedText = e.clipboardData?.getData('text/plain') || '';
      if (!pastedText) return;

      e.preventDefault();
      const now = Date.now();
      let seq = 0;
      const parsed = parseMarkdownToDocBlocks(pastedText, {
        pageId,
        now,
        idFactory: () => `blk_${now}_${++seq}_${Math.random().toString(36).slice(2, 6)}`,
      });
      const nextBlocks: DocBlock[] =
        parsed.length > 0
          ? parsed
          : [
              {
                id: `blk_${now}_${Math.random().toString(36).slice(2, 7)}`,
                pageId,
                blockType: 'p',
                content: pastedText,
                sortOrder: 1,
                createdAt: now,
                updatedAt: now,
              },
            ];
      setCrossSelectedBlockIds(new Set());
      onReplaceAllBlocks(nextBlocks, nextBlocks[0]?.id ?? null);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('cut', handleCut);
    window.addEventListener('paste', handlePaste);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('cut', handleCut);
      window.removeEventListener('paste', handlePaste);
    };
  }, [
    enabled,
    compact,
    readOnly,
    pageId,
    blocks,
    crossSelectedBlockIds,
    setCrossSelectedBlockIds,
    rootContainerRef,
    onReplaceAllBlocks,
  ]);
}
