import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus,
  Check,
  X,
  Edit2,
  Trash2,
  MoreVertical,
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
  onSetListColor: (listId: string, color: TaskListColor) => void;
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
    activeAccent: 'text-intent-warning-fg',
    countKey: 'smartToday',
  },
  {
    id: 'smart:all',
    label: '全部待办',
    icon: Layers,
    activeAccent: 'text-brand-sky',
    countKey: 'smartAllPending',
  },
  {
    id: 'smart:done',
    label: '已完成',
    icon: CheckCircle2,
    activeAccent: 'text-intent-success-fg',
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
  onSetListColor,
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
  const [contextMenu, setContextMenu] = useState<{
    listId: string;
    x: number;
    y: number;
  } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const openMenuForList = useCallback((listId: string, rawX: number, rawY: number) => {
    const MENU_WIDTH = 176;
    const MENU_HEIGHT = 152;
    const x = Math.max(8, Math.min(rawX, window.innerWidth - MENU_WIDTH - 8));
    const y = Math.max(8, Math.min(rawY, window.innerHeight - MENU_HEIGHT - 8));
    setContextMenu({ listId, x, y });
  }, []);

  useEffect(() => {
    if (!contextMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (menuRef.current?.contains(target)) return;
      if (target?.closest('[data-list-menu-trigger]')) return;
      setContextMenu(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    const handleResize = () => setContextMenu(null);

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [contextMenu]);

  const menuList = contextMenu
    ? lists.find((l) => l.id === contextMenu.listId) ?? null
    : null;
  const canDeleteList = lists.length > 1;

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
      <div className="h-header px-3 vk-header-bar flex items-center justify-between border-b border-border-subtle shrink-0 min-w-0 gap-1">
        <div className="flex items-center gap-2 min-w-0">
          <XuanshuTasksIcon tone="subtle" className="w-4 h-4 shrink-0" />
          <h2 className="text-ui font-semibold text-fg-primary tracking-tight truncate">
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
            className="flex items-center justify-center w-6 h-6 rounded-control vk-btn-ghost cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onCollapse}
            title="收起清单栏"
            aria-label="收起清单栏"
            className="flex items-center justify-center w-6 h-6 rounded-control vk-btn-ghost cursor-pointer"
          >
            <PanelLeftClose className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 行内新建清单输入框 */}
      {isCreating && (
        <div className="px-2.5 pt-2.5 space-y-1.5 shrink-0">
          <div className="flex items-center gap-1 p-1 rounded-control bg-canvas-inset border border-brand-primary">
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
              className="p-1 text-brand-primary hover:bg-mist-hover rounded-micro shrink-0 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setIsCreating(false)}
              className="p-1 text-fg-muted hover:text-fg-primary hover:bg-mist-hover rounded-micro shrink-0 cursor-pointer"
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
      <div
        onScroll={() => {
          if (contextMenu) setContextMenu(null);
        }}
        className="flex-1 overflow-y-auto px-2 py-2.5 space-y-3 min-w-0"
      >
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
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-track text-ui-md transition-all cursor-pointer ${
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
                <span className="text-ui-xs tabular-nums text-fg-muted/80 px-1 shrink-0">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="h-px bg-border-subtle mx-1" />

        {/* 下半区：自定义多清单（支持任务拖拽移入 + 右键/菜单操作） */}
        <div className="space-y-0.5">
          {lists.map((list) => {
            const isActive = activeScope === list.id;
            const isRenaming = renamingId === list.id;
            const isDragOver = dragOverListId === list.id;
            const isMenuOpen = contextMenu?.listId === list.id;
            const count = counts.byListPending[list.id] ?? 0;

            return (
              <div
                key={list.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectScope(list.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectScope(list.id);
                  }
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  openMenuForList(list.id, e.clientX, e.clientY);
                }}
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
                className={`group relative flex items-center justify-between px-2.5 py-1.5 rounded-track cursor-pointer text-ui-md transition-all ${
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
                      className="vk-input rounded-micro px-1.5 py-0.5 text-xs w-full min-w-0"
                    />
                  ) : (
                    <span className="truncate">{list.name}</span>
                  )}
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <span className="text-ui-xs tabular-nums px-1 text-fg-muted/75">
                    {count}
                  </span>
                  <button
                    type="button"
                    data-list-menu-trigger={list.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (contextMenu?.listId === list.id) {
                        setContextMenu(null);
                        return;
                      }
                      const rect = e.currentTarget.getBoundingClientRect();
                      openMenuForList(list.id, rect.right + 6, rect.top - 4);
                    }}
                    title="清单操作（或右键点击）"
                    aria-label={`操作清单 ${list.name}`}
                    aria-haspopup="menu"
                    aria-expanded={isMenuOpen}
                    className={`w-5 h-5 rounded-item flex items-center justify-center transition-all cursor-pointer ${
                      isMenuOpen
                        ? 'opacity-100 bg-mist-active text-fg-primary'
                        : isActive
                        ? 'opacity-70 hover:opacity-100 text-fg-muted hover:text-fg-primary hover:bg-mist-hover'
                        : 'opacity-0 group-hover:opacity-100 focus:opacity-100 text-fg-muted hover:text-fg-primary hover:bg-mist-hover'
                    }`}
                  >
                    <MoreVertical className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 视口防裁切浮动操作菜单（通过 Portal 挂载至 body，彻底脱离侧栏 backdrop-filter / overflow-hidden 裁切） */}
      {contextMenu &&
        menuList &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={`清单「${menuList.name}」操作菜单`}
            style={{ left: contextMenu.x, top: contextMenu.y }}
            className="fixed z-50 w-menu rounded-surface vk-surface-popover p-1.5 text-xs select-none"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setRenamingId(menuList.id);
                setEditingName(menuList.name);
                setContextMenu(null);
              }}
              className="w-full flex items-center gap-2 px-2 py-1.5 rounded-control text-fg-primary hover:bg-mist-hover transition-colors cursor-pointer"
            >
              <Edit2 className="w-3.5 h-3.5 text-fg-muted shrink-0" />
              <span>重命名</span>
            </button>

            <div
              role="group"
              aria-label="选择清单色标"
              className="px-2 py-1.5 flex items-center justify-between gap-1"
            >
              {TASK_LIST_COLOR_SPECS.map((spec) => {
                const isSelected = menuList.color === spec.id;
                return (
                  <button
                    key={spec.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    title={spec.label}
                    onClick={() => {
                      onSetListColor(menuList.id, spec.id);
                      setContextMenu(null);
                    }}
                    className={`w-5 h-5 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                      isSelected
                        ? 'ring-1 ring-white/80 bg-white/[0.08] scale-105'
                        : 'opacity-75 hover:opacity-100 hover:scale-110'
                    }`}
                  >
                    <span className={`w-2.5 h-2.5 rounded-full ${spec.dotClass}`} />
                  </button>
                );
              })}
            </div>

            <div className="h-px bg-border-subtle my-1 mx-1" />

            <button
              type="button"
              role="menuitem"
              disabled={!canDeleteList}
              title={
                canDeleteList
                  ? '删除清单（任务将自动迁至其他清单）'
                  : '至少保留一个清单'
              }
              onClick={() => {
                if (!canDeleteList) return;
                const targetId = menuList.id;
                setContextMenu(null);
                onDeleteList(targetId);
              }}
              className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-control transition-colors ${
                canDeleteList
                  ? 'text-intent-danger-fg hover:bg-intent-danger/[0.14] cursor-pointer'
                  : 'text-fg-muted/45 cursor-not-allowed'
              }`}
            >
              <span className="flex items-center gap-2">
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>删除清单</span>
              </span>
              {!canDeleteList && (
                <span className="text-ui-2xs text-fg-muted/60 shrink-0">至少留 1 个</span>
              )}
            </button>
          </div>,
          document.body
        )}
    </div>
  );
};
