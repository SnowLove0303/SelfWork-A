import React, { useState } from 'react';
import {
  Plus,
  Pin,
  Copy,
  Check,
  Trash2,
  Palette,
  GripHorizontal,
} from 'lucide-react';
import { XuanshuMemoIcon } from '../ui/XuanshuIcons.tsx';
import { MemoItem, MemoTheme } from '../../types/tasks.ts';

interface MemoBoardProps {
  memos: MemoItem[];
  onAddMemo: () => void;
  onUpdateMemo: (id: string, updates: Partial<MemoItem>) => void;
  onDeleteMemo: (id: string) => void;
  onReorderMemos: (newMemos: MemoItem[]) => void;
}

const THEME_CYCLE: MemoTheme[] = ['neutral', 'blue', 'emerald', 'purple', 'amber'];

// 精工无框景深暗纸面色调映射（极柔和四边 + 轻色顶光沿）
function getThemeStyles(theme: MemoTheme) {
  switch (theme) {
    case 'blue':
      return {
        bg: 'bg-gradient-to-b from-[#23303e] to-[#1c2530] hover:from-[#283747] hover:to-[#202b38]',
        border: 'border-white/[0.045] border-t-[#7cc4ff]/34 hover:border-t-[#7cc4ff]/52',
        accent: 'text-[#77bdfc]',
        dot: 'bg-[#479eed]',
      };
    case 'emerald':
      return {
        bg: 'bg-gradient-to-b from-[#20322a] to-[#192721] hover:from-[#253a31] hover:to-[#1e2e27]',
        border: 'border-white/[0.045] border-t-[#7ce2b0]/32 hover:border-t-[#7ce2b0]/50',
        accent: 'text-[#74d9a6]',
        dot: 'bg-[#52aa6f]',
      };
    case 'purple':
      return {
        bg: 'bg-gradient-to-b from-[#2c273b] to-[#231f30] hover:from-[#322c44] hover:to-[#292438]',
        border: 'border-white/[0.045] border-t-[#c4b8ff]/32 hover:border-t-[#c4b8ff]/50',
        accent: 'text-[#b9acff]',
        dot: 'bg-[#9263e3]',
      };
    case 'amber':
      return {
        bg: 'bg-gradient-to-b from-[#342c21] to-[#292219] hover:from-[#3c3326] hover:to-[#30281e]',
        border: 'border-white/[0.045] border-t-[#f7c17a]/34 hover:border-t-[#f7c17a]/52',
        accent: 'text-[#f6b868]',
        dot: 'bg-[#f4913a]',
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

// 格式化相对时间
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
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [draggedMemoId, setDraggedMemoId] = useState<string | null>(null);
  const [dropTargetMemoId, setDropTargetMemoId] = useState<string | null>(null);

  // 置顶项优先排在前列展示，组内保持数组物理顺序
  const sortedMemos = [...memos].sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0));

  // 复制便签内容到系统剪贴板
  const handleCopy = async (memo: MemoItem) => {
    const textToCopy = memo.title ? `${memo.title}\n\n${memo.content}` : memo.content;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedId(memo.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // 容错降级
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

  // 切换便签主题
  const handleCycleTheme = (memo: MemoItem) => {
    const currentIndex = THEME_CYCLE.indexOf(memo.theme);
    const nextTheme = THEME_CYCLE[(currentIndex + 1) % THEME_CYCLE.length];
    onUpdateMemo(memo.id, { theme: nextTheme, updatedAt: Date.now() });
  };

  // 拖拽换位逻辑
  const handleDropMemo = (targetMemoId: string) => {
    if (!draggedMemoId || draggedMemoId === targetMemoId) return;
    const fromIndex = sortedMemos.findIndex((m) => m.id === draggedMemoId);
    const toIndex = sortedMemos.findIndex((m) => m.id === targetMemoId);
    if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return;

    const nextSorted = [...sortedMemos];
    const [moved] = nextSorted.splice(fromIndex, 1);
    // 跨越置顶区/非置顶区时自适应同步置顶属性
    const targetItem = sortedMemos[toIndex];
    const updatedMoved = { ...moved, isPinned: targetItem.isPinned, updatedAt: Date.now() };
    nextSorted.splice(toIndex, 0, updatedMoved);
    onReorderMemos(nextSorted);
    setDraggedMemoId(null);
    setDropTargetMemoId(null);
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-canvas-sidebar/60 select-none min-w-0">
      {/* 顶部标题与操作栏：统一分栏呼吸留白，保障最右操作钮不贴边 */}
      <div className="h-[49px] vk-split-gutter-x vk-header-bar flex items-center justify-between border-b border-border-subtle shrink-0 min-w-0 gap-2">
        <div className="flex items-center gap-2 min-w-0 overflow-hidden">
          <XuanshuMemoIcon tone="subtle" className="w-[17px] h-[17px] shrink-0" />
          <h2 className="text-[13px] font-semibold text-fg-primary tracking-tight truncate whitespace-nowrap">
            灵感便签
          </h2>
          <span className="text-[11.5px] tabular-nums text-fg-muted shrink-0 whitespace-nowrap">
            {memos.length}
          </span>
        </div>

        <button
          type="button"
          onClick={onAddMemo}
          className="flex items-center gap-1 h-7 px-2.5 rounded-[6px] text-xs font-medium vk-btn-primary shrink-0 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          <span>新建便签</span>
        </button>
      </div>

      {/* 便签卡片区 */}
      <div className="flex-1 overflow-y-auto vk-split-gutter-x py-4 space-y-3 min-w-0">
        {sortedMemos.length === 0 ? (
          <div className="h-44 flex flex-col items-center justify-center text-center">
            <span className="text-xs text-fg-muted shrink-0 whitespace-nowrap">
              暂无便签，点击右上角新建记录
            </span>
          </div>
        ) : (
          sortedMemos.map((memo) => {
            const themeStyle = getThemeStyles(memo.theme);
            const isCopied = copiedId === memo.id;
            const isDragging = draggedMemoId === memo.id;
            const isDropTarget = dropTargetMemoId === memo.id;

            return (
              <div
                key={memo.id}
                draggable
                onDragStart={(e) => {
                  if ((e.target as HTMLElement).closest('button, input, textarea')) {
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
                className={`group relative rounded-[10px] p-3.5 border transition-colors shadow-vk-1 hover:shadow-vk-2 flex flex-col gap-2 min-w-0 cursor-grab active:cursor-grabbing ${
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
                  <div className="flex items-center gap-1 shrink-0">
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
                      className={`p-1 rounded-[5px] transition-colors shrink-0 cursor-pointer ${
                        memo.isPinned
                          ? 'text-[#f4913a] bg-[#f4913a]/12'
                          : 'hover:text-fg-primary opacity-0 group-hover:opacity-100 hover:bg-mist-hover'
                      }`}
                    >
                      <Pin className={`w-3.5 h-3.5 shrink-0 ${memo.isPinned ? 'fill-[#f4913a]' : ''}`} />
                    </button>

                    <button
                      type="button"
                      draggable={false}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={() => handleCycleTheme(memo)}
                      title="切换卡片色调"
                      className="p-1 rounded-[5px] opacity-0 group-hover:opacity-100 hover:text-fg-primary hover:bg-mist-hover transition-colors flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Palette className="w-3.5 h-3.5 shrink-0" />
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${themeStyle.dot}`} />
                    </button>
                  </div>

                  <div
                    title="按住拖拽调整顺序"
                    className="flex-1 h-4 flex items-center justify-center cursor-grab active:cursor-grabbing opacity-20 group-hover:opacity-75 hover:!opacity-100 transition-opacity"
                  >
                    <GripHorizontal className="w-3.5 h-3 shrink-0 text-fg-muted" />
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      draggable={false}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={() => handleCopy(memo)}
                      title={isCopied ? '已复制' : '复制便签'}
                      className={`p-1 rounded-[5px] transition-colors relative shrink-0 cursor-pointer ${
                        isCopied
                          ? 'text-[#52aa6f] bg-[#52aa6f]/15 opacity-100'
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
                      className="opacity-0 group-hover:opacity-100 p-1 rounded-[5px] hover:bg-[#e95454]/15 hover:text-[#f29999] transition-colors shrink-0 cursor-pointer"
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
                  className="bg-transparent border-none text-[13px] font-semibold text-fg-primary placeholder:text-fg-subtle focus:outline-none focus:ring-0 p-0 min-w-0 cursor-text"
                />

                {/* 便签正文多行文本区 (清爽无衬线阅读体验) */}
                <textarea
                  rows={Math.max(3, Math.min(10, (memo.content.split('\n').length || 1) + 1))}
                  draggable={false}
                  onMouseDown={(e) => e.stopPropagation()}
                  value={memo.content}
                  placeholder="随时记录灵感、命令或备忘..."
                  onChange={(e) =>
                    onUpdateMemo(memo.id, {
                      content: e.target.value,
                      updatedAt: Date.now(),
                    })
                  }
                  className="bg-transparent border-none text-[12.5px] leading-relaxed text-fg-secondary focus:text-fg-primary placeholder:text-fg-subtle focus:outline-none focus:ring-0 p-0 resize-y font-sans min-w-0 break-words cursor-text"
                />

                {/* 底部更新时间 */}
                <div className="flex items-center justify-end text-[10.5px] text-fg-muted tabular-nums select-none">
                  <span>{formatMemoTime(memo.updatedAt)}</span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
