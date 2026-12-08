/**
 * L3 ACL Persistence Adapter for MindMap <-> Workbench Tasks Sync.
 */

import type { MindMapNode } from '../types/mindmap.ts';
import {
  pullWorkbenchTasksToMindMapRoot,
  pushMindMapTasksToWorkbenchData,
  type MindMapTaskPullResult,
} from '../components/mindmap/taskSyncEngine.ts';
import { loadTasksStorage, saveTasksStorage } from './db.ts';

export async function syncMindMapPushToDb(
  docId: string,
  docTitle: string,
  root: MindMapNode
): Promise<{ nextRoot: MindMapNode; createdCount: number; updatedCount: number }> {
  const storage = await loadTasksStorage();
  const res = pushMindMapTasksToWorkbenchData(docId, docTitle, root, storage);
  await saveTasksStorage(res.nextTasksStorage);
  return {
    nextRoot: res.nextRoot,
    createdCount: res.createdCount,
    updatedCount: res.updatedCount,
  };
}

export async function syncMindMapPullFromDb(
  docId: string,
  root: MindMapNode
): Promise<MindMapTaskPullResult> {
  const storage = await loadTasksStorage();
  return pullWorkbenchTasksToMindMapRoot(docId, root, storage);
}
