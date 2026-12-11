import type { CompareFileRef, PersistedCompareStorage } from '../types/compare.ts';
import type { DocBlock, DocPage } from '../types/docs.ts';
import {
  createDefaultPersistedCompareStorage,
  normalizePersistedCompareStorage,
} from '../utils/compareSessionEngine.ts';
import { loadTasksStorage, saveTasksStorage } from './db.ts';
import { saveDocBlocks, saveDocPage } from './docsDb.ts';

export const COMPARE_WORKSPACE_SETTING_KEY = 'sw_compare_workspace_v1';
export const SEND_TO_COMPARE_EVENT = 'selfwork:send-to-compare';

export interface SendToCompareDetail {
  fileRef: CompareFileRef;
  targetPaneId?: string;
}

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return await invoke<T>(cmd, args);
}

export async function loadPersistedCompareStorage(): Promise<PersistedCompareStorage> {
  try {
    const raw = await tauriInvoke<string | null>('db_get_setting', {
      key: COMPARE_WORKSPACE_SETTING_KEY,
    });
    if (raw) {
      const normalized = normalizePersistedCompareStorage(JSON.parse(raw));
      try {
        localStorage.setItem(COMPARE_WORKSPACE_SETTING_KEY, JSON.stringify(normalized));
      } catch {
        // ignore quota fallback
      }
      return normalized;
    }
  } catch {
    // web fallback below
  }

  try {
    const localRaw = localStorage.getItem(COMPARE_WORKSPACE_SETTING_KEY);
    if (localRaw) {
      return normalizePersistedCompareStorage(JSON.parse(localRaw));
    }
  } catch {
    // ignore corrupt cache
  }

  return createDefaultPersistedCompareStorage();
}

export async function savePersistedCompareStorage(data: PersistedCompareStorage): Promise<void> {
  const normalized = normalizePersistedCompareStorage(data);
  const serialized = JSON.stringify(normalized);
  try {
    localStorage.setItem(COMPARE_WORKSPACE_SETTING_KEY, serialized);
  } catch {
    // ignore storage quota
  }
  try {
    await tauriInvoke('db_set_setting', {
      key: COMPARE_WORKSPACE_SETTING_KEY,
      value: serialized,
    });
  } catch {
    // non-tauri preview ignores IPC persist
  }
}

export function dispatchSendToCompare(detail: SendToCompareDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<SendToCompareDetail>(SEND_TO_COMPARE_EVENT, { detail }));
}

export async function pushCompareExcerptToTask(
  excerpt: string,
  sourceTitle: string
): Promise<{ taskTitle: string }> {
  const cleaned = String(excerpt || '').replace(/\s+/g, ' ').trim();
  const titleText = cleaned
    ? `[比对摘录·${sourceTitle}] ${cleaned.slice(0, 120)}`
    : `[比对核查] ${sourceTitle}`;
  const storage = await loadTasksStorage();
  const defaultListId = storage.lists[0]?.id || 'list_inbox';
  const now = Date.now();
  const nextTask = {
    id: `task_cmp_${now}_${Math.random().toString(36).slice(2, 6)}`,
    listId: defaultListId,
    title: titleText,
    status: 'todo' as const,
    priority: 'p2' as const,
    tags: ['比对摘录'],
    isToday: true,
    notes: cleaned ? `来源文档：${sourceTitle}\n\n摘录内容：\n${excerpt}` : `来源文档：${sourceTitle}`,
    subtasks: [],
    createdAt: now,
  };
  await saveTasksStorage({
    ...storage,
    tasks: [nextTask, ...storage.tasks],
  });
  return { taskTitle: titleText };
}

export async function pushCompareExcerptToDoc(
  excerpt: string,
  sourceTitle: string
): Promise<{ pageId: string; title: string }> {
  const now = Date.now();
  const pageId = `page_cmp_${now}_${Math.random().toString(36).slice(2, 6)}`;
  const title = `比对摘录：${sourceTitle}`.slice(0, 80);
  const page: DocPage = {
    id: pageId,
    partitionId: 'part_private',
    title,
    icon: '🔍',
    isFavorite: false,
    isArchived: false,
    createdAt: now,
    updatedAt: now,
  };
  await saveDocPage(page);

  const lines = String(excerpt || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const blocks: DocBlock[] = [
    {
      id: `blk_${now}_0`,
      pageId,
      blockType: 'callout',
      content: `来自「多栏阅览」对比文件：${sourceTitle}`,
      sortOrder: 1,
      createdAt: now,
      updatedAt: now,
    },
    ...(lines.length > 0 ? lines : ['（空摘录）']).map((line, idx) => ({
      id: `blk_${now}_${idx + 1}`,
      pageId,
      blockType: 'p' as const,
      content: line,
      sortOrder: idx + 2,
      createdAt: now,
      updatedAt: now,
    })),
  ];
  await saveDocBlocks(pageId, blocks);
  return { pageId, title };
}
