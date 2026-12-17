/**
 * L3 Store: bounded localStorage persistence for Docs AI sessions and audit entries.
 * Never stores API keys or heavy proposal block snapshots.
 */
import type { DocsAiAuditEntry, DocsAiSession, DocsAiUiMessage } from '../types/docsAi.ts';
import { DOCS_AI_POLICY } from '../components/docs/ai/docsAiCatalog.ts';

export const DOCS_AI_SESSIONS_KEY = 'selfwork_docs_ai_sessions_v1';
export const DOCS_AI_AUDIT_KEY = 'selfwork_docs_ai_audit_v1';

function safeStorage(): Storage | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  return window.localStorage;
}

function sanitizeMessage(raw: unknown): DocsAiUiMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Partial<DocsAiUiMessage>;
  if (typeof m.id !== 'string' || !m.id) return null;
  if (m.role !== 'user' && m.role !== 'assistant') return null;
  const steps = Array.isArray(m.steps)
    ? m.steps.map((s) => ({
        id: String(s.id || ''),
        callId: String(s.callId || ''),
        tool: String(s.tool || ''),
        label: String(s.label || ''),
        argsSummary: String(s.argsSummary || ''),
        status: s.status === 'error' ? 'error' : s.status === 'running' ? 'done' : 'done',
        ...(s.summary ? { summary: String(s.summary) } : {}),
        ...(s.errorCode ? { errorCode: String(s.errorCode) } : {}),
        ...(s.proposalId ? { proposalId: String(s.proposalId) } : {}),
      }))
    : undefined;
  return {
    id: m.id,
    role: m.role,
    content: typeof m.content === 'string' ? m.content : '',
    ...(typeof m.reasoning === 'string' && m.reasoning ? { reasoning: m.reasoning } : {}),
    createdAt: typeof m.createdAt === 'number' ? m.createdAt : Date.now(),
    ...(m.status ? { status: m.status === 'streaming' ? 'stopped' : m.status } : {}),
    ...(steps && steps.length > 0 ? { steps: steps as DocsAiUiMessage['steps'] } : {}),
    ...(typeof m.proposalId === 'string' && m.proposalId ? { proposalId: m.proposalId } : {}),
    ...(Array.isArray(m.choices) && m.choices.length > 0 ? { choices: m.choices.slice(0, 12) } : {}),
    ...(m.error ? { error: m.error } : {}),
  };
}

function sanitizeSession(raw: unknown): DocsAiSession | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<DocsAiSession>;
  if (typeof s.id !== 'string' || !s.id) return null;
  const messages = Array.isArray(s.messages)
    ? s.messages.map(sanitizeMessage).filter((m): m is DocsAiUiMessage => Boolean(m))
    : [];
  const capped = messages.slice(-DOCS_AI_POLICY.maxMessagesPerSession);
  return {
    id: s.id,
    title: typeof s.title === 'string' && s.title.trim() ? s.title.slice(0, 60) : '新对话',
    ...(typeof s.pageId === 'string' && s.pageId ? { pageId: s.pageId } : {}),
    createdAt: typeof s.createdAt === 'number' ? s.createdAt : Date.now(),
    updatedAt: typeof s.updatedAt === 'number' ? s.updatedAt : Date.now(),
    messages: capped,
  };
}

export function loadAiSessions(): DocsAiSession[] {
  const storage = safeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(DOCS_AI_SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizeSession)
      .filter((s): s is DocsAiSession => Boolean(s))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, DOCS_AI_POLICY.sessionCap);
  } catch (err) {
    console.warn('[docsAiStore] failed to parse sessions:', err);
    return [];
  }
}

function writeSessions(sessions: DocsAiSession[]): void {
  const storage = safeStorage();
  if (!storage) return;
  const bounded = sessions
    .map(sanitizeSession)
    .filter((s): s is DocsAiSession => Boolean(s))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, DOCS_AI_POLICY.sessionCap);
  try {
    storage.setItem(DOCS_AI_SESSIONS_KEY, JSON.stringify(bounded));
  } catch (err) {
    console.warn('[docsAiStore] failed to persist sessions:', err);
  }
}

export function saveAiSession(session: DocsAiSession): DocsAiSession[] {
  const existing = loadAiSessions();
  const cleaned = sanitizeSession(session);
  if (!cleaned) return existing;
  const next = [cleaned, ...existing.filter((s) => s.id !== cleaned.id)];
  writeSessions(next);
  return loadAiSessions();
}

export function deleteAiSession(id: string): DocsAiSession[] {
  const existing = loadAiSessions();
  writeSessions(existing.filter((s) => s.id !== id));
  return loadAiSessions();
}

export function clearAiSessions(): DocsAiSession[] {
  const storage = safeStorage();
  if (storage) {
    try {
      storage.removeItem(DOCS_AI_SESSIONS_KEY);
    } catch (err) {
      console.warn('[docsAiStore] failed to clear sessions:', err);
    }
  }
  return [];
}

function sanitizeAuditEntry(raw: unknown): DocsAiAuditEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Partial<DocsAiAuditEntry>;
  if (typeof e.id !== 'string' || !e.id) return null;
  if (typeof e.action !== 'string' || !e.action) return null;
  const actor: DocsAiAuditEntry['actor'] =
    e.actor === 'agent-proxy' || e.actor === 'auto-policy' ? e.actor : 'human';
  return {
    id: e.id,
    timestamp: typeof e.timestamp === 'number' ? e.timestamp : Date.now(),
    action: e.action,
    actor,
    ...(typeof e.pageId === 'string' && e.pageId ? { pageId: e.pageId } : {}),
    ...(typeof e.proposalId === 'string' && e.proposalId ? { proposalId: e.proposalId } : {}),
    summary: typeof e.summary === 'string' ? e.summary.slice(0, DOCS_AI_POLICY.maxAuditSummaryChars) : '',
    ...(e.risk === 'low' || e.risk === 'medium' || e.risk === 'high' ? { risk: e.risk } : {}),
    ok: e.ok !== false,
  };
}

export function loadAiAudit(): DocsAiAuditEntry[] {
  const storage = safeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(DOCS_AI_AUDIT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizeAuditEntry)
      .filter((e): e is DocsAiAuditEntry => Boolean(e))
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, DOCS_AI_POLICY.auditCap);
  } catch (err) {
    console.warn('[docsAiStore] failed to parse audit log:', err);
    return [];
  }
}

function writeAudit(entries: DocsAiAuditEntry[]): void {
  const storage = safeStorage();
  if (!storage) return;
  const bounded = entries.slice(0, DOCS_AI_POLICY.auditCap);
  try {
    storage.setItem(DOCS_AI_AUDIT_KEY, JSON.stringify(bounded));
  } catch (err) {
    console.warn('[docsAiStore] failed to persist audit log:', err);
  }
}

export function appendAiAudit(
  input: Omit<DocsAiAuditEntry, 'id' | 'timestamp'> & { id?: string; timestamp?: number }
): DocsAiAuditEntry {
  const now = typeof input.timestamp === 'number' ? input.timestamp : Date.now();
  const entry: DocsAiAuditEntry = sanitizeAuditEntry({
    ...input,
    id: input.id || `audit_${now}_${Math.random().toString(36).slice(2, 8)}`,
    timestamp: now,
  }) || {
    id: `audit_${now}`,
    timestamp: now,
    action: input.action,
    actor: input.actor,
    summary: (input.summary || '').slice(0, DOCS_AI_POLICY.maxAuditSummaryChars),
    ok: input.ok !== false,
  };
  const existing = loadAiAudit();
  writeAudit([entry, ...existing.filter((e) => e.id !== entry.id)]);
  return entry;
}

export function clearAiAudit(): DocsAiAuditEntry[] {
  const storage = safeStorage();
  if (storage) {
    try {
      storage.removeItem(DOCS_AI_AUDIT_KEY);
    } catch (err) {
      console.warn('[docsAiStore] failed to clear audit log:', err);
    }
  }
  return [];
}
