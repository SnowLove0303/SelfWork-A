import React, { useState } from 'react';
import {
  Plus,
  Check,
  X,
  Edit2,
  Trash2,
  Palette,
  Sun,
  Layers,
  CheckCircle2,
  PanelLeftClose,
} from 'lucide-react';
import {
  TASK_LIST_COLOR_SPECS,
  type TaskActiveScope,
  type TaskList,
  type TaskListColor,
  type TaskSmartViewId,
} from '../../types/tasks.ts';
import type { TaskScopeCounts } from '../../utils/tasksEngine.ts';
import { XuanshuTasksIcon } from '../ui/XuanshuIcons.tsx';

interface TaskListsSidebarProps {
  width: number;
  isResizing: boolean;
  lists: TaskList[];
  activeScope: TaskActiveScope;
  counts: TaskScopeCounts;
  onSelectScope: (scope: TaskActiveScope) => void;
  onCreateList: (name: string, color: TaskListColor) => void;
  onRenameList: (listId: string, newName: string) => void;
  onCycleListColor: (listId: string) => void;
  onDeleteList: (listId: string) => void;
  onDropTaskToList: (taskId: string, targetListId: string) => void;
  onCollapse: () => void;
}

const SMART_VIEWS: readonly {
  id: TaskSmartViewId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  activeAccent: string;
  countKey: 'smartToday' | 'smartAllPending' | 'smartDone';
}[] = [
  {
    id: 'smart:today',
    label: '今日聚焦',
    icon: Sun,
    activeAccent: 'text-[#f6b868]',
    countKey: 'smartToday',
  },
  {
    id: 'smart:all',
    label: '全部待办',
    icon: Layers,
    activeAccent: 'text-[#6cbaff]',
    countKey: 'smartAllPending',
  },
  {
    id: 'smart:done',
    label: '已完成',
    icon: CheckCircle2,
    activeAccent: 'text-[#52cc92]',
    countKey: 'smartDone',
  },
];

function getColorDotClass(color: TaskListColor): string {
  return (
    TASK_LIST_COLOR_SPECS.find((s) => s.id === color)?.dotClass ||
    TASK_LIST_COLOR_SPECS[0].dotClass
  );
}

export const TaskListsSidebar: React.FC<TaskListsSidebarProps> = ({
  width,
  isResizing,
  lists,
  activeScope,
  counts,
  onSelectScope,
  onCreateList,
  onRenameList,
  onCycleListColor,
  onDeleteList,
  onDropTaskToList,
  onCollapse,
}) => {
  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<TaskListColor>('blue');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [dragOverListId, setDragOverListId] = useState<string | null>(null);

  const handleConfirmCreate = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    onCreateList(trimmed, newColor);
    setNewName('');
    setNewColor('blue');
    setIsCreating(false);
  };

  const handleConfirmRename = (listId: string) => {
    const trimmed = editingName.trim();
    if (trimmed) {
      onRenameList(listId, trimmed);
    }
    setRenamingId(null);
    setEditingName('');
  };

  return (
    <div
      style={{ width }}
      className={`vk-seam-r vk-sidebar-surface flex flex-col shrink-0 min-w-0 overflow-hidden select-none ${
        isResizing ? '' : 'transition-[width] duration-150'
      }`}
    >
      {/* 顶栏：严格对齐 49px 水平基线 */}
      <div className="h-[49px] px-3 vk-header-bar flex items-center justify-between border-b border-border-subtle shrink-0 min-w-0 gap-1">
        <div className="flex items-center gap-2 min-w-0">
          <XuanshuTasksIcon tone="subtle" className="w-[16px] h-[16px] shrink-0" />
          <h2 className="text-[13px] font-semibold text-fg-primary tracking-tight truncate">
            清单
          </h2>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setIsCreating((prev) => !prev);
              setNewName('');
            }}
            title="新建清单"
            className="flex items-center justify-center w-6 h-6 rounded-[6px] vk-btn-ghost cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onCollapse}
            title="收起清单栏"
            aria-label="收起清单栏"
            className="flex items-center justify-center w-6 h-6 rounded-[6px] vk-btn-ghost cursor-pointer"
          >
            <PanelLeftClose className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 行内新建清单输入框 */}
      {isCreating && (
        <div className="px-2.5 pt-2.5 space-y-1.5 shrink-0">
          <div className="flex items-center gap-1 p-1 rounded-[6px] bg-canvas-inset border border-brand-primary">
            <input
              type="text"
              autoFocus
              placeholder="清单名称..."
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleConfirmCreate();
                if (e.key === 'Escape') setIsCreating(false);
              }}
              className="w-full bg-transparent px-1.5 py-0.5 text-xs text-fg-primary placeholder-fg-muted outline-none min-w-0"
            />
            <button
              type="button"
              onClick={handleConfirmCreate}
              className="p-1 text-brand-primary hover:bg-mist-hover rounded-[4px] shrink-0 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setIsCreating(false)}
              className="p-1 text-fg-muted hover:text-fg-primary hover:bg-mist-hover rounded-[4px] shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-1.5 px-1">
            {TASK_LIST_COLOR_SPECS.map((spec) => (
              <button
                key={spec.id}
                type="button"
                title={spec.label}
                onClick={() => setNewColor(spec.id)}
                className={`w-4 h-4 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                  newColor === spec.id ? 'ring-1 ring-white/70 scale-110' : 'opacity-70 hover:opacity-100'
                }`}
              >
                <span className={`w-2.5 h-2.5 rounded-full ${spec.dotClass}`} />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 智能聚合视图 + 自定义多清单 */}
      <div className="flex-1 overflow-y-auto px-2 py-2.5 space-y-3 min-w-0">
        {/* 上半区：智能视图 */}
        <div className="space-y-0.5">
          {SMART_VIEWS.map((view) => {
            const isActive = activeScope === view.id;
            const Icon = view.icon;
            const count = counts[view.countKey];
            return (
              <button
                key={view.id}
                type="button"
                onClick={() => onSelectScope(view.id)}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-[7px] text-[12.5px] transition-all cursor-pointer ${
                  isActive
                    ? 'vk-seg-active text-fg-primary font-medium'
                    : 'border border-transparent text-fg-secondary hover:text-fg-primary hover:bg-mist-hover'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isActive ? view.activeAccent : 'text-fg-muted'
                    }`}
                  />
                  <span className="truncate">{view.label}</span>
                </div>
                <span className="text-[11px] tabular-nums text-fg-muted/80 px-1 shrink-0">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="h-px bg-border-subtle mx-1" />

        {/* 下半区：自定义多清单（支持任务拖拽移入） */}
        <div className="space-y-0.5">
          {lists.map((list) => {
            const isActive = activeScope === list.id;
            const isRenaming = renamingId === list.id;
            const isDragOver = dragOverListId === list.id;
            const count = counts.byListPending[list.id] ?? 0;

            return (
              <div
                key={list.id}
                onClick={() => onSelectScope(list.id)}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverListId !== list.id) setDragOverListId(list.id);
                }}
                onDragLeave={(e) => {
                  if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                  if (dragOverListId === list.id) setDragOverListId(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverListId(null);
                  const taskId =
                    e.dataTransfer.getData('application/x-selfwork-task') ||
                    e.dataTransfer.getData('text/plain');
                  if (taskId) {
                    onDropTaskToList(taskId, list.id);
                  }
                }}
                className={`group relative flex items-center justify-between px-2.5 py-1.5 rounded-[7px] cursor-pointer text-[12.5px] transition-all ${
                  isDragOver
                    ? 'ring-1 ring-brand-primary bg-brand-subtle text-fg-primary'
                    : isActive
                    ? 'vk-seg-active text-fg-primary font-medium'
                    : 'border border-transparent text-fg-secondary hover:text-fg-primary hover:bg-mist-hover'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${getColorDotClass(list.color)}`}
                  />
                  {isRenaming ? (
                    <input
                      type="text"
                      value={editingName}
                      autoFocus
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setEditingName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleConfirmRename(list.id);
                        if (e.key === 'Escape') setRenamingId(null);
                      }}
                      onBlur={() => handleConfirmRename(list.id)}
                      className="vk-input rounded-[4px] px-1.5 py-0.5 text-xs w-full min-w-0"
                    />
                  ) : (
                    <span className="truncate">{list.name}</span>
                  )}
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <span className="text-[11px] tabular-nums px-1 text-fg-muted/75 group-hover:hidden">
                    {count}
                  </span>
                  <div
                    className="hidden group-hover:flex items-center gap-0.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => onCycleListColor(list.id)}
                      title="切换色标"
                      className="p-0.5 text-fg-muted hover:text-fg-primary hover:bg-mist-hover rounded-[4px] cursor-pointer"
                    >
                      <Palette className="w-3 h-3" />
                    </button>
                    {!list.isDefault && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(list.id);
                            setEditingName(list.name);
                          }}
                          title="重命名清单"
                          className="p-0.5 text-fg-muted hover:text-fg-primary hover:bg-mist-hover rounded-[4px] cursor-pointer"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteList(list.id)}
                          title="删除清单（任务将迁回收集箱）"
                          className="p-0.5 text-fg-muted hover:text-[#f29999] hover:bg-[#e95454]/12 rounded-[4px] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
