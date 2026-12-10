/**
 * MindMap-to-Document Link Persistence Service (L1 Repository).
 *
 * Uses Tauri SQLite (`mindmap_doc_links` table) as primary storage and mirrors
 * into localStorage (`selfwork_mindmap_doc_links_v1`) for headless browser / CDP
 * and offline fallback parity.
 */

import type {
  MindMapDocLinkRecord,
  MindMapDocLinkStatus,
} from '../components/mindmap/mindmapDocSynergyEngine.ts';
import { buildMindMapNodeLinkKey } from '../components/mindmap/mindmapDocSynergyEngine.ts';

const STORAGE_KEY = 'selfwork_mindmap_doc_links_v1';

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return await invoke<T>(cmd, args);
}

function readLocalLinks(): MindMapDocLinkRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MindMapDocLinkRecord[]) : [];
  } catch (err) {
    console.warn('[mindmapDocLinks] Failed to parse localStorage cache', err);
    return [];
  }
}

function writeLocalLinks(links: MindMapDocLinkRecord[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(links));
  } catch (err) {
    console.warn('[mindmapDocLinks] Failed to write localStorage cache', err);
  }
}

function normalizeLink(raw: Record<string, unknown>): MindMapDocLinkRecord {
  const now = Date.now();
  const status: MindMapDocLinkStatus = raw.status === 'orphaned' ? 'orphaned' : 'active';
  return {
    id: String(raw.id || ''),
    mindmapDocId: String(raw.mindmapDocId ?? raw.mindmap_doc_id ?? ''),
    sheetId: String(raw.sheetId ?? raw.sheet_id ?? ''),
    nodeId: String(raw.nodeId ?? raw.node_id ?? ''),
    docPageId: String(raw.docPageId ?? raw.doc_page_id ?? ''),
    status,
    wordCount:
      typeof raw.wordCount === 'number'
        ? raw.wordCount
        : typeof raw.word_count === 'number'
        ? raw.word_count
        : 0,
    preview: String(raw.preview ?? ''),
    createdAt:
      typeof raw.createdAt === 'number'
        ? raw.createdAt
        : typeof raw.created_at === 'number'
        ? raw.created_at
        : now,
    updatedAt:
      typeof raw.updatedAt === 'number'
        ? raw.updatedAt
        : typeof raw.updated_at === 'number'
        ? raw.updated_at
        : now,
  };
}

export async function loadMindMapDocLinks(
  mindmapDocId?: string
): Promise<MindMapDocLinkRecord[]> {
  try {
    const raw = await tauriInvoke<Record<string, unknown>[]>('db_get_mindmap_doc_links', {
      mindmapDocId: mindmapDocId ?? null,
    });
    if (Array.isArray(raw)) {
      const normalized = raw.map(normalizeLink).filter((l) => l.id && l.nodeId && l.docPageId);
      if (!mindmapDocId) {
        writeLocalLinks(normalized);
      } else {
        const others = readLocalLinks().filter((l) => l.mindmapDocId !== mindmapDocId);
        writeLocalLinks([...others, ...normalized]);
      }
      return normalized;
    }
  } catch (err) {
    // Fallback cleanly in pure browser / headless Chromium mode
    console.debug('[mindmapDocLinks] Using localStorage fallback for load', err);
  }

  const all = readLocalLinks();
  return mindmapDocId ? all.filter((l) => l.mindmapDocId === mindmapDocId) : all;
}

export async function saveMindMapDocLink(link: MindMapDocLinkRecord): Promise<void> {
  try {
    await tauriInvoke('db_save_mindmap_doc_link', { link });
  } catch (err) {
    console.debug('[mindmapDocLinks] Using localStorage fallback for save', err);
  }

  const all = readLocalLinks();
  const key = buildMindMapNodeLinkKey(link.mindmapDocId, link.sheetId, link.nodeId);
  const idx = all.findIndex(
    (l) =>
      l.id === link.id || buildMindMapNodeLinkKey(l.mindmapDocId, l.sheetId, l.nodeId) === key
  );
  if (idx >= 0) {
    all[idx] = link;
  } else {
    all.push(link);
  }
  writeLocalLinks(all);
}

export async function deleteMindMapDocLink(id: string): Promise<void> {
  try {
    await tauriInvoke('db_delete_mindmap_doc_link', { id });
  } catch (err) {
    console.debug('[mindmapDocLinks] Using localStorage fallback for delete', err);
  }

  const next = readLocalLinks().filter((l) => l.id !== id);
  writeLocalLinks(next);
}

export async function updateMindMapDocLinkStatus(
  id: string,
  status: MindMapDocLinkStatus
): Promise<void> {
  const now = Date.now();
  try {
    await tauriInvoke('db_update_mindmap_doc_link_status', {
      id,
      status,
      updatedAt: now,
    });
  } catch (err) {
    console.debug('[mindmapDocLinks] Using localStorage fallback for status update', err);
  }

  const all = readLocalLinks().map((l) =>
    l.id === id ? { ...l, status, updatedAt: now } : l
  );
  writeLocalLinks(all);
}
