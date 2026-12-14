import { TaskItem, MemoItem, TasksStorageData } from '../types/tasks.ts';
import {
  AppearanceSettings,
  DEFAULT_APPEARANCE_SETTINGS,
} from '../types/settings.ts';
import { invalidateAllDocsCaches } from './docsDb.ts';
import { normalizeAppearanceSettings } from '../utils/appearanceEngine.ts';
import {
  createDefaultTasksStorage,
  normalizeTasksStorage,
} from '../utils/tasksEngine.ts';
import { INITIAL_TASKS, INITIAL_MEMOS } from '../components/tasks/initialData.ts';
import {
  MindMapNode,
  INITIAL_MINDMAP,
  MindMapPartition,
  MindMapDocument,
  MindMapStorageData,
  DEFAULT_PARTITION_ID,
} from '../types/mindmap.ts';
import { normalizeDocumentSheets } from '../components/mindmap/catalogs.ts';
import type {
  AgentAuditLogEntry,
  MindMapSnapshotRecord,
} from '../types/mindmapCapability.ts';
import {
  LauncherStorageData,
  INITIAL_LAUNCHER_STORAGE,
} from '../types/launcher.ts';
import {
  selectCacheKeysForReset,
  type PortableDatabaseImportResult,
  type PortableDatabaseInspectReport,
  type PortableDatabaseOverview,
} from '../utils/portableDbEngine.ts';

export const TASKS_STORAGE_KEY = 'selfwork_tasks_data';
export const TASKS_STORAGE_KEY_V2 = 'selfwork_tasks_storage_v2';
export const TASKS_STORAGE_SETTING_KEY_V2 = 'sw_tasks_storage_v2';
export const MEMOS_STORAGE_KEY = 'selfwork_memos_data';
export const SETTINGS_STORAGE_KEY = 'selfwork_appearance_settings';
export const TASKS_INIT_KEY = 'selfwork_tasks_initialized';
export const MEMOS_INIT_KEY = 'selfwork_memos_initialized';
export const MINDMAP_STORAGE_KEY = 'selfwork_mindmap_data';
export const MINDMAP_INIT_KEY = 'selfwork_mindmap_initialized';
export const MINDMAP_STORAGE_KEY_V2 = 'selfwork_mindmap_storage_v2';
export const MINDMAP_STORAGE_SETTING_KEY_V2 = 'sw_mindmap_storage_v2';
export const MINDMAP_SNAPSHOTS_LOCAL_KEY = 'selfwork_mindmap_snapshots_v1';
export const MINDMAP_AUDIT_LOCAL_KEY = 'selfwork_mindmap_audit_v1';
export const LAUNCHER_STORAGE_KEY_V2 = 'selfwork_launcher_storage_v2';
export const LAUNCHER_STORAGE_SETTING_KEY_V2 = 'sw_launcher_storage_v2';
export const WORKBENCH_DB_RELOADED_EVENT = 'selfwork:db-reloaded';

const WORKBENCH_EXACT_CACHE_KEYS = [
  TASKS_STORAGE_KEY,
  TASKS_STORAGE_KEY_V2,
  MEMOS_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  TASKS_INIT_KEY,
  MEMOS_INIT_KEY,
  MINDMAP_STORAGE_KEY,
  MINDMAP_INIT_KEY,
  MINDMAP_STORAGE_KEY_V2,
  MINDMAP_SNAPSHOTS_LOCAL_KEY,
  MINDMAP_AUDIT_LOCAL_KEY,
  LAUNCHER_STORAGE_KEY_V2,
  'selfwork_doc_partitions',
  'selfwork_doc_pages',
  'selfwork_db_collections',
  'selfwork_docs_v2_initialized',
  'selfwork_docs_placeholder_purged_v1',
  'selfwork_mindmap_doc_links_v1',
  'sw_docs_expanded_mindmap_groups_v1',
  'selfwork_synced_blocks_index',
  'sw_launcher_collapse_state_v1',
  'sw_compare_workspace_v1',
  'sw_active_db_id_v1',
] as const;

const WORKBENCH_CACHE_PREFIXES = [
  'selfwork_doc_blocks_',
  'selfwork_db_rows_',
  'selfwork_doc_comments_',
  'selfwork_doc_snapshots_',
  'selfwork_synced_block_',
  'sw_mindmap_doc_split_ratio_v1_',
] as const;

function syncActiveDbIdentityMarker(dbId: string | undefined): void {
  if (typeof window === 'undefined' || !window.localStorage || !dbId) return;
  try {
    window.localStorage.setItem('sw_active_db_id_v1', dbId);
  } catch (err) {
    console.warn('[db] Failed to persist active DB identity marker', err);
  }
}

/**
 * Purge all WebView localStorage domain caches on DB switch/import/reset
 * so stale cached state from a previous database never bleeds into the newly mounted DB.
 */
export function clearWorkbenchLocalStorageCache(): void {
  invalidateAllDocsCaches();
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const existingKeys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k) existingKeys.push(k);
    }
    const keysToRemove = selectCacheKeysForReset(
      existingKeys,
      WORKBENCH_EXACT_CACHE_KEYS,
      WORKBENCH_CACHE_PREFIXES,
    );
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch (err) {
    console.warn('[db] Failed to clear workbench localStorage cache', err);
  }
}

export function emitWorkbenchDbReloaded(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(WORKBENCH_DB_RELOADED_EVENT));
  }
}

/**
 * 封装与 Tauri 原生 IPC 通信的底层调用器
 * 在非桌面环境下自动捕获并抛出，由上层优雅降级至浏览器 localStorage
 */
async function tauriInvoke<T>(
  cmd: string,
  args?: Record<string, unknown>,
): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return await invoke<T>(cmd, args);
}

// ==================== 待办事项 (Tasks) 服务 ====================

/**
 * 加载全部待办事项
 * 1. 优先检查生命周期初始化标记（tasks_initialized）；
 * 2. 若已初始化，SQLite 返回结果为最高法定事实（即便为空数组 []），绝不再重新播种 INITIAL_TASKS；
 * 3. 若未初始化（首开/历史升级），检查 localStorage 是否有历史记录：
 *    - 若存在历史数据（包括清空后的 []），视为已有使用记录，同步至 SQLite 并锁定初始化标记；
 *    - 仅在完全全新的白纸安装（无任何历史记录且 SQLite 为空）时，播种 INITIAL_TASKS 并锁定初始化标记；
 * 4. Web 降级环境同理。
 */
export async function loadTasks(): Promise<TaskItem[]> {
  try {
    const isInit = await tauriInvoke<string | null>('db_get_setting', {
      key: 'tasks_initialized',
    });

    if (isInit === 'true') {
      const sqliteTasks = await tauriInvoke<TaskItem[]>('db_get_all_tasks');
      return Array.isArray(sqliteTasks) ? sqliteTasks : [];
    }

    // 尚未显式设置 tasks_initialized 标记，检查是历史升级还是全新安装
    const localSaved = localStorage.getItem(TASKS_STORAGE_KEY);
    const localIsInit = localStorage.getItem(TASKS_INIT_KEY);

    if (localIsInit === 'true' && localSaved !== null) {
      try {
        const parsed = JSON.parse(localSaved);
        if (Array.isArray(parsed)) {
          await tauriInvoke('db_save_all_tasks', { tasks: parsed });
          await tauriInvoke('db_set_setting', {
            key: 'tasks_initialized',
            value: 'true',
          });
          return parsed;
        }
      } catch (_e) {
        // ignore
      }
    }

    // 全新安装白纸场景：播种初始数据
    await tauriInvoke('db_save_all_tasks', { tasks: INITIAL_TASKS });
    await tauriInvoke('db_set_setting', {
      key: 'tasks_initialized',
      value: 'true',
    });
    localStorage.setItem(TASKS_INIT_KEY, 'true');
    localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(INITIAL_TASKS));
    return INITIAL_TASKS;
  } catch (_err) {
    // Web 环境或 IPC 降级
    try {
      const localIsInit = localStorage.getItem(TASKS_INIT_KEY);
      const localSaved = localStorage.getItem(TASKS_STORAGE_KEY);

      if (localIsInit === 'true' && localSaved !== null) {
        const parsed = JSON.parse(localSaved);
        return Array.isArray(parsed) ? parsed : [];
      }

      localStorage.setItem(TASKS_INIT_KEY, 'true');
      localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(INITIAL_TASKS));
      return INITIAL_TASKS;
    } catch {
      return INITIAL_TASKS;
    }
  }
}

/**
 * 持久化保存待办事项 (立即写 SQLite 与 localStorage)
 */
export async function saveTasks(tasks: TaskItem[]): Promise<void> {
  try {
    localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(tasks));
    localStorage.setItem(TASKS_INIT_KEY, 'true');
  } catch (_e) {
    // ignore
  }

  try {
    await tauriInvoke('db_save_all_tasks', { tasks });
    await tauriInvoke('db_set_setting', {
      key: 'tasks_initialized',
      value: 'true',
    });
  } catch (_err) {
    // ignore
  }
}

/**
 * 加载多清单待办存储 V2（SQLite app_settings 权威读取，首次自动无损迁移历史 tasks）
 */
export async function loadTasksStorage(): Promise<TasksStorageData> {
  try {
    const rawV2 = await tauriInvoke<string | null>('db_get_setting', {
      key: TASKS_STORAGE_SETTING_KEY_V2,
    });
    if (rawV2) {
      const normalized = normalizeTasksStorage(JSON.parse(rawV2));
      try {
        localStorage.setItem(TASKS_STORAGE_KEY_V2, JSON.stringify(normalized));
      } catch (_e) {
        // ignore
      }
      return normalized;
    }
  } catch (_err) {
    // fallback to local cache or legacy migration
  }

  try {
    const localV2 = localStorage.getItem(TASKS_STORAGE_KEY_V2);
    if (localV2) {
      const normalized = normalizeTasksStorage(JSON.parse(localV2));
      try {
        await tauriInvoke('db_set_setting', {
          key: TASKS_STORAGE_SETTING_KEY_V2,
          value: JSON.stringify(normalized),
        });
      } catch (_e) {
        // ignore
      }
      return normalized;
    }
  } catch (_e) {
    // ignore
  }

  // 首次升级无损迁移历史扁平待办至默认清单「收集箱」
  const legacyTasks = await loadTasks();
  const migrated = createDefaultTasksStorage(legacyTasks);
  await saveTasksStorage(migrated);
  return migrated;
}

/**
 * 持久化多清单待办存储 V2（同步写入 localStorage 与 SQLite app_settings）
 */
export async function saveTasksStorage(data: TasksStorageData): Promise<void> {
  const normalized = normalizeTasksStorage(data);
  const serialized = JSON.stringify(normalized);
  try {
    localStorage.setItem(TASKS_STORAGE_KEY_V2, serialized);
  } catch (_e) {
    // ignore
  }

  try {
    await tauriInvoke('db_set_setting', {
      key: TASKS_STORAGE_SETTING_KEY_V2,
      value: serialized,
    });
  } catch (_err) {
    // ignore
  }
}

// ==================== 便签 (Memos) 服务 ====================

/**
 * 加载全部便签
 */
export async function loadMemos(): Promise<MemoItem[]> {
  try {
    const isInit = await tauriInvoke<string | null>('db_get_setting', {
      key: 'memos_initialized',
    });

    if (isInit === 'true') {
      const sqliteMemos = await tauriInvoke<MemoItem[]>('db_get_all_memos');
      return Array.isArray(sqliteMemos) ? sqliteMemos : [];
    }

    const localSaved = localStorage.getItem(MEMOS_STORAGE_KEY);
    const localIsInit = localStorage.getItem(MEMOS_INIT_KEY);

    if (localIsInit === 'true' && localSaved !== null) {
      try {
        const parsed = JSON.parse(localSaved);
        if (Array.isArray(parsed)) {
          await tauriInvoke('db_save_all_memos', { memos: parsed });
          await tauriInvoke('db_set_setting', {
            key: 'memos_initialized',
            value: 'true',
          });
          return parsed;
        }
      } catch (_e) {
        // ignore
      }
    }

    // 全新安装白纸场景
    await tauriInvoke('db_save_all_memos', { memos: INITIAL_MEMOS });
    await tauriInvoke('db_set_setting', {
      key: 'memos_initialized',
      value: 'true',
    });
    localStorage.setItem(MEMOS_INIT_KEY, 'true');
    localStorage.setItem(MEMOS_STORAGE_KEY, JSON.stringify(INITIAL_MEMOS));
    return INITIAL_MEMOS;
  } catch (_err) {
    try {
      const localIsInit = localStorage.getItem(MEMOS_INIT_KEY);
      const localSaved = localStorage.getItem(MEMOS_STORAGE_KEY);

      if (localIsInit === 'true' && localSaved !== null) {
        const parsed = JSON.parse(localSaved);
        return Array.isArray(parsed) ? parsed : [];
      }

      localStorage.setItem(MEMOS_INIT_KEY, 'true');
      localStorage.setItem(MEMOS_STORAGE_KEY, JSON.stringify(INITIAL_MEMOS));
      return INITIAL_MEMOS;
    } catch {
      return INITIAL_MEMOS;
    }
  }
}

/**
 * 持久化保存便签
 */
export async function saveMemos(memos: MemoItem[]): Promise<void> {
  try {
    localStorage.setItem(MEMOS_STORAGE_KEY, JSON.stringify(memos));
    localStorage.setItem(MEMOS_INIT_KEY, 'true');
  } catch (_e) {
    // ignore
  }

  try {
    await tauriInvoke('db_save_all_memos', { memos });
    await tauriInvoke('db_set_setting', {
      key: 'memos_initialized',
      value: 'true',
    });
  } catch (_err) {
    // ignore
  }
}

// ==================== 外观设置 (Settings) 服务 ====================

/**
 * 加载个性化外观设置
 */
export async function loadAppearanceSettings(): Promise<AppearanceSettings> {
  try {
    const raw = await tauriInvoke<string | null>('db_get_setting', {
      key: 'appearance',
    });
    if (raw) {
      return normalizeAppearanceSettings(JSON.parse(raw));
    }
  } catch (_err) {
    // ignore
  }

  try {
    const cached = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (cached) {
      return normalizeAppearanceSettings(JSON.parse(cached));
    }
  } catch (_e) {
    // ignore
  }

  return { ...DEFAULT_APPEARANCE_SETTINGS };
}

/**
 * 持久化保存个性化外观设置
 */
export async function saveAppearanceSettings(
  settings: AppearanceSettings,
): Promise<void> {
  const normalized = normalizeAppearanceSettings(settings);
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
  } catch (_e) {
    // ignore
  }

  try {
    await tauriInvoke('db_set_setting', {
      key: 'appearance',
      value: JSON.stringify(normalized),
    });
  } catch (_err) {
    // ignore
  }
}

// ==================== 思维导图多分区架构 (MindMap V2) 服务 ====================

export function normalizeMindMapStorage(raw: MindMapStorageData): MindMapStorageData {
  return {
    ...raw,
    documents: Array.isArray(raw.documents)
      ? raw.documents.map((doc) => normalizeDocumentSheets(doc))
      : [],
  };
}

export function createDefaultMindMapStorage(): MindMapStorageData {
  const defaultPartition: MindMapPartition = {
    id: DEFAULT_PARTITION_ID,
    name: '默认分区',
    createdAt: Date.now(),
    isDefault: true,
  };

  const initialDocument: MindMapDocument = normalizeDocumentSheets({
    id: 'default-mindmap-doc-1',
    partitionId: DEFAULT_PARTITION_ID,
    title: '工作台核心架构导图',
    root: JSON.parse(JSON.stringify(INITIAL_MINDMAP)),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });

  return {
    partitions: [defaultPartition],
    documents: [initialDocument],
    activePartitionId: DEFAULT_PARTITION_ID,
    activeDocumentId: initialDocument.id,
  };
}

/**
 * 迁移单份导图旧数据为 V2 多分区多导图格式
 */
function migrateLegacyMindMap(legacyRoot: MindMapNode): MindMapStorageData {
  const base = createDefaultMindMapStorage();
  base.documents[0].title = legacyRoot.title || '我的思维导图';
  base.documents[0].root = legacyRoot;
  return base;
}

/**
 * 异步加载思维导图存储数据 (V2 多分区)
 */
export async function loadMindMapStorage(): Promise<MindMapStorageData> {
  try {
    const rawV2 = await tauriInvoke<string | null>('db_get_setting', {
      key: MINDMAP_STORAGE_SETTING_KEY_V2,
    });
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      if (
        parsed &&
        Array.isArray(parsed.partitions) &&
        Array.isArray(parsed.documents) &&
        parsed.partitions.length > 0
      ) {
        try {
          localStorage.setItem(MINDMAP_STORAGE_KEY_V2, rawV2);
        } catch (_e) {
          // ignore
        }
        return normalizeMindMapStorage(parsed as MindMapStorageData);
      }
    }
  } catch (_err) {
    // ignore
  }

  try {
    const cachedV2 = localStorage.getItem(MINDMAP_STORAGE_KEY_V2);
    if (cachedV2) {
      const parsed = JSON.parse(cachedV2);
      if (
        parsed &&
        Array.isArray(parsed.partitions) &&
        Array.isArray(parsed.documents) &&
        parsed.partitions.length > 0
      ) {
        const normalized = normalizeMindMapStorage(parsed as MindMapStorageData);
        saveMindMapStorage(normalized);
        return normalized;
      }
    }
  } catch (_e) {
    // ignore
  }

  try {
    const legacyRaw = await tauriInvoke<string | null>('db_get_setting', {
      key: 'mindmap',
    });
    if (legacyRaw) {
      const legacyParsed = JSON.parse(legacyRaw);
      if (legacyParsed && typeof legacyParsed === 'object' && legacyParsed.id) {
        const migrated = migrateLegacyMindMap(legacyParsed as MindMapNode);
        await saveMindMapStorage(migrated);
        return migrated;
      }
    }
  } catch (_e) {
    // ignore
  }

  try {
    const cachedLegacy = localStorage.getItem(MINDMAP_STORAGE_KEY);
    if (cachedLegacy) {
      const legacyParsed = JSON.parse(cachedLegacy);
      if (legacyParsed && typeof legacyParsed === 'object' && legacyParsed.id) {
        const migrated = migrateLegacyMindMap(legacyParsed as MindMapNode);
        await saveMindMapStorage(migrated);
        return migrated;
      }
    }
  } catch (_e) {
    // ignore
  }

  const defaultStorage = createDefaultMindMapStorage();
  await saveMindMapStorage(defaultStorage);
  return defaultStorage;
}

/**
 * 异步保存思维导图存储数据 (V2 多分区)
 */
export async function saveMindMapStorage(
  storage: MindMapStorageData,
): Promise<void> {
  const json = JSON.stringify(storage);
  try {
    localStorage.setItem(MINDMAP_STORAGE_KEY_V2, json);
  } catch (_e) {
    // ignore
  }

  try {
    await tauriInvoke('db_set_setting', {
      key: MINDMAP_STORAGE_SETTING_KEY_V2,
      value: json,
    });
  } catch (_err) {
    // Web preview / non-Tauri fallback already persisted to localStorage above
  }
}

export interface LocalApiStatusInfo {
  running: boolean;
  host: string;
  port: number;
  pid: number;
  readOnly: boolean;
  runtimeFile: string;
  dbPath: string;
  revision: number;
}

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function readLocalSnapshots(): MindMapSnapshotRecord[] {
  try {
    const raw = localStorage.getItem(MINDMAP_SNAPSHOTS_LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalSnapshots(items: MindMapSnapshotRecord[]): void {
  try {
    localStorage.setItem(MINDMAP_SNAPSHOTS_LOCAL_KEY, JSON.stringify(items.slice(0, 60)));
  } catch {
    // localStorage quota best-effort in browser preview
  }
}

export async function getMindMapRevision(): Promise<number> {
  if (!isTauriRuntime()) return 0;
  const rev = await tauriInvoke<number>('db_get_mindmap_revision');
  return Number(rev) || 0;
}

export async function listMindMapSnapshots(
  docId?: string,
  limit = 40,
): Promise<MindMapSnapshotRecord[]> {
  if (!isTauriRuntime()) {
    const all = readLocalSnapshots();
    const filtered = docId ? all.filter((s) => s.docId === docId) : all;
    return filtered.slice(0, limit).map(({ docJson: _ignored, ...rest }) => rest);
  }
  const rows = await tauriInvoke<MindMapSnapshotRecord[]>('db_list_mindmap_snapshots', {
    docId: docId ?? null,
    limit,
  });
  return Array.isArray(rows) ? rows : [];
}

export async function createMindMapSnapshot(input: {
  id: string;
  docId: string;
  label: string;
  actor: string;
  summary: string;
  revision: number;
  docJson: string;
}): Promise<MindMapSnapshotRecord> {
  const record: MindMapSnapshotRecord = {
    id: input.id,
    docId: input.docId,
    label: input.label,
    actor: input.actor,
    summary: input.summary,
    revision: input.revision,
    createdAt: Date.now(),
    docJson: input.docJson,
  };
  if (!isTauriRuntime()) {
    const next = [record, ...readLocalSnapshots().filter((s) => s.id !== record.id)];
    writeLocalSnapshots(next);
    return record;
  }
  await tauriInvoke('db_create_mindmap_snapshot', { snapshot: record });
  return record;
}

export async function getMindMapSnapshot(
  id: string,
): Promise<MindMapSnapshotRecord | null> {
  if (!isTauriRuntime()) {
    return readLocalSnapshots().find((s) => s.id === id) ?? null;
  }
  const row = await tauriInvoke<MindMapSnapshotRecord | null>('db_get_mindmap_snapshot', { id });
  return row ?? null;
}

export async function deleteMindMapSnapshot(id: string): Promise<void> {
  if (!isTauriRuntime()) {
    writeLocalSnapshots(readLocalSnapshots().filter((s) => s.id !== id));
    return;
  }
  await tauriInvoke('db_delete_mindmap_snapshot', { id });
}

export async function listAgentAuditLogs(
  docId?: string,
  limit = 40,
): Promise<AgentAuditLogEntry[]> {
  if (!isTauriRuntime()) {
    try {
      const raw = localStorage.getItem(MINDMAP_AUDIT_LOCAL_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const filtered = docId ? parsed.filter((r: AgentAuditLogEntry) => r.docId === docId) : parsed;
      return filtered.slice(0, limit);
    } catch {
      return [];
    }
  }
  const rows = await tauriInvoke<AgentAuditLogEntry[]>('db_list_agent_audit_logs', {
    docId: docId ?? null,
    limit,
  });
  return Array.isArray(rows) ? rows : [];
}

interface RawLocalApiRuntimeInfo {
  host: string;
  port: number;
  pid: number;
  readOnly: boolean;
  runtimeFile: string;
  dbPath: string;
  revision: number;
}

export async function getLocalApiStatus(): Promise<LocalApiStatusInfo> {
  if (!isTauriRuntime()) {
    return {
      running: false,
      host: '127.0.0.1',
      port: 17321,
      pid: 0,
      readOnly: false,
      runtimeFile: '%APPDATA%\\SelfWork\\api-runtime.json',
      dbPath: '%APPDATA%\\SelfWork\\selfwork.db',
      revision: 0,
    };
  }
  const raw = await tauriInvoke<RawLocalApiRuntimeInfo>('local_api_get_status');
  return {
    running: true,
    host: raw.host || '127.0.0.1',
    port: Number(raw.port) || 0,
    pid: Number(raw.pid) || 0,
    readOnly: Boolean(raw.readOnly),
    runtimeFile: raw.runtimeFile,
    dbPath: raw.dbPath,
    revision: Number(raw.revision) || 0,
  };
}

export async function setLocalApiReadOnly(readOnly: boolean): Promise<LocalApiStatusInfo> {
  if (!isTauriRuntime()) {
    return {
      running: false,
      host: '127.0.0.1',
      port: 17321,
      pid: 0,
      readOnly,
      runtimeFile: '%APPDATA%\\SelfWork\\api-runtime.json',
      dbPath: '%APPDATA%\\SelfWork\\selfwork.db',
      revision: 0,
    };
  }
  const raw = await tauriInvoke<RawLocalApiRuntimeInfo>('local_api_set_read_only', { readOnly });
  return {
    running: true,
    host: raw.host || '127.0.0.1',
    port: Number(raw.port) || 0,
    pid: Number(raw.pid) || 0,
    readOnly: Boolean(raw.readOnly),
    runtimeFile: raw.runtimeFile,
    dbPath: raw.dbPath,
    revision: Number(raw.revision) || 0,
  };
}

/**
 * 加载思维导图数据（兼容旧版单一导图读取）
 */
export async function loadMindMap(): Promise<MindMapNode> {
  try {
    const raw = await tauriInvoke<string | null>('db_get_setting', {
      key: 'mindmap',
    });
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.id) {
        return parsed as MindMapNode;
      }
    }

    const cached = localStorage.getItem(MINDMAP_STORAGE_KEY);
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (parsed && typeof parsed === 'object' && parsed.id) {
          await tauriInvoke('db_set_setting', {
            key: 'mindmap',
            value: cached,
          });
          return parsed as MindMapNode;
        }
      } catch {
        // ignore
      }
    }

    await saveMindMap(INITIAL_MINDMAP);
    return INITIAL_MINDMAP;
  } catch (_err) {
    try {
      const cached = localStorage.getItem(MINDMAP_STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && typeof parsed === 'object' && parsed.id) {
          return parsed as MindMapNode;
        }
      }
    } catch {
      // ignore
    }
    return INITIAL_MINDMAP;
  }
}

/**
 * 持久化思维导图数据（兼容旧版单一导图写入）
 */
export async function saveMindMap(root: MindMapNode): Promise<void> {
  try {
    localStorage.setItem(MINDMAP_STORAGE_KEY, JSON.stringify(root));
  } catch (_e) {
    // ignore
  }

  try {
    await tauriInvoke('db_set_setting', {
      key: 'mindmap',
      value: JSON.stringify(root),
    });
  } catch (_err) {
    // ignore
  }
}

// ==================== 通用快速启动器 (Launcher V2) 服务 ====================

export function createDefaultLauncherStorage(): LauncherStorageData {
  return JSON.parse(JSON.stringify(INITIAL_LAUNCHER_STORAGE));
}

/**
 * 异步加载启动器存储数据 (优先 SQLite，降级 localStorage)
 */
export async function loadLauncherStorage(): Promise<LauncherStorageData> {
  try {
    const raw = await tauriInvoke<string | null>('db_get_setting', {
      key: LAUNCHER_STORAGE_SETTING_KEY_V2,
    });
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.categories) && Array.isArray(parsed.items)) {
        try {
          localStorage.setItem(LAUNCHER_STORAGE_KEY_V2, raw);
        } catch (_e) {
          // ignore
        }
        return parsed as LauncherStorageData;
      }
    }
  } catch (_err) {
    // ignore
  }

  try {
    const cached = localStorage.getItem(LAUNCHER_STORAGE_KEY_V2);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed && Array.isArray(parsed.categories) && Array.isArray(parsed.items)) {
        saveLauncherStorage(parsed);
        return parsed as LauncherStorageData;
      }
    }
  } catch (_e) {
    // ignore
  }

  const defaultStorage = createDefaultLauncherStorage();
  await saveLauncherStorage(defaultStorage);
  return defaultStorage;
}

/**
 * 异步持久化启动器存储数据 (双写缓存与 SQLite)
 */
export async function saveLauncherStorage(data: LauncherStorageData): Promise<void> {
  const json = JSON.stringify(data);
  try {
    localStorage.setItem(LAUNCHER_STORAGE_KEY_V2, json);
  } catch (_e) {
    // ignore
  }

  try {
    await tauriInvoke('db_set_setting', {
      key: LAUNCHER_STORAGE_SETTING_KEY_V2,
      value: json,
    });
  } catch (_err) {
    // ignore
  }
}

export async function pickDatabaseFilePath(
  saveMode: boolean,
  defaultName?: string,
  title?: string,
): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return await tauriInvoke<string | null>('pick_file_path_dialog', {
    saveMode,
    defaultName: defaultName ?? null,
    title: title ?? null,
    filters: [
      { name: '玄枢 SQLite 数据库 (*.db)', extensions: ['db', 'sqlite', 'sqlite3'] },
      { name: '所有文件 (*.*)', extensions: ['*'] },
    ],
  });
}

export async function getDatabaseStorageOverview(): Promise<PortableDatabaseOverview | null> {
  if (!isTauriRuntime()) return null;
  return await tauriInvoke<PortableDatabaseOverview>('db_get_storage_overview');
}

export async function inspectDatabaseFile(
  path: string,
): Promise<PortableDatabaseInspectReport> {
  return await tauriInvoke<PortableDatabaseInspectReport>('db_inspect_database_file', { path });
}

export async function exportPortableDatabase(
  destPath: string,
): Promise<PortableDatabaseInspectReport> {
  return await tauriInvoke<PortableDatabaseInspectReport>('db_export_portable_snapshot', {
    destPath,
  });
}

export async function switchActiveDatabase(
  targetPath: string,
): Promise<PortableDatabaseOverview> {
  const overview = await tauriInvoke<PortableDatabaseOverview>('db_switch_active_database', {
    targetPath,
  });
  clearWorkbenchLocalStorageCache();
  syncActiveDbIdentityMarker(overview.dbId);
  emitWorkbenchDbReloaded();
  return overview;
}

export async function createEmptyDatabase(
  targetPath: string,
): Promise<PortableDatabaseOverview> {
  const overview = await tauriInvoke<PortableDatabaseOverview>('db_create_empty_database', {
    targetPath,
  });
  clearWorkbenchLocalStorageCache();
  syncActiveDbIdentityMarker(overview.dbId);
  emitWorkbenchDbReloaded();
  return overview;
}

export async function importDatabaseFile(
  sourcePath: string,
  mode: 'replace' | 'merge',
): Promise<PortableDatabaseImportResult> {
  const result = await tauriInvoke<PortableDatabaseImportResult>('db_import_database_file', {
    sourcePath,
    mode,
  });
  clearWorkbenchLocalStorageCache();
  syncActiveDbIdentityMarker(result.overview.dbId);
  emitWorkbenchDbReloaded();
  return result;
}

export async function resetLocalDatabase(
  archiveBackup = true,
): Promise<{ backupPath: string | null; overview: PortableDatabaseOverview }> {
  const [backupPath, overview] = await tauriInvoke<[string | null, PortableDatabaseOverview]>(
    'db_reset_local_data',
    { archiveBackup },
  );
  clearWorkbenchLocalStorageCache();
  syncActiveDbIdentityMarker(overview.dbId);
  emitWorkbenchDbReloaded();
  return { backupPath, overview };
}

// 统一语义别名导出
export const dbLoadTasks = loadTasks;
export const dbSaveTasks = saveTasks;
export const dbLoadMemos = loadMemos;
export const dbSaveMemos = saveMemos;
export const dbLoadSettings = loadAppearanceSettings;
export const dbSaveSettings = saveAppearanceSettings;
export const dbLoadMindMap = loadMindMap;
export const dbSaveMindMap = saveMindMap;
export const dbLoadMindMapStorage = loadMindMapStorage;
export const dbSaveMindMapStorage = saveMindMapStorage;
export const dbLoadLauncherStorage = loadLauncherStorage;
export const dbSaveLauncherStorage = saveLauncherStorage;
