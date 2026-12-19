import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { DocPage, DocBlock, BlockType, DocSnapshot } from '../../../types/docs.ts';
import { BlockItem } from './BlockItem.tsx';
import { getCachedDocBlocks, loadDocBlocks, saveDocBlocks } from '../../../services/docsDb.ts';
import {
  DEFAULT_DOC_RENDER_POLICY,
  computeInitialBlockRenderCount,
  computeNextBlockRenderCount,
  resolveExpandedBlockRenderCount,
} from '../../../utils/docRenderPipeline.ts';
import { exportBlocksToMarkdown } from '../../../services/markdownExport.ts';
import { exportBlocksToHtml } from '../../../services/htmlExport.ts';
import { DocEditorContextMenu } from './DocEditorContextMenu.tsx';
import { buildQuickActionPrompt } from '../ai/docsAiCatalog.ts';
import { DocTemplateDefinition } from '../../../services/docTemplates.ts';
import { DocHistoryDrawer } from './DocHistoryDrawer.tsx';
import { saveDocSnapshot } from '../../../services/docHistory.ts';
import { BacklinksPanel } from './BacklinksPanel.tsx';
import { DocLocalGraph } from './DocLocalGraph.tsx';
import { DocCommentDrawer } from './DocCommentDrawer.tsx';
import { getCommentsForPage, addComment } from '../../../services/docComments.ts';
import { Dialog, DialogContent } from '../../ui/Dialog.tsx';
import {
  FileText,
  ListTree,
  Share2,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  Undo2,
  Redo2,
  Download,
  Image as ImageIcon,
  Trash2,
  X,
  Check,
  Palette,
  Search,
  Sparkles,
  History,
  Printer,
  ChevronDown,
  ChevronRight,
  ChevronsDown,
  ChevronsUp,
  Clock,
} from 'lucide-react';
import { FindReplaceBar } from './FindReplaceBar.tsx';
import { DocStatsBadge } from './DocStatsBadge.tsx';
import {
  DOC_EDITOR_SELECT_ALL_POLICY,
  DOC_FORMAT_TOOLBAR_POLICY,
  DOC_ORDERED_LIST_POLICY,
  type DocEditorCommandId,
} from './docEditorPolicies.ts';
import { computeOrderedListNumbers } from '../../../utils/docListNumberingEngine.ts';
import {
  isIgnoredSelectAllTarget,
  serializeBlocksForClipboard,
} from '../../../utils/docSelectAllEngine.ts';
import { useDocEditorViewport } from './useDocEditorViewport.ts';
import {
  DocFormatToolbar,
  DocHeaderViewportControls,
  DocZoomPill,
} from './DocEditorControlsBar.tsx';
import { useBlockModeSelectAll } from './useBlockModeSelectAll.ts';
import { MilkdownDocSurface, type MilkdownDocSurfaceHandle } from './MilkdownDocSurface.tsx';

export interface BlockEditorAiBridge {
  getPageId(): string;
  getBlocks(): DocBlock[];
  isLoading(): boolean;
  getSelectionContext(): {
    pageId?: string;
    blockId?: string;
    selectedText?: string;
    occurrence?: number;
  } | null;
  applyAiBlocks(nextBlocks: DocBlock[], label: string, beforeBlocks?: DocBlock[]): boolean;
  restoreAiBlocks(blocks: DocBlock[], label: string): boolean;
  /** Optional: expand progressive render limit so `blockId` is mounted for navigation/highlight. */
  revealBlock?(blockId: string): boolean;
}

export interface BlockEditorAiActionPayload {
  blockId: string;
  mode: 'slash' | 'selection' | 'prompt';
  initialPrompt?: string;
  selectedText?: string;
  occurrence?: number;
  actionId?: string;
  autoSend?: boolean;
}

interface BlockEditorProps {
  page: DocPage;
  onUpdatePageTitle: (title: string) => void;
  onUpdatePageIcon?: (icon: string) => void;
  onUpdatePageCover?: (cover: string) => void;
  pages?: DocPage[];
  onNavigatePage?: (pageId: string) => void;
  /** Embedded compact mode (e.g. inside MindMap split/doc synergy pane): scopes shortcuts to editor container & defaults TOC closed. */
  compact?: boolean;
  /** Optional observer called with the latest blocks whenever blocks load or change. */
  onBlocksChange?: (pageId: string, blocks: DocBlock[]) => void;
  /** Optional imperative flush handle so host workspaces can force-persist before switching nodes. */
  flushRef?: React.MutableRefObject<(() => Promise<void>) | null>;
  /** When true, initializes a clean blank in-memory draft without querying or writing DB until real edits occur. */
  isVirtualDraft?: boolean;
  /** Optional storage-layer gate invoked before persisting blocks; returning false suppresses saving blank drafts. */
  onBeforePersistBlocks?: (pageId: string, blocks: DocBlock[]) => Promise<boolean>;
  /** Optional compact action controls embedded directly into BlockEditor's existing 49px header bar (zero double header). */
  headerActions?: React.ReactNode;
  /** Optional Docs AI bridge ref registered by parent workspace. */
  aiBridgeRef?: React.MutableRefObject<BlockEditorAiBridge | null>;
  /** Optional Docs AI action request callback from selection toolbar or slash command. */
  onRequestAiAction?: (payload: BlockEditorAiActionPayload) => void;
}

const EMOJI_OPTIONS = ['📝', '🚀', '🎯', '💡', '📌', '⚡', '📊', '🔥', '💻', '✨'];

export const PRESET_COVERS = [
  { id: 'space', name: '深空', value: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #312e81 100%)' },
  { id: 'aurora', name: '极光', value: 'linear-gradient(135deg, #022c22 0%, #064e3b 50%, #0f766e 100%)' },
  { id: 'sunset', name: '暮落', value: 'linear-gradient(135deg, #450a0a 0%, #7c2d12 50%, #b45309 100%)' },
  { id: 'violet', name: '电紫', value: 'linear-gradient(135deg, #2e1065 0%, #581c87 50%, #7e22ce 100%)' },
  { id: 'midnight', name: '湛夜', value: 'linear-gradient(135deg, #082f49 0%, #0369a1 50%, #0284c7 100%)' },
  { id: 'emerald', name: '林郁', value: 'linear-gradient(135deg, #052e16 0%, #14532d 50%, #166534 100%)' },
  { id: 'neon', name: '绛夜', value: 'linear-gradient(135deg, #4c0519 0%, #831843 50%, #9d174d 100%)' },
  { id: 'obsidian', name: '黑曜', value: 'linear-gradient(135deg, #18181b 0%, #27272a 50%, #3f3f46 100%)' },
];

interface OutlineItem {
  id: string;
  type: BlockType;
  text: string;
}

const EMPTY_DOC_BLOCKS: DocBlock[] = [];

function createBlankDocBlock(pageId: string): DocBlock {
  const now = Date.now();
  return {
    id: `b_blank_${pageId}`,
    pageId,
    blockType: 'p',
    content: '',
    sortOrder: 1,
    createdAt: now,
    updatedAt: now,
  };
}

function areDocBlockStreamsEqual(a: readonly DocBlock[], b: readonly DocBlock[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    const y = b[i];
    if (
      x.id !== y.id ||
      x.blockType !== y.blockType ||
      x.content !== y.content ||
      x.sortOrder !== y.sortOrder ||
      x.updatedAt !== y.updatedAt ||
      JSON.stringify(x.properties ?? null) !== JSON.stringify(y.properties ?? null) ||
      JSON.stringify(x.format ?? null) !== JSON.stringify(y.format ?? null)
    ) {
      return false;
    }
  }
  return true;
}

export const BlockEditor: React.FC<BlockEditorProps> = ({
  page,
  onUpdatePageTitle,
  onUpdatePageIcon,
  onUpdatePageCover,
  pages,
  onNavigatePage,
  compact = false,
  onBlocksChange,
  flushRef,
  isVirtualDraft = false,
  onBeforePersistBlocks,
  headerActions,
  aiBridgeRef,
  onRequestAiAction,
}) => {
  const [renderedPageId, setRenderedPageId] = useState<string>(page.id);
  const [blocks, setBlocks] = useState<DocBlock[]>(() => {
    if (isVirtualDraft) return [createBlankDocBlock(page.id)];
    const cached = getCachedDocBlocks(page.id);
    if (!cached) return [];
    return cached.length > 0 ? cached : [createBlankDocBlock(page.id)];
  });
  const [renderLimit, setRenderLimit] = useState<number>(() => {
    if (isVirtualDraft) return 1;
    const cached = getCachedDocBlocks(page.id);
    if (!cached) return 0;
    const count = cached.length > 0 ? cached.length : 1;
    return computeInitialBlockRenderCount(count, DEFAULT_DOC_RENDER_POLICY);
  });
  const [loading, setLoading] = useState<boolean>(() => {
    if (isVirtualDraft) return false;
    return getCachedDocBlocks(page.id) === null;
  });
  const [showColdSkeleton, setShowColdSkeleton] = useState(false);
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showCoverPicker, setShowCoverPicker] = useState(false);
  const [customCoverUrl, setCustomCoverUrl] = useState('');
  const [showOutline, setShowOutlineState] = useState(() => {
    if (compact) return false;
    const saved = localStorage.getItem('selfwork_doc_outline_visible');
    if (saved !== null) return saved === 'true';
    return typeof window !== 'undefined' ? window.innerWidth >= 1440 : false;
  });
  const [showFormatToolbar, setShowFormatToolbar] = useState<boolean>(() => {
    if (compact) return false;
    try {
      const saved = localStorage.getItem(DOC_FORMAT_TOOLBAR_POLICY.storageKey);
      if (saved === 'true') return true;
      if (saved === 'false') return false;
    } catch {
      // ignore storage errors
    }
    return DOC_FORMAT_TOOLBAR_POLICY.defaultOpen;
  });
  const toggleFormatToolbar = useCallback(() => {
    setShowFormatToolbar((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(DOC_FORMAT_TOOLBAR_POLICY.storageKey, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const setShowOutline = (val: boolean | ((prev: boolean) => boolean)) => {
    setShowOutlineState((prev) => {
      const next = typeof val === 'function' ? val(prev) : val;
      if (!compact) {
        localStorage.setItem('selfwork_doc_outline_visible', String(next));
      }
      return next;
    });
  };
  const rootContainerRef = useRef<HTMLDivElement>(null);
  const milkdownRef = useRef<MilkdownDocSurfaceHandle | null>(null);
  const onBlocksChangeRef = useRef(onBlocksChange);
  onBlocksChangeRef.current = onBlocksChange;
  const titleInputRef = useRef<HTMLInputElement>(null);

  // 全局查找与替换状态 (Ctrl + F)
  const [isFindOpen, setIsFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [currentMatchIndex, setCurrentMatchIndex] = useState(0);

  // 块拖拽重排交互状态 (Drag & Drop Reordering)
  const [draggingBlockId, setDraggingBlockId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ blockId: string; position: 'top' | 'bottom' } | null>(null);

  // 目录大纲与图谱面板切换及 ScrollSpy 导航
  const [rightPanelTab, setRightPanelTab] = useState<'toc' | 'graph'>('toc');
  const [activeHeadingId, setActiveHeadingId] = useState<string | null>(null);
  // 目录父子级标题折叠状态集合
  const [collapsedHeadingIds, setCollapsedHeadingIds] = useState<Set<string>>(new Set());
  // 跨块连续划选协同状态 (Cross-Block Selection Coordinator)
  const [crossSelectedBlockIds, setCrossSelectedBlockIds] = useState<Set<string>>(new Set());
  const isMouseDownRef = useRef(false);
  const dragAnchorBlockIdRef = useRef<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // W3C 标准 CSS Custom Highlight 字符级零延迟跨段选区引用
  const activeSelectionRangeRef = useRef<Range | null>(null);
  const anchorCaretRef = useRef<{ node: Node; offset: number; blockId: string } | null>(null);
  const isDraggingSelectionRef = useRef(false);

  // 彻底清除字符级选区与高亮
  const clearWordSelection = useCallback(() => {
    activeSelectionRangeRef.current = null;
    anchorCaretRef.current = null;
    isDraggingSelectionRef.current = false;
    isMouseDownRef.current = false;
    dragAnchorBlockIdRef.current = null;
    if (typeof CSS !== 'undefined' && (CSS as any).highlights) {
      (CSS as any).highlights.delete('word-selection');
    }
    setCrossSelectedBlockIds((prev) => (prev.size > 0 ? new Set() : prev));
  }, []);

  // 视口缩放、宽屏/居中切换与 Markdown/块级模式调度（L2 docViewportEngine 驱动）
  const viewport = useDocEditorViewport({
    blocks,
    compact,
    rootContainerRef,
    canvasRef: scrollContainerRef,
  });

  // 右键菜单与版本历史状态（模板选择收纳至编辑区右键菜单与顶栏浮层，绝不侵占空白文档正文）
  const templateTriggerBtnRef = useRef<HTMLButtonElement>(null);
  const [editorContextMenu, setEditorContextMenu] = useState<{
    x: number;
    y: number;
    selectionText: string;
    blockId?: string;
  } | null>(null);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [previewSnapshot, setPreviewSnapshot] = useState<DocSnapshot | null>(null);
  const [showExportMenu, setShowExportMenu] = useState(false);

  // 有序列表连续序号映射（支持穿插无序子项/段落后连续递增，修复 1. 1. 1. 问题）
  const activeBlocksForRender = previewSnapshot ? previewSnapshot.blocks : blocks;
  const orderedListNumbers = useMemo(
    () => computeOrderedListNumbers(activeBlocksForRender, DOC_ORDERED_LIST_POLICY),
    [activeBlocksForRender]
  );

  // 行内批注与评论流状态
  const [showCommentDrawer, setShowCommentDrawer] = useState(false);
  const [unresolvedCommentCount, setUnresolvedCommentCount] = useState(0);

  useEffect(() => {
    setUnresolvedCommentCount(
      getCommentsForPage(page.id).filter((c) => !c.isResolved).length
    );
  }, [page.id, showCommentDrawer]);

  const handleAddComment = useCallback((selectedText: string, blockId: string) => {
    addComment(pageIdRef.current, selectedText, '请在此输入批注思考...', '当前用户', blockId);
    setShowCommentDrawer(true);
    setUnresolvedCommentCount(
      getCommentsForPage(pageIdRef.current).filter((c) => !c.isResolved).length
    );
  }, []);

  const isVirtualDraftRef = useRef(isVirtualDraft);
  isVirtualDraftRef.current = isVirtualDraft;
  const pageIdRef = useRef(page.id);
  pageIdRef.current = page.id;
  const onBeforePersistBlocksRef = useRef(onBeforePersistBlocks);
  onBeforePersistBlocksRef.current = onBeforePersistBlocks;
  const pendingPersistRef = useRef<{ pageId: string; blocks: DocBlock[] } | null>(null);

  const persistDocBlocks = useCallback(async (targetPageId: string, nextBlocks: DocBlock[]) => {
    if (saveTimerRef.current && pendingPersistRef.current?.pageId === targetPageId) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (pendingPersistRef.current?.pageId === targetPageId) {
      pendingPersistRef.current = null;
    }
    hasPendingChangesRef.current = false;
    if (onBeforePersistBlocksRef.current) {
      const allowed = await onBeforePersistBlocksRef.current(targetPageId, nextBlocks);
      if (!allowed) return false;
    }
    await saveDocBlocks(targetPageId, nextBlocks);
    onBlocksChangeRef.current?.(targetPageId, nextBlocks);
    return true;
  }, []);

  // 全局折叠块统计与一键收展
  const toggleCount = blocks.filter((b) => b.blockType === 'toggle').length;
  const handleToggleFoldAll = (isOpen: boolean) => {
    const now = Date.now();
    const nextBlocks = blocks.map((b) => {
      if (b.blockType === 'toggle') {
        return {
          ...b,
          properties: { ...(b.properties || {}), isOpen },
          updatedAt: now,
        };
      }
      return b;
    });
    setBlocks(nextBlocks);
    void persistDocBlocks(page.id, nextBlocks).catch((err) => {
      console.warn('[BlockEditor] handleToggleFoldAll persist failed:', err);
    });
  };

  // 监听 Ctrl + F / Cmd + F 唤起查找与替换（compact 嵌入态仅在编辑器获得焦点时截获，不抢导图检索）
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'f' || e.key === 'F')) {
        if (compact && !rootContainerRef.current?.contains(document.activeElement)) {
          return;
        }
        e.preventDefault();
        setIsFindOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [compact]);

  // 当封面选择器打开时，同步已有自定义图片链接
  useEffect(() => {
    if (showCoverPicker) {
      if (page.cover && !page.cover.startsWith('linear-gradient')) {
        setCustomCoverUrl(page.cover);
      } else {
        setCustomCoverUrl('');
      }
    }
  }, [showCoverPicker, page.cover]);

  // 引用最新 blocks 状态，杜绝闭包陈旧问题（同步切页时优先基于缓存立即水合或清旧，绝不把旧文档块短暂挂在新标题下）
  const blocksRef = useRef<DocBlock[]>(blocks);
  if (renderedPageId !== page.id) {
    setRenderedPageId(page.id);
    setActiveHeadingId(null);
    setPreviewSnapshot(null);
    setFocusedBlockId(null);
    setEditorContextMenu(null);
    if (isVirtualDraft) {
      const blank = [createBlankDocBlock(page.id)];
      setBlocks(blank);
      setRenderLimit(1);
      setLoading(false);
      setShowColdSkeleton(false);
    } else {
      const cached = getCachedDocBlocks(page.id);
      if (cached) {
        const nextBlocks = cached.length > 0 ? cached : [createBlankDocBlock(page.id)];
        setBlocks(nextBlocks);
        setRenderLimit(
          computeInitialBlockRenderCount(nextBlocks.length, DEFAULT_DOC_RENDER_POLICY)
        );
        setLoading(false);
        setShowColdSkeleton(false);
      } else {
        setBlocks([]);
        setRenderLimit(0);
        setLoading(true);
        setShowColdSkeleton(false);
      }
    }
  } else {
    blocksRef.current = blocks;
  }

  // 历史栈 (Undo / Redo)
  const undoStackRef = useRef<DocBlock[][]>([]);
  const redoStackRef = useRef<DocBlock[][]>([]);
  const lastTypingTimeRef = useRef<number>(0);
  const saveTimerRef = useRef<NodeJS.Timeout | null>(null);

  // 压入 Undo 栈
  const pushUndo = useCallback((snapshot: DocBlock[]) => {
    undoStackRef.current.push(JSON.parse(JSON.stringify(snapshot)));
    if (undoStackRef.current.length > 50) {
      undoStackRef.current.shift();
    }
    redoStackRef.current = [];
  }, []);

  // 执行撤销 (Ctrl+Z)
  const handleUndo = useCallback(async () => {
    if (viewport.effectiveMode === 'markdown' && milkdownRef.current?.undo()) {
      return;
    }
    if (undoStackRef.current.length === 0) return;
    const previous = undoStackRef.current.pop()!;
    redoStackRef.current.push(JSON.parse(JSON.stringify(blocksRef.current)));
    setBlocks(previous);
    blocksRef.current = previous;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    await persistDocBlocks(page.id, previous);
  }, [page.id, persistDocBlocks, viewport.effectiveMode]);

  // 执行重做 (Ctrl+Y / Ctrl+Shift+Z)
  const handleRedo = useCallback(async () => {
    if (viewport.effectiveMode === 'markdown' && milkdownRef.current?.redo()) {
      return;
    }
    if (redoStackRef.current.length === 0) return;
    const next = redoStackRef.current.pop()!;
    undoStackRef.current.push(JSON.parse(JSON.stringify(blocksRef.current)));
    setBlocks(next);
    blocksRef.current = next;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    await persistDocBlocks(page.id, next);
  }, [page.id, persistDocBlocks, viewport.effectiveMode]);

  // Milkdown 正文编辑同步回调（写回规范 DocBlock[] 并触发防抖落盘）
  const handleMilkdownBlocksChange = useCallback(
    (nextBlocks: DocBlock[]) => {
      setBlocks(nextBlocks);
      blocksRef.current = nextBlocks;
      hasPendingChangesRef.current = true;
      pendingPersistRef.current = { pageId: page.id, blocks: nextBlocks };
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        saveTimerRef.current = null;
        const pending = pendingPersistRef.current;
        if (pending && pending.pageId === page.id) {
          pendingPersistRef.current = null;
          hasPendingChangesRef.current = false;
          void persistDocBlocks(page.id, pending.blocks);
        }
      }, 350);
    },
    [page.id, persistDocBlocks]
  );

  // 块级模式 Ctrl+A 全选/剪切/粘贴替换闭环（含单步撤销压栈）
  const handleReplaceAllBlocks = useCallback(
    (nextBlocks: DocBlock[], focusId: string | null) => {
      pushUndo(blocksRef.current);
      setBlocks(nextBlocks);
      blocksRef.current = nextBlocks;
      setFocusedBlockId(focusId);
      void persistDocBlocks(page.id, nextBlocks);
    },
    [page.id, pushUndo, persistDocBlocks]
  );

  useBlockModeSelectAll({
    enabled: viewport.effectiveMode === 'blocks',
    compact,
    readOnly: Boolean(previewSnapshot),
    pageId: page.id,
    blocks,
    crossSelectedBlockIds,
    setCrossSelectedBlockIds,
    rootContainerRef,
    onReplaceAllBlocks: handleReplaceAllBlocks,
  });

  // 导出为 Markdown 文件
  const handleExportMarkdown = useCallback(() => {
    const md = exportBlocksToMarkdown(page.title, page.icon, blocksRef.current);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${page.title || 'untitled'}.md`;
    a.click();
    URL.revokeObjectURL(url);
    setShowExportMenu(false);
  }, [page.title, page.icon]);

  // 导出为独立完整 HTML 文件
  const handleExportHtml = useCallback(() => {
    const html = exportBlocksToHtml(page.title, page.icon, blocksRef.current);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${page.title || 'untitled'}.html`;
    a.click();
    URL.revokeObjectURL(url);
    setShowExportMenu(false);
  }, [page.title, page.icon]);

  // 触发高保真打印 / 另存为 PDF
  const handlePrintPdf = useCallback(() => {
    setShowExportMenu(false);
    setTimeout(() => {
      window.print();
    }, 120);
  }, []);

  // 模板选择与原子注入
  const handleSelectTemplate = useCallback(
    (template: DocTemplateDefinition) => {
      const newBlocks = template.buildBlocks(page.id);
      pushUndo(blocksRef.current);
      setBlocks(newBlocks);
      blocksRef.current = newBlocks;
      void persistDocBlocks(page.id, newBlocks)
        .then((saved) => {
          if (saved) saveDocSnapshot(page.id, newBlocks, `应用模板: ${template.name}`);
        })
        .catch((err) => {
          console.warn('[BlockEditor] handleSelectTemplate persist failed:', err);
        });
      setEditorContextMenu(null);
    },
    [page.id, pushUndo, persistDocBlocks]
  );

  // 历史版本快照恢复
  const handleRestoreSnapshot = useCallback(
    (restoredBlocks: DocBlock[]) => {
      pushUndo(blocksRef.current);
      setBlocks(restoredBlocks);
      blocksRef.current = restoredBlocks;
      void persistDocBlocks(page.id, restoredBlocks).catch((err) => {
        console.warn('[BlockEditor] handleRestoreSnapshot persist failed:', err);
      });
      setPreviewSnapshot(null);
    },
    [page.id, pushUndo, persistDocBlocks]
  );

  // 全局撤销/重做快捷键监听（compact 嵌入态仅在焦点位于编辑器内部时接管，避免干扰左侧导图 Ctrl+Z）
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (compact && !rootContainerRef.current?.contains(document.activeElement)) {
        return;
      }
      // 当焦点处于普通文本输入框(非文档内容)或 ProseMirror 已处理该事件时，不重复拦截
      if (e.defaultPrevented) return;
      const activeEl = document.activeElement;
      if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) {
          e.preventDefault();
          handleRedo();
        } else {
          e.preventDefault();
          handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown);
    };
  }, [compact, handleUndo, handleRedo]);

  // 暴露强制排空接口，供导图并排协同切节点前零丢字落盘（严禁在 loading 或无未保存改动时覆写空数组）
  const loadingRef = useRef(loading);
  loadingRef.current = loading;
  const aiSelectionRef = useRef<{
    pageId: string;
    blockId: string;
    selectedText: string;
    occurrence: number;
  } | null>(null);
  const handleAiSelectionCapture = useCallback(
    (ctx: { blockId: string; selectedText: string; occurrence: number } | null) => {
      if (!ctx || !ctx.selectedText) {
        aiSelectionRef.current = null;
        return;
      }
      aiSelectionRef.current = {
        pageId: pageIdRef.current,
        blockId: ctx.blockId,
        selectedText: ctx.selectedText,
        occurrence: ctx.occurrence || 1,
      };
    },
    []
  );
  useEffect(() => {
    aiSelectionRef.current = null;
  }, [page.id]);
  useEffect(() => {
    if (!aiBridgeRef) return;
    const bridge: BlockEditorAiBridge = {
      getPageId: () => pageIdRef.current,
      getBlocks: () => blocksRef.current,
      isLoading: () => loadingRef.current,
      getSelectionContext: () => {
        const sel = aiSelectionRef.current;
        if (!sel) return null;
        return {
          pageId: sel.pageId,
          blockId: sel.blockId,
          selectedText: sel.selectedText,
          occurrence: sel.occurrence,
        };
      },
      applyAiBlocks: (nextBlocks, label, beforeBlocks) => {
        const targetPageId = pageIdRef.current;
        if (loadingRef.current) return false;
        const current = blocksRef.current;
        const before = beforeBlocks ?? current;
        pushUndo(before);
        setBlocks(nextBlocks);
        blocksRef.current = nextBlocks;
        setPreviewSnapshot(null);
        void persistDocBlocks(targetPageId, nextBlocks)
          .then((saved) => {
            if (saved) {
              saveDocSnapshot(targetPageId, before, 'AI 应用前');
              saveDocSnapshot(targetPageId, nextBlocks, label || 'AI 编辑');
            }
          })
          .catch((err) => {
            console.warn('[BlockEditor] applyAiBlocks persist failed:', err);
          });
        return true;
      },
      restoreAiBlocks: (restoredBlocks, label) => {
        const targetPageId = pageIdRef.current;
        if (loadingRef.current) return false;
        const current = blocksRef.current;
        pushUndo(current);
        setBlocks(restoredBlocks);
        blocksRef.current = restoredBlocks;
        setPreviewSnapshot(null);
        void persistDocBlocks(targetPageId, restoredBlocks)
          .then((saved) => {
            if (saved) {
              saveDocSnapshot(targetPageId, current, 'AI 撤回前');
              saveDocSnapshot(targetPageId, restoredBlocks, label || 'AI 撤回');
            }
          })
          .catch((err) => {
            console.warn('[BlockEditor] restoreAiBlocks persist failed:', err);
          });
        return true;
      },
      revealBlock: (blockId: string) => {
        const idx = blocksRef.current.findIndex((b) => b.id === blockId);
        if (idx < 0) return false;
        setRenderLimit((prev) => Math.max(prev, idx + 1));
        milkdownRef.current?.highlightBlock(blockId);
        return true;
      },
    };
    aiBridgeRef.current = bridge;
    return () => {
      if (aiBridgeRef.current === bridge) {
        aiBridgeRef.current = null;
      }
    };
  }, [aiBridgeRef, pushUndo, persistDocBlocks]);
  const hasPendingChangesRef = useRef(false);

  useEffect(() => {
    if (!flushRef) return;
    flushRef.current = async () => {
      milkdownRef.current?.flush();
      const pending = pendingPersistRef.current;
      const hadTimer = Boolean(saveTimerRef.current);
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (pending) {
        pendingPersistRef.current = null;
        hasPendingChangesRef.current = false;
        await persistDocBlocks(pending.pageId, pending.blocks);
        return;
      }
      if (loadingRef.current) return;
      if (!hadTimer && !hasPendingChangesRef.current) return;
      hasPendingChangesRef.current = false;
      await persistDocBlocks(page.id, blocksRef.current);
    };
    return () => {
      flushRef.current = null;
    };
  }, [flushRef, page.id, persistDocBlocks]);

  // 块流变化后回调宿主协同层更新徽标字数与摘要
  useEffect(() => {
    if (loading || renderedPageId !== page.id) return;
    onBlocksChangeRef.current?.(page.id, blocks);
  }, [loading, renderedPageId, page.id, blocks]);

  // 1. 加载与后台对账块流（缓存命中时零等待即刻呈现并静默校验；冷读超时阈值后仅展示轻量骨架）
  useEffect(() => {
    let isMounted = true;
    const targetPageId = page.id;

    if (isVirtualDraftRef.current) {
      setEditorContextMenu(null);
      hasPendingChangesRef.current = false;
      const defaultBlock = createBlankDocBlock(targetPageId);
      setBlocks([defaultBlock]);
      blocksRef.current = [defaultBlock];
      setRenderLimit(1);
      undoStackRef.current = [];
      redoStackRef.current = [];
      loadingRef.current = false;
      setLoading(false);
      setShowColdSkeleton(false);
      return () => {
        isMounted = false;
        if (saveTimerRef.current) {
          clearTimeout(saveTimerRef.current);
          saveTimerRef.current = null;
          const pending = pendingPersistRef.current;
          if (pending && pending.pageId === targetPageId) {
            pendingPersistRef.current = null;
            hasPendingChangesRef.current = false;
            void persistDocBlocks(targetPageId, pending.blocks);
          }
        }
      };
    }

    const cachedSnapshot = getCachedDocBlocks(targetPageId);
    const hasWarmHydration = cachedSnapshot !== null;
    let skeletonTimer: ReturnType<typeof setTimeout> | null = null;

    if (hasWarmHydration) {
      const warmBlocks = cachedSnapshot.length > 0 ? cachedSnapshot : [createBlankDocBlock(targetPageId)];
      blocksRef.current = warmBlocks;
      loadingRef.current = false;
      undoStackRef.current = [];
      redoStackRef.current = [];
    } else {
      loadingRef.current = true;
      setLoading(true);
      skeletonTimer = setTimeout(() => {
        if (isMounted) setShowColdSkeleton(true);
      }, DEFAULT_DOC_RENDER_POLICY.coldSkeletonDelayMs);
    }

    const fetchBlocks = async () => {
      try {
        const fetched = await loadDocBlocks(targetPageId);
        if (!isMounted || pageIdRef.current !== targetPageId) return;
        const resolved = fetched.length > 0 ? fetched : [createBlankDocBlock(targetPageId)];
        if (hasPendingChangesRef.current && pendingPersistRef.current?.pageId === targetPageId) {
          return;
        }
        if (!hasWarmHydration || !areDocBlockStreamsEqual(blocksRef.current, resolved)) {
          setBlocks(resolved);
          blocksRef.current = resolved;
          setRenderLimit((prev) =>
            hasWarmHydration
              ? Math.max(prev, computeInitialBlockRenderCount(resolved.length, DEFAULT_DOC_RENDER_POLICY))
              : computeInitialBlockRenderCount(resolved.length, DEFAULT_DOC_RENDER_POLICY)
          );
          undoStackRef.current = [];
          redoStackRef.current = [];
        }
      } catch (err) {
        console.error('Failed to load blocks:', err);
      } finally {
        if (skeletonTimer) {
          clearTimeout(skeletonTimer);
          skeletonTimer = null;
        }
        if (isMounted) {
          loadingRef.current = false;
          setLoading(false);
          setShowColdSkeleton(false);
        }
      }
    };
    void fetchBlocks();
    return () => {
      isMounted = false;
      if (skeletonTimer) {
        clearTimeout(skeletonTimer);
        skeletonTimer = null;
      }
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
        const pending = pendingPersistRef.current;
        if (pending && pending.pageId === targetPageId) {
          pendingPersistRef.current = null;
          hasPendingChangesRef.current = false;
          void persistDocBlocks(targetPageId, pending.blocks);
        }
      }
    };
  }, [page.id, persistDocBlocks]);

  // 1.1 长文档分片渐进挂载调度（保证首屏即时出图可滚动，后续块跨动画帧平滑补齐）
  useEffect(() => {
    if (loading || previewSnapshot || renderLimit >= blocks.length) return;
    const rafId = requestAnimationFrame(() => {
      setRenderLimit((prev) =>
        computeNextBlockRenderCount(prev, blocks.length, DEFAULT_DOC_RENDER_POLICY)
      );
    });
    return () => cancelAnimationFrame(rafId);
  }, [loading, previewSnapshot, renderLimit, blocks.length]);

  // 1.2 若焦点或跳转目标落在当前渐进分片之外，同步扩展挂载上限
  useEffect(() => {
    if (!focusedBlockId || blocks.length === 0) return;
    const expanded = resolveExpandedBlockRenderCount(renderLimit, blocks, focusedBlockId);
    if (expanded > renderLimit) {
      setRenderLimit(expanded);
    }
  }, [focusedBlockId, blocks, renderLimit]);

  // 2. 动态自动提取文档标题大纲索引 (纯文本清洗，杜绝 Markdown 与 HTML 符号污染)
  const outlineHeadings = useMemo<OutlineItem[]>(() => {
    return blocks
      .filter((b) => ['h1', 'h2', 'h3'].includes(b.blockType) && b.content.trim() !== '')
      .map((b) => {
        const cleanText = b.content
          .replace(/<[^>]*>/g, '')
          .replace(/\*\*(.*?)\*\*/g, '$1')
          .replace(/\*(.*?)\*/g, '$1')
          .replace(/~~(.*?)~~/g, '$1')
          .replace(/`(.*?)`/g, '$1')
          .trim();
        return {
          id: b.id,
          type: b.blockType,
          text: cleanText || b.content.trim(),
        };
      })
      .filter((item) => item.text !== '');
  }, [blocks]);

  // 2.0 智能推导大纲项真实语义层级深度（结合基础标签与点分编号如 1.1, 2.1 启发自愈）
  const getHeadingDepth = useCallback((type: BlockType | string, text: string): number => {
    const clean = text.trim();
    if (type === 'h1') return 1;
    // 若为 h2 但以点分数字编号开头 (如 1.1, 1.2, 2.1)，在人类心智和排版树上为下属子节，自愈为深度 3
    if (type === 'h2' && /^\d+\.\d+/.test(clean)) return 3;
    if (type === 'h2') return 2;
    if (type === 'h3' && /^\d+\.\d+\.\d+/.test(clean)) return 4;
    return 3;
  }, []);

  // 2.1 赋予大纲标题多层级父子管辖元信息 (depth, hasChildren, childCount)
  const outlineHeadingsWithMeta = useMemo(() => {
    return outlineHeadings.map((heading, i) => {
      const curDepth = getHeadingDepth(heading.type, heading.text);
      let childCount = 0;
      for (let j = i + 1; j < outlineHeadings.length; j++) {
        const next = outlineHeadings[j];
        const nextDepth = getHeadingDepth(next.type, next.text);
        if (nextDepth <= curDepth) break;
        childCount++;
      }
      return {
        ...heading,
        depth: curDepth,
        hasChildren: childCount > 0,
        childCount,
      };
    });
  }, [outlineHeadings, getHeadingDepth]);

  // 2.2 父子折叠交互控制函数
  const toggleHeadingFold = (headingId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCollapsedHeadingIds((prev) => {
      const next = new Set(prev);
      if (next.has(headingId)) {
        next.delete(headingId);
      } else {
        next.add(headingId);
      }
      return next;
    });
  };

  const hasAnyCollapsed = collapsedHeadingIds.size > 0;
  const toggleAllHeadingsFold = () => {
    if (hasAnyCollapsed) {
      setCollapsedHeadingIds(new Set());
    } else {
      const allParents = new Set<string>();
      outlineHeadingsWithMeta.forEach((h) => {
        if (h.hasChildren) allParents.add(h.id);
      });
      setCollapsedHeadingIds(allParents);
    }
  };

  // 3. 结合多层级深度与父子折叠状态推导最终可见大纲列表
  const filteredHeadings = useMemo(() => {
    const visible: typeof outlineHeadingsWithMeta = [];
    let blockedDepth: number | null = null;

    for (const heading of outlineHeadingsWithMeta) {
      const depth = heading.depth;

      // 若当前层级深度小于等于之前的阻断深度，说明已走出前一个折叠父节点的管辖范围
      if (blockedDepth !== null && depth <= blockedDepth) {
        blockedDepth = null;
      }

      // 若当前未被父级折叠阻断，加入可见列表
      if (blockedDepth === null) {
        visible.push(heading);

        // 若当前项被折叠且拥有子项，对后续比当前更深层级的项开启阻断
        if (collapsedHeadingIds.has(heading.id) && heading.hasChildren) {
          blockedDepth = depth;
        }
      }
    }

    return visible;
  }, [outlineHeadingsWithMeta, collapsedHeadingIds]);

  // 3.1 W3C CSS Custom Highlight 字符级高精零延迟划选引擎 (硬件加速，零 React 重绘)
  useEffect(() => {
    const handleGlobalMouseMove = (e: MouseEvent) => {
      if (!isMouseDownRef.current || !isDraggingSelectionRef.current || !anchorCaretRef.current) return;
      if ((e.buttons & 1) === 0) {
        isMouseDownRef.current = false;
        isDraggingSelectionRef.current = false;
        return;
      }

      // 获取当前鼠标指针命中的精准字符节点与偏移量 (毫秒级硬件拾取)
      let focusNode: Node | null = null;
      let focusOffset = 0;
      if (document.caretRangeFromPoint) {
        const r = document.caretRangeFromPoint(e.clientX, e.clientY);
        if (r) {
          focusNode = r.startContainer;
          focusOffset = r.startOffset;
        }
      } else if ((document as any).caretPositionFromPoint) {
        const pos = (document as any).caretPositionFromPoint(e.clientX, e.clientY);
        if (pos) {
          focusNode = pos.offsetNode;
          focusOffset = pos.offset;
        }
      }

      if (!focusNode) return;

      const anchor = anchorCaretRef.current;
      const anchorBlockEl = (anchor.node instanceof HTMLElement ? anchor.node : anchor.node.parentElement)?.closest('[id^="block-"]');
      const currentBlockEl = (focusNode instanceof HTMLElement ? focusNode : focusNode.parentElement)?.closest('[id^="block-"]');

      // 同一单块内：允许原生 selection 自由工作，撤销跨块自定义高亮
      if (anchorBlockEl && currentBlockEl && anchorBlockEl === currentBlockEl) {
        if (activeSelectionRangeRef.current) {
          activeSelectionRangeRef.current = null;
          if (typeof CSS !== 'undefined' && (CSS as any).highlights) {
            (CSS as any).highlights.delete('word-selection');
          }
        }
        return;
      }

      // 跨块划选：1. 立即清除浏览器原生的选区残留，彻底消除“既选行又选字”的双重选区与叠色
      const nativeSel = window.getSelection();
      if (nativeSel && nativeSel.rangeCount > 0) {
        nativeSel.removeAllRanges();
      }

      // 2. 构建真实字符级精准 DOM Range
      const range = new Range();
      const pos = anchor.node.compareDocumentPosition(focusNode);
      if (pos & Node.DOCUMENT_POSITION_FOLLOWING || (anchor.node === focusNode && anchor.offset <= focusOffset)) {
        // 正向 (从上到下)：从 anchor 到 focus
        range.setStart(anchor.node, anchor.offset);
        range.setEnd(focusNode, focusOffset);
      } else {
        // 反向 (从下到上)：从 focus 到 anchor
        range.setStart(focusNode, focusOffset);
        range.setEnd(anchor.node, anchor.offset);
      }

      activeSelectionRangeRef.current = range;

      // 零延迟硬件加速着色：直接操作 CSS.highlights，完全不触发 React 重绘与 DOM 变更！
      if (typeof CSS !== 'undefined' && (CSS as any).highlights) {
        const HighlightCtor = (window as any).Highlight || (globalThis as any).Highlight;
        if (HighlightCtor) {
          (CSS as any).highlights.set('word-selection', new HighlightCtor(range));
        }
      }
    };

    const handleGlobalMouseUp = () => {
      isMouseDownRef.current = false;
      isDraggingSelectionRef.current = false;

      // 松开鼠标时，若存在跨块 Range，仅单次提取块 ID 集合用于后续 Backspace 批量删除
      if (activeSelectionRangeRef.current && !activeSelectionRangeRef.current.collapsed) {
        const range = activeSelectionRangeRef.current;
        const startBlock = (range.startContainer instanceof HTMLElement ? range.startContainer : range.startContainer.parentElement)?.closest('[id^="block-"]');
        const endBlock = (range.endContainer instanceof HTMLElement ? range.endContainer : range.endContainer.parentElement)?.closest('[id^="block-"]');

        if (startBlock && endBlock && startBlock !== endBlock) {
          const startId = startBlock.id.replace('block-', '');
          const endId = endBlock.id.replace('block-', '');
          const startIdx = blocks.findIndex((b) => b.id === startId);
          const endIdx = blocks.findIndex((b) => b.id === endId);
          if (startIdx !== -1 && endIdx !== -1) {
            const minIdx = Math.min(startIdx, endIdx);
            const maxIdx = Math.max(startIdx, endIdx);
            const ids = new Set<string>();
            for (let i = minIdx; i <= maxIdx; i++) {
              ids.add(blocks[i].id);
            }
            setCrossSelectedBlockIds(ids);
            return;
          }
        }
      }
    };

    window.addEventListener('mousemove', handleGlobalMouseMove);
    window.addEventListener('mouseup', handleGlobalMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleGlobalMouseMove);
      window.removeEventListener('mouseup', handleGlobalMouseUp);
    };
  }, [blocks]);

  // 3.2 跨块批量复制接管 (Ctrl+C / Cmd+C) - 字符级所见即所得（仅块级模式生效；Milkdown 由 ProseMirror 原生处理）
  useEffect(() => {
    if (viewport.effectiveMode !== 'blocks') return;
    const handleCopy = (e: ClipboardEvent) => {
      const activeTarget = (e.target as HTMLElement | null) || (document.activeElement as HTMLElement | null);
      if (isIgnoredSelectAllTarget(activeTarget?.tagName, DOC_EDITOR_SELECT_ALL_POLICY)) {
        return;
      }
      if (compact && !rootContainerRef.current?.contains(document.activeElement)) {
        return;
      }
      // 优先从活跃的字符级精确 Range 中提取文本 (所见即所得，绝不复制多余字符)
      if (activeSelectionRangeRef.current && !activeSelectionRangeRef.current.collapsed) {
        const text = activeSelectionRangeRef.current.toString();
        if (text) {
          e.preventDefault();
          e.clipboardData?.setData('text/plain', text);
          return;
        }
      }

      if (crossSelectedBlockIds.size === 0) return;
      const selectedBlocks = blocks.filter((b) => crossSelectedBlockIds.has(b.id));
      if (selectedBlocks.length === 0) return;

      const fullText = serializeBlocksForClipboard(selectedBlocks, orderedListNumbers);

      e.preventDefault();
      e.clipboardData?.setData('text/plain', fullText);
    };

    window.addEventListener('copy', handleCopy);
    return () => window.removeEventListener('copy', handleCopy);
  }, [compact, blocks, crossSelectedBlockIds, orderedListNumbers, viewport.effectiveMode]);

  // 3.3 跨块批量删除与按键接管（仅块级模式生效；compact 嵌入态按焦点作用域隔离）
  useEffect(() => {
    if (viewport.effectiveMode !== 'blocks') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTarget = (e.target as HTMLElement | null) || (document.activeElement as HTMLElement | null);
      if (isIgnoredSelectAllTarget(activeTarget?.tagName, DOC_EDITOR_SELECT_ALL_POLICY)) {
        return;
      }
      if (compact && !rootContainerRef.current?.contains(document.activeElement)) {
        return;
      }
      if (crossSelectedBlockIds.size === 0) return;

      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        const firstSelected = blocks.find((b) => crossSelectedBlockIds.has(b.id));
        if (!firstSelected) return;

        pushUndo(blocks);
        const remainingBlocks = blocks.filter((b) => !crossSelectedBlockIds.has(b.id));
        const newBlock: DocBlock = {
          id: `blk_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          pageId: page.id,
          blockType: 'p',
          content: '',
          sortOrder: firstSelected.sortOrder,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };

        const insertIndex = blocks.findIndex((b) => b.id === firstSelected.id);
        const nextBlocks = [...remainingBlocks];
        nextBlocks.splice(Math.max(0, insertIndex), 0, newBlock);
        const sorted = nextBlocks.map((b, i) => ({ ...b, sortOrder: i }));

        void persistDocBlocks(page.id, sorted);
        setBlocks(sorted);
        setCrossSelectedBlockIds(new Set());
        setFocusedBlockId(newBlock.id);
      } else if (e.key === 'Escape') {
        clearWordSelection();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [compact, blocks, crossSelectedBlockIds, page.id, clearWordSelection, persistDocBlocks, pushUndo, viewport.effectiveMode]);

  // 4. ScrollSpy: 监听正文滚动，rAF 节流计算视口内当前正在阅读的章节标题
  const scrollSpyRafRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (scrollSpyRafRef.current !== null) {
        cancelAnimationFrame(scrollSpyRafRef.current);
        scrollSpyRafRef.current = null;
      }
    };
  }, []);

  const handleScrollContent = useCallback(() => {
    if (scrollSpyRafRef.current !== null) return;
    scrollSpyRafRef.current = requestAnimationFrame(() => {
      scrollSpyRafRef.current = null;
      if (!scrollContainerRef.current || outlineHeadings.length === 0) return;
      const containerTop = scrollContainerRef.current.getBoundingClientRect().top;

      let currentActiveId = outlineHeadings[0]?.id || null;
      for (const h of outlineHeadings) {
        const el = document.getElementById(`block-${h.id}`);
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.top - containerTop <= 120) {
            currentActiveId = h.id;
          } else {
            break;
          }
        }
      }
      setActiveHeadingId((prev) => (prev === currentActiveId ? prev : currentActiveId));
    });
  }, [outlineHeadings]);

  // 5. 点击大纲平滑滚动至对应锚点（若目标块尚在渐进渲染分片之外，同步立即展开并定位）
  const handleScrollToHeading = useCallback((blockId: string) => {
    setRenderLimit((prev) => resolveExpandedBlockRenderCount(prev, blocksRef.current, blockId));
    setFocusedBlockId(blockId);
    setActiveHeadingId(blockId);
    const el = document.getElementById(`block-${blockId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      requestAnimationFrame(() => {
        document.getElementById(`block-${blockId}`)?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      });
    }
  }, []);

  // 4. 更新块内容与属性 (稳定回调 + 支持防抖保存与结构变更入栈)
  const handleUpdateBlock = useCallback((
    blockId: string,
    content: string,
    blockType?: BlockType,
    properties?: Record<string, any>,
    isStructural?: boolean
  ) => {
    const targetPageId = pageIdRef.current;
    const now = Date.now();
    const prevBlock = blocksRef.current.find((b) => b.id === blockId);
    const prevContent = prevBlock?.content || '';

    // 快照分词切分准则：结构性变更、初始首字、停顿超800ms或标点符号切分
    const timeDiff = now - lastTypingTimeRef.current;
    const isPunctuation = /[\s，。！？,.!?:;]$/.test(content);
    const hasLengthChange = Math.abs(content.length - prevContent.length) >= 2;

    if (
      isStructural ||
      (prevContent === '' && content !== '') ||
      timeDiff > 800 ||
      (isPunctuation && hasLengthChange && timeDiff > 400)
    ) {
      pushUndo(blocksRef.current);
    }
    lastTypingTimeRef.current = now;

    const nextBlocks = blocksRef.current.map((b) => {
      if (b.id !== blockId) return b;
      return {
        ...b,
        content,
        blockType: blockType !== undefined ? blockType : b.blockType,
        properties: properties !== undefined ? properties : b.properties,
        updatedAt: Date.now(),
      };
    });
    setBlocks(nextBlocks);
    blocksRef.current = nextBlocks;

    // 500ms 防抖保存至底层 SQLite 并更新版本快照
    hasPendingChangesRef.current = true;
    pendingPersistRef.current = { pageId: targetPageId, blocks: nextBlocks };
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      hasPendingChangesRef.current = false;
      void persistDocBlocks(targetPageId, nextBlocks).then((saved) => {
        if (saved) saveDocSnapshot(targetPageId, nextBlocks);
      });
    }, 500);
  }, [pushUndo, persistDocBlocks]);

  // 5. 在指定块下方插入新块
  const handleInsertBelow = useCallback(async (currentBlockId: string, blockType: BlockType = 'p') => {
    const targetPageId = pageIdRef.current;
    pushUndo(blocksRef.current);
    const idx = blocksRef.current.findIndex((b) => b.id === currentBlockId);
    const newBlockId = 'b_' + Date.now();
    const newBlock: DocBlock = {
      id: newBlockId,
      pageId: targetPageId,
      blockType,
      content: '',
      sortOrder: (blocksRef.current[idx]?.sortOrder || 0) + 1,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    const nextBlocks = [...blocksRef.current];
    nextBlocks.splice(idx + 1, 0, newBlock);

    // 重新规整序号
    nextBlocks.forEach((b, i) => {
      b.sortOrder = i + 1;
    });

    setBlocks(nextBlocks);
    blocksRef.current = nextBlocks;
    setRenderLimit((prev) => resolveExpandedBlockRenderCount(prev, nextBlocks, newBlockId));
    setFocusedBlockId(newBlockId);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    await persistDocBlocks(targetPageId, nextBlocks);
  }, [pushUndo, persistDocBlocks]);

  // 5.1 在指定块下方批量插入一组新块（智能粘贴或多块导入）
  const handleInsertBlocks = useCallback(async (currentBlockId: string, newBlocks: DocBlock[]) => {
    if (newBlocks.length === 0) return;
    const targetPageId = pageIdRef.current;
    pushUndo(blocksRef.current);
    const idx = blocksRef.current.findIndex((b) => b.id === currentBlockId);
    const insertIdx = idx !== -1 ? idx + 1 : blocksRef.current.length;

    const nextBlocks = [...blocksRef.current];
    nextBlocks.splice(insertIdx, 0, ...newBlocks);

    // 重新规整序号
    nextBlocks.forEach((b, i) => {
      b.sortOrder = i + 1;
    });

    setBlocks(nextBlocks);
    blocksRef.current = nextBlocks;
    const lastInsertedId = newBlocks[newBlocks.length - 1]?.id;
    if (lastInsertedId) {
      setRenderLimit((prev) => resolveExpandedBlockRenderCount(prev, nextBlocks, lastInsertedId));
      setFocusedBlockId(lastInsertedId);
    }
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    await persistDocBlocks(targetPageId, nextBlocks);
  }, [pushUndo, persistDocBlocks]);

  // 6. 删除块
  const handleDeleteBlock = useCallback(async (blockId: string) => {
    const targetPageId = pageIdRef.current;
    pushUndo(blocksRef.current);
    if (blocksRef.current.length <= 1) {
      // 保持至少一个空块
      const resetBlock: DocBlock = {
        id: 'b_' + Date.now(),
        pageId: targetPageId,
        blockType: 'p',
        content: '',
        sortOrder: 1,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      setBlocks([resetBlock]);
      blocksRef.current = [resetBlock];
      setFocusedBlockId(resetBlock.id);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      await persistDocBlocks(targetPageId, [resetBlock]);
      return;
    }

    const idx = blocksRef.current.findIndex((b) => b.id === blockId);
    const prevBlock = blocksRef.current[idx - 1] || blocksRef.current[idx + 1];
    const nextBlocks = blocksRef.current.filter((b) => b.id !== blockId);

    setBlocks(nextBlocks);
    blocksRef.current = nextBlocks;
    if (prevBlock) {
      setFocusedBlockId(prevBlock.id);
    }
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    await persistDocBlocks(targetPageId, nextBlocks);
  }, [pushUndo, persistDocBlocks]);

  // 7. 焦点移动
  const handleFocusPrev = useCallback((currentBlockId: string) => {
    const idx = blocksRef.current.findIndex((b) => b.id === currentBlockId);
    if (idx > 0 && blocksRef.current[idx - 1]) {
      setFocusedBlockId(blocksRef.current[idx - 1].id);
    }
  }, []);

  const handleFocusNext = useCallback((currentBlockId: string) => {
    const idx = blocksRef.current.findIndex((b) => b.id === currentBlockId);
    if (idx >= 0 && idx < blocksRef.current.length - 1 && blocksRef.current[idx + 1]) {
      setFocusedBlockId(blocksRef.current[idx + 1].id);
    }
  }, []);

  // 8. 块原生拖拽重排处理 (HTML5 Drag & Drop)
  const handleDragStartBlock = useCallback((blockId: string) => {
    setDraggingBlockId(blockId);
  }, []);

  const handleDragEndBlock = useCallback(() => {
    setDraggingBlockId(null);
    setDropTarget(null);
  }, []);

  const handleDragOverBlock = useCallback((blockId: string, position: 'top' | 'bottom') => {
    setDropTarget({ blockId, position });
  }, []);

  const handleDropBlock = useCallback(
    (sourceBlockId: string, targetBlockId: string, position: 'top' | 'bottom') => {
      setDraggingBlockId(null);
      setDropTarget(null);

      if (sourceBlockId === targetBlockId) return;

      const current = [...blocksRef.current];
      const sourceIndex = current.findIndex((b) => b.id === sourceBlockId);
      if (sourceIndex === -1) return;

      const [movedBlock] = current.splice(sourceIndex, 1);
      const targetIndex = current.findIndex((b) => b.id === targetBlockId);
      if (targetIndex === -1) return;

      const insertIndex = position === 'top' ? targetIndex : targetIndex + 1;
      current.splice(insertIndex, 0, movedBlock);

      // 连续重排并重新赋予递增 sortOrder
      const reordered = current.map((b, idx) => ({
        ...b,
        sortOrder: idx + 1,
        updatedAt: Date.now(),
      }));

      pushUndo(blocksRef.current);
      setBlocks(reordered);
      blocksRef.current = reordered;
      void persistDocBlocks(page.id, reordered);
    },
    [page.id, pushUndo, persistDocBlocks]
  );

  // 9. 键盘流快速上下交换块 (Alt + Up / Down)
  const handleSwapBlock = useCallback(
    (blockId: string, direction: 'up' | 'down') => {
      const current = [...blocksRef.current];
      const idx = current.findIndex((b) => b.id === blockId);
      if (idx === -1) return;
      if (direction === 'up' && idx === 0) return;
      if (direction === 'down' && idx === current.length - 1) return;

      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      const temp = current[idx];
      current[idx] = current[targetIdx];
      current[targetIdx] = temp;

      const reordered = current.map((b, i) => ({
        ...b,
        sortOrder: i + 1,
        updatedAt: Date.now(),
      }));

      pushUndo(blocksRef.current);
      setBlocks(reordered);
      blocksRef.current = reordered;
      setFocusedBlockId(blockId);
      void persistDocBlocks(page.id, reordered);
    },
    [page.id, pushUndo, persistDocBlocks]
  );

  // 全文匹配项计算 (实时检索当前页面的所有文本块)
  const findMatches = useMemo(() => {
    if (!findQuery.trim()) return [];
    const list: Array<{ blockId: string; blockIndex: number }> = [];
    const flags = caseSensitive ? 'g' : 'gi';
    const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, flags);

    blocks.forEach((b, bIdx) => {
      const text = b.content.replace(/<[^>]+>/g, '');
      if (regex.test(text)) {
        list.push({ blockId: b.id, blockIndex: bIdx });
      }
    });
    return list;
  }, [blocks, findQuery, caseSensitive]);

  // 滚动聚焦当前匹配项（跨分片自动展全）
  const scrollToMatch = useCallback(
    (index: number) => {
      const match = findMatches[index];
      if (match) {
        setRenderLimit((prev) =>
          resolveExpandedBlockRenderCount(prev, blocksRef.current, match.blockId)
        );
        const el = document.getElementById(`block-${match.blockId}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else {
          requestAnimationFrame(() => {
            document.getElementById(`block-${match.blockId}`)?.scrollIntoView({
              behavior: 'smooth',
              block: 'center',
            });
          });
        }
      }
    },
    [findMatches]
  );

  const handleFindNext = useCallback(() => {
    if (findMatches.length === 0) return;
    const nextIdx = (currentMatchIndex + 1) % findMatches.length;
    setCurrentMatchIndex(nextIdx);
    scrollToMatch(nextIdx);
  }, [findMatches.length, currentMatchIndex, scrollToMatch]);

  const handleFindPrev = useCallback(() => {
    if (findMatches.length === 0) return;
    const prevIdx = (currentMatchIndex - 1 + findMatches.length) % findMatches.length;
    setCurrentMatchIndex(prevIdx);
    scrollToMatch(prevIdx);
  }, [findMatches.length, currentMatchIndex, scrollToMatch]);

  // 单次替换当前匹配项
  const handleReplaceCurrent = useCallback(() => {
    const match = findMatches[currentMatchIndex];
    if (!match) return;
    const targetBlock = blocks.find((b) => b.id === match.blockId);
    if (!targetBlock) return;

    const flags = caseSensitive ? '' : 'i';
    const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, flags);
    const updated = targetBlock.content.replace(regex, replaceQuery);
    handleUpdateBlock(targetBlock.id, updated, targetBlock.blockType, targetBlock.properties, true);
  }, [findMatches, currentMatchIndex, blocks, caseSensitive, findQuery, replaceQuery, handleUpdateBlock]);

  // 全部替换
  const handleReplaceAll = useCallback(() => {
    if (!findQuery.trim()) return;
    pushUndo(blocksRef.current);
    const flags = caseSensitive ? 'g' : 'gi';
    const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, flags);

    let hasChanged = false;
    const nextBlocks = blocks.map((b) => {
      if (regex.test(b.content)) {
        hasChanged = true;
        return {
          ...b,
          content: b.content.replace(regex, replaceQuery),
          updatedAt: Date.now(),
        };
      }
      return b;
    });

    if (hasChanged) {
      setBlocks(nextBlocks);
      blocksRef.current = nextBlocks;
      void persistDocBlocks(page.id, nextBlocks);
    }
  }, [findQuery, caseSensitive, replaceQuery, blocks, pushUndo, page.id, persistDocBlocks]);

  return (
    <div
      ref={rootContainerRef}
      tabIndex={-1}
      data-testid="doc-block-editor"
      className="relative flex-1 flex flex-col h-full bg-canvas-default text-fg-primary overflow-hidden select-text outline-none"
    >
      {/* 顶部状态与动作栏 (49px 高度对齐基准线；compact 分屏态精简尾部块数与大纲文字以保证 380px 零溢出) */}
      <div
        className={`h-header border-b border-border-subtle ${
          compact ? 'px-3' : 'px-5'
        } flex items-center justify-between gap-2 bg-canvas-default shrink-0 min-w-0 overflow-hidden`}
      >
        <div className="flex items-center gap-1.5 text-xs text-fg-muted min-w-0 flex-1 overflow-hidden">
          <FileText size={14} className="text-fg-secondary shrink-0" />
          <span className="truncate font-medium text-fg-primary">{page.title || '无标题文档'}</span>
          {!compact && (
            <>
              <span className="text-fg-subtle shrink-0">·</span>
              <span className="text-ui-xs text-fg-muted tabular-nums shrink-0">
                {blocks.length} 个块
              </span>
            </>
          )}
        </div>

        {/* 右侧动作栏 */}
        <div className="flex items-center gap-1.5 shrink-0">
          {headerActions}
          <div className="flex items-center bg-canvas-elevated border border-border-default rounded-control p-0.5 select-none">
            <button
              onClick={() => handleUndo()}
              className="p-1 hover:bg-white/10 text-slate-400 hover:text-slate-200 rounded transition-colors"
              title="撤销 (Ctrl+Z)"
            >
              <Undo2 size={13} />
            </button>
            <button
              onClick={() => handleRedo()}
              className="p-1 hover:bg-white/10 text-slate-400 hover:text-slate-200 rounded transition-colors"
              title="重做 (Ctrl+Y / Ctrl+Shift+Z)"
            >
              <Redo2 size={13} />
            </button>
            {/* 技术模板库浮层按钮（与编辑区右键菜单共享同一模板入口，不侵占正文） */}
            <button
              ref={templateTriggerBtnRef}
              type="button"
              disabled={Boolean(previewSnapshot)}
              onClick={(e) => {
                if (previewSnapshot) return;
                if (editorContextMenu) {
                  setEditorContextMenu(null);
                  return;
                }
                const rect = e.currentTarget.getBoundingClientRect();
                setEditorContextMenu({
                  x: Math.round(rect.left),
                  y: Math.round(rect.bottom + 6),
                  selectionText: '',
                });
              }}
              className={`p-1 rounded transition-colors ${
                previewSnapshot
                  ? 'text-slate-600 cursor-not-allowed opacity-50'
                  : editorContextMenu
                    ? 'hover:bg-white/10 text-sky-400 bg-sky-500/10'
                    : 'hover:bg-white/10 text-slate-400 hover:text-sky-300'
              }`}
              title={previewSnapshot ? '只读预览快照时不可载入模板' : '载入文档模板（亦可在正文区右键唤起）'}
            >
              <Sparkles size={13} />
            </button>

            {/* 版本历史与快照抽屉按钮 */}
            <button
              onClick={() => setShowHistoryDrawer(!showHistoryDrawer)}
              className={`p-1 hover:bg-white/10 rounded transition-colors ${
                showHistoryDrawer ? 'text-sky-400 bg-sky-500/10' : 'text-slate-400 hover:text-sky-300'
              }`}
              title="版本历史与快照"
            >
              <History size={13} />
            </button>

            {/* 行内批注与评论流抽屉按钮 */}
            <button
              onClick={() => setShowCommentDrawer(!showCommentDrawer)}
              className={`relative p-1 hover:bg-white/10 rounded transition-colors ${
                showCommentDrawer ? 'text-sky-400 bg-sky-500/10' : 'text-slate-400 hover:text-sky-300'
              }`}
              title="行内批注与讨论"
            >
              <MessageSquare size={13} />
              {unresolvedCommentCount > 0 && (
                <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-sky-500 text-ui-3xs text-white font-bold flex items-center justify-center shadow-md animate-pulse">
                  {unresolvedCommentCount}
                </span>
              )}
            </button>

            {/* 全局折叠块展开/收起胶囊 */}
            {toggleCount > 0 && (
              <div className="flex items-center gap-0.5 p-0.5 bg-white/[0.04] border border-white/5 rounded-md text-ui-2xs text-slate-400">
                <button
                  type="button"
                  onClick={() => handleToggleFoldAll(true)}
                  className="px-1.5 py-0.5 rounded hover:bg-white/10 hover:text-white transition-colors"
                  title="展开全文所有折叠块"
                >
                  展开
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleFoldAll(false)}
                  className="px-1.5 py-0.5 rounded hover:bg-white/10 hover:text-white transition-colors"
                  title="收起全文所有折叠块"
                >
                  收起
                </button>
              </div>
            )}

            {/* 查找与替换 */}
            <button
              onClick={() => setIsFindOpen(true)}
              className="p-1 hover:bg-white/10 text-slate-400 hover:text-sky-300 rounded transition-colors"
              title="查找与替换 (Ctrl+F)"
            >
              <Search size={13} />
            </button>

            <DocHeaderViewportControls
              compact={compact}
              widthMode={viewport.widthMode}
              onToggleWidth={viewport.toggleWidth}
              effectiveMode={viewport.effectiveMode}
              forcedModeReason={viewport.forcedModeReason}
              unsupportedCustomTypes={viewport.unsupportedCustomTypes}
              onToggleEditorMode={viewport.toggleEditorMode}
              formatToolbarOpen={showFormatToolbar}
              onToggleFormatToolbar={toggleFormatToolbar}
            />

            {/* 导出菜单组 (Markdown / HTML / 打印与PDF) */}
            <div className="relative">
              <button
                onClick={() => setShowExportMenu(!showExportMenu)}
                className="p-1 hover:bg-white/10 text-slate-400 hover:text-slate-200 rounded transition-colors flex items-center gap-0.5"
                title="导出与打印"
              >
                <Download size={13} />
                <ChevronDown size={10} className="text-slate-500" />
              </button>

              {showExportMenu && (
                <div
                  role="menu"
                  className="absolute right-0 top-full mt-1.5 w-48 vk-surface-popover rounded-panel p-1 z-50 select-none text-xs text-fg-primary"
                  onClick={() => setShowExportMenu(false)}
                >
                  <button
                    onClick={handleExportMarkdown}
                    className="w-full text-left px-2.5 py-1.5 hover:bg-white/10 rounded-lg flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <Download size={13} className="text-sky-400" />
                    <span>导出为 Markdown (.md)</span>
                  </button>
                  <button
                    onClick={handleExportHtml}
                    className="w-full text-left px-2.5 py-1.5 hover:bg-white/10 rounded-lg flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <FileText size={13} className="text-amber-400" />
                    <span>导出为独立网页 (.html)</span>
                  </button>
                  <div className="h-px bg-white/5 my-1" />
                  <button
                    onClick={handlePrintPdf}
                    className="w-full text-left px-2.5 py-1.5 hover:bg-white/10 rounded-lg flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <Printer size={13} className="text-emerald-400" />
                    <span>打印 / 另存为 PDF</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <button
            onClick={() => setShowOutline(!showOutline)}
            className={`flex items-center justify-center gap-1.5 h-7 ${
              compact ? 'w-7 px-0' : 'px-2.5'
            } text-xs rounded-control transition-colors select-none border shrink-0 ${
              showOutline
                ? 'bg-mist-active text-fg-primary border-border-emphasis font-medium'
                : 'vk-btn'
            }`}
            title={showOutline ? '收起目录大纲' : '展开目录大纲'}
          >
            {showOutline ? (
              <PanelRightClose size={13} className="text-brand-primary" />
            ) : (
              <PanelRightOpen size={13} className="text-fg-secondary" />
            )}
            {!compact && (
              <>
                <span>大纲</span>
                {outlineHeadings.length > 0 && (
                  <span className="text-ui-105 tabular-nums text-fg-muted">
                    ({outlineHeadings.length})
                  </span>
                )}
              </>
            )}
          </button>
        </div>
      </div>

      {/* 可开关排版格式化工具栏 */}
      {showFormatToolbar && (
        <DocFormatToolbar
          readOnly={Boolean(previewSnapshot)}
          effectiveMode={viewport.effectiveMode}
          onExecCommand={(cmd: DocEditorCommandId) => {
            if (viewport.effectiveMode === 'markdown') {
              milkdownRef.current?.execCommand(cmd);
              return;
            }
            if (cmd === 'selectAll') {
              setCrossSelectedBlockIds(new Set(blocks.map((b) => b.id)));
              return;
            }
            const targetId = focusedBlockId || blocks[blocks.length - 1]?.id || '';
            const blockTypeMap: Partial<Record<DocEditorCommandId, BlockType>> = {
              h1: 'h1',
              h2: 'h2',
              h3: 'h3',
              bullet: 'bullet',
              numbered: 'numbered',
              todo: 'todo',
              quote: 'quote',
              codeBlock: 'code',
              table: 'table',
              divider: 'divider',
            };
            const mapped = blockTypeMap[cmd];
            if (mapped && targetId) {
              handleInsertBelow(targetId, mapped);
            }
          }}
          onAskAi={
            onRequestAiAction
              ? () => {
                  const targetBlockId =
                    focusedBlockId || blocks[blocks.length - 1]?.id || '';
                  onRequestAiAction({ blockId: targetBlockId, mode: 'prompt' });
                }
              : undefined
          }
        />
      )}

      {/* 主工作区：左侧正文编辑区（标题靠左） + 右侧目录大纲栏（相对向右缩进伴随索引） */}
      <div className="flex-1 flex overflow-hidden min-h-0 relative">
        {/* 全局查找与替换微工具条 */}
        <FindReplaceBar
          isOpen={isFindOpen}
          onClose={() => setIsFindOpen(false)}
          findQuery={findQuery}
          setFindQuery={setFindQuery}
          replaceQuery={replaceQuery}
          setReplaceQuery={setReplaceQuery}
          caseSensitive={caseSensitive}
          setCaseSensitive={setCaseSensitive}
          currentMatch={currentMatchIndex}
          totalMatches={findMatches.length}
          onFindNext={handleFindNext}
          onFindPrev={handleFindPrev}
          onReplaceCurrent={handleReplaceCurrent}
          onReplaceAll={handleReplaceAll}
        />
        {/* 页面内容正文区域 (包含顶部沉浸式大封面条带及正文流；右键唤起模板与文档快捷菜单，Shift+右键透传原生菜单) */}
        <div
          ref={scrollContainerRef}
          data-testid="doc-block-editor-canvas"
          onScroll={() => {
            if (editorContextMenu) setEditorContextMenu(null);
            handleScrollContent();
          }}
          onContextMenu={(e) => {
            if (e.shiftKey) return;
            const target = e.target as HTMLElement | null;
            if (target?.closest('button, a, input, textarea')) return;
            e.preventDefault();
            e.stopPropagation();
            const customSel =
              activeSelectionRangeRef.current && !activeSelectionRangeRef.current.collapsed
                ? activeSelectionRangeRef.current.toString()
                : '';
            const selText = (customSel || window.getSelection()?.toString() || '').trim();
            const blockHost = target?.closest('[id^="block-"]');
            const contextBlockId = blockHost ? blockHost.id.replace(/^block-/, '') : undefined;
            setEditorContextMenu({
              x: e.clientX,
              y: e.clientY,
              selectionText: selText,
              ...(contextBlockId ? { blockId: contextBlockId } : {}),
            });
          }}
          className="flex-1 overflow-y-auto min-w-0 doc-typography custom-scrollbar"
        >
          {/* 若 page.cover 存在：在页面正文滚动区最顶端渲染 h-40 的大封面条带 */}
          {page.cover && (
            <div className="relative w-full h-40 group select-none overflow-hidden shrink-0">
              {page.cover.startsWith('linear-gradient') ? (
                <div
                  className="w-full h-full transition-all duration-300"
                  style={{ background: page.cover }}
                />
              ) : (
                <img
                  src={page.cover}
                  alt="页面封面"
                  className="w-full h-full object-cover transition-all duration-300"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
              )}
              {/* 悬停在封面右上角显示轻量半透明胶囊操作组：「更换封面」与「移除封面」 */}
              <div className="absolute top-3 right-4 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1.5 bg-black/60 backdrop-blur-md border border-white/10 rounded-lg p-1 text-xs text-slate-200 shadow-lg">
                <button
                  onClick={() => setShowCoverPicker(true)}
                  className="px-2 py-1 hover:bg-white/10 hover:text-white rounded flex items-center gap-1.5 transition-colors"
                  title="更换封面"
                >
                  <ImageIcon size={13} className="text-sky-400" />
                  <span>更换封面</span>
                </button>
                <button
                  onClick={() => onUpdatePageCover?.('')}
                  className="px-2 py-1 hover:bg-white/10 hover:text-red-300 rounded flex items-center gap-1.5 transition-colors"
                  title="移除封面"
                >
                  <Trash2 size={13} className="text-red-400" />
                  <span>移除封面</span>
                </button>
              </div>
            </div>
          )}

          <div
            data-testid="doc-editor-zoom-surface"
            data-width-mode={viewport.widthMode}
            data-editor-mode={viewport.effectiveMode}
            style={{ '--doc-zoom': viewport.zoom } as React.CSSProperties}
            className={`doc-editor-zoom-surface px-6 lg:px-10 ${page.cover ? 'pb-48 pt-0' : 'pt-8 pb-48'}`}
          >
            <div
              data-testid="doc-editor-content-column"
              className={`space-y-4 transition-[max-width] duration-150 ${
                viewport.widthMode === 'full' ? 'w-full' : 'max-w-4xl mx-auto'
              }`}
            >
              {/* 文档图标与大标题 (若有 cover，Emoji 使用 -mt-7 ml-8 浮空重叠在封面上) */}
              <div className="space-y-2 mb-6 group/header">
                <div className="flex items-center gap-2">
                  <div className={`relative inline-block ${page.cover ? '-mt-7 ml-8' : ''} z-10`}>
                    <button
                      onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                      className={`text-2xl p-1.5 rounded-xl transition-all cursor-pointer select-none ${
                        page.cover
                          ? 'bg-canvas-code/90 backdrop-blur border border-white/10 shadow-lg hover:bg-white/10'
                          : 'hover:bg-white/5'
                      }`}
                      title="更换图标"
                    >
                      {page.icon || '📝'}
                    </button>

                    {showEmojiPicker && (
                      <div className="absolute left-0 top-full mt-1 vk-surface-popover rounded-surface p-2 z-50 flex gap-1.5">
                        {EMOJI_OPTIONS.map((emo) => (
                          <button
                            key={emo}
                            onClick={() => {
                              onUpdatePageIcon?.(emo);
                              setShowEmojiPicker(false);
                            }}
                            className="text-xl p-1.5 hover:bg-white/10 rounded-lg transition-transform hover:scale-110"
                          >
                            {emo}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* 若 page.cover 不存在：标题区域上方或悬停时，在更换图标按钮旁边提供极其隐蔽优雅的「🖼️ 添加封面」按钮 */}
                  {!page.cover && (
                    <button
                      onClick={() => {
                        onUpdatePageCover?.(PRESET_COVERS[0].value);
                        setShowCoverPicker(true);
                      }}
                      className="opacity-0 group-hover/header:opacity-100 transition-opacity text-xs text-slate-400 hover:text-slate-200 hover:bg-white/5 px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 select-none"
                      title="添加页面封面"
                    >
                      <span>🖼️</span>
                      <span>添加封面</span>
                    </button>
                  )}
                </div>

                <input
                  ref={titleInputRef}
                  type="text"
                  value={page.title}
                  onChange={(e) => onUpdatePageTitle(e.target.value)}
                  placeholder="无标题文档"
                  className="doc-title-input w-full font-bold text-white bg-transparent border-none outline-none placeholder-slate-600 tracking-tight"
                />
                {/* 标题与正文黄金过渡层 */}
                <div className="mt-4 mb-2 border-b border-white/[0.04]" />
              </div>

              {/* 历史快照预览提醒横幅 */}
              {previewSnapshot && (
                <div className="mb-4 p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-between text-xs text-amber-200 backdrop-blur-md animate-in fade-in select-none">
                  <div className="flex items-center gap-2">
                    <Clock size={15} className="text-amber-400 shrink-0" />
                    <span>
                      正在只读预览历史快照：
                      <span className="font-mono text-amber-300 ml-1">
                        {new Date(previewSnapshot.timestamp).toLocaleString()}
                      </span>
                    </span>
                    <span className="text-amber-400/70 font-mono text-ui-xs">
                      ({previewSnapshot.blockCount} 块 · {previewSnapshot.wordCount} 字)
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleRestoreSnapshot(previewSnapshot.blocks)}
                      className="px-2.5 py-1 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 rounded-lg font-medium transition-colors cursor-pointer"
                    >
                      恢复到此版本
                    </button>
                    <button
                      onClick={() => setPreviewSnapshot(null)}
                      className="px-2.5 py-1 bg-white/10 hover:bg-white/15 text-slate-200 rounded-lg transition-colors cursor-pointer"
                    >
                      退出预览
                    </button>
                  </div>
                </div>
              )}

            {/* 块流渲染 (解冻垂直排版外边距，彻底移除破坏性的 space-y-*) */}
            <div
              className="min-h-editor-lg"
              onMouseDown={(e) => {
                if (viewport.effectiveMode !== 'blocks') return;
                if (e.button !== 0) return;
                const target = e.target as HTMLElement;
                if (target.closest('button') || target.closest('input') || target.closest('[draggable="true"]')) {
                  return;
                }
                const blockEl = target.closest('[id^="block-"]') as HTMLElement | null;
                if (blockEl) {
                  isMouseDownRef.current = true;
                  const bId = blockEl.id.replace('block-', '');
                  dragAnchorBlockIdRef.current = bId;

                  // 捕获精确字符节点与偏移量 (caretRangeFromPoint)
                  let caretNode: Node | null = null;
                  let caretOffset = 0;
                  if (document.caretRangeFromPoint) {
                    const r = document.caretRangeFromPoint(e.clientX, e.clientY);
                    if (r) {
                      caretNode = r.startContainer;
                      caretOffset = r.startOffset;
                    }
                  } else if ((document as any).caretPositionFromPoint) {
                    const pos = (document as any).caretPositionFromPoint(e.clientX, e.clientY);
                    if (pos) {
                      caretNode = pos.offsetNode;
                      caretOffset = pos.offset;
                    }
                  }

                  if (caretNode) {
                    anchorCaretRef.current = { node: caretNode, offset: caretOffset, blockId: bId };
                  } else {
                    anchorCaretRef.current = null;
                  }
                  isDraggingSelectionRef.current = true;

                  // 清除旧的跨段高亮
                  if (typeof CSS !== 'undefined' && (CSS as any).highlights) {
                    (CSS as any).highlights.delete('word-selection');
                  }
                  activeSelectionRangeRef.current = null;
                } else {
                  clearWordSelection();
                }
              }}
            >
            {loading && showColdSkeleton ? (
                <div className="space-y-3 py-2" aria-busy="true" aria-label="文档加载中">
                  <div className="h-5 w-1/3 rounded-md bg-canvas-elevated/70" />
                  <div className="h-4 w-5/6 rounded-md bg-canvas-elevated/50" />
                  <div className="h-4 w-2/3 rounded-md bg-canvas-elevated/40" />
                </div>
              ) : viewport.effectiveMode === 'markdown' ? (
                <MilkdownDocSurface
                  ref={milkdownRef}
                  pageId={page.id}
                  blocks={activeBlocksForRender}
                  readOnly={Boolean(previewSnapshot)}
                  compact={compact}
                  onChangeBlocks={handleMilkdownBlocksChange}
                  onFlushPageBlocks={(targetPageId, nextBlocks) => {
                    void persistDocBlocks(targetPageId, nextBlocks);
                  }}
                  onNavigatePage={onNavigatePage}
                  onAddComment={handleAddComment}
                  onRequestAiAction={onRequestAiAction}
                  onSelectionCapture={handleAiSelectionCapture}
                />
              ) : (
                (previewSnapshot
                  ? previewSnapshot.blocks
                  : blocks.slice(0, renderLimit)
                ).map((block) => {
                  const seqNumber =
                    block.blockType === 'numbered'
                      ? (orderedListNumbers.get(block.id) ?? 1)
                      : undefined;

                  return (
                    <BlockItem
                      key={block.id}
                      block={block}
                      seqNumber={seqNumber}
                      autoFocus={focusedBlockId === block.id}
                      onUpdate={handleUpdateBlock}
                      onDelete={handleDeleteBlock}
                      onInsertBelow={handleInsertBelow}
                      onInsertBlocks={handleInsertBlocks}
                      onFocusPrev={handleFocusPrev}
                      onFocusNext={handleFocusNext}
                      pages={pages}
                      onNavigatePage={onNavigatePage}
                      isDragging={draggingBlockId === block.id}
                      dropIndicator={dropTarget?.blockId === block.id ? dropTarget.position : null}
                      onDragStartBlock={handleDragStartBlock}
                      onDragEndBlock={handleDragEndBlock}
                      onDragOverBlock={handleDragOverBlock}
                      onDropBlock={handleDropBlock}
                      onSwapBlock={handleSwapBlock}
                      allBlocks={block.blockType === 'toc' ? blocks : EMPTY_DOC_BLOCKS}
                      onScrollToHeading={handleScrollToHeading}
                      onAddComment={handleAddComment}
                      onSelectTemplate={previewSnapshot ? undefined : handleSelectTemplate}
                      isCrossSelected={crossSelectedBlockIds.has(block.id)}
                      onRequestAiAction={onRequestAiAction}
                      onSelectionCapture={handleAiSelectionCapture}
                    />
                  );
                })
              )}
            </div>

            {/* 双向反向链接底栏与底部新增区（冷读期间隐藏防跳变） */}
            {!loading && (
              <>
                <BacklinksPanel
                  pageId={page.id}
                  allPages={pages}
                  onNavigatePage={onNavigatePage}
                />

                {/* 底部打字机留白与点击空白插入块 */}
                <button
                  type="button"
                  onClick={() => handleInsertBelow(blocks[blocks.length - 1]?.id || '', 'p')}
                  className="w-full py-10 mt-6 cursor-text flex items-center justify-center text-xs font-mono text-fg-muted hover:text-fg-secondary transition-colors border border-dashed border-transparent hover:border-border-default rounded-xl select-none"
                >
                  + 点击此处添加新段落，或按 '/' 唤出快捷菜单...
                </button>
              </>
            )}
          </div>
        </div>
      </div>



        {/* 右侧目录大纲与局部图谱栏 */}
        {showOutline && (
          <div className="w-52 border-l border-border-default bg-canvas-sidebar p-3 flex flex-col shrink-0 select-none">
            <div className="flex items-center justify-between pb-2.5 mb-2 border-b border-border-subtle">
              <div className="flex items-center gap-0.5 bg-canvas-inset p-0.5 rounded-track border border-border-subtle w-full">
                <button
                  type="button"
                  onClick={() => setRightPanelTab('toc')}
                  className={`flex-1 flex items-center justify-center gap-1 px-2 py-1 rounded-item text-ui-xs transition-colors ${
                    rightPanelTab === 'toc'
                      ? 'bg-canvas-card text-fg-primary font-medium border border-border-default shadow-vk-1'
                      : 'text-fg-muted hover:text-fg-primary border border-transparent'
                  }`}
                >
                  <ListTree size={12} />
                  <span>大纲</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRightPanelTab('graph')}
                  className={`flex-1 flex items-center justify-center gap-1 px-2 py-1 rounded-item text-ui-xs transition-colors ${
                    rightPanelTab === 'graph'
                      ? 'bg-canvas-card text-fg-primary font-medium border border-border-default shadow-vk-1'
                      : 'text-fg-muted hover:text-fg-primary border border-transparent'
                  }`}
                >
                  <Share2 size={12} />
                  <span>图谱</span>
                </button>
              </div>
            </div>

            {rightPanelTab === 'toc' ? (
              <>
                {/* 智能层级过滤胶囊组与全局折叠微操作 */}
                {/* 大纲结构头部与全局折叠快捷微操作 */}
                {outlineHeadingsWithMeta.some((h) => h.hasChildren) && (
                  <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-white/5 text-ui-xs text-slate-400">
                    <span className="font-mono text-ui-2xs text-slate-500 uppercase tracking-wider">目录结构</span>
                    <button
                      type="button"
                      onClick={toggleAllHeadingsFold}
                      className="px-2 py-0.5 text-ui-2xs text-slate-400 hover:text-sky-300 hover:bg-white/5 rounded border border-white/5 transition-colors flex items-center gap-1"
                      title={hasAnyCollapsed ? "一键全部展开" : "一键全部折叠"}
                    >
                      {hasAnyCollapsed ? <ChevronsDown size={11} /> : <ChevronsUp size={11} />}
                      <span>{hasAnyCollapsed ? "全部展开" : "全部折叠"}</span>
                    </button>
                  </div>
                )}

                {filteredHeadings.length === 0 ? (
                  <div className="text-ui-xs text-slate-600 py-6 text-center italic">
                    当前文档暂无标题 (H1/H2/H3)
                  </div>
                ) : (
                  <div className="flex-1 overflow-y-auto space-y-0.5 pr-1 custom-scrollbar">
                    {filteredHeadings.map((heading) => {
                      const isActive = activeHeadingId === heading.id;
                      const isCollapsed = collapsedHeadingIds.has(heading.id);
                      return (
                        <div
                          key={heading.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => handleScrollToHeading(heading.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleScrollToHeading(heading.id);
                            }
                          }}
                          className={`w-full group/item text-left rounded-md transition-all flex items-center text-xs py-1 px-1.5 relative cursor-pointer select-none ${
                            isActive
                              ? 'bg-sky-500/10 text-sky-300 font-medium'
                              : heading.type === 'h1'
                              ? 'font-medium text-slate-200 hover:text-white hover:bg-white/5'
                              : heading.type === 'h2'
                              ? 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
                              : 'text-slate-500 hover:text-slate-300 hover:bg-white/5 text-ui-xs'
                          } ${
                            heading.depth === 1 ? 'pl-1.5' : heading.depth === 2 ? 'pl-3.5' : heading.depth === 3 ? 'pl-5.5' : 'pl-7'
                          }`}
                          title={heading.text}
                        >
                          {isActive && (
                            <span className="absolute left-0 top-1 bottom-1 w-0.5 bg-brand-primary rounded-full" />
                          )}

                          {/* 父子折叠微指示箭头 */}
                          {heading.hasChildren ? (
                            <button
                              type="button"
                              onClick={(e) => toggleHeadingFold(heading.id, e)}
                              className="p-0.5 -ml-0.5 mr-1 hover:bg-white/10 rounded text-slate-400 hover:text-sky-300 transition-colors shrink-0"
                              title={isCollapsed ? "展开下属子标题" : "折叠下属子标题"}
                            >
                              {isCollapsed ? (
                                <ChevronRight size={11} className="text-slate-400" />
                              ) : (
                                <ChevronDown size={11} className="text-sky-400/80" />
                              )}
                            </button>
                          ) : (
                            <span className="w-3 mr-1 shrink-0" />
                          )}

                          <span className="truncate flex-1">{heading.text}</span>

                          {/* 折叠时展示包含子标题数量小 Badge */}
                          {isCollapsed && heading.childCount > 0 && (
                            <span className="text-ui-3xs font-mono px-1 py-0.2 bg-white/5 text-slate-400 rounded shrink-0 ml-1">
                              +{heading.childCount}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              <DocLocalGraph
                currentPage={page}
                allPages={pages || []}
                currentBlocks={blocks}
                onNavigatePage={onNavigatePage}
              />
            )}
          </div>
        )}

        {/* 右侧历史版本与快照时间轴抽屉 */}
        {showHistoryDrawer && (
          <DocHistoryDrawer
            pageId={page.id}
            currentBlocks={blocks}
            onRestoreSnapshot={handleRestoreSnapshot}
            onPreviewSnapshot={(snap) => setPreviewSnapshot(snap)}
            onClose={() => {
              setShowHistoryDrawer(false);
              setPreviewSnapshot(null);
            }}
          />
        )}

        {/* 右侧行内批注与讨论抽屉 */}
        <DocCommentDrawer
          pageId={page.id}
          isOpen={showCommentDrawer}
          onClose={() => setShowCommentDrawer(false)}
        />

        {/* 底部右下角浮层：自由缩放胶囊 + 实时字数阅读时长统计胶囊 */}
        <div className="absolute bottom-4 right-6 z-20 flex items-center gap-2">
          <DocZoomPill
            zoomLabel={viewport.zoomLabel}
            zoom={viewport.zoom}
            canZoomIn={viewport.canZoomIn}
            canZoomOut={viewport.canZoomOut}
            onZoomIn={viewport.zoomIn}
            onZoomOut={viewport.zoomOut}
            onResetZoom={viewport.resetZoom}
          />
          <DocStatsBadge blocks={blocks} inline />
        </div>
      </div>

      {/* 封面选择器弹窗 (CoverPicker) */}
      <Dialog open={showCoverPicker} onOpenChange={setShowCoverPicker}>
        <DialogContent
          ariaTitle="选择封面壁纸"
          hideCloseButton
          className="vk-surface-modal rounded-modal p-5 w-full max-w-md space-y-4 select-none text-fg-primary"
        >
          <div className="flex items-center justify-between pb-2 border-b border-border-subtle">
            <div className="flex items-center gap-2 text-sm font-medium text-fg-primary">
              <Palette size={16} className="text-brand-primary" />
              <span>选择封面壁纸</span>
            </div>
            <button
              type="button"
              aria-label="关闭弹窗"
              onClick={() => setShowCoverPicker(false)}
              className="p-1 hover:bg-mist-hover text-fg-muted hover:text-fg-primary rounded-panel transition-colors cursor-pointer"
              title="关闭"
            >
              <X size={15} />
            </button>
          </div>

          {/* 8 款预设渐变壁纸 */}
          <div>
            <div className="text-xs text-fg-muted mb-2 font-medium">渐变壁纸</div>
            <div className="grid grid-cols-4 gap-2.5">
              {PRESET_COVERS.map((preset) => {
                const isSelected = page.cover === preset.value;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      onUpdatePageCover?.(preset.value);
                    }}
                    className={`group relative h-14 rounded-xl overflow-hidden border transition-all duration-200 flex items-end p-1.5 text-left cursor-pointer ${
                      isSelected
                        ? 'border-brand-primary ring-2 ring-brand-primary/30 scale-105'
                        : 'border-border-default hover:border-border-emphasis hover:scale-[1.03]'
                    }`}
                    style={{ background: preset.value }}
                    title={preset.name}
                  >
                    <span className="text-ui-xs font-medium text-white/90 drop-shadow-md truncate">
                      {preset.name}
                    </span>
                    {isSelected && (
                      <span className="absolute top-1 right-1 bg-brand-primary text-fg-on-brand rounded-full p-0.5 shadow">
                        <Check size={10} strokeWidth={3} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 自定义图片 URL */}
          <div className="pt-2 border-t border-border-subtle">
            <div className="text-xs text-fg-muted mb-2 font-medium">自定义图片 URL</div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (customCoverUrl.trim()) {
                  onUpdatePageCover?.(customCoverUrl.trim());
                  setShowCoverPicker(false);
                }
              }}
              className="flex items-center gap-2"
            >
              <input
                type="url"
                value={customCoverUrl}
                onChange={(e) => setCustomCoverUrl(e.target.value)}
                placeholder="输入图片网络链接 (https://...)"
                className="flex-1 vk-input rounded-xl px-3 py-2 text-xs text-fg-primary outline-none transition-colors"
              />
              <button
                type="submit"
                disabled={!customCoverUrl.trim()}
                className="px-3.5 py-2 vk-btn-primary text-xs font-medium rounded-xl transition-colors shrink-0 cursor-pointer"
              >
                应用
              </button>
            </form>
          </div>
        </DialogContent>
      </Dialog>
      {/* 编辑区右键上下文菜单（模板载入 + AI 快捷动作 + 快捷文档操作） */}
      <DocEditorContextMenu
        position={editorContextMenu ? { x: editorContextMenu.x, y: editorContextMenu.y } : null}
        triggerRef={templateTriggerBtnRef}
        hasSelection={Boolean(editorContextMenu?.selectionText)}
        canApplyTemplate={!previewSnapshot}
        onSelectTemplate={handleSelectTemplate}
        onCopySelection={() => {
          const text = editorContextMenu?.selectionText || '';
          if (text && navigator.clipboard?.writeText) {
            void navigator.clipboard.writeText(text).catch((err) => {
              console.warn('[BlockEditor] context menu copy failed:', err);
            });
          }
        }}
        onExecCommand={(cmd) => {
          if (viewport.effectiveMode === 'markdown') {
            milkdownRef.current?.execCommand(cmd);
            return;
          }
          if (cmd === 'selectAll') {
            setCrossSelectedBlockIds(new Set(blocks.map((b) => b.id)));
            return;
          }
          const targetId = editorContextMenu?.blockId || focusedBlockId || blocks[blocks.length - 1]?.id || '';
          const blockTypeMap: Partial<Record<DocEditorCommandId, BlockType>> = {
            h1: 'h1',
            h2: 'h2',
            h3: 'h3',
            bullet: 'bullet',
            todo: 'todo',
            codeBlock: 'code',
            table: 'table',
            divider: 'divider',
          };
          const mapped = blockTypeMap[cmd];
          if (mapped && targetId) handleInsertBelow(targetId, mapped);
        }}
        onOpenFind={() => setIsFindOpen(true)}
        onExportMarkdown={handleExportMarkdown}
        onAiAction={(actionId) => {
          const selText = (editorContextMenu?.selectionText || '').trim();
          const targetBlockId =
            editorContextMenu?.blockId || blocks[blocks.length - 1]?.id || '';
          if (selText) {
            onRequestAiAction?.({
              blockId: targetBlockId,
              mode: 'selection',
              selectedText: selText,
              occurrence: 1,
              ...(actionId ? { actionId } : {}),
            });
            return;
          }
          if (actionId) {
            onRequestAiAction?.({
              blockId: targetBlockId,
              mode: 'prompt',
              initialPrompt: buildQuickActionPrompt(actionId),
              autoSend: true,
            });
            return;
          }
          onRequestAiAction?.({ blockId: targetBlockId, mode: 'prompt' });
        }}
        onClose={() => setEditorContextMenu(null)}
      />
    </div>
  );
};
