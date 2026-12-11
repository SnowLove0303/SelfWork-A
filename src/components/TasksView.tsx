import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import {
  type MemoItem,
  type TaskActiveScope,
  type TaskItem,
  type TaskListColor,
  type TaskPriority,
  type TaskStatus,
  type TasksStorageData,
} from '../types/tasks.ts';
import { INITIAL_TASKS, INITIAL_MEMOS } from './tasks/initialData.ts';
import { TaskListsSidebar } from './tasks/TaskListsSidebar.tsx';
import { TasksPanel, type NewTaskPayload } from './tasks/TasksPanel.tsx';
import { MemoBoard } from './tasks/MemoBoard.tsx';
import { PanelResizeHandle } from './ui/PanelResizeHandle.tsx';
import {
  useElementWidth,
  useResizablePanel,
  useResizableSplitRatio,
} from '../hooks/useResizablePanel.ts';
import {
  loadTasksStorage,
  saveTasksStorage,
  loadMemos,
  saveMemos,
  TASKS_STORAGE_KEY,
  TASKS_STORAGE_KEY_V2,
  TASKS_INIT_KEY,
  MEMOS_STORAGE_KEY,
  MEMOS_INIT_KEY,
} from '../services/db.ts';
import {
  computeTaskCounts,
  createDefaultTasksStorage,
  createTaskListInStorage,
  deleteTaskListSafely,
  extractTasksFromMemo,
  isSmartViewScope,
  moveTaskToList,
  normalizeTasksStorage,
  renameTaskListInStorage,
  resolveFallbackListId,
  setTaskListColorInStorage,
} from '../utils/tasksEngine.ts';

interface ToastState {
  message: string;
  undoLabel?: string;
  onUndo?: () => void;
}

function readInitialTasksStorage(): TasksStorageData {
  try {
    const rawV2 = localStorage.getItem(TASKS_STORAGE_KEY_V2);
    if (rawV2) {
      return normalizeTasksStorage(JSON.parse(rawV2));
    }
    const isInit = localStorage.getItem(TASKS_INIT_KEY);
    const saved = localStorage.getItem(TASKS_STORAGE_KEY);
    if (isInit === 'true' && saved !== null) {
      const parsed = JSON.parse(saved);
      return createDefaultTasksStorage(Array.isArray(parsed) ? parsed : []);
    }
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return createDefaultTasksStorage(parsed);
      }
    }
  } catch {
    // 容错降级
  }
  return createDefaultTasksStorage(INITIAL_TASKS);
}

export const TasksView: React.FC = () => {
  // 1. 多清单待办存储 V2（瞬时缓存水合 + SQLite 权威同步）
  const [tasksStorage, setTasksStorage] = useState<TasksStorageData>(readInitialTasksStorage);

  // 2. 便签数据
  const [memos, setMemos] = useState<MemoItem[]>(() => {
    try {
      const isInit = localStorage.getItem(MEMOS_INIT_KEY);
      const saved = localStorage.getItem(MEMOS_STORAGE_KEY);
      if (isInit === 'true' && saved !== null) {
        const parsed = JSON.parse(saved);
        return Array.isArray(parsed) ? parsed : [];
      }
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // 容错降级
    }
    return INITIAL_MEMOS;
  });

  const [isHydrated, setIsHydrated] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const memosRef = useRef<MemoItem[]>(memos);
  const isHydratedRef = useRef(false);
  const hasPendingMemoSaveRef = useRef(false);

  memosRef.current = memos;
  isHydratedRef.current = isHydrated;

  const showToast = useCallback(
    (
      message: string,
      options?: { durationMs?: number; undoLabel?: string; onUndo?: () => void }
    ) => {
      setToast({
        message,
        undoLabel: options?.undoLabel,
        onUndo: options?.onUndo,
      });
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      const durationMs = options?.durationMs ?? (options?.onUndo ? 5000 : 2400);
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, durationMs);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // 挂载时从 SQLite 权威水合
  useEffect(() => {
    let isMounted = true;
    Promise.all([loadTasksStorage(), loadMemos()]).then(([fetchedStorage, fetchedMemos]) => {
      if (isMounted) {
        setTasksStorage(fetchedStorage);
        setMemos(fetchedMemos);
        setIsHydrated(true);
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  // 防抖持久化 V2 多清单待办
  useEffect(() => {
    if (!isHydrated) return;
    const timer = setTimeout(() => {
      saveTasksStorage(tasksStorage);
    }, 300);
    return () => clearTimeout(timer);
  }, [tasksStorage, isHydrated]);

  // 防抖持久化便签（并在组件卸载时刷盘未落盘的改动，防止快速切页丢失便签格式）
  useEffect(() => {
    if (!isHydrated) return;
    hasPendingMemoSaveRef.current = true;
    const timer = setTimeout(() => {
      hasPendingMemoSaveRef.current = false;
      saveMemos(memos);
    }, 300);
    return () => clearTimeout(timer);
  }, [memos, isHydrated]);

  useEffect(() => {
    return () => {
      if (isHydratedRef.current && hasPendingMemoSaveRef.current) {
        hasPendingMemoSaveRef.current = false;
        saveMemos(memosRef.current);
      }
    };
  }, []);

  const commitTasksStorage = useCallback(
    (updater: (prev: TasksStorageData) => TasksStorageData) => {
      setTasksStorage((prev) => {
        const next = updater(prev);
        saveTasksStorage(next);
        return next;
      });
    },
    []
  );

  // ==================== 多清单操作管线 ====================

  const handleSelectScope = (scope: TaskActiveScope) => {
    commitTasksStorage((prev) => ({ ...prev, activeScope: scope }));
  };

  const handleCreateList = (name: string, color: TaskListColor) => {
    const now = Date.now();
    const idSuffix = Math.random().toString(36).slice(2, 6);
    commitTasksStorage(
      (prev) => createTaskListInStorage(prev, name, color, now, idSuffix).nextStorage
    );
  };

  const handleRenameList = (listId: string, newName: string) => {
    commitTasksStorage((prev) => renameTaskListInStorage(prev, listId, newName));
  };

  const handleSetListColor = (listId: string, color: TaskListColor) => {
    commitTasksStorage((prev) => setTaskListColorInStorage(prev, listId, color));
  };

  const handleDeleteList = (listId: string) => {
    const previousSnapshot = tasksStorage;
    const result = deleteTaskListSafely(previousSnapshot, listId);
    if (!result.deletedList) {
      showToast('至少保留一个清单');
      return;
    }

    const deletedName = result.deletedList.name;
    commitTasksStorage(() => result.nextStorage);
    showToast(
      result.movedCount > 0
        ? `已删除「${deletedName}」，${result.movedCount} 项任务已迁至「${result.targetListName}」`
        : `已删除清单「${deletedName}」`,
      {
        durationMs: 5000,
        undoLabel: '撤销',
        onUndo: () => {
          commitTasksStorage(() => previousSnapshot);
          showToast(`已恢复清单「${deletedName}」`);
        },
      }
    );
  };

  const handleDropTaskToList = (taskId: string, targetListId: string) => {
    const targetList = tasksStorage.lists.find((l) => l.id === targetListId);
    commitTasksStorage((prev) => ({
      ...prev,
      tasks: moveTaskToList(prev.tasks, taskId, targetListId),
    }));
    if (targetList) {
      showToast(`已移入「${targetList.name}」`);
    }
  };

  // ==================== 待办操作管线 ====================

  const handleAddTask = (payload: NewTaskPayload) => {
    const fallbackId = resolveFallbackListId(tasksStorage.lists);
    const newTask: TaskItem = {
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: payload.title,
      status: 'todo',
      priority: payload.priority,
      listId: payload.listId || fallbackId,
      isToday: payload.isToday,
      dueDate: payload.dueDate,
      tags: payload.tags,
      createdAt: Date.now(),
    };
    commitTasksStorage((prev) => ({
      ...prev,
      tasks: [newTask, ...prev.tasks],
    }));
  };

  const handleUpdateTask = (id: string, patch: Partial<TaskItem>) => {
    setTasksStorage((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
  };

  const handleToggleStatus = (id: string) => {
    commitTasksStorage((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => {
        if (t.id !== id) return t;
        const nextStatus: TaskStatus = t.status === 'done' ? 'todo' : 'done';
        return {
          ...t,
          status: nextStatus,
          completedAt: nextStatus === 'done' ? Date.now() : undefined,
        };
      }),
    }));
  };

  const handleCyclePriority = (id: string) => {
    const cycleMap: Record<TaskPriority, TaskPriority> = {
      p1: 'p2',
      p2: 'p3',
      p3: 'p1',
    };
    commitTasksStorage((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === id ? { ...t, priority: cycleMap[t.priority] } : t
      ),
    }));
  };

  const handleToggleToday = (id: string) => {
    commitTasksStorage((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, isToday: !t.isToday } : t)),
    }));
  };

  const handleDeleteTask = (id: string) => {
    commitTasksStorage((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== id),
    }));
  };

  const handleClearCompleted = () => {
    commitTasksStorage((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.status !== 'done'),
    }));
  };

  const handleReorderTasks = (newTasks: TaskItem[]) => {
    commitTasksStorage((prev) => ({ ...prev, tasks: newTasks }));
  };

  // ==================== 便签操作管线与便签转待办联动 ====================

  const handleAddMemo = () => {
    const newMemo: MemoItem = {
      id: `memo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: '',
      content: '',
      isPinned: false,
      theme: 'neutral',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setMemos((prev) => {
      const next = [newMemo, ...prev];
      saveMemos(next);
      return next;
    });
  };

  const handleUpdateMemo = (id: string, updates: Partial<MemoItem>) => {
    setMemos((prev) =>
      prev.map((m) => (m.id === id ? { ...m, ...updates, updatedAt: Date.now() } : m))
    );
  };

  const handleDeleteMemo = (id: string) => {
    setMemos((prev) => {
      const next = prev.filter((m) => m.id !== id);
      saveMemos(next);
      return next;
    });
  };

  const handleReorderMemos = (newMemos: MemoItem[]) => {
    setMemos(newMemos);
    saveMemos(newMemos);
  };

  const handleConvertMemoToTasks = (memo: MemoItem): number => {
    const drafts = extractTasksFromMemo(memo);
    if (drafts.length === 0) {
      showToast('便签内容为空，无法转为待办');
      return 0;
    }

    const fallbackId = resolveFallbackListId(tasksStorage.lists);
    const targetListId = isSmartViewScope(tasksStorage.activeScope)
      ? fallbackId
      : tasksStorage.activeScope;
    const targetListName =
      tasksStorage.lists.find((l) => l.id === targetListId)?.name ||
      tasksStorage.lists[0]?.name ||
      '清单';
    const markToday = tasksStorage.activeScope === 'smart:today';
    const baseNow = Date.now();

    const createdTasks: TaskItem[] = drafts.map((d, idx) => ({
      id: `task-${baseNow + idx}-${Math.random().toString(36).slice(2, 6)}`,
      title: d.title,
      notes: d.notes,
      status: 'todo',
      priority: 'p2',
      listId: targetListId,
      isToday: markToday,
      createdAt: baseNow + idx,
    }));

    commitTasksStorage((prev) => ({
      ...prev,
      tasks: [...createdTasks, ...prev.tasks],
    }));

    showToast(`已转入「${targetListName}」${createdTasks.length} 条待办`);
    return createdTasks.length;
  };

  // ==================== 三栏宽度守恒伸缩布局 ====================

  const outerContainerRef = useRef<HTMLDivElement>(null);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const outerWidth = useElementWidth(outerContainerRef);
  const [listsSidebarCollapsed, setListsSidebarCollapsed] = useState<boolean>(
    () => typeof window !== 'undefined' && window.innerWidth < 1180
  );
  const prevOuterWidthRef = useRef<number>(0);

  // 容器宽度跨越窄窗临界点时平滑联动收起/展开清单栏，保住主舞台与右侧呼吸空间
  useEffect(() => {
    if (outerWidth <= 0) return;
    const prev = prevOuterWidthRef.current;
    if (prev === 0) {
      if (outerWidth < 1000) setListsSidebarCollapsed(true);
    } else if (outerWidth < 940 && prev >= 940) {
      setListsSidebarCollapsed(true);
    } else if (outerWidth >= 1080 && prev < 940) {
      setListsSidebarCollapsed(false);
    }
    prevOuterWidthRef.current = outerWidth;
  }, [outerWidth]);

  const listsSidebarResize = useResizablePanel({
    id: 'tasks-lists-sidebar',
    defaultWidth: 184,
    minWidth: 152,
    maxWidth: 256,
    containerRef: outerContainerRef,
    minRemainingWidth: 620,
    direction: 'right',
    disabled: listsSidebarCollapsed,
  });

  const tasksSplit = useResizableSplitRatio({
    id: 'tasks-split-ratio',
    defaultRatio: 58,
    minRatio: 36,
    maxRatio: 74,
    minLeftPx: 340,
    minRightPx: 260,
    containerRef: splitContainerRef,
  });

  const scopeCounts = useMemo(
    () => computeTaskCounts(tasksStorage.tasks, tasksStorage.lists),
    [tasksStorage.tasks, tasksStorage.lists]
  );

  return (
    <div
      ref={outerContainerRef}
      className="relative flex-1 flex h-full w-full overflow-hidden min-w-0"
    >
      {/* 左栏：可折叠/可伸缩多清单侧栏 */}
      {!listsSidebarCollapsed && (
        <>
          <TaskListsSidebar
            width={listsSidebarResize.width}
            isResizing={listsSidebarResize.isDragging}
            lists={tasksStorage.lists}
            activeScope={tasksStorage.activeScope}
            counts={scopeCounts}
            onSelectScope={handleSelectScope}
            onCreateList={handleCreateList}
            onRenameList={handleRenameList}
            onSetListColor={handleSetListColor}
            onDeleteList={handleDeleteList}
            onDropTaskToList={handleDropTaskToList}
            onCollapse={() => setListsSidebarCollapsed(true)}
          />
          <PanelResizeHandle
            isDragging={listsSidebarResize.isDragging}
            onPointerDown={listsSidebarResize.handlePointerDown}
            onDoubleClick={listsSidebarResize.resetWidth}
            onKeyDown={listsSidebarResize.handleKeyDown}
            ariaLabel="调整待办清单侧栏宽度"
          />
        </>
      )}

      {/* 中右双栏容器：待办清单 + 灵感便签（100% 宽度守恒） */}
      <div
        ref={splitContainerRef}
        className="flex-1 flex h-full overflow-hidden min-w-0"
      >
        <div
          style={{ flex: `0 0 ${tasksSplit.ratio}%` }}
          className="h-full flex flex-col min-w-0 overflow-hidden"
        >
          <TasksPanel
            tasks={tasksStorage.tasks}
            lists={tasksStorage.lists}
            activeScope={tasksStorage.activeScope}
            isListsSidebarCollapsed={listsSidebarCollapsed}
            onExpandListsSidebar={() => setListsSidebarCollapsed(false)}
            onAddTask={handleAddTask}
            onUpdateTask={handleUpdateTask}
            onToggleStatus={handleToggleStatus}
            onCyclePriority={handleCyclePriority}
            onToggleToday={handleToggleToday}
            onDeleteTask={handleDeleteTask}
            onClearCompleted={handleClearCompleted}
            onReorderTasks={handleReorderTasks}
          />
        </div>

        <PanelResizeHandle
          isDragging={tasksSplit.isDragging}
          onPointerDown={tasksSplit.handlePointerDown}
          onDoubleClick={tasksSplit.resetRatio}
          onKeyDown={tasksSplit.handleKeyDown}
          ariaLabel="调整待办清单与灵感便签宽度比例"
        />

        <div className="flex-1 h-full flex flex-col min-w-0 overflow-hidden">
          <MemoBoard
            memos={memos}
            onAddMemo={handleAddMemo}
            onUpdateMemo={handleUpdateMemo}
            onDeleteMemo={handleDeleteMemo}
            onReorderMemos={handleReorderMemos}
            onConvertMemoToTasks={handleConvertMemoToTasks}
          />
        </div>
      </div>

      {/* 跨栏协同操作轻提示（经 Portal 挂载至 body，支持删除清单 5 秒一键撤销） */}
      {toast &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 pointer-events-none select-none">
            <div className="pointer-events-auto flex items-center gap-2.5 px-3 py-1.5 rounded-panel vk-surface-popover text-xs text-fg-primary">
              <Check className="w-3.5 h-3.5 text-intent-success shrink-0" />
              <span>{toast.message}</span>
              {toast.onUndo && (
                <button
                  type="button"
                  onClick={toast.onUndo}
                  className="ml-0.5 px-2 py-0.5 rounded-item text-ui-115 font-medium text-intent-info-fg bg-brand-primary/[0.14] hover:bg-brand-primary/[0.24] border border-brand-border/30 transition-colors cursor-pointer shrink-0"
                >
                  {toast.undoLabel || '撤销'}
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
