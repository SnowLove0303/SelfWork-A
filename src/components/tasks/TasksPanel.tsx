import React, { useState, useMemo, useRef, KeyboardEvent } from 'react';
import {
  Plus,
  CheckCircle2,
  PanelLeftOpen,
  Sun,
  Layers,
  Search,
  X,
} from 'lucide-react';
import {
  TASK_LIST_COLOR_SPECS,
  type TaskActiveScope,
  type TaskFilterTab,
  type TaskItem,
  type TaskList,
  type TaskPriority,
} from '../../types/tasks.ts';
import { useElementWidth } from '../../hooks/useResizablePanel.ts';
import {
  resolveToolbarDensity,
  type ToolbarDensityTier,
} from '../../utils/toolbarDensity.ts';
import {
  filterTasksForScope,
  isSmartViewScope,
  parseQuickTaskInput,
  resolveFallbackListId,
} from '../../utils/tasksEngine.ts';
import { TaskItemRow } from './TaskItemRow.tsx';

export interface NewTaskPayload {
  title: string;
  priority: TaskPriority;
  isToday: boolean;
  dueDate?: string;
  tags?: string[];
  listId: string;
}

interface TasksPanelProps {
  tasks: TaskItem[];
  lists: TaskList[];
  activeScope: TaskActiveScope;
  isListsSidebarCollapsed: boolean;
  onExpandListsSidebar: () => void;
  onAddTask: (payload: NewTaskPayload) => void;
  onUpdateTask: (id: string, patch: Partial<TaskItem>) => void;
  onToggleStatus: (id: string) => void;
  onCyclePriority: (id: string) => void;
  onToggleToday: (id: string) => void;
  onDeleteTask: (id: string) => void;
  onClearCompleted: () => void;
  onReorderTasks: (newTasks: TaskItem[]) => void;
}

const TASKS_HEADER_DENSITY_POLICY: readonly ToolbarDensityTier<'comfortable' | 'compact'>[] = [
  { mode: 'comfortable', minWidth: 460 },
];

const FILTER_TABS: readonly { id: TaskFilterTab; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'today', label: '今日' },
  { id: 'pending', label: '待办' },
  { id: 'done', label: '已完成' },
];

export const TasksPanel: React.FC<TasksPanelProps> = ({
  tasks,
  lists,
  activeScope,
  isListsSidebarCollapsed,
  onExpandListsSidebar,
  onAddTask,
  onUpdateTask,
  onToggleStatus,
  onCyclePriority,
  onToggleToday,
  onDeleteTask,
  onClearCompleted,
  onReorderTasks,
}) => {
  const [inputText, setInputText] = useState<string>('');
  const [activeTab, setActiveTab] = useState<TaskFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dropTargetTaskId, setDropTargetTaskId] = useState<string | null>(null);

  const panelRef = useRef<HTMLDivElement>(null);
  const panelWidth = useElementWidth(panelRef);
  const isCompactHeader =
    resolveToolbarDensity(panelWidth, TASKS_HEADER_DENSITY_POLICY, 'compact') === 'compact';

  const isSmart = isSmartViewScope(activeScope);
  const fallbackListId = useMemo(() => resolveFallbackListId(lists), [lists]);
  const currentList = useMemo(
    () => lists.find((l) => l.id === activeScope) || lists[0],
    [lists, activeScope]
  );
  const currentColorSpec =
    TASK_LIST_COLOR_SPECS.find((s) => s.id === currentList?.color) || TASK_LIST_COLOR_SPECS[0];

  const headerTitle =
    activeScope === 'smart:today'
      ? '今日聚焦'
      : activeScope === 'smart:all'
      ? '全部待办'
      : activeScope === 'smart:done'
      ? '已完成'
      : currentList?.name || lists[0]?.name || '清单';

  // 当前作用域内各子状态计数
  const scopedBaseTasks = useMemo(
    () => filterTasksForScope(tasks, activeScope, 'all', '', undefined, fallbackListId),
    [tasks, activeScope, fallbackListId]
  );

  const counts = useMemo(() => {
    const all = scopedBaseTasks.length;
    const today = filterTasksForScope(tasks, activeScope, 'today', '', undefined, fallbackListId).length;
    const pending = scopedBaseTasks.filter((t) => t.status !== 'done').length;
    const done = scopedBaseTasks.filter((t) => t.status === 'done').length;
    return { all, today, pending, done };
  }, [scopedBaseTasks, tasks, activeScope, fallbackListId]);

  const filteredTasks = useMemo(
    () => filterTasksForScope(tasks, activeScope, activeTab, searchQuery, undefined, fallbackListId),
    [tasks, activeScope, activeTab, searchQuery, fallbackListId]
  );

  const liveParsed = useMemo(() => parseQuickTaskInput(inputText), [inputText]);
  const hasQuickSyntaxPreview =
    Boolean(inputText.trim()) &&
    (liveParsed.hadExplicitPriority ||
      liveParsed.hadExplicitDate ||
      liveParsed.tags.length > 0);

  const handleSubmitQuickAdd = () => {
    const parsed = parseQuickTaskInput(inputText);
    if (!parsed.title) return;
    const targetListId = isSmart ? fallbackListId : activeScope;
    const forceToday = activeScope === 'smart:today' || (!isSmart && activeTab === 'today');
    onAddTask({
      title: parsed.title,
      priority: parsed.priority,
      isToday: parsed.isToday || forceToday,
      dueDate: parsed.dueDate,
      tags: parsed.tags.length > 0 ? parsed.tags : undefined,
      listId: targetListId,
    });
    setInputText('');
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleSubmitQuickAdd();
    }
  };

  const handleDropTask = (targetTaskId: string) => {
    if (!draggedTaskId || draggedTaskId === targetTaskId) return;
    const fromIndex = tasks.findIndex((t) => t.id === draggedTaskId);
    const toIndex = tasks.findIndex((t) => t.id === targetTaskId);
    if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return;

    const nextTasks = [...tasks];
    const [moved] = nextTasks.splice(fromIndex, 1);
    nextTasks.splice(toIndex, 0, moved);
    onReorderTasks(nextTasks);
    setDraggedTaskId(null);
    setDropTargetTaskId(null);
  };

  const showStatusTabs = activeScope !== 'smart:today' && activeScope !== 'smart:done';

  return (
    <div
      ref={panelRef}
      className="flex-1 flex flex-col h-full overflow-hidden vk-stage-ambient border-r border-border-default select-none min-w-0"
    >
      {/* 顶部标题与过滤控制栏：严格对齐 h-header 与 L1 统一分栏呼吸留白 */}
      <div className="h-header vk-split-gutter-x vk-header-bar flex items-center justify-between border-b border-border-subtle shrink-0 min-w-0 gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
          {isListsSidebarCollapsed && (
            <button
              type="button"
              onClick={onExpandListsSidebar}
              title="展开多清单栏"
              aria-label="展开多清单栏"
              className="w-6 h-6 -ml-1 rounded-control flex items-center justify-center vk-btn-ghost shrink-0 cursor-pointer"
            >
              <PanelLeftOpen className="w-3.5 h-3.5" />
            </button>
          )}

          {activeScope === 'smart:today' ? (
            <Sun className="w-4 h-4 text-intent-warning-fg shrink-0" />
          ) : activeScope === 'smart:all' ? (
            <Layers className="w-4 h-4 text-brand-sky shrink-0" />
          ) : activeScope === 'smart:done' ? (
            <CheckCircle2 className="w-4 h-4 text-intent-success-fg shrink-0" />
          ) : (
            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${currentColorSpec.dotClass}`} />
          )}

          <h2
            title={headerTitle}
            className="text-ui font-semibold text-fg-primary tracking-tight truncate whitespace-nowrap"
          >
            {headerTitle}
          </h2>

          {!isCompactHeader && (
            <span className="text-ui-115 tabular-nums text-fg-muted shrink-0 whitespace-nowrap">
              {counts.pending} / {counts.all}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 min-w-0 shrink">
          <button
            type="button"
            onClick={() => {
              setIsSearchOpen((prev) => {
                if (prev) setSearchQuery('');
                return !prev;
              });
            }}
            title={isSearchOpen ? '关闭搜索' : '筛选任务'}
            className={`w-7 h-7 rounded-control flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              isSearchOpen || searchQuery
                ? 'bg-mist-active text-fg-primary'
                : 'vk-btn-ghost'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
          </button>

          {showStatusTabs && (
            <div className="flex items-center gap-0.5 vk-track p-0.5 rounded-panel min-w-0 shrink overflow-x-auto no-scrollbar">
              {FILTER_TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                const count = counts[tab.id];
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center py-1 rounded-control text-ui-115 font-medium transition-all shrink-0 whitespace-nowrap cursor-pointer ${
                      isCompactHeader ? 'gap-1 px-1.5' : 'gap-1.5 px-2'
                    } ${
                      isActive
                        ? 'vk-seg-active text-fg-primary'
                        : 'text-fg-muted hover:text-fg-primary border border-transparent'
                    }`}
                  >
                    <span className="shrink-0">{tab.label}</span>
                    <span
                      className={`text-ui-2xs tabular-nums px-1 rounded-micro shrink-0 ${
                        isActive ? 'bg-mist-active text-fg-primary' : 'text-fg-subtle'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 展开态任务搜索条 */}
      {isSearchOpen && (
        <div className="vk-split-gutter-x pt-2.5 shrink-0 min-w-0">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-fg-muted absolute left-2.5" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索任务标题、子任务、标签或备注..."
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
        </div>
      )}

      {/* 快捷录入条（支持 !1 @今天 #标签 键盘速录） */}
      {activeScope !== 'smart:done' && (
        <div className="vk-split-gutter-x pt-3 pb-2 shrink-0 min-w-0 space-y-1.5">
          <div className="relative flex items-center min-w-0">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="添加任务，支持 !1 @今天 #标签，按 Enter..."
              className="w-full h-9 pl-3 pr-9 rounded-panel vk-input text-ui-md min-w-0"
            />
            <button
              type="button"
              onClick={handleSubmitQuickAdd}
              disabled={!inputText.trim()}
              title="添加任务 (Enter)"
              className="absolute right-1.5 w-6 h-6 flex items-center justify-center rounded-item vk-btn-primary disabled:opacity-40 disabled:pointer-events-none shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>

          {hasQuickSyntaxPreview && (
            <div className="flex flex-wrap items-center gap-1.5 px-0.5 text-ui-105">
              {liveParsed.hadExplicitPriority && (
                <span className="px-1.5 py-0.5 rounded-micro bg-white/[0.06] text-fg-secondary">
                  {liveParsed.priority === 'p1'
                    ? '高优先级'
                    : liveParsed.priority === 'p3'
                    ? '低优先级'
                    : '中优先级'}
                </span>
              )}
              {liveParsed.dueDate && (
                <span className="px-1.5 py-0.5 rounded-micro bg-intent-warning/[0.14] text-intent-warning-fg tabular-nums">
                  {liveParsed.isToday ? '今日' : liveParsed.dueDate}
                </span>
              )}
              {liveParsed.tags.map((tag) => (
                <span
                  key={tag}
                  className="px-1.5 py-0.5 rounded-micro bg-brand-primary/[0.14] text-intent-info-fg"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 待办列表内容区 */}
      <div className="flex-1 overflow-y-auto vk-split-gutter-x py-2 space-y-1.5 min-w-0">
        {filteredTasks.length === 0 ? (
          <div className="h-44 flex flex-col items-center justify-center text-center">
            <span className="text-xs text-fg-muted shrink-0 whitespace-nowrap">
              {searchQuery ? '暂无匹配任务' : '当前清单暂无待办'}
            </span>
          </div>
        ) : (
          filteredTasks.map((task) => (
            <TaskItemRow
              key={task.id}
              task={task}
              lists={lists}
              showSourceListBadge={isSmart}
              isExpanded={expandedTaskId === task.id}
              isDragging={draggedTaskId === task.id}
              isDropTarget={dropTargetTaskId === task.id}
              onToggleExpand={() =>
                setExpandedTaskId((prev) => (prev === task.id ? null : task.id))
              }
              onToggleStatus={onToggleStatus}
              onCyclePriority={onCyclePriority}
              onToggleToday={onToggleToday}
              onUpdateTask={onUpdateTask}
              onDeleteTask={(id) => {
                if (expandedTaskId === id) setExpandedTaskId(null);
                onDeleteTask(id);
              }}
              onDragStartTask={(e, taskId) => {
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('application/x-selfwork-task', taskId);
                e.dataTransfer.setData('text/plain', taskId);
                setDraggedTaskId(taskId);
              }}
              onDragEndTask={() => {
                setDraggedTaskId(null);
                setDropTargetTaskId(null);
              }}
              onDragEnterTask={(taskId) => {
                if (draggedTaskId && draggedTaskId !== taskId) {
                  setDropTargetTaskId(taskId);
                }
              }}
              onDragLeaveTask={(e, taskId) => {
                if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                if (dropTargetTaskId === taskId) setDropTargetTaskId(null);
              }}
              onDropOnTask={handleDropTask}
            />
          ))
        )}
      </div>

      {/* 底部极简状态与清理栏 */}
      <div className="h-9 vk-split-gutter-x flex items-center justify-between border-t border-border-subtle bg-canvas-sidebar/50 shrink-0 text-ui-xs text-fg-muted min-w-0">
        <span className="tabular-nums shrink-0 whitespace-nowrap">
          {counts.done > 0 ? `已完成 ${counts.done} 项` : '暂无已完成项'}
        </span>

        {counts.done > 0 && (
          <button
            type="button"
            onClick={onClearCompleted}
            className="flex items-center gap-1 px-2 py-0.5 rounded-item text-ui-xs text-fg-muted hover:text-intent-danger-fg hover:bg-intent-danger/[0.12] transition-colors shrink-0 whitespace-nowrap cursor-pointer"
          >
            <CheckCircle2 className="w-3 h-3 shrink-0" />
            <span>清理已完成</span>
          </button>
        )}
      </div>
    </div>
  );
};
