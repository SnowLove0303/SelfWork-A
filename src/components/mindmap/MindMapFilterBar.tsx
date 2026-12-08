import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Filter,
  Replace,
  Search,
  X,
} from 'lucide-react';
import type { MindMapFilterCriteria } from '../../types/mindmap.ts';
import { ALL_MINDMAP_MARKERS } from './catalogs.ts';
import { hasActiveFilter } from './focusAndFilter.ts';

interface MindMapFilterBarProps {
  isOpen: boolean;
  initialReplaceOpen?: boolean;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  matchCount: number;
  activeMatchIdx: number;
  onStepSearch: (step: number) => void;
  onReplaceOne: (replacement: string) => void;
  onReplaceAll: (replacement: string) => void;
  filterCriteria: MindMapFilterCriteria;
  onFilterChange: (next: MindMapFilterCriteria) => void;
  filterMatchCount: number;
  allLabels: string[];
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onClose: () => void;
}

export const MindMapFilterBar: React.FC<MindMapFilterBarProps> = ({
  isOpen,
  initialReplaceOpen = false,
  searchQuery,
  onSearchQueryChange,
  matchCount,
  activeMatchIdx,
  onStepSearch,
  onReplaceOne,
  onReplaceAll,
  filterCriteria,
  onFilterChange,
  filterMatchCount,
  allLabels,
  searchInputRef,
  onClose,
}) => {
  const [showReplace, setShowReplace] = useState(initialReplaceOpen);
  const [showFilter, setShowFilter] = useState(false);
  const [replaceText, setReplaceText] = useState('');

  React.useEffect(() => {
    if (initialReplaceOpen) setShowReplace(true);
  }, [initialReplaceOpen]);

  if (!isOpen) return null;

  const filterActive = hasActiveFilter(filterCriteria);
  const toggleArrayItem = <T,>(arr: T[] | undefined, val: T): T[] => {
    const list = arr ?? [];
    return list.includes(val) ? list.filter((x) => x !== val) : [...list, val];
  };

  return (
    <div
      data-testid="mindmap-filter-bar"
      className="absolute top-14 right-3.5 z-40 w-[332px] rounded-[10px] vk-surface-popover p-2 flex flex-col gap-2 select-none"
    >
      {/* Row 1: Find */}
      <div className="flex items-center gap-1.5">
        <Search className="w-3.5 h-3.5 text-fg-muted shrink-0" />
        <input
          ref={searchInputRef}
          data-testid="mindmap-search-input"
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchQueryChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onStepSearch(e.shiftKey ? -1 : 1);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              onClose();
            }
          }}
          placeholder="查找节点、标签或备注"
          className="flex-1 min-w-0 bg-transparent border-none text-xs text-fg-primary placeholder:text-fg-muted focus:outline-none select-text"
        />
        <span className="text-[10.5px] tabular-nums text-fg-muted min-w-[34px] text-center">
          {matchCount > 0 ? `${(activeMatchIdx % matchCount) + 1}/${matchCount}` : '0/0'}
        </span>
        <button
          type="button"
          disabled={matchCount === 0}
          onClick={() => onStepSearch(-1)}
          title="上一个"
          className="p-0.5 rounded-[4px] text-fg-muted hover:text-fg-primary hover:bg-mist-hover disabled:opacity-30"
        >
          <ChevronUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={matchCount === 0}
          onClick={() => onStepSearch(1)}
          title="下一个"
          className="p-0.5 rounded-[4px] text-fg-muted hover:text-fg-primary hover:bg-mist-hover disabled:opacity-30"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          data-testid="toggle-replace-row-btn"
          aria-pressed={showReplace}
          onClick={() => setShowReplace((v) => !v)}
          title="查找与替换 (Ctrl+H)"
          className={`p-1 rounded-[4px] transition-colors ${
            showReplace
              ? 'bg-brand-subtle text-[#69aeee]'
              : 'text-fg-muted hover:text-fg-primary hover:bg-mist-hover'
          }`}
        >
          <Replace className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          data-testid="toggle-filter-drawer-btn"
          aria-pressed={showFilter || filterActive}
          onClick={() => setShowFilter((v) => !v)}
          title="属性过滤高亮"
          className={`p-1 rounded-[4px] transition-colors ${
            showFilter || filterActive
              ? 'bg-brand-subtle text-[#69aeee]'
              : 'text-fg-muted hover:text-fg-primary hover:bg-mist-hover'
          }`}
        >
          <Filter className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onClose}
          title="关闭 (Esc)"
          className="p-0.5 rounded-[4px] text-fg-muted hover:text-fg-primary hover:bg-mist-hover"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Row 2: Replace */}
      {showReplace && (
        <div className="flex items-center gap-1.5 pt-1.5 border-t border-border-subtle">
          <input
            data-testid="mindmap-replace-input"
            type="text"
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onReplaceOne(replaceText);
              }
            }}
            placeholder="替换为..."
            className="flex-1 min-w-0 h-6 px-2 rounded-[5px] bg-black/35 border border-border-default text-xs text-fg-primary placeholder:text-fg-muted focus:outline-none focus:border-brand-primary select-text"
          />
          <button
            type="button"
            data-testid="mindmap-replace-one-btn"
            disabled={!searchQuery.trim() || matchCount === 0}
            onClick={() => onReplaceOne(replaceText)}
            className="h-6 px-2 rounded-[5px] text-[11px] vk-btn-ghost border border-border-default disabled:opacity-35 shrink-0"
          >
            替换
          </button>
          <button
            type="button"
            data-testid="mindmap-replace-all-btn"
            disabled={!searchQuery.trim() || matchCount === 0}
            onClick={() => onReplaceAll(replaceText)}
            className="h-6 px-2 rounded-[5px] text-[11px] vk-btn-primary disabled:opacity-35 shrink-0"
          >
            全部
          </button>
        </div>
      )}

      {/* Row 3: Multi-Dimensional Filter Spotlight */}
      {showFilter && (
        <div
          data-testid="mindmap-filter-drawer"
          className="pt-2 border-t border-border-subtle flex flex-col gap-2 text-[11px]"
        >
          <div className="flex items-center justify-between">
            <span className="text-fg-muted tabular-nums">
              {filterActive ? `已高亮 ${filterMatchCount} 节点` : '选择条件高亮聚焦'}
            </span>
            {filterActive && (
              <button
                type="button"
                data-testid="clear-filter-btn"
                onClick={() => onFilterChange({})}
                className="text-rose-300 hover:text-rose-200 text-[11px]"
              >
                清除筛选
              </button>
            )}
          </div>

          {/* Task status */}
          <div className="flex flex-wrap gap-1">
            {(
              [
                { id: 'todo', label: '待办任务' },
                { id: 'doing', label: '进行中' },
                { id: 'done', label: '已完成' },
                { id: 'overdue', label: '已逾期' },
              ] as const
            ).map((item) => {
              const active = filterCriteria.taskStatus?.includes(item.id) ?? false;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-filter-task={item.id}
                  onClick={() =>
                    onFilterChange({
                      ...filterCriteria,
                      taskStatus: toggleArrayItem(filterCriteria.taskStatus, item.id),
                    })
                  }
                  className={`px-2 py-0.5 rounded-full border transition-colors ${
                    active
                      ? 'bg-brand-subtle border-brand-border text-[#99c7f2]'
                      : 'bg-white/[0.03] border-border-subtle text-fg-secondary hover:bg-mist-hover'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Attributes */}
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              data-filter-attr="note"
              onClick={() => onFilterChange({ ...filterCriteria, hasNote: !filterCriteria.hasNote })}
              className={`px-2 py-0.5 rounded-full border transition-colors ${
                filterCriteria.hasNote
                  ? 'bg-brand-subtle border-brand-border text-[#99c7f2]'
                  : 'bg-white/[0.03] border-border-subtle text-fg-secondary hover:bg-mist-hover'
              }`}
            >
              含备注
            </button>
            <button
              type="button"
              data-filter-attr="link"
              onClick={() => onFilterChange({ ...filterCriteria, hasLink: !filterCriteria.hasLink })}
              className={`px-2 py-0.5 rounded-full border transition-colors ${
                filterCriteria.hasLink
                  ? 'bg-brand-subtle border-brand-border text-[#99c7f2]'
                  : 'bg-white/[0.03] border-border-subtle text-fg-secondary hover:bg-mist-hover'
              }`}
            >
              含链接
            </button>
            <button
              type="button"
              data-filter-attr="todo"
              onClick={() =>
                onFilterChange({
                  ...filterCriteria,
                  hasTodo: filterCriteria.hasTodo === 'unchecked' ? undefined : 'unchecked',
                })
              }
              className={`px-2 py-0.5 rounded-full border transition-colors ${
                filterCriteria.hasTodo === 'unchecked'
                  ? 'bg-brand-subtle border-brand-border text-[#99c7f2]'
                  : 'bg-white/[0.03] border-border-subtle text-fg-secondary hover:bg-mist-hover'
              }`}
            >
              未勾选
            </button>
            <button
              type="button"
              data-filter-attr="media"
              onClick={() => onFilterChange({ ...filterCriteria, hasMedia: !filterCriteria.hasMedia })}
              className={`px-2 py-0.5 rounded-full border transition-colors ${
                filterCriteria.hasMedia
                  ? 'bg-brand-subtle border-brand-border text-[#99c7f2]'
                  : 'bg-white/[0.03] border-border-subtle text-fg-secondary hover:bg-mist-hover'
              }`}
            >
              含图/公式
            </button>
          </div>

          {/* Quick Markers */}
          <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto">
            {ALL_MINDMAP_MARKERS.slice(0, 14).map((m) => {
              const active = filterCriteria.markers?.includes(m.id) ?? false;
              return (
                <button
                  key={m.id}
                  type="button"
                  data-filter-marker={m.id}
                  onClick={() =>
                    onFilterChange({
                      ...filterCriteria,
                      markers: toggleArrayItem(filterCriteria.markers, m.id),
                    })
                  }
                  className={`px-1.5 py-0.5 rounded border text-[10px] transition-colors ${
                    active
                      ? 'bg-brand-subtle border-brand-border text-fg-primary'
                      : 'bg-white/[0.02] border-border-subtle text-fg-secondary hover:bg-mist-hover'
                  }`}
                  style={active ? { borderColor: m.color, color: m.color } : undefined}
                >
                  {m.symbol || m.label}
                </button>
              );
            })}
          </div>

          {/* Labels */}
          {allLabels.length > 0 && (
            <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
              {allLabels.map((lbl) => {
                const active = filterCriteria.labels?.includes(lbl) ?? false;
                return (
                  <button
                    key={lbl}
                    type="button"
                    data-filter-label={lbl}
                    onClick={() =>
                      onFilterChange({
                        ...filterCriteria,
                        labels: toggleArrayItem(filterCriteria.labels, lbl),
                      })
                    }
                    className={`px-2 py-0.5 rounded-full border text-[10px] transition-colors ${
                      active
                        ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                        : 'bg-white/[0.03] border-border-subtle text-fg-secondary hover:bg-mist-hover'
                    }`}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
