/**
 * L3 Store: bounded localStorage persistence for Docs AI sessions and audit entries.
 * Never stores API keys or heavy proposal block snapshots.
 */
import type {
  DocsAiAuditEntry,
  DocsAiSession,
  DocsAiTurnSummary,
  DocsAiUiMessage,
} from '../types/docsAi.ts';
import { DOCS_AI_POLICY } from '../components/docs/ai/docsAiCatalog.ts';
import {
  DOCS_AI_POLICY_VERSION,
  DOCS_AI_RUNTIME_PERSIST_POLICY,
} from '../components/docs/ai/docsAiPolicies.ts';
import { sanitizeHistoryMessages } from '../utils/docsAiContextEngine.ts';
import {
  clearPersistedRuntimeStates,
  hasDesktopRuntime,
  hydratePersistedRuntimeStatesAsync,
  loadLocalRuntimeStates,
  mergeLocalRuntimeStates,
  persistRuntimeState,
  removePersistedRuntimeState,
  sanitizeCitationsField,
  sanitizeTelemetryField,
  sanitizeUsageField,
  type DocsAiPersistedRuntimeState,
} from './docsAiPersistence.ts';

export const DOCS_AI_SESSIONS_KEY = 'selfwork_docs_ai_sessions_v1';
export const DOCS_AI_AUDIT_KEY = 'selfwork_docs_ai_audit_v1';

const storeListeners = new Set<() => void>();

export function subscribeDocsAiStore(listener: () => void): () => void {
  storeListeners.add(listener);
  return () => {
    storeListeners.delete(listener);
  };
}

function notifyStoreListeners(): void {
  for (const listener of Array.from(storeListeners)) {
    try {
      listener();
    } catch (err) {
      console.warn('[docsAiStore] listener failed:', err);
    }
  }
}

function safeStorage(): Storage | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  return window.localStorage;
}

function sanitizeTurnSummary(raw: unknown): DocsAiTurnSummary | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const s = raw as Partial<DocsAiTurnSummary>;
  if (s.intent !== 'production' && s.intent !== 'question') return undefined;
  if (
    s.toolChoice !== 'auto' &&
    s.toolChoice !== 'required' &&
    s.toolChoice !== 'none' &&
    s.toolChoice !== 'named'
  ) {
    return undefined;
  }
  if (
    s.status !== 'completed' &&
    s.status !== 'awaiting_confirmation' &&
    s.status !== 'error' &&
    s.status !== 'cancelled' &&
    s.status !== 'max_steps'
  ) {
    return undefined;
  }
  return {
    intent: s.intent,
    toolChoice: s.toolChoice,
    ...(typeof s.model === 'string' && s.model ? { model: s.model.slice(0, 128) } : {}),
    toolCallCount:
      typeof s.toolCallCount === 'number' && Number.isFinite(s.toolCallCount)
        ? Math.max(0, Math.floor(s.toolCallCount))
        : 0,
    successfulToolCount:
      typeof s.successfulToolCount === 'number' && Number.isFinite(s.successfulToolCount)
        ? Math.max(0, Math.floor(s.successfulToolCount))
        : 0,
    proposalIds: Array.isArray(s.proposalIds)
      ? s.proposalIds.filter((id): id is string => typeof id === 'string' && Boolean(id)).slice(0, 20)
      : [],
    ...(typeof s.degradedFeature === 'string' && s.degradedFeature
      ? { degradedFeature: s.degradedFeature.slice(0, 64) }
      : {}),
    ...(typeof s.errorCode === 'string' && s.errorCode ? { errorCode: s.errorCode.slice(0, 128) } : {}),
    status: s.status,
  };
}

function sanitizeMessage(raw: unknown): DocsAiUiMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Partial<DocsAiUiMessage>;
  if (typeof m.id !== 'string' || !m.id) return null;
  if (m.role !== 'user' && m.role !== 'assistant') return null;
  const steps = Array.isArray(m.steps)
    ? m.steps
        .filter((s) => Boolean(s && typeof s === 'object'))
        .slice(0, DOCS_AI_RUNTIME_PERSIST_POLICY.maxStepsPerMessage)
        .map((s) => ({
          id: String(s.id || ''),
          callId: String(s.callId || ''),
          tool: String(s.tool || ''),
          label: String(s.label || ''),
          argsSummary: String(s.argsSummary || ''),
          status: s.status === 'error' ? 'error' : s.status === 'running' ? 'done' : 'done',
          ...(s.summary ? { summary: String(s.summary) } : {}),
          ...(s.errorCode ? { errorCode: String(s.errorCode) } : {}),
          ...(s.proposalId ? { proposalId: String(s.proposalId) } : {}),
          ...(Array.isArray(s.argsRepaired) && s.argsRepaired.length > 0
            ? { argsRepaired: s.argsRepaired.filter((r): r is string => typeof r === 'string').slice(0, 12) }
            : {}),
        }))
    : undefined;
  const citations = sanitizeCitationsField(m.citations);
  const usage = sanitizeUsageField(m.usage);
  const contextTelemetry = sanitizeTelemetryField(m.contextTelemetry);
  const turnSummary = sanitizeTurnSummary(m.turnSummary);
  const finishReason =
    typeof m.finishReason === 'string' || m.finishReason === null ? m.finishReason : undefined;
  return {
    id: m.id,
    role: m.role,
    content: typeof m.content === 'string' ? m.content : '',
    ...(typeof m.reasoning === 'string' && m.reasoning ? { reasoning: m.reasoning } : {}),
    createdAt: typeof m.createdAt === 'number' ? m.createdAt : Date.now(),
    ...(m.status ? { status: m.status === 'streaming' ? 'stopped' : m.status } : {}),
    ...(steps && steps.length > 0 ? { steps: steps as DocsAiUiMessage['steps'] } : {}),
    ...(typeof m.proposalId === 'string' && m.proposalId ? { proposalId: m.proposalId } : {}),
    ...(Array.isArray(m.choices) && m.choices.length > 0
      ? { choices: m.choices.slice(0, DOCS_AI_RUNTIME_PERSIST_POLICY.maxChoicesPerMessage) }
      : {}),
    ...(m.error ? { error: m.error } : {}),
    ...(citations ? { citations } : {}),
    ...(usage ? { usage } : {}),
    ...(finishReason !== undefined ? { finishReason } : {}),
    ...(contextTelemetry ? { contextTelemetry } : {}),
    ...(m.source === 'chat' || m.source === 'slash' || m.source === 'inline'
      ? { source: m.source }
      : {}),
    ...(m.turnIntent === 'production' || m.turnIntent === 'question'
      ? { turnIntent: m.turnIntent }
      : {}),
    ...(turnSummary ? { turnSummary } : {}),
    ...(typeof m.degradedFeature === 'string' && m.degradedFeature
      ? { degradedFeature: m.degradedFeature.slice(0, 64) }
      : {}),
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
  const rawHistory = Array.isArray(s.llmHistory)
    ? s.llmHistory.filter(
        (h) => Boolean(h && typeof h === 'object' && typeof (h as { role?: unknown }).role === 'string')
      )
    : [];
  const llmHistory =
    rawHistory.length > 0
      ? sanitizeHistoryMessages(rawHistory).slice(-DOCS_AI_RUNTIME_PERSIST_POLICY.maxLlmHistoryMessages)
      : [];
  const usage = sanitizeUsageField(s.usage);
  const contextTelemetry = sanitizeTelemetryField(s.contextTelemetry);
  return {
    id: s.id,
    title: typeof s.title === 'string' && s.title.trim() ? s.title.slice(0, 60) : '新对话',
    ...(typeof s.pageId === 'string' && s.pageId ? { pageId: s.pageId } : {}),
    createdAt: typeof s.createdAt === 'number' ? s.createdAt : Date.now(),
    updatedAt: typeof s.updatedAt === 'number' ? s.updatedAt : Date.now(),
    messages: capped,
    ...(llmHistory.length > 0 ? { llmHistory } : {}),
    ...(typeof s.contextSummary === 'string' && s.contextSummary
      ? { contextSummary: s.contextSummary.slice(0, DOCS_AI_RUNTIME_PERSIST_POLICY.maxContextSummaryChars) }
      : {}),
    ...(usage ? { usage } : {}),
    ...(contextTelemetry ? { contextTelemetry } : {}),
    ...(typeof s.policyVersion === 'number' && Number.isFinite(s.policyVersion)
      ? { policyVersion: Math.floor(s.policyVersion) }
      : {}),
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
    const runtimeMap = new Map(loadLocalRuntimeStates().map((r) => [r.sessionId, r]));
    return parsed
      .map((item) => {
        const cleaned = sanitizeSession(item);
        if (!cleaned) return null;
        const rt = runtimeMap.get(cleaned.id);
        if (!rt) return cleaned;
        return {
          ...cleaned,
          llmHistory:
            cleaned.llmHistory && cleaned.llmHistory.length > 0 ? cleaned.llmHistory : rt.llmHistory,
          ...(cleaned.contextSummary || !rt.contextSummary
            ? {}
            : { contextSummary: rt.contextSummary }),
          ...(cleaned.usage || !rt.usage ? {} : { usage: rt.usage }),
          ...(cleaned.policyVersion || !rt.policyVersion ? {} : { policyVersion: rt.policyVersion }),
        };
      })
      .filter((s): s is DocsAiSession => Boolean(s))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, DOCS_AI_POLICY.sessionCap);
  } catch (err) {
    console.warn('[docsAiStore] failed to parse sessions:', err);
    return [];
  }
}

export function getStoredRuntimeState(sessionId: string): DocsAiPersistedRuntimeState | null {
  return loadLocalRuntimeStates().find((s) => s.sessionId === sessionId) ?? null;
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
  if (cleaned.llmHistory && cleaned.llmHistory.length > 0) {
    persistRuntimeState({
      sessionId: cleaned.id,
      llmHistory: cleaned.llmHistory,
      ...(cleaned.contextSummary ? { contextSummary: cleaned.contextSummary } : {}),
      ...(cleaned.usage ? { usage: cleaned.usage } : {}),
      policyVersion: cleaned.policyVersion ?? DOCS_AI_POLICY_VERSION,
      updatedAt: cleaned.updatedAt,
    });
  }
  return loadAiSessions();
}

export function deleteAiSession(id: string): DocsAiSession[] {
  const existing = loadAiSessions();
  writeSessions(existing.filter((s) => s.id !== id));
  removePersistedRuntimeState(id);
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
  clearPersistedRuntimeStates();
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

// Desktop SQLite runtime-state hydration: merge newest states into the local mirror
// so resumed sessions can restore history after reload.
if (hasDesktopRuntime()) {
  void hydratePersistedRuntimeStatesAsync().then((states) => {
    if (!Array.isArray(states) || states.length === 0) return;
    mergeLocalRuntimeStates(states);
    notifyStoreListeners();
  });
}
