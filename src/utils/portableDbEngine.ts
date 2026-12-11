/**
 * Pure L2 Portable Database Domain Primitives (Zero DOM / Tauri / Instance Literals).
 * Handles idempotent keyed collection merging, inspect compatibility classification,
 * and schema-driven localStorage cache key selection on DB switch/import/reset.
 */

export interface KeyedPortableRecord {
  id: string;
  updatedAt?: number;
}

export interface PortableEntityCounts {
  mindmapDocs: number;
  docPages: number;
  docBlocks: number;
  mindmapDocLinks: number;
  collections: number;
  collectionRows: number;
  tasks: number;
  memos: number;
  snapshots: number;
}

export interface PortableDatabaseInspectReport {
  path: string;
  fileSizeBytes: number;
  isValidSqlite: boolean;
  schemaVersion: number;
  supportedSchemaVersion: number;
  compatible: boolean;
  incompatibleReason?: string | null;
  dbId?: string | null;
  isActive: boolean;
  counts: PortableEntityCounts;
}

export interface PortableDatabaseOverview {
  activeDbPath: string;
  defaultDbPath: string;
  isCustomPath: boolean;
  documentsDir: string;
  configFilePath: string;
  schemaVersion: number;
  supportedSchemaVersion: number;
  dbId: string;
  fileSizeBytes: number;
  counts: PortableEntityCounts;
}

export interface PortableDatabaseImportResult {
  mode: 'replace' | 'merge';
  backupPath?: string | null;
  importedPages: number;
  importedMindmapDocs: number;
  importedLinks: number;
  importedTasks: number;
  importedMemos: number;
  overview: PortableDatabaseOverview;
}

export interface CompatibilityClassification {
  canSwitch: boolean;
  canImport: boolean;
  statusKind: 'ready' | 'upgrade' | 'invalid' | 'too_new';
  schemaVersion: number;
  supportedSchemaVersion: number;
}

/**
 * Pure associative, idempotent set union of two keyed record arrays.
 * Preserves primary ordering and replaces items only when `preferNewer` is enabled
 * and `incoming.updatedAt > existing.updatedAt`.
 */
export function mergeKeyedCollections<T extends KeyedPortableRecord>(
  primary: readonly T[],
  incoming: readonly T[],
  preferNewer = true,
): T[] {
  const result: T[] = [];
  const indexById = new Map<string, number>();

  for (const item of primary) {
    if (!item || typeof item.id !== 'string' || !item.id) continue;
    indexById.set(item.id, result.length);
    result.push(item);
  }

  for (const item of incoming) {
    if (!item || typeof item.id !== 'string' || !item.id) continue;
    const existingIdx = indexById.get(item.id);
    if (existingIdx === undefined) {
      indexById.set(item.id, result.length);
      result.push(item);
      continue;
    }
    if (preferNewer) {
      const existingTs = typeof result[existingIdx].updatedAt === 'number' ? result[existingIdx].updatedAt! : 0;
      const incomingTs = typeof item.updatedAt === 'number' ? item.updatedAt : 0;
      if (incomingTs > existingTs) {
        result[existingIdx] = item;
      }
    }
  }

  return result;
}

/**
 * Classify a preflight database inspection report purely from protocol invariants (L2 returns structured status codes only).
 */
export function classifyDatabaseCompatibility(
  report: Pick<
    PortableDatabaseInspectReport,
    'isValidSqlite' | 'schemaVersion' | 'supportedSchemaVersion' | 'isActive'
  >,
): CompatibilityClassification {
  if (!report.isValidSqlite) {
    return {
      canSwitch: false,
      canImport: false,
      statusKind: 'invalid',
      schemaVersion: report.schemaVersion,
      supportedSchemaVersion: report.supportedSchemaVersion,
    };
  }
  if (report.schemaVersion > report.supportedSchemaVersion) {
    return {
      canSwitch: false,
      canImport: false,
      statusKind: 'too_new',
      schemaVersion: report.schemaVersion,
      supportedSchemaVersion: report.supportedSchemaVersion,
    };
  }
  if (report.schemaVersion < report.supportedSchemaVersion) {
    return {
      canSwitch: !report.isActive,
      canImport: !report.isActive,
      statusKind: 'upgrade',
      schemaVersion: report.schemaVersion,
      supportedSchemaVersion: report.supportedSchemaVersion,
    };
  }
  return {
    canSwitch: !report.isActive,
    canImport: !report.isActive,
    statusKind: 'ready',
    schemaVersion: report.schemaVersion,
    supportedSchemaVersion: report.supportedSchemaVersion,
  };
}

/**
 * Schema-driven local cache key planner: selects exact and prefixed keys without hardcoding domain names inside L2.
 */
export function selectCacheKeysForReset(
  existingKeys: readonly string[],
  exactKeys: readonly string[],
  prefixes: readonly string[],
): string[] {
  const exactSet = new Set(exactKeys);
  const selected = new Set<string>();
  for (const key of existingKeys) {
    if (exactSet.has(key) || prefixes.some((prefix) => key.startsWith(prefix))) {
      selected.add(key);
    }
  }
  return Array.from(selected);
}

/**
 * Format raw byte count cleanly for storage UI metrics.
 */
export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}
