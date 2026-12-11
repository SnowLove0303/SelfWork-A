/**
 * SelfWork MindMap MCP Data & Live Sync Bridge (L3 Adapter).
 *
 * Strictly aligned 1:1 with Rust `src-tauri/src/db.rs` and `src-tauri/src/local_api.rs`:
 * - Canonical SQLite DDL (`app_settings` with `updated_at`, `mindmap_snapshots` with `actor/summary/doc_json`,
 *   `agent_audit_logs` with `actor/tool/doc_id/op_count/summary/revision/created_at`).
 * - Canonical camelCase `api-runtime.json`, HTTP `/api/v1/*` payloads, and Tauri events.
 * - Online Desktop Bridge via `127.0.0.1` + Bearer Token; transparent offline SQLite WAL fallback via `node:sqlite`.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_PARTITION_ID,
  INITIAL_MINDMAP,
  type MindMapDocument,
  type MindMapStorageData,
} from '../src/types/mindmap.ts';
import {
  createDefaultMindMapSheet,
  normalizeDocumentSheets,
} from '../src/components/mindmap/catalogs.ts';
import type {
  AgentAuditLogEntry,
  MindMapSnapshotRecord,
} from '../src/types/mindmapCapability.ts';

const MINDMAP_STORAGE_SETTING_KEY = 'sw_mindmap_storage_v2';
const MINDMAP_REVISION_SETTING_KEY = 'sw_mindmap_revision';
const TASKS_STORAGE_SETTING_KEY = 'sw_tasks_storage_v2';

export interface RuntimeDescriptor {
  host?: string;
  port: number;
  token: string;
  pid: number;
  version?: string;
  startedAt?: number;
  readOnly?: boolean;
  dbPath?: string;
  runtimeFile?: string;
  revision?: number;
}

export interface StorageEnvelope {
  storage: MindMapStorageData;
  revision: number;
  mode: 'online_api' | 'offline_sqlite';
  readOnly: boolean;
  dbPath: string;
}

export interface CommitMutationPayload {
  storage: MindMapStorageData;
  expectedRevision?: number;
  actor?: string;
  toolName: string;
  docId: string;
  summary: string;
  opsCount: number;
  snapshotLabel?: string;
  snapshotDocJson?: string;
  snapshotSummary?: string;
}

export interface CommitMutationResult {
  revision: number;
  snapshotId?: string;
  mode: 'online_api' | 'offline_sqlite';
}

export function resolveSelfWorkDataDir(): string {
  if (process.env.SELFWORK_DATA_DIR && process.env.SELFWORK_DATA_DIR.trim()) {
    return path.resolve(process.env.SELFWORK_DATA_DIR.trim());
  }
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, 'SelfWork');
  }
  const xdg = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(xdg, 'SelfWork');
}

export function resolveRuntimeJsonPath(): string {
  if (process.env.SELFWORK_API_RUNTIME && process.env.SELFWORK_API_RUNTIME.trim()) {
    return path.resolve(process.env.SELFWORK_API_RUNTIME.trim());
  }
  return path.join(resolveSelfWorkDataDir(), 'api-runtime.json');
}

export function resolveSqliteDbPath(): string {
  if (process.env.SELFWORK_DB_PATH && process.env.SELFWORK_DB_PATH.trim()) {
    return path.resolve(process.env.SELFWORK_DB_PATH.trim());
  }
  const dataDir = resolveSelfWorkDataDir();
  // Honor user-switched active DB path persisted by desktop core (`db-config.json`), verifying target exists
  const dbConfigPath = path.join(dataDir, 'db-config.json');
  if (fs.existsSync(dbConfigPath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(dbConfigPath, 'utf-8')) as { activeDbPath?: string };
      if (raw && typeof raw.activeDbPath === 'string' && raw.activeDbPath.trim()) {
        const candidate = path.resolve(raw.activeDbPath.trim());
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return candidate;
        }
        console.warn(`[SelfWork MCP] Configured activeDbPath missing or not a file: ${candidate}; falling back to default DB.`);
      }
    } catch (err) {
      console.warn('[SelfWork MCP] Failed to parse db-config.json; falling back to default DB.', err);
    }
  }
  return path.join(dataDir, 'selfwork.db');
}

export function createDefaultStorage(): MindMapStorageData {
  const now = Date.now();
  const rootCopy = JSON.parse(JSON.stringify(INITIAL_MINDMAP));
  const defaultSheet = createDefaultMindMapSheet('画布 1', rootCopy);
  const doc: MindMapDocument = {
    id: 'doc-default',
    partitionId: DEFAULT_PARTITION_ID,
    title: rootCopy.title || '中心主题',
    root: defaultSheet.root,
    sheets: [defaultSheet],
    activeSheetId: defaultSheet.id,
    createdAt: now,
    updatedAt: now,
  };
  return {
    partitions: [
      { id: DEFAULT_PARTITION_ID, name: '全部导图', createdAt: now, isDefault: true },
    ],
    documents: [doc],
    activePartitionId: DEFAULT_PARTITION_ID,
    activeDocumentId: doc.id,
    customThemes: [],
  };
}

export function normalizeMindMapStorage(raw: unknown): MindMapStorageData {
  if (!raw || typeof raw !== 'object') return createDefaultStorage();
  const obj = raw as Partial<MindMapStorageData>;
  const partitions =
    Array.isArray(obj.partitions) && obj.partitions.length > 0
      ? obj.partitions
      : createDefaultStorage().partitions;
  const documents = Array.isArray(obj.documents)
    ? obj.documents.map((d) => normalizeDocumentSheets(d))
    : [];
  return {
    partitions,
    documents,
    activePartitionId: obj.activePartitionId || partitions[0]?.id || DEFAULT_PARTITION_ID,
    activeDocumentId: obj.activeDocumentId ?? documents[0]?.id ?? null,
    customThemes: Array.isArray(obj.customThemes) ? obj.customThemes : [],
  };
}

function readRuntimeDescriptor(): RuntimeDescriptor | null {
  if (process.env.SELFWORK_DB_PATH && !process.env.SELFWORK_API_RUNTIME) {
    return null;
  }
  const runtimePath = resolveRuntimeJsonPath();
  if (!fs.existsSync(runtimePath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(runtimePath, 'utf-8')) as RuntimeDescriptor;
    if (!parsed || typeof parsed.port !== 'number' || !parsed.token) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function fetchLocalApi<T>(
  desc: RuntimeDescriptor,
  method: string,
  route: string,
  body?: unknown,
  timeoutMs = 3000,
): Promise<{ ok: boolean; status: number; data: T }> {
  const host = desc.host || '127.0.0.1';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`http://${host}:${desc.port}${route}`, {
      method,
      headers: {
        Authorization: `Bearer ${desc.token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    let data: unknown = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }
    return { ok: res.ok, status: res.status, data: data as T };
  } finally {
    clearTimeout(timer);
  }
}

async function detectLiveDesktopApi(): Promise<RuntimeDescriptor | null> {
  const desc = readRuntimeDescriptor();
  if (!desc) return null;
  try {
    const probe = await fetchLocalApi<{ ok?: boolean }>(desc, 'GET', '/api/v1/health', undefined, 900);
    if (probe.ok) return desc;
  } catch {
    // Desktop app is not running or stale runtime file; fall back to offline SQLite WAL.
  }
  return null;
}

/**
 * Opens SQLite WAL with DDL 100% identical to `src-tauri/src/db.rs::init_db_schema`.
 */
function openSqliteDb(dbPath: string): DatabaseSync {
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  const uvRow = db.prepare('PRAGMA user_version').get() as { user_version?: number } | undefined;
  const schemaVer = Number(uvRow?.user_version ?? 0);
  if (schemaVer > 2) {
    db.close();
    throw new Error(`DB_SCHEMA_TOO_NEW:${schemaVer}:2 — Database schema v${schemaVer} exceeds MCP server supported v2.`);
  }
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS mindmap_snapshots (
      id TEXT PRIMARY KEY,
      doc_id TEXT NOT NULL,
      label TEXT NOT NULL,
      actor TEXT NOT NULL DEFAULT 'agent',
      summary TEXT NOT NULL DEFAULT '',
      revision INTEGER NOT NULL DEFAULT 0,
      doc_json TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_mindmap_snapshots_doc_time
      ON mindmap_snapshots (doc_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS agent_audit_logs (
      id TEXT PRIMARY KEY,
      actor TEXT NOT NULL,
      tool TEXT NOT NULL,
      doc_id TEXT,
      op_count INTEGER NOT NULL DEFAULT 0,
      summary TEXT NOT NULL DEFAULT '',
      revision INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_agent_audit_time
      ON agent_audit_logs (created_at DESC);
  `);
  return db;
}

function getSettingSqlite(db: DatabaseSync, key: string): string | null {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? String(row.value) : null;
}

function getRevisionSqlite(db: DatabaseSync): number {
  const raw = getSettingSqlite(db, MINDMAP_REVISION_SETTING_KEY);
  const parsed = raw ? Number.parseInt(raw, 10) : 0;
  return Number.isFinite(parsed) ? parsed : 0;
}

export class SelfWorkMindMapBridge {
  async loadStorage(): Promise<StorageEnvelope> {
    const live = await detectLiveDesktopApi();
    if (live) {
      const res = await fetchLocalApi<{
        ok?: boolean;
        revision?: number;
        readOnly?: boolean;
        storage?: unknown;
      }>(live, 'GET', '/api/v1/storage');
      if (res.ok) {
        const parsed =
          res.data.storage && typeof res.data.storage === 'object'
            ? normalizeMindMapStorage(res.data.storage)
            : createDefaultStorage();
        return {
          storage: parsed,
          revision: Number(res.data.revision) || 0,
          mode: 'online_api',
          readOnly: Boolean(res.data.readOnly ?? live.readOnly),
          dbPath: live.dbPath || resolveSqliteDbPath(),
        };
      }
    }

    const dbPath = resolveSqliteDbPath();
    const db = openSqliteDb(dbPath);
    try {
      const raw = getSettingSqlite(db, MINDMAP_STORAGE_SETTING_KEY);
      const revision = getRevisionSqlite(db);
      const storage = raw
        ? normalizeMindMapStorage(JSON.parse(raw))
        : createDefaultStorage();
      return {
        storage,
        revision,
        mode: 'offline_sqlite',
        readOnly: process.env.SELFWORK_READ_ONLY === '1',
        dbPath,
      };
    } finally {
      db.close();
    }
  }

  async commitStorage(payload: CommitMutationPayload): Promise<CommitMutationResult> {
    const now = Date.now();
    const actor = payload.actor || 'agent';
    const snapshotRecord: MindMapSnapshotRecord | undefined =
      payload.snapshotLabel && payload.snapshotDocJson
        ? {
            id: `snap-${now}-${Math.random().toString(36).slice(2, 7)}`,
            docId: payload.docId,
            label: payload.snapshotLabel,
            actor,
            summary: payload.snapshotSummary || payload.summary,
            revision: payload.expectedRevision ?? 0,
            createdAt: now,
            docJson: payload.snapshotDocJson,
          }
        : undefined;

    const auditRecord: AgentAuditLogEntry = {
      id: `audit-${now}-${Math.random().toString(36).slice(2, 7)}`,
      actor,
      tool: payload.toolName,
      docId: payload.docId,
      opCount: payload.opsCount,
      summary: payload.summary,
      revision: (payload.expectedRevision ?? 0) + 1,
      createdAt: now,
    };

    const live = await detectLiveDesktopApi();
    if (live) {
      const res = await fetchLocalApi<{
        ok?: boolean;
        revision?: number;
        snapshotId?: string | null;
        error?: string;
        currentRevision?: number;
      }>(live, 'PUT', '/api/v1/storage', {
        expectedRevision: payload.expectedRevision ?? null,
        storage: payload.storage,
        snapshot: snapshotRecord ?? null,
        audit: auditRecord,
        docId: payload.docId,
        actor,
        summary: payload.summary,
      });
      if (!res.ok) {
        if (res.status === 409) {
          throw new Error(
            `REVISION_CONFLICT: expected ${payload.expectedRevision}, current ${res.data.currentRevision ?? 'unknown'}. Re-read latest outline before mutating.`,
          );
        }
        if (res.status === 403) {
          throw new Error('READ_ONLY_MODE: SelfWork Desktop Local API is currently locked in Read-Only mode.');
        }
        throw new Error(res.data.error || `Local API PUT /api/v1/storage failed (${res.status})`);
      }
      return {
        revision: Number(res.data.revision) || 0,
        snapshotId: res.data.snapshotId ?? undefined,
        mode: 'online_api',
      };
    }

    if (process.env.SELFWORK_READ_ONLY === '1') {
      throw new Error('READ_ONLY_MODE: SELFWORK_READ_ONLY=1 prevents mutations.');
    }

    const storageJson = JSON.stringify(payload.storage);
    const dbPath = resolveSqliteDbPath();
    const db = openSqliteDb(dbPath);
    try {
      db.exec('BEGIN IMMEDIATE');
      const currentRev = getRevisionSqlite(db);
      if (
        payload.expectedRevision !== undefined &&
        payload.expectedRevision !== null &&
        payload.expectedRevision !== currentRev
      ) {
        db.exec('ROLLBACK');
        throw new Error(
          `REVISION_CONFLICT: expected ${payload.expectedRevision}, actual ${currentRev}. Re-read latest outline before mutating.`,
        );
      }

      if (snapshotRecord) {
        db.prepare(
          `INSERT OR REPLACE INTO mindmap_snapshots
           (id, doc_id, label, actor, summary, revision, doc_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          snapshotRecord.id,
          snapshotRecord.docId,
          snapshotRecord.label,
          snapshotRecord.actor,
          snapshotRecord.summary,
          currentRev,
          snapshotRecord.docJson ?? '{}',
          now,
        );
      }

      const nextRev = currentRev + 1;
      db.prepare(
        `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      ).run(MINDMAP_STORAGE_SETTING_KEY, storageJson, now);
      db.prepare(
        `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      ).run(MINDMAP_REVISION_SETTING_KEY, String(nextRev), now);

      db.prepare(
        `INSERT OR REPLACE INTO agent_audit_logs
         (id, actor, tool, doc_id, op_count, summary, revision, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        auditRecord.id,
        auditRecord.actor,
        auditRecord.tool,
        auditRecord.docId ?? null,
        auditRecord.opCount,
        auditRecord.summary,
        nextRev,
        now,
      );

      db.exec('COMMIT');
      return { revision: nextRev, snapshotId: snapshotRecord?.id, mode: 'offline_sqlite' };
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // already rolled back
      }
      throw err;
    } finally {
      db.close();
    }
  }

  async listSnapshots(docId?: string, limit = 40): Promise<MindMapSnapshotRecord[]> {
    const live = await detectLiveDesktopApi();
    if (live) {
      const qs = new URLSearchParams();
      if (docId) qs.set('docId', docId);
      qs.set('limit', String(limit));
      const res = await fetchLocalApi<{ snapshots?: MindMapSnapshotRecord[] }>(
        live,
        'GET',
        `/api/v1/snapshots?${qs.toString()}`,
      );
      if (res.ok && Array.isArray(res.data.snapshots)) {
        return res.data.snapshots;
      }
    }

    const db = openSqliteDb(resolveSqliteDbPath());
    try {
      const rows = (
        docId
          ? db
              .prepare(
                `SELECT id, doc_id, label, actor, summary, revision, created_at
                 FROM mindmap_snapshots WHERE doc_id = ? ORDER BY created_at DESC LIMIT ?`,
              )
              .all(docId, limit)
          : db
              .prepare(
                `SELECT id, doc_id, label, actor, summary, revision, created_at
                 FROM mindmap_snapshots ORDER BY created_at DESC LIMIT ?`,
              )
              .all(limit)
      ) as Array<Record<string, unknown>>;
      return rows.map((r) => ({
        id: String(r.id),
        docId: String(r.doc_id),
        label: String(r.label),
        actor: String(r.actor || 'agent'),
        summary: String(r.summary || ''),
        revision: Number(r.revision) || 0,
        createdAt: Number(r.created_at) || 0,
      }));
    } finally {
      db.close();
    }
  }

  async getSnapshot(id: string): Promise<MindMapSnapshotRecord | null> {
    const live = await detectLiveDesktopApi();
    if (live) {
      const res = await fetchLocalApi<{ snapshot?: MindMapSnapshotRecord }>(
        live,
        'GET',
        `/api/v1/snapshots/${encodeURIComponent(id)}`,
      );
      if (res.ok && res.data.snapshot) {
        return res.data.snapshot;
      }
    }

    const db = openSqliteDb(resolveSqliteDbPath());
    try {
      const r = db
        .prepare(
          `SELECT id, doc_id, label, actor, summary, revision, created_at, doc_json
           FROM mindmap_snapshots WHERE id = ?`,
        )
        .get(id) as Record<string, unknown> | undefined;
      if (!r) return null;
      return {
        id: String(r.id),
        docId: String(r.doc_id),
        label: String(r.label),
        actor: String(r.actor || 'agent'),
        summary: String(r.summary || ''),
        revision: Number(r.revision) || 0,
        createdAt: Number(r.created_at) || 0,
        docJson: typeof r.doc_json === 'string' ? r.doc_json : undefined,
      };
    } finally {
      db.close();
    }
  }

  async listAuditLogs(docId?: string, limit = 40): Promise<AgentAuditLogEntry[]> {
    const live = await detectLiveDesktopApi();
    if (live) {
      const qs = new URLSearchParams();
      if (docId) qs.set('docId', docId);
      qs.set('limit', String(limit));
      const res = await fetchLocalApi<{ logs?: AgentAuditLogEntry[] }>(
        live,
        'GET',
        `/api/v1/audit?${qs.toString()}`,
      );
      if (res.ok && Array.isArray(res.data.logs)) {
        return res.data.logs;
      }
    }

    const db = openSqliteDb(resolveSqliteDbPath());
    try {
      const rows = (
        docId
          ? db
              .prepare(
                `SELECT id, actor, tool, doc_id, op_count, summary, revision, created_at
                 FROM agent_audit_logs WHERE doc_id = ? ORDER BY created_at DESC LIMIT ?`,
              )
              .all(docId, limit)
          : db
              .prepare(
                `SELECT id, actor, tool, doc_id, op_count, summary, revision, created_at
                 FROM agent_audit_logs ORDER BY created_at DESC LIMIT ?`,
              )
              .all(limit)
      ) as Array<Record<string, unknown>>;
      return rows.map((r) => ({
        id: String(r.id),
        actor: String(r.actor),
        tool: String(r.tool),
        docId: typeof r.doc_id === 'string' ? r.doc_id : undefined,
        opCount: Number(r.op_count) || 0,
        summary: String(r.summary || ''),
        revision: Number(r.revision) || 0,
        createdAt: Number(r.created_at) || 0,
      }));
    } finally {
      db.close();
    }
  }

  async sendViewCommand(cmd: {
    docId: string;
    sheetId?: string;
    focusNodeId?: string;
    fitMap?: boolean;
    viewMode?: 'map' | 'outliner' | 'gantt' | 'pitch';
  }): Promise<{ delivered: boolean; mode: 'online_api' | 'offline_sqlite'; note?: string }> {
    const live = await detectLiveDesktopApi();
    if (!live) {
      return {
        delivered: false,
        mode: 'offline_sqlite',
        note: 'SelfWork desktop is not running; persisted active document/sheet in SQLite instead.',
      };
    }
    const res = await fetchLocalApi<{ ok?: boolean }>(live, 'POST', '/api/v1/view', {
      docId: cmd.docId,
      sheetId: cmd.sheetId ?? null,
      focusNodeId: cmd.focusNodeId ?? null,
      fitMap: Boolean(cmd.fitMap),
      viewMode: cmd.viewMode ?? null,
    });
    return {
      delivered: res.ok,
      mode: 'online_api',
    };
  }

  async readRawSetting(key: string): Promise<string | null> {
    const live = await detectLiveDesktopApi();
    if (live) {
      const res = await fetchLocalApi<{ ok?: boolean; value?: string | null }>(
        live,
        'GET',
        `/api/v1/settings/${encodeURIComponent(key)}`,
      );
      if (res.ok) return res.data.value ?? null;
    }
    const db = openSqliteDb(resolveSqliteDbPath());
    try {
      return getSettingSqlite(db, key);
    } finally {
      db.close();
    }
  }

  async writeRawSetting(key: string, value: string): Promise<void> {
    const live = await detectLiveDesktopApi();
    if (live) {
      const res = await fetchLocalApi<{ ok?: boolean; error?: string }>(
        live,
        'PUT',
        `/api/v1/settings/${encodeURIComponent(key)}`,
        { value },
      );
      if (!res.ok) {
        if (res.status === 403) {
          throw new Error('READ_ONLY_MODE: SelfWork Desktop Local API is currently locked in Read-Only mode.');
        }
        throw new Error(res.data.error || `Failed to update setting ${key} (${res.status})`);
      }
      return;
    }
    if (process.env.SELFWORK_READ_ONLY === '1') {
      throw new Error('READ_ONLY_MODE: SELFWORK_READ_ONLY=1 prevents setting writes.');
    }
    const now = Date.now();
    const db = openSqliteDb(resolveSqliteDbPath());
    try {
      db.prepare(
        `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      ).run(key, value, now);
    } finally {
      db.close();
    }
  }

  getTasksSettingKey(): string {
    return TASKS_STORAGE_SETTING_KEY;
  }
}
