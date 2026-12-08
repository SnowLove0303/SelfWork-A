/**
 * L2 Pure MindMap <-> Workbench Tasks Bidirectional Sync Engine (Zero DB imports, IoC).
 */

import type { MindMapNode } from '../../types/mindmap.ts';
import {
  DEFAULT_TASK_LIST_ID,
  type TaskItem,
  type TaskPriority,
  type TaskStatus,
  type TasksStorageData,
} from '../../types/tasks.ts';
import { cloneValue } from './treeOps.ts';

export function buildMindMapSyncTag(docId: string, nodeId: string): string {
  return `mm:${docId}:${nodeId}`;
}

function mapMindMapPriorityToTask(p?: number): TaskPriority {
  if (!p || p <= 2) return 'p1';
  if (p <= 4) return 'p2';
  return 'p3';
}

function mapMindMapStatusToTask(status: 'todo' | 'doing' | 'done'): TaskStatus {
  if (status === 'done') return 'done';
  if (status === 'doing') return 'in_progress';
  return 'todo';
}

function mapTaskStatusToMindMap(status: TaskStatus): 'todo' | 'doing' | 'done' {
  if (status === 'done') return 'done';
  if (status === 'in_progress') return 'doing';
  return 'todo';
}

export interface MindMapTaskPushResult {
  nextTasksStorage: TasksStorageData;
  nextRoot: MindMapNode;
  createdCount: number;
  updatedCount: number;
}

export function pushMindMapTasksToWorkbenchData(
  docId: string,
  docTitle: string,
  root: MindMapNode,
  storage: TasksStorageData,
  now = Date.now()
): MindMapTaskPushResult {
  const nextRoot = cloneValue(root);
  const nextTasks: TaskItem[] = storage.tasks.map((t) => ({
    ...t,
    tags: t.tags ? [...t.tags] : undefined,
  }));
  const defaultListId =
    storage.lists.find((l) => l.id === DEFAULT_TASK_LIST_ID)?.id ??
    storage.lists[0]?.id ??
    DEFAULT_TASK_LIST_ID;

  let createdCount = 0;
  let updatedCount = 0;

  const walk = (node: MindMapNode) => {
    if (node.task || node.todo) {
      const linkTag = buildMindMapSyncTag(docId, node.id);
      const status = node.task
        ? mapMindMapStatusToTask(node.task.status)
        : node.todo?.checked
        ? 'done'
        : 'todo';
      const priority = mapMindMapPriorityToTask(node.task?.priority);
      const dueDate = node.task?.endDate;
      const existingIdx = nextTasks.findIndex(
        (t) =>
          (node.task?.syncedTaskId && t.id === node.task.syncedTaskId) ||
          Boolean(t.tags?.includes(linkTag))
      );

      if (existingIdx >= 0) {
        const cur = nextTasks[existingIdx];
        const mergedTags = Array.from(
          new Set([...(cur.tags ?? []), linkTag, ...(node.labels ?? [])])
        );
        nextTasks[existingIdx] = {
          ...cur,
          title: node.title || cur.title,
          status,
          priority,
          dueDate: dueDate ?? cur.dueDate,
          notes: node.note ?? cur.notes,
          tags: mergedTags,
          completedAt: status === 'done' ? cur.completedAt ?? now : undefined,
        };
        if (node.task) node.task.syncedTaskId = cur.id;
        updatedCount += 1;
      } else {
        const newId = `mm-task-${now}-${Math.random().toString(36).slice(2, 6)}`;
        const newItem: TaskItem = {
          id: newId,
          title: node.title || '导图任务',
          status,
          priority,
          listId: defaultListId,
          isToday: status !== 'done',
          dueDate,
          notes: node.note ? `[导图: ${docTitle}]\n${node.note}` : `[导图: ${docTitle}]`,
          tags: Array.from(new Set([linkTag, '导图', ...(node.labels ?? [])])),
          createdAt: now,
          ...(status === 'done' ? { completedAt: now } : {}),
        };
        nextTasks.unshift(newItem);
        if (node.task) {
          node.task.syncedTaskId = newId;
        } else {
          node.task = {
            status: node.todo?.checked ? 'done' : 'todo',
            progress: node.todo?.checked ? 100 : 0,
            syncedTaskId: newId,
          };
        }
        createdCount += 1;
      }
    }
    for (const c of node.children ?? []) walk(c);
  };

  walk(nextRoot);

  return {
    nextTasksStorage: {
      ...storage,
      tasks: nextTasks,
    },
    nextRoot,
    createdCount,
    updatedCount,
  };
}

export interface MindMapTaskPullResult {
  nextRoot: MindMapNode;
  updatedCount: number;
}

export function pullWorkbenchTasksToMindMapRoot(
  docId: string,
  root: MindMapNode,
  storage: TasksStorageData
): MindMapTaskPullResult {
  const nextRoot = cloneValue(root);
  let updatedCount = 0;

  const walk = (node: MindMapNode) => {
    if (node.task || node.todo) {
      const linkTag = buildMindMapSyncTag(docId, node.id);
      const hit = storage.tasks.find(
        (t) =>
          (node.task?.syncedTaskId && t.id === node.task.syncedTaskId) ||
          Boolean(t.tags?.includes(linkTag))
      );
      if (hit) {
        const mappedStatus = mapTaskStatusToMindMap(hit.status);
        let changed = false;
        if (node.task) {
          if (node.task.status !== mappedStatus) {
            node.task.status = mappedStatus;
            if (mappedStatus === 'done') node.task.progress = 100;
            else if (
              mappedStatus === 'doing' &&
              (!node.task.progress || node.task.progress === 0 || node.task.progress === 100)
            ) {
              node.task.progress = 50;
            } else if (mappedStatus === 'todo' && node.task.progress === 100) {
              node.task.progress = 0;
            }
            changed = true;
          }
          if (hit.dueDate && node.task.endDate !== hit.dueDate) {
            node.task.endDate = hit.dueDate;
            changed = true;
          }
          node.task.syncedTaskId = hit.id;
        }
        if (node.todo) {
          const shouldCheck = mappedStatus === 'done';
          if (node.todo.checked !== shouldCheck) {
            node.todo.checked = shouldCheck;
            changed = true;
          }
        }
        if (changed) updatedCount += 1;
      }
    }
    for (const c of node.children ?? []) walk(c);
  };

  walk(nextRoot);
  return { nextRoot, updatedCount };
}
