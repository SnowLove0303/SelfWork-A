import { healDocumentBlocks } from './docHealingService.ts';
import {
  DEFAULT_DOC_RENDER_POLICY,
  DocRecordCache,
} from '../utils/docRenderPipeline.ts';
import type {
  DocPage,
  DocBlock,
  DbCollection,
  DbCollectionRow,
  CollectionSchemaMap,
  DocPartition,
} from '../types/docs.ts';

const DOC_PARTITIONS_STORAGE_KEY = 'selfwork_doc_partitions';
const DOC_PAGES_STORAGE_KEY = 'selfwork_doc_pages';
const DOC_BLOCKS_PREFIX = 'selfwork_doc_blocks_';
const DB_COLLECTIONS_STORAGE_KEY = 'selfwork_db_collections';
const DB_ROWS_PREFIX = 'selfwork_db_rows_';
const DOCS_INIT_KEY = 'selfwork_docs_v2_initialized';
const PLACEHOLDER_PURGED_MARK = 'selfwork_docs_placeholder_purged_v1';
const LEGACY_PLACEHOLDER_PAGE_IDS = ['page_plm_readme', 'page_python_notes', 'page_env_variables'];
const LEGACY_PLACEHOLDER_COL_IDS = ['col_plm_survey'];

// ==================== L3 内存有界缓存与跨库失效总线 ====================

let partitionsCache: DocPartition[] | null = null;
let pagesCache: DocPage[] | null = null;
let collectionsCache: DbCollection[] | null = null;
const blocksCache = new DocRecordCache<DocBlock[]>(DEFAULT_DOC_RENDER_POLICY.blocksCacheCapacity);
const collectionRowsCache = new DocRecordCache<DbCollectionRow[]>(DEFAULT_DOC_RENDER_POLICY.rowsCacheCapacity);
const serializedBlocksMap = new Map<string, string>();
const inFlightBlocksLoad = new Map<string, Promise<DocBlock[]>>();
const inFlightRowsLoad = new Map<string, Promise<DbCollectionRow[]>>();
const blocksMutationSeqMap = new Map<string, number>();
const rowsMutationSeqMap = new Map<string, number>();
const docsCacheInvalidateListeners = new Set<() => void>();
const blockChangeListeners = new Set<(pageId: string, blocks: DocBlock[]) => void>();

function bumpBlocksMutationSeq(pageId: string): number {
  const next = (blocksMutationSeqMap.get(pageId) ?? 0) + 1;
  blocksMutationSeqMap.set(pageId, next);
  inFlightBlocksLoad.delete(pageId);
  return next;
}

function bumpRowsMutationSeq(collectionId: string): number {
  const next = (rowsMutationSeqMap.get(collectionId) ?? 0) + 1;
  rowsMutationSeqMap.set(collectionId, next);
  inFlightRowsLoad.delete(collectionId);
  return next;
}

export function subscribeDocsCacheInvalidation(listener: () => void): () => void {
  docsCacheInvalidateListeners.add(listener);
  return () => {
    docsCacheInvalidateListeners.delete(listener);
  };
}

export function subscribeDocBlocksUpdated(
  listener: (pageId: string, blocks: DocBlock[]) => void
): () => void {
  blockChangeListeners.add(listener);
  return () => {
    blockChangeListeners.delete(listener);
  };
}

export function invalidateAllDocsCaches(): void {
  partitionsCache = null;
  pagesCache = null;
  collectionsCache = null;
  blocksCache.clear();
  collectionRowsCache.clear();
  serializedBlocksMap.clear();
  inFlightBlocksLoad.clear();
  inFlightRowsLoad.clear();
  blocksMutationSeqMap.clear();
  rowsMutationSeqMap.clear();
  docsCacheInvalidateListeners.forEach((fn) => {
    try {
      fn();
    } catch (err) {
      console.warn('[docsDb] invalidation listener error:', err);
    }
  });
}

function safeWriteLocalStorage(key: string, value: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(key, value);
  } catch (err) {
    console.warn(`[docsDb] localStorage.setItem(${key}) failed:`, err);
  }
}

function safeReadLocalStorageJson<T>(key: string): T | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch (err) {
    console.warn(`[docsDb] Failed to parse localStorage JSON (${key}):`, err);
    return null;
  }
}

function persistBlocksLocalMirrorIfChanged(pageId: string, blocks: DocBlock[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const serialized = JSON.stringify(blocks);
  if (serializedBlocksMap.get(pageId) === serialized) return;
  serializedBlocksMap.set(pageId, serialized);
  safeWriteLocalStorage(`${DOC_BLOCKS_PREFIX}${pageId}`, serialized);
}

async function tauriInvoke<T>(
  cmd: string,
  args?: Record<string, unknown>,
): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return await invoke<T>(cmd, args);
}

// ==================== 默认分区种子 (Partitions Seed) ====================

export const INITIAL_PARTITIONS: DocPartition[] = [
  {
    id: 'part_private',
    name: '私人',
    type: 'private',
    sortOrder: 1,
    isCollapsed: false,
    createdAt: Date.now() - 86400000,
    updatedAt: Date.now() - 86400000,
  },
  {
    id: 'part_recent',
    name: '最近',
    type: 'recent',
    sortOrder: 2,
    isCollapsed: false,
    createdAt: Date.now() - 86400000,
    updatedAt: Date.now() - 86400000,
  },
  {
    id: 'part_favorite',
    name: '收藏',
    type: 'favorite',
    sortOrder: 3,
    isCollapsed: false,
    createdAt: Date.now() - 86400000,
    updatedAt: Date.now() - 86400000,
  },
];

// ==================== 默认空白多维数据库表头 (通用单主列) ====================

export const DEFAULT_BLANK_COLLECTION_SCHEMA: CollectionSchemaMap = {
  col_title: {
    id: 'col_title',
    name: '名称',
    type: 'text',
    width: 280,
  },
};

export const INITIAL_COLLECTION_SCHEMA = DEFAULT_BLANK_COLLECTION_SCHEMA;

export const INITIAL_COLLECTIONS: DbCollection[] = [];
export const INITIAL_COLLECTION_ROWS: DbCollectionRow[] = [];
export const INITIAL_ROW_PAGE_BLOCKS: Record<string, DocBlock[]> = {};
export const INITIAL_DOC_PAGES: DocPage[] = [];

// ==================== 旧占位数据安全定向清算 ====================

export async function purgeLegacyPlaceholders(): Promise<void> {
  if (typeof window === 'undefined' || !window.localStorage) return;
  if (localStorage.getItem(PLACEHOLDER_PURGED_MARK) === 'true') {
    return;
  }
  try {
    for (const colId of LEGACY_PLACEHOLDER_COL_IDS) {
      try {
        await tauriInvoke('db_delete_collection', { id: colId });
      } catch (err) {
        console.debug(`[docsDb] Legacy placeholder collection purge skipped (${colId}):`, err);
      }
      localStorage.removeItem(`${DB_ROWS_PREFIX}${colId}`);
    }
    for (const pageId of LEGACY_PLACEHOLDER_PAGE_IDS) {
      try {
        await tauriInvoke('db_delete_page', { id: pageId });
      } catch (err) {
        console.debug(`[docsDb] Legacy placeholder page purge skipped (${pageId}):`, err);
      }
      localStorage.removeItem(`${DOC_BLOCKS_PREFIX}${pageId}`);
    }
    const savedPages = safeReadLocalStorageJson<DocPage[]>(DOC_PAGES_STORAGE_KEY);
    if (Array.isArray(savedPages)) {
      const filtered = savedPages.filter((p) => !LEGACY_PLACEHOLDER_PAGE_IDS.includes(p.id));
      localStorage.setItem(DOC_PAGES_STORAGE_KEY, JSON.stringify(filtered));
    }
    const savedCols = safeReadLocalStorageJson<DbCollection[]>(DB_COLLECTIONS_STORAGE_KEY);
    if (Array.isArray(savedCols)) {
      const filtered = savedCols.filter((c) => !LEGACY_PLACEHOLDER_COL_IDS.includes(c.id));
      localStorage.setItem(DB_COLLECTIONS_STORAGE_KEY, JSON.stringify(filtered));
    }
    localStorage.setItem(PLACEHOLDER_PURGED_MARK, 'true');
    localStorage.setItem(DOCS_INIT_KEY, 'true');
  } catch (err) {
    console.warn('[docsDb] purgeLegacyPlaceholders failed', err);
  }
}

// ==================== 分区服务 (Partitions) ====================

function normalizePartitions(raw: any[]): DocPartition[] {
  const list: DocPartition[] = raw.map((p) => ({
    id: p.id,
    name: p.name,
    type: p.partitionType || p.type || 'private',
    parentId: p.parentId || null,
    sortOrder: typeof p.sortOrder === 'number' ? p.sortOrder : 1,
    isCollapsed: Boolean(p.isCollapsed),
    createdAt: p.createdAt || Date.now(),
    updatedAt: p.updatedAt || Date.now(),
  }));

  const filtered = list.filter((p) => p.id !== 'part_workspace');
  for (const defaultP of INITIAL_PARTITIONS) {
    const exist = filtered.find((p) => p.id === defaultP.id);
    if (!exist) {
      filtered.push(defaultP);
    } else {
      exist.name = defaultP.name;
      exist.type = defaultP.type;
    }
  }
  return filtered.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
}

export function getCachedDocPartitions(): DocPartition[] | null {
  if (partitionsCache) return partitionsCache;
  const saved = safeReadLocalStorageJson<any[]>(DOC_PARTITIONS_STORAGE_KEY);
  if (Array.isArray(saved) && saved.length > 0) {
    partitionsCache = normalizePartitions(saved);
    return partitionsCache;
  }
  return null;
}

export async function loadDocPartitions(): Promise<DocPartition[]> {
  try {
    const raw = await tauriInvoke<any[]>('db_get_all_partitions');
    if (Array.isArray(raw)) {
      if (raw.length > 0) {
        const normalized = normalizePartitions(raw);
        partitionsCache = normalized;
        safeWriteLocalStorage(DOC_PARTITIONS_STORAGE_KEY, JSON.stringify(normalized));
        return normalized;
      }
      for (const p of INITIAL_PARTITIONS) {
        await tauriInvoke('db_save_partition', {
          partition: {
            id: p.id,
            name: p.name,
            partitionType: p.type,
            parentId: p.parentId || null,
            sortOrder: p.sortOrder,
            isCollapsed: p.isCollapsed,
            createdAt: p.createdAt,
            updatedAt: p.updatedAt,
          },
        });
      }
      partitionsCache = INITIAL_PARTITIONS;
      safeWriteLocalStorage(DOC_PARTITIONS_STORAGE_KEY, JSON.stringify(INITIAL_PARTITIONS));
      return INITIAL_PARTITIONS;
    }
  } catch (err) {
    console.debug('[DocPartition] Fallback to localStorage outside Tauri runtime', err);
  }
  const saved = safeReadLocalStorageJson<any[]>(DOC_PARTITIONS_STORAGE_KEY);
  if (Array.isArray(saved)) {
    const normalized = normalizePartitions(saved);
    partitionsCache = normalized;
    return normalized;
  }
  partitionsCache = INITIAL_PARTITIONS;
  safeWriteLocalStorage(DOC_PARTITIONS_STORAGE_KEY, JSON.stringify(INITIAL_PARTITIONS));
  return INITIAL_PARTITIONS;
}

export async function saveDocPartition(partition: DocPartition): Promise<void> {
  const payload = {
    id: partition.id,
    name: partition.name,
    partitionType: partition.type,
    parentId: partition.parentId || null,
    sortOrder: partition.sortOrder,
    isCollapsed: partition.isCollapsed,
    createdAt: partition.createdAt,
    updatedAt: partition.updatedAt,
  };

  try {
    await tauriInvoke('db_save_partition', { partition: payload });
  } catch (err) {
    console.warn('[DocPartition] Tauri IPC save failed, using fallback', err);
  }
  const current = partitionsCache ? [...partitionsCache] : await loadDocPartitions();
  const idx = current.findIndex((p) => p.id === partition.id);
  if (idx >= 0) {
    current[idx] = partition;
  } else {
    current.push(partition);
  }
  partitionsCache = current;
  safeWriteLocalStorage(DOC_PARTITIONS_STORAGE_KEY, JSON.stringify(current));
}

export async function deleteDocPartition(id: string): Promise<void> {
  try {
    await tauriInvoke('db_delete_partition', { id });
  } catch (err) {
    console.warn('[DocPartition] Tauri IPC delete failed, using fallback', err);
  }
  const current = partitionsCache ? [...partitionsCache] : await loadDocPartitions();
  const filtered = current.filter((p) => p.id !== id);
  partitionsCache = filtered;
  safeWriteLocalStorage(DOC_PARTITIONS_STORAGE_KEY, JSON.stringify(filtered));
}

export async function createSubPartition(parentId: string, name: string): Promise<DocPartition> {
  const sub: DocPartition = {
    id: `subpart_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    name: name.trim() || '未命名分区',
    type: 'private',
    parentId,
    sortOrder: Date.now(),
    isCollapsed: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  await saveDocPartition(sub);
  return sub;
}

// ==================== 文档页面服务 (DocPages) ====================

export function getCachedDocPages(): DocPage[] | null {
  if (pagesCache) return pagesCache;
  const saved = safeReadLocalStorageJson<DocPage[]>(DOC_PAGES_STORAGE_KEY);
  if (Array.isArray(saved)) {
    const filtered = saved.filter((p) => !LEGACY_PLACEHOLDER_PAGE_IDS.includes(p.id));
    pagesCache = filtered;
    return filtered;
  }
  return null;
}

export async function loadDocPages(): Promise<DocPage[]> {
  await purgeLegacyPlaceholders();
  try {
    const rawPages = await tauriInvoke<any[]>('db_get_all_pages');
    if (Array.isArray(rawPages)) {
      const formatted: DocPage[] = rawPages
        .filter((p) => !LEGACY_PLACEHOLDER_PAGE_IDS.includes(p.id))
        .map((p) => ({
          id: p.id,
          title: p.title,
          icon: p.icon,
          cover: p.cover,
          parentId: p.parentId,
          partitionId: p.partitionId || 'part_private',
          collectionId: p.collectionId,
          properties: p.propertiesJson ? JSON.parse(p.propertiesJson) : undefined,
          isFavorite: p.isFavorite,
          isArchived: p.isArchived,
          createdAt: p.createdAt,
          updatedAt: p.updatedAt,
        }));
      pagesCache = formatted;
      safeWriteLocalStorage(DOC_PAGES_STORAGE_KEY, JSON.stringify(formatted));
      return formatted;
    }
  } catch (err) {
    console.debug('[DocPages] Fallback to localStorage outside Tauri runtime', err);
  }
  const saved = safeReadLocalStorageJson<DocPage[]>(DOC_PAGES_STORAGE_KEY);
  if (Array.isArray(saved)) {
    const filtered = saved.filter((p) => !LEGACY_PLACEHOLDER_PAGE_IDS.includes(p.id));
    pagesCache = filtered;
    return filtered;
  }
  pagesCache = [];
  return [];
}

export async function saveDocPage(page: DocPage): Promise<void> {
  const payload = {
    id: page.id,
    title: page.title,
    icon: page.icon || null,
    cover: page.cover || null,
    parentId: page.parentId || null,
    partitionId: page.partitionId || 'part_private',
    collectionId: page.collectionId || null,
    propertiesJson: page.properties ? JSON.stringify(page.properties) : null,
    isFavorite: page.isFavorite,
    isArchived: page.isArchived,
    createdAt: page.createdAt,
    updatedAt: page.updatedAt,
  };

  try {
    await tauriInvoke('db_save_page', { page: payload });
  } catch (err) {
    console.warn('[DocPage] Tauri IPC save failed, using fallback', err);
  }

  const current = pagesCache ? [...pagesCache] : await loadDocPages();
  const idx = current.findIndex((p) => p.id === page.id);
  if (idx >= 0) {
    current[idx] = page;
  } else {
    current.unshift(page);
  }
  pagesCache = current;
  safeWriteLocalStorage(DOC_PAGES_STORAGE_KEY, JSON.stringify(current));
}

export async function deleteDocPage(id: string): Promise<void> {
  bumpBlocksMutationSeq(id);
  blocksCache.delete(id);
  serializedBlocksMap.delete(id);
  try {
    await tauriInvoke('db_delete_page', { id });
  } catch (err) {
    console.warn('[DocPage] Tauri IPC delete failed, using fallback', err);
  }
  const current = pagesCache ? [...pagesCache] : await loadDocPages();
  const filtered = current.filter((p) => p.id !== id);
  pagesCache = filtered;
  safeWriteLocalStorage(DOC_PAGES_STORAGE_KEY, JSON.stringify(filtered));
  if (typeof window !== 'undefined' && window.localStorage) {
    localStorage.removeItem(`${DOC_BLOCKS_PREFIX}${id}`);
  }
}

// ==================== 块级节点服务 (DocBlocks) ====================

/**
 * 同步读取内存 LRU 缓存或本地镜像块流（零等待首帧水合，切页无闪烁）
 */
export function getCachedDocBlocks(pageId: string): DocBlock[] | null {
  if (!pageId) return null;
  const cached = blocksCache.get(pageId);
  if (cached) return cached;

  if (typeof window === 'undefined' || !window.localStorage) return null;
  const raw = window.localStorage.getItem(`${DOC_BLOCKS_PREFIX}${pageId}`);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const sorted = [...parsed].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    blocksCache.set(pageId, sorted);
    serializedBlocksMap.set(pageId, raw);
    return sorted;
  } catch (err) {
    console.warn(`[docsDb] Failed to parse cached blocks JSON (${pageId}):`, err);
    return null;
  }
}

export async function loadDocBlocks(pageId: string): Promise<DocBlock[]> {
  if (!pageId) return [];
  const existingFlight = inFlightBlocksLoad.get(pageId);
  if (existingFlight) return existingFlight;

  const epochAtStart = blocksCache.getEpoch();
  const seqAtStart = blocksMutationSeqMap.get(pageId) ?? 0;
  const flight = (async () => {
    try {
      const rawBlocks = await tauriInvoke<any[]>('db_get_blocks_for_page', { pageId });
      if (Array.isArray(rawBlocks)) {
        const formatted: DocBlock[] = rawBlocks.map((b) => ({
          id: b.id,
          pageId: b.pageId,
          parentId: b.parentId,
          blockType: b.blockType,
          content: b.content,
          properties: b.propertiesJson ? JSON.parse(b.propertiesJson) : undefined,
          format: b.formatJson ? JSON.parse(b.formatJson) : undefined,
          sortOrder: b.sortOrder,
          createdAt: b.createdAt,
          updatedAt: b.updatedAt,
        }));

        const { healedBlocks, hasChanged } = healDocumentBlocks(formatted);
        const sorted = healedBlocks.sort((a, b) => a.sortOrder - b.sortOrder);
        const isCoherent =
          blocksCache.getEpoch() === epochAtStart &&
          (blocksMutationSeqMap.get(pageId) ?? 0) === seqAtStart;

        if (!isCoherent) {
          return blocksCache.get(pageId) ?? sorted;
        }

        if (hasChanged) {
          saveDocBlocks(pageId, sorted).catch((e) =>
            console.warn('[docsDb] 自动保存自愈文档块失败', e)
          );
        }

        blocksCache.set(pageId, sorted);
        persistBlocksLocalMirrorIfChanged(pageId, sorted);
        blockChangeListeners.forEach((fn) => fn(pageId, sorted));
        return sorted;
      }
    } catch (err) {
      console.debug('[DocBlocks] Fallback to localStorage outside Tauri runtime', err);
    }

    const cached = getCachedDocBlocks(pageId);
    if (cached) return cached;
    return [];
  })();

  inFlightBlocksLoad.set(pageId, flight);
  try {
    return await flight;
  } finally {
    if (inFlightBlocksLoad.get(pageId) === flight) {
      inFlightBlocksLoad.delete(pageId);
    }
  }
}

/**
 * 轻量预热指定文档块流至内存 LRU 缓存（悬停/空闲调用，不阻塞交互帧）
 */
export function prefetchDocBlocks(pageId: string): void {
  if (!pageId || blocksCache.has(pageId) || inFlightBlocksLoad.has(pageId)) return;
  void loadDocBlocks(pageId).catch((err) => {
    console.debug('[docsDb] prefetchDocBlocks skipped:', err);
  });
}

export async function saveDocBlocks(pageId: string, blocks: DocBlock[]): Promise<void> {
  bumpBlocksMutationSeq(pageId);
  const sorted = [...blocks].sort((a, b) => a.sortOrder - b.sortOrder);
  blocksCache.set(pageId, sorted);
  persistBlocksLocalMirrorIfChanged(pageId, sorted);
  blockChangeListeners.forEach((fn) => fn(pageId, sorted));

  const backendBlocks = sorted.map((b) => ({
    id: b.id,
    pageId: b.pageId,
    parentId: b.parentId || null,
    blockType: b.blockType,
    content: b.content,
    propertiesJson: b.properties ? JSON.stringify(b.properties) : null,
    formatJson: b.format ? JSON.stringify(b.format) : null,
    sortOrder: b.sortOrder,
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
  }));

  try {
    await tauriInvoke('db_save_blocks_for_page', {
      pageId,
      blocks: backendBlocks,
    });
  } catch (err) {
    console.warn('[DocBlocks] Tauri IPC save failed, using fallback', err);
  }
}

// ==================== 多维表格服务 (Collections) ====================

export function getCachedDbCollections(): DbCollection[] | null {
  if (collectionsCache) return collectionsCache;
  const saved = safeReadLocalStorageJson<DbCollection[]>(DB_COLLECTIONS_STORAGE_KEY);
  if (Array.isArray(saved)) {
    const filtered = saved.filter((c) => !LEGACY_PLACEHOLDER_COL_IDS.includes(c.id));
    collectionsCache = filtered;
    return filtered;
  }
  return null;
}

export async function loadDbCollections(): Promise<DbCollection[]> {
  await purgeLegacyPlaceholders();
  try {
    const rawCols = await tauriInvoke<any[]>('db_get_all_collections');
    if (Array.isArray(rawCols)) {
      const formatted: DbCollection[] = rawCols
        .filter((c) => !LEGACY_PLACEHOLDER_COL_IDS.includes(c.id))
        .map((c) => ({
          id: c.id,
          pageId: c.pageId,
          partitionId: c.partitionId || 'part_private',
          name: c.name,
          description: c.description,
          schema: typeof c.schemaJson === 'string' ? JSON.parse(c.schemaJson) : c.schemaJson,
          format: c.formatJson ? JSON.parse(c.formatJson) : undefined,
          isFavorite: Boolean(c.isFavorite),
          createdAt: c.createdAt,
          updatedAt: c.updatedAt,
        }));
      collectionsCache = formatted;
      safeWriteLocalStorage(DB_COLLECTIONS_STORAGE_KEY, JSON.stringify(formatted));
      return formatted;
    }
  } catch (err) {
    console.debug('[DbCollections] Fallback to localStorage outside Tauri runtime', err);
  }
  const saved = safeReadLocalStorageJson<DbCollection[]>(DB_COLLECTIONS_STORAGE_KEY);
  if (Array.isArray(saved)) {
    const filtered = saved.filter((c) => !LEGACY_PLACEHOLDER_COL_IDS.includes(c.id));
    collectionsCache = filtered;
    return filtered;
  }
  collectionsCache = [];
  return [];
}

export async function saveDbCollection(col: DbCollection): Promise<void> {
  const payload = {
    id: col.id,
    pageId: col.pageId || null,
    partitionId: col.partitionId || 'part_private',
    name: col.name,
    description: col.description || null,
    schemaJson: JSON.stringify(col.schema),
    formatJson: col.format ? JSON.stringify(col.format) : null,
    isFavorite: Boolean(col.isFavorite),
    createdAt: col.createdAt,
    updatedAt: col.updatedAt,
  };

  try {
    await tauriInvoke('db_save_collection', { collection: payload });
  } catch (err) {
    console.warn('[DbCollection] Tauri IPC save failed, using fallback', err);
  }

  const current = collectionsCache ? [...collectionsCache] : await loadDbCollections();
  const idx = current.findIndex((c) => c.id === col.id);
  if (idx >= 0) {
    current[idx] = col;
  } else {
    current.unshift(col);
  }
  collectionsCache = current;
  safeWriteLocalStorage(DB_COLLECTIONS_STORAGE_KEY, JSON.stringify(current));
}

export async function deleteDbCollection(id: string): Promise<void> {
  bumpRowsMutationSeq(id);
  collectionRowsCache.delete(id);
  try {
    await tauriInvoke('db_delete_collection', { id });
  } catch (err) {
    console.warn('[DbCollection] Tauri IPC delete failed, using fallback', err);
  }
  const current = collectionsCache ? [...collectionsCache] : await loadDbCollections();
  const filtered = current.filter((c) => c.id !== id);
  collectionsCache = filtered;
  safeWriteLocalStorage(DB_COLLECTIONS_STORAGE_KEY, JSON.stringify(filtered));
  if (typeof window !== 'undefined' && window.localStorage) {
    localStorage.removeItem(`${DB_ROWS_PREFIX}${id}`);
  }
}

// ==================== 多维表格记录行服务 (Collection Rows) ====================

export function getCachedDbCollectionRows(collectionId: string): DbCollectionRow[] | null {
  if (!collectionId) return null;
  const cached = collectionRowsCache.get(collectionId);
  if (cached) return cached;
  const saved = safeReadLocalStorageJson<DbCollectionRow[]>(`${DB_ROWS_PREFIX}${collectionId}`);
  if (Array.isArray(saved)) {
    const sorted = [...saved].sort((a, b) => a.sortOrder - b.sortOrder);
    collectionRowsCache.set(collectionId, sorted);
    return sorted;
  }
  return null;
}

export async function loadDbCollectionRows(collectionId: string): Promise<DbCollectionRow[]> {
  if (!collectionId) return [];
  const existingFlight = inFlightRowsLoad.get(collectionId);
  if (existingFlight) return existingFlight;

  const epochAtStart = collectionRowsCache.getEpoch();
  const seqAtStart = rowsMutationSeqMap.get(collectionId) ?? 0;
  const flight = (async () => {
    try {
      const rawRows = await tauriInvoke<any[]>('db_get_collection_rows', { collectionId });
      if (Array.isArray(rawRows)) {
        const formatted: DbCollectionRow[] = rawRows
          .map((r) => ({
            id: r.id,
            collectionId: r.collectionId,
            cells: typeof r.cellsJson === 'string' ? JSON.parse(r.cellsJson) : r.cellsJson,
            sortOrder: r.sortOrder,
            createdAt: r.createdAt,
            updatedAt: r.updatedAt,
          }))
          .sort((a, b) => a.sortOrder - b.sortOrder);
        const isCoherent =
          collectionRowsCache.getEpoch() === epochAtStart &&
          (rowsMutationSeqMap.get(collectionId) ?? 0) === seqAtStart;
        if (!isCoherent) {
          return collectionRowsCache.get(collectionId) ?? formatted;
        }
        collectionRowsCache.set(collectionId, formatted);
        safeWriteLocalStorage(`${DB_ROWS_PREFIX}${collectionId}`, JSON.stringify(formatted));
        return formatted;
      }
    } catch (err) {
      console.debug('[DbCollectionRows] Fallback to localStorage outside Tauri runtime', err);
    }
    const cached = getCachedDbCollectionRows(collectionId);
    if (cached) return cached;
    return [];
  })();

  inFlightRowsLoad.set(collectionId, flight);
  try {
    return await flight;
  } finally {
    if (inFlightRowsLoad.get(collectionId) === flight) {
      inFlightRowsLoad.delete(collectionId);
    }
  }
}

export async function saveDbCollectionRow(row: DbCollectionRow): Promise<void> {
  bumpRowsMutationSeq(row.collectionId);
  const current =
    collectionRowsCache.get(row.collectionId)?.slice() ??
    getCachedDbCollectionRows(row.collectionId)?.slice() ??
    (await loadDbCollectionRows(row.collectionId));
  const idx = current.findIndex((r) => r.id === row.id);
  if (idx >= 0) {
    current[idx] = row;
  } else {
    current.push(row);
  }
  collectionRowsCache.set(row.collectionId, current);
  safeWriteLocalStorage(`${DB_ROWS_PREFIX}${row.collectionId}`, JSON.stringify(current));

  const payload = {
    id: row.id,
    collectionId: row.collectionId,
    cellsJson: JSON.stringify(row.cells),
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };

  try {
    await tauriInvoke('db_save_collection_row', { row: payload });
  } catch (err) {
    console.warn('[DbCollectionRow] Tauri IPC save failed, using fallback', err);
  }
}

export async function deleteDbCollectionRow(collectionId: string, id: string): Promise<void> {
  bumpRowsMutationSeq(collectionId);
  const current =
    collectionRowsCache.get(collectionId)?.slice() ??
    getCachedDbCollectionRows(collectionId)?.slice() ??
    (await loadDbCollectionRows(collectionId));
  const filtered = current.filter((r) => r.id !== id);
  collectionRowsCache.set(collectionId, filtered);
  safeWriteLocalStorage(`${DB_ROWS_PREFIX}${collectionId}`, JSON.stringify(filtered));

  try {
    await tauriInvoke('db_delete_collection_row', { id });
  } catch (err) {
    console.warn('[DbCollectionRow] Tauri IPC delete failed, using fallback', err);
  }
}
