import React, { useState, useMemo, useRef, KeyboardEvent } from 'react';
import {
  Check,
  Plus,
  Trash2,
  Calendar,
  CheckCircle2,
  GripVertical,
} from 'lucide-react';
import { XuanshuTasksIcon } from '../ui/XuanshuIcons.tsx';
import { TaskItem, TaskPriority, TaskFilterTab } from '../../types/tasks.ts';
import { useElementWidth } from '../../hooks/useResizablePanel.ts';
import {
  resolveToolbarDensity,
  type ToolbarDensityTier,
} from '../../utils/toolbarDensity.ts';

const TASKS_HEADER_DENSITY_POLICY: readonly ToolbarDensityTier<'comfortable' | 'compact'>[] = [
  { mode: 'comfortable', minWidth: 460 },
];

interface TasksPanelProps {
  tasks: TaskItem[];
  onAddTask: (title: string, isToday?: boolean) => void;
  onToggleStatus: (id: string) => void;
  onCyclePriority: (id: string) => void;
  onToggleToday: (id: string) => void;
  onDeleteTask: (id: string) => void;
  onClearCompleted: () => void;
  onReorderTasks: (newTasks: TaskItem[]) => void;
}

const FILTER_TABS: Array<{ id: TaskFilterTab; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'today', label: '今日' },
  { id: 'pending', label: '待办' },
  { id: 'done', label: '已完成' },
];

export const TasksPanel: React.FC<TasksPanelProps> = ({
  tasks,
  onAddTask,
  onToggleStatus,
  onCyclePriority,
  onToggleToday,
  onDeleteTask,
  onClearCompleted,
  onReorderTasks,
}) => {
  const [inputText, setInputText] = useState<string>('');
  const [activeTab, setActiveTab] = useState<TaskFilterTab>('all');
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dropTargetTaskId, setDropTargetTaskId] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelWidth = useElementWidth(panelRef);
  const isCompactHeader =
    resolveToolbarDensity(panelWidth, TASKS_HEADER_DENSITY_POLICY, 'compact') === 'compact';

  // 键盘回车秒建
  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      const trimmed = inputText.trim();
      if (!trimmed) return;
      onAddTask(trimmed, activeTab === 'today');
      setInputText('');
    }
  };

  // 状态计数统计
  const counts = useMemo(() => {
    const total = tasks.length;
    const today = tasks.filter((t) => t.isToday || t.status === 'in_progress').length;
    const pending = tasks.filter((t) => t.status === 'todo' || t.status === 'in_progress').length;
    const done = tasks.filter((t) => t.status === 'done').length;
    return { all: total, today, pending, done };
  }, [tasks]);

  // 过滤后的任务集
  const filteredTasks = useMemo(() => {
    return tasks.filter((item) => {
      if (activeTab === 'today') {
        return item.isToday || item.status === 'in_progress';
      }
      if (activeTab === 'pending') {
        return item.status === 'todo' || item.status === 'in_progress';
      }
      if (activeTab === 'done') {
        return item.status === 'done';
      }
      return true;
    });
  }, [tasks, activeTab]);

  // 获取优先级静谧语义色标（零霓虹光晕）
  const getPriorityDot = (p: TaskPriority) => {
    switch (p) {
      case 'p1':
        return {
          title: '高优先级 (点击切换)',
          className: 'bg-[#e95454] shrink-0',
        };
      case 'p2':
        return {
          title: '中优先级 (点击切换)',
          className: 'bg-[#f4913a] shrink-0',
        };
      case 'p3':
      default:
        return {
          title: '低优先级 (点击切换)',
          className: 'bg-[#52aa6f] shrink-0',
        };
    }
  };

  // 拖拽换位逻辑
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

  return (
    <div
      ref={panelRef}
      className="flex-1 flex flex-col h-full overflow-hidden bg-canvas-default border-r border-border-default select-none min-w-0"
    >
      {/* 顶部标题与过滤控制栏：严格对齐 h-[49px] 水平基线，窄分栏自动紧凑防溢出 */}
      <div className="h-[49px] vk-split-gutter-x vk-header-bar flex items-center justify-between border-b border-border-subtle shrink-0 min-w-0 gap-2.5">
        <div className="flex items-center gap-2 shrink-0 min-w-0">
          <XuanshuTasksIcon tone="subtle" className="w-[17px] h-[17px] shrink-0" />
          <h2 className="text-[13px] font-semibold text-fg-primary tracking-tight shrink-0 whitespace-nowrap">
            待办清单
          </h2>
          {!isCompactHeader && (
            <span className="text-[11.5px] tabular-nums text-fg-muted shrink-0 whitespace-nowrap">
              {counts.pending} / {counts.all}
            </span>
          )}
        </div>

        {/* 精工内凹轨道分段过滤条 */}
        <div className="flex items-center gap-0.5 vk-track p-0.5 rounded-[8px] min-w-0 shrink overflow-x-auto no-scrollbar">
          {FILTER_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            const count = counts[tab.id];
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center py-1 rounded-[6px] text-[11.5px] font-medium transition-all shrink-0 whitespace-nowrap ${
                  isCompactHeader ? 'gap-1 px-1.5' : 'gap-1.5 px-2.5'
                } ${
                  isActive
                    ? 'vk-seg-active text-fg-primary'
                    : 'text-fg-muted hover:text-fg-primary border border-transparent'
                }`}
              >
                <span className="shrink-0">{tab.label}</span>
                <span
                  className={`text-[10px] tabular-nums px-1 rounded-[4px] shrink-0 ${
                    isActive ? 'bg-mist-active text-fg-primary' : 'text-fg-subtle'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 快捷录入条 */}
      <div className="vk-split-gutter-x pt-3 pb-2 shrink-0 min-w-0">
        <div className="relative flex items-center min-w-0">
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="添加待办任务，按 Enter 保存..."
            className="w-full h-9 pl-3 pr-9 rounded-[8px] vk-input text-[12.5px] min-w-0"
          />
          <button
            type="button"
            onClick={() => {
              const trimmed = inputText.trim();
              if (trimmed) {
                onAddTask(trimmed, activeTab === 'today');
                setInputText('');
              }
            }}
            disabled={!inputText.trim()}
            title="添加任务 (Enter)"
            className="absolute right-1.5 w-6 h-6 flex items-center justify-center rounded-[5px] bg-brand-primary hover:bg-brand-hover text-white disabled:bg-canvas-elevated disabled:text-fg-subtle disabled:pointer-events-none transition-colors shrink-0"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>
      </div>

      {/* 待办列表内容区 */}
      <div className="flex-1 overflow-y-auto vk-split-gutter-x py-2 space-y-1.5 min-w-0">
        {filteredTasks.length === 0 ? (
          <div className="h-44 flex flex-col items-center justify-center text-center">
            <span className="text-xs text-fg-muted shrink-0 whitespace-nowrap">
              暂无匹配待办事项
            </span>
          </div>
        ) : (
          filteredTasks.map((task) => {
            const isDone = task.status === 'done';
            const dot = getPriorityDot(task.priority);
            const isDragging = draggedTaskId === task.id;
            const isDropTarget = dropTargetTaskId === task.id;

            return (
              <div
                key={task.id}
                draggable
                onDragStart={(e) => {
                  if ((e.target as HTMLElement).closest('button')) {
                    e.preventDefault();
                    return;
                  }
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', task.id);
                  setDraggedTaskId(task.id);
                }}
                onDragEnd={() => {
                  setDraggedTaskId(null);
                  setDropTargetTaskId(null);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                }}
                onDragEnter={(e) => {
                  e.preventDefault();
                  if (draggedTaskId && draggedTaskId !== task.id) {
                    setDropTargetTaskId(task.id);
                  }
                }}
                onDragLeave={(e) => {
                  if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                  if (dropTargetTaskId === task.id) {
                    setDropTargetTaskId(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropTask(task.id);
                }}
                className={`group h-10 px-2.5 rounded-[8px] border transition-all flex items-center gap-2.5 min-w-0 cursor-grab active:cursor-grabbing ${
                  isDragging
                    ? 'opacity-35 border-dashed border-brand-primary bg-brand-subtle'
                    : isDropTarget
                    ? 'border-brand-primary bg-brand-subtle'
                    : isDone
                    ? 'bg-canvas-sidebar/55 border-border-subtle opacity-60'
                    : 'vk-tile'
                }`}
              >
                {/* 拖拽抓手图标 */}
                <div
                  title="按住拖拽调整顺序"
                  className="opacity-25 group-hover:opacity-75 hover:!opacity-100 p-0.5 -ml-0.5 text-fg-muted hover:text-fg-primary cursor-grab active:cursor-grabbing transition-opacity shrink-0"
                >
                  <GripVertical className="w-3.5 h-3.5 shrink-0" />
                </div>

                {/* 复选框 */}
                <button
                  type="button"
                  draggable={false}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => onToggleStatus(task.id)}
                  title={isDone ? '标记为未完成' : '标记为已完成'}
                  className={`w-4 h-4 rounded-[4px] shrink-0 flex items-center justify-center transition-colors cursor-pointer ${
                    isDone
                      ? 'bg-brand-primary border border-brand-primary text-white'
                      : 'border border-border-strong hover:border-brand-primary bg-canvas-inset'
                  }`}
                >
                  {isDone && <Check className="w-3 h-3 stroke-[2.5] shrink-0" />}
                </button>

                {/* 优先级色点 (点击切换) */}
                <button
                  type="button"
                  draggable={false}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => onCyclePriority(task.id)}
                  title={dot.title}
                  className="p-1 -m-1 rounded hover:bg-mist-hover transition-colors shrink-0 cursor-pointer"
                >
                  <span className={`block w-2 h-2 rounded-full ${dot.className}`} />
                </button>

                {/* 任务标题 */}
                <span
                  onClick={() => onToggleStatus(task.id)}
                  className={`flex-1 text-[12.5px] truncate select-none transition-colors min-w-0 ${
                    isDone
                      ? 'line-through text-fg-muted font-normal'
                      : 'text-fg-primary font-normal'
                  }`}
                >
                  {task.title}
                </span>

                {/* 今日标签 */}
                <button
                  type="button"
                  draggable={false}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => onToggleToday(task.id)}
                  title={task.isToday ? '移出今日安排' : '设为今日待办'}
                  className={`text-[10.5px] px-1.5 py-0.5 rounded-[5px] flex items-center gap-1 transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
                    task.isToday
                      ? 'bg-[#f27b13]/15 text-[#f6a762] border border-[#f27b13]/30'
                      : 'opacity-0 group-hover:opacity-100 text-fg-muted hover:text-fg-primary bg-mist-hover border border-transparent'
                  }`}
                >
                  <Calendar className="w-2.5 h-2.5 shrink-0" />
                  <span>今日</span>
                </button>

                {/* 删除按钮 */}
                <button
                  type="button"
                  draggable={false}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => onDeleteTask(task.id)}
                  title="删除任务"
                  className="opacity-0 group-hover:opacity-100 p-1 rounded-[5px] hover:bg-[#e95454]/15 hover:text-[#f29999] text-fg-muted transition-colors shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* 底部极简状态与清理栏 */}
      <div className="h-9 vk-split-gutter-x flex items-center justify-between border-t border-border-subtle bg-canvas-sidebar/50 shrink-0 text-[11px] text-fg-muted min-w-0">
        <span className="tabular-nums shrink-0 whitespace-nowrap">
          {counts.done > 0 ? `已完成 ${counts.done} 项` : '暂无已完成项'}
        </span>

        {counts.done > 0 && (
          <button
            type="button"
            onClick={onClearCompleted}
            className="flex items-center gap-1 px-2 py-0.5 rounded-[5px] text-[11px] text-fg-muted hover:text-[#f29999] hover:bg-[#e95454]/12 transition-colors shrink-0 whitespace-nowrap"
          >
            <CheckCircle2 className="w-3 h-3 shrink-0" />
            <span>清理已完成</span>
          </button>
        )}
      </div>
    </div>
  );
};
