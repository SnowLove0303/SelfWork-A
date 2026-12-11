import React, { useState } from 'react';
import {
  Check,
  Trash2,
  Calendar,
  GripVertical,
  ChevronDown,
  ListChecks,
  Plus,
  X,
  FileText,
} from 'lucide-react';
import {
  TASK_LIST_COLOR_SPECS,
  type TaskItem,
  type TaskList,
  type TaskPriority,
} from '../../types/tasks.ts';
import {
  getDueDateState,
  getLocalTodayIso,
  resolveFallbackListId,
  shiftIsoDate,
} from '../../utils/tasksEngine.ts';
import { Select } from '../ui/Select.tsx';

interface TaskItemRowProps {
  task: TaskItem;
  lists: TaskList[];
  showSourceListBadge: boolean;
  isExpanded: boolean;
  isDragging: boolean;
  isDropTarget: boolean;
  onToggleExpand: () => void;
  onToggleStatus: (id: string) => void;
  onCyclePriority: (id: string) => void;
  onToggleToday: (id: string) => void;
  onUpdateTask: (id: string, patch: Partial<TaskItem>) => void;
  onDeleteTask: (id: string) => void;
  onDragStartTask: (e: React.DragEvent, taskId: string) => void;
  onDragEndTask: () => void;
  onDragEnterTask: (taskId: string) => void;
  onDragLeaveTask: (e: React.DragEvent, taskId: string) => void;
  onDropOnTask: (targetTaskId: string) => void;
}

function getPriorityDot(p: TaskPriority) {
  switch (p) {
    case 'p1':
      return { title: '高优先级 (点击切换)', className: 'bg-intent-danger' };
    case 'p2':
      return { title: '中优先级 (点击切换)', className: 'bg-intent-warning' };
    case 'p3':
    default:
      return { title: '低优先级 (点击切换)', className: 'bg-intent-success' };
  }
}

export const TaskItemRow: React.FC<TaskItemRowProps> = ({
  task,
  lists,
  showSourceListBadge,
  isExpanded,
  isDragging,
  isDropTarget,
  onToggleExpand,
  onToggleStatus,
  onCyclePriority,
  onToggleToday,
  onUpdateTask,
  onDeleteTask,
  onDragStartTask,
  onDragEndTask,
  onDragEnterTask,
  onDragLeaveTask,
  onDropOnTask,
}) => {
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(task.title);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');

  const isDone = task.status === 'done';
  const dot = getPriorityDot(task.priority);
  const todayIso = getLocalTodayIso();
  const dueBadge = getDueDateState(task.dueDate, task.status, todayIso);
  const subtasks = task.subtasks || [];
  const doneSubtasks = subtasks.filter((s) => s.done).length;
  const fallbackListId = resolveFallbackListId(lists);
  const sourceList = lists.find((l) => l.id === (task.listId || fallbackListId));
  const sourceColor =
    TASK_LIST_COLOR_SPECS.find((s) => s.id === sourceList?.color) || TASK_LIST_COLOR_SPECS[0];

  const handleCommitTitle = () => {
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== task.title) {
      onUpdateTask(task.id, { title: trimmed });
    } else {
      setTitleDraft(task.title);
    }
    setIsEditingTitle(false);
  };

  const handleAddSubtask = () => {
    const trimmed = newSubtaskTitle.trim();
    if (!trimmed) return;
    const nextSubtasks = [
      ...subtasks,
      {
        id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        title: trimmed,
        done: false,
      },
    ];
    onUpdateTask(task.id, { subtasks: nextSubtasks });
    setNewSubtaskTitle('');
  };

  const handleToggleSubtask = (subId: string) => {
    const nextSubtasks = subtasks.map((s) =>
      s.id === subId ? { ...s, done: !s.done } : s
    );
    onUpdateTask(task.id, { subtasks: nextSubtasks });
  };

  const handleDeleteSubtask = (subId: string) => {
    const nextSubtasks = subtasks.filter((s) => s.id !== subId);
    onUpdateTask(task.id, { subtasks: nextSubtasks.length > 0 ? nextSubtasks : undefined });
  };

  const handleRemoveTag = (tagToRemove: string) => {
    const nextTags = (task.tags || []).filter((t) => t !== tagToRemove);
    onUpdateTask(task.id, { tags: nextTags.length > 0 ? nextTags : undefined });
  };

  return (
    <div
      draggable={!isEditingTitle}
      onDragStart={(e) => {
        if ((e.target as HTMLElement).closest('button, input, textarea, select')) {
          e.preventDefault();
          return;
        }
        onDragStartTask(e, task.id);
      }}
      onDragEnd={onDragEndTask}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
      }}
      onDragEnter={(e) => {
        e.preventDefault();
        onDragEnterTask(task.id);
      }}
      onDragLeave={(e) => onDragLeaveTask(e, task.id)}
      onDrop={(e) => {
        e.preventDefault();
        onDropOnTask(task.id);
      }}
      className={`group rounded-panel border transition-all min-w-0 overflow-hidden ${
        isDragging
          ? 'opacity-35 border-dashed border-brand-primary bg-brand-subtle'
          : isDropTarget
          ? 'border-brand-primary bg-brand-subtle'
          : isDone
          ? 'bg-canvas-sidebar/55 border-border-subtle opacity-65'
          : 'vk-tile'
      }`}
    >
      {/* 主单行区域 */}
      <div className="min-h-10 px-2.5 py-1.5 flex items-center gap-2 min-w-0 cursor-grab active:cursor-grabbing">
        {/* 拖拽抓手 */}
        <div
          title="拖拽排序或拖至左侧清单"
          className="opacity-25 group-hover:opacity-75 hover:!opacity-100 p-0.5 -ml-0.5 text-fg-muted hover:text-fg-primary shrink-0"
        >
          <GripVertical className="w-3.5 h-3.5 shrink-0" />
        </div>

        {/* 完成复选框 */}
        <button
          type="button"
          draggable={false}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => onToggleStatus(task.id)}
          title={isDone ? '标记为未完成' : '标记为已完成'}
          className={`w-4 h-4 rounded-micro shrink-0 flex items-center justify-center transition-colors cursor-pointer ${
            isDone
              ? 'bg-brand-primary border border-brand-primary text-white'
              : 'border border-border-strong hover:border-brand-primary bg-canvas-inset'
          }`}
        >
          {isDone && <Check className="w-3 h-3 stroke-[2.5] shrink-0" />}
        </button>

        {/* 优先级色点 */}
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

        {/* 标题（双击就地编辑） */}
        <div className="flex-1 min-w-0 flex items-center gap-2">
          {isEditingTitle ? (
            <input
              type="text"
              autoFocus
              draggable={false}
              value={titleDraft}
              onMouseDown={(e) => e.stopPropagation()}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={handleCommitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCommitTitle();
                if (e.key === 'Escape') {
                  setTitleDraft(task.title);
                  setIsEditingTitle(false);
                }
              }}
              className="w-full h-6 px-1.5 rounded-item vk-input text-ui-md min-w-0"
            />
          ) : (
            <span
              onDoubleClick={() => {
                setTitleDraft(task.title);
                setIsEditingTitle(true);
              }}
              onClick={onToggleExpand}
              title="点击展开详情，双击修改标题"
              className={`truncate text-ui-md select-none transition-colors cursor-pointer min-w-0 ${
                isDone ? 'line-through text-fg-muted' : 'text-fg-primary'
              }`}
            >
              {task.title}
            </span>
          )}

          {/* 极简元数据微标（仅存在附加信息时显现） */}
          {!isEditingTitle && (
            <div className="flex items-center gap-1.5 shrink-0">
              {showSourceListBadge && sourceList && (
                <span className="hidden sm:inline-flex items-center gap-1 text-ui-2xs px-1.5 py-0.5 rounded-micro bg-white/[0.04] text-fg-muted border border-white/[0.06] max-w-label-max truncate">
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${sourceColor.dotClass}`} />
                  <span className="truncate">{sourceList.name}</span>
                </span>
              )}

              {subtasks.length > 0 && (
                <span className="inline-flex items-center gap-1 text-ui-105 tabular-nums text-fg-muted px-1 py-0.5 rounded-micro bg-white/[0.04]">
                  <ListChecks className="w-2.5 h-2.5 shrink-0" />
                  <span>
                    {doneSubtasks}/{subtasks.length}
                  </span>
                </span>
              )}

              {dueBadge && (
                <span
                  className={`inline-flex items-center text-ui-105 tabular-nums px-1.5 py-0.5 rounded-micro border whitespace-nowrap ${
                    dueBadge.kind === 'overdue'
                      ? 'bg-intent-danger/[0.14] text-intent-danger-fg border-intent-danger-border/30'
                      : dueBadge.kind === 'today'
                      ? 'bg-intent-warning/[0.14] text-intent-warning-fg border-intent-warning-border/30'
                      : dueBadge.kind === 'tomorrow'
                      ? 'bg-brand-primary/[0.14] text-intent-info-fg border-brand-border/25'
                      : 'bg-white/[0.04] text-fg-muted border-white/[0.06]'
                  }`}
                >
                  {dueBadge.label}
                </span>
              )}

              {task.notes && !isExpanded && (
                <FileText className="w-3 h-3 text-fg-muted/75 shrink-0" aria-label="含备注" />
              )}

              {(task.tags || []).slice(0, 2).map((tag) => (
                <span
                  key={tag}
                  className="hidden md:inline-flex items-center text-ui-2xs px-1.5 py-0.5 rounded-micro bg-brand-primary/[0.12] text-intent-info-fg whitespace-nowrap"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* 右侧操作钮 */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            draggable={false}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => onToggleToday(task.id)}
            title={task.isToday ? '移出今日聚焦' : '加入今日聚焦'}
            className={`text-ui-105 px-1.5 py-0.5 rounded-item flex items-center gap-1 transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
              task.isToday
                ? 'bg-intent-warning/15 text-intent-warning-fg border border-intent-warning-border/30'
                : 'opacity-0 group-hover:opacity-100 text-fg-muted hover:text-fg-primary bg-mist-hover border border-transparent'
            }`}
          >
            <Calendar className="w-2.5 h-2.5 shrink-0" />
            <span>今日</span>
          </button>

          <button
            type="button"
            draggable={false}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={onToggleExpand}
            aria-expanded={isExpanded}
            title={isExpanded ? '收起详情' : '展开子任务与详情'}
            className={`p-1 rounded-item transition-colors shrink-0 cursor-pointer ${
              isExpanded
                ? 'text-fg-primary bg-mist-active'
                : 'opacity-40 group-hover:opacity-100 text-fg-muted hover:text-fg-primary hover:bg-mist-hover'
            }`}
          >
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-150 ${
                isExpanded ? 'rotate-180' : ''
              }`}
            />
          </button>

          <button
            type="button"
            draggable={false}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => onDeleteTask(task.id)}
            title="删除任务"
            className="opacity-0 group-hover:opacity-100 p-1 rounded-item hover:bg-intent-danger/15 hover:text-intent-danger-fg text-fg-muted transition-colors shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>
      </div>

      {/* 手风琴展开详情区 */}
      {isExpanded && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="border-t border-white/[0.05] px-3 py-2.5 bg-black/[0.16] space-y-2.5 cursor-default"
        >
          {/* 第一行：截止日期快捷选项 + 清单归属切换 */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-ui-xs">
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-fg-muted mr-0.5">截止</span>
              {[
                { label: '今天', val: todayIso },
                { label: '明天', val: shiftIsoDate(todayIso, 1) },
                { label: '下周', val: shiftIsoDate(todayIso, 7) },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() =>
                    onUpdateTask(task.id, {
                      dueDate: opt.val,
                      isToday: opt.val === todayIso ? true : task.isToday,
                    })
                  }
                  className={`h-6 px-2 rounded-item transition-colors cursor-pointer ${
                    task.dueDate === opt.val
                      ? 'bg-brand-subtle text-intent-info-fg border border-brand-border/60'
                      : 'vk-btn-ghost text-fg-secondary'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
              <input
                type="date"
                value={task.dueDate || ''}
                onChange={(e) =>
                  onUpdateTask(task.id, { dueDate: e.target.value || undefined })
                }
                aria-label="自定义截止日期"
                className="h-6 px-1.5 rounded-item vk-input text-ui-xs tabular-nums [color-scheme:dark]"
              />
              {task.dueDate && (
                <button
                  type="button"
                  onClick={() => onUpdateTask(task.id, { dueDate: undefined })}
                  title="清除截止日期"
                  className="h-6 w-6 rounded-item flex items-center justify-center text-fg-muted hover:text-fg-primary hover:bg-mist-hover cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-fg-muted">清单</span>
              <Select
                value={task.listId || fallbackListId}
                onValueChange={(nextListId) => onUpdateTask(task.id, { listId: nextListId })}
                ariaLabel="所属清单"
                triggerClassName="h-6 w-auto min-w-24 px-2 rounded-item text-ui-xs bg-canvas-inset text-fg-primary"
                options={lists.map((l) => ({ value: l.id, label: l.name }))}
              />
            </div>
          </div>

          {/* 标签芯片（可移除） */}
          {task.tags && task.tags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              {task.tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 text-ui-105 px-1.5 py-0.5 rounded-micro bg-brand-primary/[0.14] text-intent-info-fg"
                >
                  <span>#{tag}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tag)}
                    className="hover:text-white cursor-pointer"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* 子任务区 */}
          <div className="space-y-1">
            {subtasks.map((sub) => (
              <div
                key={sub.id}
                className="group/sub flex items-center gap-2 py-0.5 text-xs min-w-0"
              >
                <button
                  type="button"
                  onClick={() => handleToggleSubtask(sub.id)}
                  className={`w-3.5 h-3.5 rounded-xs shrink-0 flex items-center justify-center transition-colors cursor-pointer ${
                    sub.done
                      ? 'bg-intent-success border border-intent-success-border text-white'
                      : 'border border-border-strong hover:border-brand-primary bg-canvas-inset'
                  }`}
                >
                  {sub.done && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleSubtask(sub.id)}
                  className={`flex-1 min-w-0 text-left truncate cursor-pointer ${
                    sub.done ? 'line-through text-fg-muted' : 'text-fg-secondary'
                  }`}
                >
                  {sub.title}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteSubtask(sub.id)}
                  className="opacity-0 group-hover/sub:opacity-100 p-0.5 text-fg-muted hover:text-intent-danger-fg rounded cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}

            <div className="flex items-center gap-1.5 pt-0.5">
              <input
                type="text"
                value={newSubtaskTitle}
                onChange={(e) => setNewSubtaskTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddSubtask();
                }}
                placeholder="添加子任务，按 Enter..."
                className="flex-1 h-7 px-2 rounded-item vk-input text-ui-115 min-w-0"
              />
              <button
                type="button"
                disabled={!newSubtaskTitle.trim()}
                onClick={handleAddSubtask}
                title="添加子任务"
                className="h-7 w-7 rounded-item vk-btn flex items-center justify-center disabled:opacity-40 shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* 备注输入框 */}
          <textarea
            rows={2}
            value={task.notes || ''}
            onChange={(e) => onUpdateTask(task.id, { notes: e.target.value || undefined })}
            placeholder="补充备注..."
            className="w-full px-2 py-1.5 rounded-control vk-input text-ui-115 leading-relaxed resize-y select-text"
          />
        </div>
      )}
    </div>
  );
};
