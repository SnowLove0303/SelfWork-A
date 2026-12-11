import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus,
  Pin,
  Copy,
  Check,
  Trash2,
  Palette,
  GripHorizontal,
  Search,
  X,
  ListChecks,
  ArrowLeftToLine,
  Undo2,
} from 'lucide-react';
import { XuanshuMemoIcon } from '../ui/XuanshuIcons.tsx';
import { MemoItem, MemoTheme } from '../../types/tasks.ts';
import { filterMemos } from '../../utils/memoChecklist.ts';
import {
  convertMemoHtmlChecklistMode,
  hasMemoRichCheckboxes,
  memoContentToRichHtml,
  memoHtmlToPlainText,
} from '../../utils/memoRichContent.ts';
import {
  canUndoMemoHistory,
  createMemoHistory,
  pushMemoHistory,
  redoMemoHistory,
  undoMemoHistory,
  type MemoHistoryState,
} from '../../utils/memoHistory.ts';
import { MemoWysiwygEditor } from './MemoWysiwygEditor.tsx';

interface MemoBoardProps {
  memos: MemoItem[];
  onAddMemo: () => void;
  onUpdateMemo: (id: string, updates: Partial<MemoItem>) => void;
  onDeleteMemo: (id: string) => void;
  onReorderMemos: (newMemos: MemoItem[]) => void;
  onConvertMemoToTasks: (memo: MemoItem) => number;
}

const THEME_FILTER_DOTS: readonly { id: MemoTheme; label: string; dot: string }[] = [
  { id: 'neutral', label: '中性', dot: 'bg-fg-muted' },
  { id: 'blue', label: '海蓝', dot: 'bg-brand-primary' },
  { id: 'emerald', label: '青翠', dot: 'bg-intent-success' },
  { id: 'purple', label: '星紫', dot: 'bg-intent-violet' },
  { id: 'amber', label: '琥珀', dot: 'bg-intent-warning' },
];

// 精工无框景深暗纸面色调映射（极柔和四边 + 轻色顶光沿）
function getThemeStyles(theme: MemoTheme) {
  switch (theme) {
    case 'blue':
      return {
        bg: 'bg-gradient-to-b from-[#23303e] to-[#1c2530] hover:from-[#283747] hover:to-[#202b38]',
        border: 'border-white/[0.045] border-t-[#7cc4ff]/[0.34] hover:border-t-[#7cc4ff]/[0.52]',
        accent: 'text-intent-info-fg',
        dot: 'bg-brand-primary',
      };
    case 'emerald':
      return {
        bg: 'bg-gradient-to-b from-[#20322a] to-[#192721] hover:from-[#253a31] hover:to-[#1e2e27]',
        border: 'border-white/[0.045] border-t-[#7ce2b0]/[0.32] hover:border-t-[#7ce2b0]/50',
        accent: 'text-intent-success-fg',
        dot: 'bg-intent-success',
      };
    case 'purple':
      return {
        bg: 'bg-gradient-to-b from-[#2c273b] to-[#231f30] hover:from-[#322c44] hover:to-[#292438]',
        border: 'border-white/[0.045] border-t-[#c4b8ff]/[0.32] hover:border-t-[#c4b8ff]/50',
        accent: 'text-intent-violet-fg',
        dot: 'bg-intent-violet',
      };
    case 'amber':
      return {
        bg: 'bg-gradient-to-b from-[#342c21] to-[#292219] hover:from-[#3c3326] hover:to-[#30281e]',
        border: 'border-white/[0.045] border-t-[#f7c17a]/[0.34] hover:border-t-[#f7c17a]/[0.52]',
        accent: 'text-intent-warning-fg',
        dot: 'bg-intent-warning',
      };
    case 'neutral':
    default:
      return {
        bg: 'bg-gradient-to-b from-[#2a313b] to-[#21272f] hover:from-[#313945] hover:to-[#262d37]',
        border: 'border-white/[0.045] border-t-white/[0.11] hover:border-t-white/[0.18]',
        accent: 'text-fg-secondary',
        dot: 'bg-fg-muted',
      };
  }
}

function formatMemoTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const minutes = Math.floor(diff / (1000 * 60));
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes}分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}小时前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}天前`;
  const date = new Date(timestamp);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

export const MemoBoard: React.FC<MemoBoardProps> = ({
  memos,
  onAddMemo,
  onUpdateMemo,
  onDeleteMemo,
  onReorderMemos,
  onConvertMemoToTasks,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [convertedId, setConvertedId] = useState<string | null>(null);
  const [autoFocusMemoId, setAutoFocusMemoId] = useState<string | null>(null);
  const [syncNonceMap, setSyncNonceMap] = useState<Record<string, number>>({});
  const [pendingCaretMap, setPendingCaretMap] = useState<
    Record<string, { start: number; end: number } | null>
  >({});
  const [, setHistoryVersion] = useState(0);
  const [themePicker, setThemePicker] = useState<{
    memoId: string;
    x: number;
    y: number;
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [themeFilter, setThemeFilter] = useState<MemoTheme | 'all'>('all');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [draggedMemoId, setDraggedMemoId] = useState<string | null>(null);
  const [dropTargetMemoId, setDropTargetMemoId] = useState<string | null>(null);
  const [dragArmedMemoId, setDragArmedMemoId] = useState<string | null>(null);

  const historyMapRef = useRef<Map<string, MemoHistoryState>>(new Map());
  const themePickerRef = useRef<HTMLDivElement>(null);
  const prevMemoIdsRef = useRef<Set<string>>(new Set(memos.map((m) => m.id)));

  // 初始化或获取单张便签的独立撤销/重做栈（不随卡片失焦/重建而清空）
  const ensureHistory = useCallback((memo: MemoItem): MemoHistoryState => {
    const existing = historyMapRef.current.get(memo.id);
    if (existing) return existing;
    const initialHtml = memoContentToRichHtml(memo.content);
    const created = createMemoHistory(initialHtml);
    historyMapRef.current.set(memo.id, created);
    return created;
  }, []);

  // 新建空白便签时自动聚焦正文，确保 0.1 秒开写体验
  useEffect(() => {
    const prevIds = prevMemoIdsRef.current;
    const newlyAdded = memos.find((m) => !prevIds.has(m.id));
    if (newlyAdded && !newlyAdded.content.trim() && !newlyAdded.title?.trim()) {
      setAutoFocusMemoId(newlyAdded.id);
    }
    prevMemoIdsRef.current = new Set(memos.map((m) => m.id));
  }, [memos]);

  // 松开鼠标时自动解除卡片拖拽臂，确保正文鼠标拖选永不与 HTML5 拖拽冲突
  useEffect(() => {
    if (!dragArmedMemoId) return;
    const disarm = () => setDragArmedMemoId(null);
    window.addEventListener('mouseup', disarm);
    return () => window.removeEventListener('mouseup', disarm);
  }, [dragArmedMemoId]);

  // 关闭 5 色直选弹层（点击外部 / Esc / 窗口缩放）
  useEffect(() => {
    if (!themePicker) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (themePickerRef.current?.contains(target)) return;
      if (target?.closest('[data-memo-theme-trigger]')) return;
      setThemePicker(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setThemePicker(null);
    };
    const handleResize = () => setThemePicker(null);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [themePicker]);

  const visibleMemos = useMemo(
    () => filterMemos(memos, searchQuery, themeFilter),
    [memos, searchQuery, themeFilter]
  );

  const isFiltered = Boolean(searchQuery.trim()) || themeFilter !== 'all';

  const commitMemoContentWithHistory = useCallback(
    (
      memo: MemoItem,
      nextHtml: string,
      caret: { start?: number; end?: number } | undefined,
      options: { coalesce: boolean; forceSyncDom?: boolean }
    ) => {
      const currentHistory = ensureHistory(memo);
      const nextHistory = pushMemoHistory(currentHistory, nextHtml, caret, {
        coalesce: options.coalesce,
      });
      historyMapRef.current.set(memo.id, nextHistory);
      setHistoryVersion((v) => v + 1);
      onUpdateMemo(memo.id, { content: nextHtml, updatedAt: Date.now() });
      setPendingCaretMap((prev) => (prev[memo.id] ? { ...prev, [memo.id]: null } : prev));

      if (options.forceSyncDom) {
        setSyncNonceMap((prev) => ({ ...prev, [memo.id]: (prev[memo.id] ?? 0) + 1 }));
      }
    },
    [ensureHistory, onUpdateMemo]
  );

  const handleUndoMemo = useCallback(
    (memo: MemoItem) => {
      const currentHistory = ensureHistory(memo);
      const result = undoMemoHistory(currentHistory);
      if (!result) return;
      historyMapRef.current.set(memo.id, result.nextState);
      setHistoryVersion((v) => v + 1);
      const caret =
        typeof result.snapshot.caretStart === 'number' &&
        typeof result.snapshot.caretEnd === 'number'
          ? { start: result.snapshot.caretStart, end: result.snapshot.caretEnd }
          : null;
      setPendingCaretMap((prev) => ({ ...prev, [memo.id]: caret }));
      setSyncNonceMap((prev) => ({ ...prev, [memo.id]: (prev[memo.id] ?? 0) + 1 }));
      onUpdateMemo(memo.id, { content: result.snapshot.content, updatedAt: Date.now() });
    },
    [ensureHistory, onUpdateMemo]
  );

  const handleRedoMemo = useCallback(
    (memo: MemoItem) => {
      const currentHistory = ensureHistory(memo);
      const result = redoMemoHistory(currentHistory);
      if (!result) return;
      historyMapRef.current.set(memo.id, result.nextState);
      setHistoryVersion((v) => v + 1);
      const caret =
        typeof result.snapshot.caretStart === 'number' &&
        typeof result.snapshot.caretEnd === 'number'
          ? { start: result.snapshot.caretStart, end: result.snapshot.caretEnd }
          : null;
      setPendingCaretMap((prev) => ({ ...prev, [memo.id]: caret }));
      setSyncNonceMap((prev) => ({ ...prev, [memo.id]: (prev[memo.id] ?? 0) + 1 }));
      onUpdateMemo(memo.id, { content: result.snapshot.content, updatedAt: Date.now() });
    },
    [ensureHistory, onUpdateMemo]
  );

  const handleCopy = async (memo: MemoItem) => {
    const plainBody = memoHtmlToPlainText(memo.content);
    const textToCopy = memo.title ? `${memo.title}\n\n${plainBody}` : plainBody;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedId(memo.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = textToCopy;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedId(memo.id);
      setTimeout(() => setCopiedId(null), 1500);
    }
  };

  const handleOpenThemePicker = (e: React.MouseEvent<HTMLButtonElement>, memoId: string) => {
    e.stopPropagation();
    if (themePicker?.memoId === memoId) {
      setThemePicker(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const PICKER_WIDTH = 148;
    const x = Math.max(8, Math.min(rect.left, window.innerWidth - PICKER_WIDTH - 8));
    const y = Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - 44));
    setThemePicker({ memoId, x, y });
  };

  const handleToggleChecklistMode = (memo: MemoItem) => {
    const converted = convertMemoHtmlChecklistMode(memo.content);
    commitMemoContentWithHistory(memo, converted, undefined, {
      coalesce: false,
      forceSyncDom: true,
    });
  };

  const handleConvertClick = (memo: MemoItem) => {
    const count = onConvertMemoToTasks(memo);
    if (count > 0) {
      setConvertedId(memo.id);
      setTimeout(() => setConvertedId(null), 1500);
    }
  };

  const handleDropMemo = (targetMemoId: string) => {
    if (!draggedMemoId || draggedMemoId === targetMemoId) return;
    const fromIndex = memos.findIndex((m) => m.id === draggedMemoId);
    const toIndex = memos.findIndex((m) => m.id === targetMemoId);
    if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return;

    const nextSorted = [...memos];
    const [moved] = nextSorted.splice(fromIndex, 1);
    const targetItem = memos[toIndex];
    const updatedMoved = { ...moved, isPinned: targetItem.isPinned, updatedAt: Date.now() };
    nextSorted.splice(toIndex, 0, updatedMoved);
    onReorderMemos(nextSorted);
    setDraggedMemoId(null);
    setDropTargetMemoId(null);
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-canvas-sidebar/60 select-none min-w-0">
      {/* 顶部标题与操作栏：统一分栏呼吸留白，保障最右操作钮不贴边 */}
      <div className="h-header vk-split-gutter-x vk-header-bar flex items-center justify-between border-b border-border-subtle shrink-0 min-w-0 gap-2">
        <div className="flex items-center gap-2 min-w-0 overflow-hidden">
          <XuanshuMemoIcon tone="subtle" className="w-icon-sm h-icon-sm shrink-0" />
          <h2 className="text-ui font-semibold text-fg-primary tracking-tight truncate whitespace-nowrap">
            灵感便签
          </h2>
          <span className="text-ui-115 tabular-nums text-fg-muted shrink-0 whitespace-nowrap">
            {isFiltered ? `${visibleMemos.length}/${memos.length}` : memos.length}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setIsFilterOpen((prev) => {
                if (prev) {
                  setSearchQuery('');
                  setThemeFilter('all');
                }
                return !prev;
              });
            }}
            title={isFilterOpen ? '收起筛选' : '搜索与色系筛选'}
            className={`w-7 h-7 rounded-control flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              isFilterOpen || isFiltered
                ? 'bg-mist-active text-fg-primary'
                : 'vk-btn-ghost'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onAddMemo}
            className="flex items-center gap-1 h-7 px-2.5 rounded-control text-xs font-medium vk-btn-primary shrink-0 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>新建便签</span>
          </button>
        </div>
      </div>

      {/* 紧凑检索与主题色过滤条（按需展开） */}
      {(isFilterOpen || isFiltered) && (
        <div className="vk-split-gutter-x pt-2.5 pb-1 shrink-0 min-w-0 space-y-2 border-b border-border-subtle/70">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-fg-muted absolute left-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="筛选便签..."
              className="w-full h-7 pl-8 pr-7 rounded-control vk-input text-xs min-w-0"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 p-0.5 text-fg-muted hover:text-fg-primary rounded cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 pb-1.5">
            <button
              type="button"
              onClick={() => setThemeFilter('all')}
              className={`h-5 px-2 rounded-item text-ui-105 transition-colors cursor-pointer ${
                themeFilter === 'all'
                  ? 'vk-seg-active text-fg-primary font-medium'
                  : 'text-fg-muted hover:text-fg-primary'
              }`}
            >
              全部
            </button>
            {THEME_FILTER_DOTS.map((item) => (
              <button
                key={item.id}
                type="button"
                title={item.label}
                onClick={() =>
                  setThemeFilter((prev) => (prev === item.id ? 'all' : item.id))
                }
                className={`w-5 h-5 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                  themeFilter === item.id
                    ? 'ring-1 ring-white/75 scale-110 bg-white/[0.08]'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                <span className={`w-2.5 h-2.5 rounded-full ${item.dot}`} />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 便签卡片区 */}
      <div
        onScroll={() => {
          if (themePicker) setThemePicker(null);
        }}
        className="flex-1 overflow-y-auto vk-split-gutter-x py-4 space-y-3 min-w-0"
      >
        {visibleMemos.length === 0 ? (
          <div className="h-44 flex flex-col items-center justify-center text-center">
            <span className="text-xs text-fg-muted shrink-0 whitespace-nowrap">
              {isFiltered ? '暂无匹配便签' : '暂无便签，点击右上角新建记录'}
            </span>
          </div>
        ) : (
          visibleMemos.map((memo) => {
            const themeStyle = getThemeStyles(memo.theme);
            const isCopied = copiedId === memo.id;
            const isConverted = convertedId === memo.id;
            const isChecklist = hasMemoRichCheckboxes(memo.content);
            const canUndo = canUndoMemoHistory(historyMapRef.current.get(memo.id));
            const isThemePickerOpen = themePicker?.memoId === memo.id;
            const isDragging = draggedMemoId === memo.id;
            const isDropTarget = dropTargetMemoId === memo.id;

            return (
              <div
                key={memo.id}
                draggable={dragArmedMemoId === memo.id}
                onKeyDown={(e) => {
                  // 当焦点在便签卡片非编辑子元素上（例如刚点完勾选清单转换按钮）时，依然响应 Ctrl+Z / Ctrl+Y
                  if ((e.target as HTMLElement)?.closest('[data-memo-wysiwyg-editor], input')) {
                    return;
                  }
                  if ((e.ctrlKey || e.metaKey) && !e.altKey) {
                    const lower = e.key.toLowerCase();
                    if (lower === 'z' && !e.shiftKey) {
                      e.preventDefault();
                      handleUndoMemo(memo);
                    } else if (lower === 'y' || (lower === 'z' && e.shiftKey)) {
                      e.preventDefault();
                      handleRedoMemo(memo);
                    }
                  }
                }}
                onDragStart={(e) => {
                  if (
                    dragArmedMemoId !== memo.id ||
                    (e.target as HTMLElement).closest(
                      'button, input, textarea, [data-memo-wysiwyg-editor]'
                    )
                  ) {
                    e.preventDefault();
                    return;
                  }
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', memo.id);
                  setDraggedMemoId(memo.id);
                }}
                onDragEnd={() => {
                  setDraggedMemoId(null);
                  setDropTargetMemoId(null);
                  setDragArmedMemoId(null);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                }}
                onDragEnter={(e) => {
                  e.preventDefault();
                  if (draggedMemoId && draggedMemoId !== memo.id) {
                    setDropTargetMemoId(memo.id);
                  }
                }}
                onDragLeave={(e) => {
                  if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                  if (dropTargetMemoId === memo.id) {
                    setDropTargetMemoId(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropMemo(memo.id);
                }}
                className={`group relative rounded-surface p-3.5 border transition-colors shadow-vk-1 hover:shadow-vk-2 flex flex-col gap-2 min-w-0 cursor-default ${
                  themeStyle.bg
                } ${
                  isDragging
                    ? 'opacity-35 border-dashed border-brand-primary'
                    : isDropTarget
                    ? 'ring-1 ring-brand-primary border-brand-primary'
                    : themeStyle.border
                }`}
              >
                {/* 顶部卡片操作栏 */}
                <div className="flex items-center justify-between gap-1 text-fg-muted min-w-0">
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      draggable={false}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={() =>
                        onUpdateMemo(memo.id, {
                          isPinned: !memo.isPinned,
                          updatedAt: Date.now(),
                        })
                      }
                      title={memo.isPinned ? '取消置顶' : '置顶便签'}
                      className={`p-1 rounded-item transition-colors shrink-0 cursor-pointer ${
                        memo.isPinned
                          ? 'text-intent-warning bg-intent-warning/[0.12]'
                          : 'hover:text-fg-primary opacity-0 group-hover:opacity-100 hover:bg-mist-hover'
                      }`}
                    >
                      <Pin className={`w-3.5 h-3.5 shrink-0 ${memo.isPinned ? 'fill-[#f4913a]' : ''}`} />
                    </button>

                    <button
                      type="button"
                      draggable={false}
                      data-memo-theme-trigger={memo.id}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => handleOpenThemePicker(e, memo.id)}
                      title="选择卡片色调"
                      aria-label="选择卡片色调"
                      aria-haspopup="menu"
                      aria-expanded={isThemePickerOpen}
                      className={`p-1 rounded-item transition-colors flex items-center gap-1 shrink-0 cursor-pointer ${
                        isThemePickerOpen
                          ? 'opacity-100 bg-mist-active text-fg-primary'
                          : 'opacity-0 group-hover:opacity-100 hover:text-fg-primary hover:bg-mist-hover'
                      }`}
                    >
                      <Palette className="w-3.5 h-3.5 shrink-0" />
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${themeStyle.dot}`} />
                    </button>

                    <button
                      type="button"
                      draggable={false}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={() => handleToggleChecklistMode(memo)}
                      title={isChecklist ? '转为纯文本' : '转为勾选清单'}
                      className={`p-1 rounded-item transition-colors shrink-0 cursor-pointer ${
                        isChecklist
                          ? 'text-brand-sky bg-brand-primary/[0.12] opacity-100'
                          : 'opacity-0 group-hover:opacity-100 hover:text-fg-primary hover:bg-mist-hover'
                      }`}
                    >
                      <ListChecks className="w-3.5 h-3.5 shrink-0" />
                    </button>

                    {canUndo && (
                      <button
                        type="button"
                        draggable={false}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={() => handleUndoMemo(memo)}
                        title="撤回上一步 (Ctrl+Z)"
                        aria-label="撤回修改"
                        className="p-1 rounded-item opacity-0 group-hover:opacity-100 hover:text-fg-primary hover:bg-mist-hover transition-colors shrink-0 cursor-pointer"
                      >
                        <Undo2 className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    )}
                  </div>

                  <div
                    data-memo-drag-handle={memo.id}
                    onMouseDown={() => setDragArmedMemoId(memo.id)}
                    title="按住拖拽调整顺序"
                    className="flex-1 h-4 flex items-center justify-center cursor-grab active:cursor-grabbing opacity-20 group-hover:opacity-75 hover:!opacity-100 transition-opacity"
                  >
                    <GripHorizontal className="w-3.5 h-3 shrink-0 text-fg-muted" />
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      draggable={false}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={() => handleConvertClick(memo)}
                      title={isConverted ? '已转入待办' : '一键转为待办'}
                      className={`p-1 rounded-item transition-colors shrink-0 cursor-pointer ${
                        isConverted
                          ? 'text-intent-success bg-intent-success/15 opacity-100'
                          : 'opacity-0 group-hover:opacity-100 hover:text-intent-info-fg hover:bg-brand-primary/[0.14]'
                      }`}
                    >
                      {isConverted ? (
                        <Check className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <ArrowLeftToLine className="w-3.5 h-3.5 shrink-0" />
                      )}
                    </button>

                    <button
                      type="button"
                      draggable={false}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={() => handleCopy(memo)}
                      title={isCopied ? '已复制' : '复制便签'}
                      className={`p-1 rounded-item transition-colors relative shrink-0 cursor-pointer ${
                        isCopied
                          ? 'text-intent-success bg-intent-success/15 opacity-100'
                          : 'opacity-0 group-hover:opacity-100 hover:text-fg-primary hover:bg-mist-hover'
                      }`}
                    >
                      {isCopied ? <Check className="w-3.5 h-3.5 shrink-0" /> : <Copy className="w-3.5 h-3.5 shrink-0" />}
                    </button>

                    <button
                      type="button"
                      draggable={false}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={() => onDeleteMemo(memo.id)}
                      title="删除便签"
                      className="opacity-0 group-hover:opacity-100 p-1 rounded-item hover:bg-intent-danger/15 hover:text-intent-danger-fg transition-colors shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  </div>
                </div>

                {/* 便签标题输入框 */}
                <input
                  type="text"
                  draggable={false}
                  onMouseDown={(e) => e.stopPropagation()}
                  value={memo.title || ''}
                  placeholder="标题 (可选)"
                  onChange={(e) =>
                    onUpdateMemo(memo.id, {
                      title: e.target.value,
                      updatedAt: Date.now(),
                    })
                  }
                  className="bg-transparent border-none text-ui font-semibold text-fg-primary placeholder:text-fg-subtle focus:outline-none focus:ring-0 p-0 min-w-0 cursor-text"
                />

                {/* 便签正文：真正所见即所得富排版编辑器（零裸 * 符号 + 独立多步 Ctrl+Z 撤回） */}
                <MemoWysiwygEditor
                  memoId={memo.id}
                  content={memo.content}
                  autoFocus={autoFocusMemoId === memo.id}
                  externalSyncNonce={syncNonceMap[memo.id] ?? 0}
                  pendingCaret={pendingCaretMap[memo.id] ?? null}
                  onCommitContent={(nextHtml, caret, opts) =>
                    commitMemoContentWithHistory(memo, nextHtml, caret, opts)
                  }
                  onRequestUndo={() => handleUndoMemo(memo)}
                  onRequestRedo={() => handleRedoMemo(memo)}
                />

                {/* 底部更新时间 */}
                <div className="flex items-center justify-end text-ui-105 text-fg-muted tabular-nums select-none">
                  <span>{formatMemoTime(memo.updatedAt)}</span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* 5 色直选主题面板（Portal 挂载至 body，彻底防裁切） */}
      {themePicker &&
        typeof document !== 'undefined' &&
        (() => {
          const targetMemo = memos.find((m) => m.id === themePicker.memoId);
          if (!targetMemo) return null;
          return createPortal(
            <div
              ref={themePickerRef}
              role="menu"
              aria-label="选择便签卡片色调"
              style={{ left: themePicker.x, top: themePicker.y }}
              className="fixed z-50 rounded-soft vk-surface-popover px-2 py-1.5 flex items-center gap-1.5 select-none"
            >
              {THEME_FILTER_DOTS.map((item) => {
                const isSelected = targetMemo.theme === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    title={item.label}
                    onClick={() => {
                      onUpdateMemo(targetMemo.id, { theme: item.id, updatedAt: Date.now() });
                      setThemePicker(null);
                    }}
                    className={`w-5 h-5 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                      isSelected
                        ? 'ring-1 ring-white/80 bg-white/[0.08] scale-105'
                        : 'opacity-75 hover:opacity-100 hover:scale-110'
                    }`}
                  >
                    <span className={`w-2.5 h-2.5 rounded-full ${item.dot}`} />
                  </button>
                );
              })}
            </div>,
            document.body
          );
        })()}
    </div>
  );
};
