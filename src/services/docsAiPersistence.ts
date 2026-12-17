/**
 * L3 Service: Docs AI persistence adapter (localStorage mirror + optional Tauri SQLite store).
 * Stores proposals and resumable session runtime state only. API keys are never persisted here.
 */
import type {
  AiChatMessage,
  AiUsage,
  DocsAiCitation,
  DocsAiContextTelemetry,
  DocsAiProposal,
  DocsAiRisk,
} from '../types/docsAi.ts';
import type { BlockType, DocBlock } from '../types/docs.ts';
import { DOCS_AI_RUNTIME_PERSIST_POLICY } from '../components/docs/ai/docsAiPolicies.ts';
import { sanitizeHistoryMessages } from '../utils/docsAiContextEngine.ts';

export const DOCS_AI_PROPOSALS_LOCAL_KEY = 'selfwork_docs_ai_proposals_v1';
export const DOCS_AI_RUNTIME_LOCAL_KEY = 'selfwork_docs_ai_runtime_v1';

export interface DocsAiPersistedRuntimeState {
  sessionId: string;
  llmHistory: AiChatMessage[];
  contextSummary?: string;
  usage?: AiUsage;
  policyVersion?: number;
  updatedAt: number;
}

interface DesktopStoreRecord {
  id?: unknown;
  payloadJson?: unknown;
  updatedAt?: unknown;
}

function safeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch (err) {
    console.warn('[docsAiPersistence] localStorage unavailable:', err);
    return null;
  }
}

export function hasDesktopRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

async function desktopInvoke<T>(cmd: string, args: Record<string, unknown>): Promise<T> {
  const mod = await import('@tauri-apps/api/core');
  return mod.invoke<T>(cmd, args);
}

export function sanitizeUsageField(raw: unknown): AiUsage | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const u = raw as Partial<AiUsage>;
  const out: AiUsage = {};
  if (typeof u.promptTokens === 'number' && Number.isFinite(u.promptTokens) && u.promptTokens >= 0) {
    out.promptTokens = Math.floor(u.promptTokens);
  }
  if (typeof u.completionTokens === 'number' && Number.isFinite(u.completionTokens) && u.completionTokens >= 0) {
    out.completionTokens = Math.floor(u.completionTokens);
  }
  if (typeof u.totalTokens === 'number' && Number.isFinite(u.totalTokens) && u.totalTokens >= 0) {
    out.totalTokens = Math.floor(u.totalTokens);
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function sanitizeTelemetryField(raw: unknown): DocsAiContextTelemetry | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const t = raw as Partial<DocsAiContextTelemetry>;
  if (
    typeof t.estimatedTokens !== 'number' ||
    typeof t.budgetTokens !== 'number' ||
    typeof t.usageRatio !== 'number'
  ) {
    return undefined;
  }
  const out: DocsAiContextTelemetry = {
    estimatedTokens: Math.max(0, Math.floor(t.estimatedTokens)),
    budgetTokens: Math.max(1, Math.floor(t.budgetTokens)),
    usageRatio: Number.isFinite(t.usageRatio) ? t.usageRatio : 0,
    saturated: t.saturated === true,
    nearLimit: t.nearLimit === true,
    messageCount: typeof t.messageCount === 'number' && t.messageCount >= 0 ? Math.floor(t.messageCount) : 0,
    toolMessageCount:
      typeof t.toolMessageCount === 'number' && t.toolMessageCount >= 0
        ? Math.floor(t.toolMessageCount)
        : 0,
  };
  if (typeof t.prunedCount === 'number' && t.prunedCount > 0) {
    out.prunedCount = Math.floor(t.prunedCount);
  }
  if (t.compacted === true) out.compacted = true;
  if (typeof t.compactionCount === 'number' && t.compactionCount > 0) {
    out.compactionCount = Math.floor(t.compactionCount);
  }
  return out;
}

export function sanitizeCitationsField(raw: unknown): DocsAiCitation[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: DocsAiCitation[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Partial<DocsAiCitation>;
    if (
      typeof c.id !== 'string' ||
      !c.id ||
      typeof c.pageId !== 'string' ||
      !c.pageId ||
      typeof c.href !== 'string'
    ) {
      continue;
    }
    out.push({
      id: c.id.slice(0, 200),
      pageId: c.pageId.slice(0, 128),
      ...(typeof c.blockId === 'string' && c.blockId ? { blockId: c.blockId.slice(0, 128) } : {}),
      label: typeof c.label === 'string' ? c.label.slice(0, 200) : '',
      href: c.href.slice(0, 400),
      valid: c.valid === true,
      ...(typeof c.reason === 'string' && c.reason ? { reason: c.reason.slice(0, 120) } : {}),
    });
    if (out.length >= DOCS_AI_RUNTIME_PERSIST_POLICY.maxCitationsPerMessage) break;
  }
  return out.length > 0 ? out : undefined;
}

function sanitizeBlockArray(raw: unknown): DocBlock[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const blocks: DocBlock[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const b = item as Partial<DocBlock>;
    if (typeof b.id !== 'string' || !b.id || typeof b.blockType !== 'string') continue;
    blocks.push({
      id: b.id,
      pageId: typeof b.pageId === 'string' ? b.pageId : '',
      ...(typeof b.parentId === 'string' && b.parentId ? { parentId: b.parentId } : {}),
      blockType: b.blockType as BlockType,
      content: typeof b.content === 'string' ? b.content : '',
      ...(b.properties && typeof b.properties === 'object' ? { properties: b.properties } : {}),
      ...(b.format && typeof b.format === 'object' ? { format: b.format } : {}),
      sortOrder: typeof b.sortOrder === 'number' && Number.isFinite(b.sortOrder) ? b.sortOrder : 0,
      createdAt: typeof b.createdAt === 'number' ? b.createdAt : 0,
      updatedAt: typeof b.updatedAt === 'number' ? b.updatedAt : 0,
    });
  }
  return blocks;
}

export function sanitizePersistedProposal(raw: unknown): DocsAiProposal | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Partial<DocsAiProposal>;
  if (typeof p.id !== 'string' || !p.id || p.id.length > 128) return null;
  const kind = p.kind === 'edit' || p.kind === 'create' ? p.kind : null;
  if (!kind) return null;
  const status =
    p.status === 'pending' ||
    p.status === 'applied' ||
    p.status === 'rejected' ||
    p.status === 'stale' ||
    p.status === 'undone'
      ? p.status
      : null;
  if (!status) return null;
  if (typeof p.summary !== 'string') return null;
  const risk: DocsAiRisk = p.risk === 'low' || p.risk === 'medium' || p.risk === 'high' ? p.risk : 'medium';
  const now = Date.now();
  const diff = Array.isArray(p.diff)
    ? p.diff
        .filter((d): d is DocsAiProposal['diff'][number] => Boolean(d && typeof d === 'object' && typeof (d as { blockId?: unknown }).blockId === 'string'))
        .slice(0, 200)
        .map((d): DocsAiProposal['diff'][number] => {
          const kind: DocsAiProposal['diff'][number]['kind'] =
            d.kind === 'added' || d.kind === 'removed' ? d.kind : 'changed';
          return {
            kind,
            blockId: String(d.blockId),
            blockType: d.blockType,
            before: typeof d.before === 'string' ? d.before : '',
            after: typeof d.after === 'string' ? d.after : '',
          };
        })
    : [];
  const out: DocsAiProposal = {
    id: p.id,
    kind,
    ...(typeof p.pageId === 'string' && p.pageId ? { pageId: p.pageId } : {}),
    ...(typeof p.pageTitle === 'string' ? { pageTitle: p.pageTitle } : {}),
    ...(typeof p.title === 'string' ? { title: p.title } : {}),
    ...(typeof p.partitionId === 'string' && p.partitionId ? { partitionId: p.partitionId } : {}),
    summary: p.summary.slice(0, 300),
    operationsSummary: Array.isArray(p.operationsSummary)
      ? p.operationsSummary.filter((s): s is string => typeof s === 'string').slice(0, 50)
      : [],
    risk,
    diff,
    ...(p.beforeBlocks ? { beforeBlocks: sanitizeBlockArray(p.beforeBlocks) || [] } : {}),
    ...(p.nextBlocks ? { nextBlocks: sanitizeBlockArray(p.nextBlocks) || [] } : {}),
    ...(typeof p.baseSignature === 'string' ? { baseSignature: p.baseSignature } : {}),
    ...(typeof p.nextSignature === 'string' ? { nextSignature: p.nextSignature } : {}),
    ...(typeof p.createMarkdown === 'string' ? { createMarkdown: p.createMarkdown } : {}),
    ...(p.createBlocks ? { createBlocks: sanitizeBlockArray(p.createBlocks) || [] } : {}),
    ...(p.sideEffects && typeof p.sideEffects === 'object'
      ? {
          sideEffects: {
            addComments: Array.isArray(p.sideEffects.addComments)
              ? p.sideEffects.addComments
                  .filter((c) => c && typeof c.quote === 'string' && typeof c.content === 'string')
                  .slice(0, 40)
                  .map((c) => ({
                    ...(typeof c.blockId === 'string' && c.blockId ? { blockId: c.blockId } : {}),
                    quote: c.quote.slice(0, 400),
                    content: c.content.slice(0, 2000),
                  }))
              : undefined,
          },
        }
      : {}),
    status,
    ...(p.autoApplied === true ? { autoApplied: true } : {}),
    ...(typeof p.createdPageId === 'string' && p.createdPageId ? { createdPageId: p.createdPageId } : {}),
    ...(Array.isArray(p.createdCommentIds)
      ? { createdCommentIds: p.createdCommentIds.filter((s): s is string => typeof s === 'string').slice(0, 40) }
      : {}),
    createdAt: typeof p.createdAt === 'number' && Number.isFinite(p.createdAt) ? p.createdAt : now,
    updatedAt: typeof p.updatedAt === 'number' && Number.isFinite(p.updatedAt) ? p.updatedAt : now,
  };
  return out;
}

function sanitizeRuntimeState(raw: unknown): DocsAiPersistedRuntimeState | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<DocsAiPersistedRuntimeState>;
  if (typeof s.sessionId !== 'string' || !s.sessionId || s.sessionId.length > 128) return null;
  const rawHistory = Array.isArray(s.llmHistory)
    ? s.llmHistory.filter((m): m is AiChatMessage => Boolean(m && typeof m === 'object' && typeof (m as { role?: unknown }).role === 'string'))
    : [];
  const history = sanitizeHistoryMessages(rawHistory).slice(
    -DOCS_AI_RUNTIME_PERSIST_POLICY.maxLlmHistoryMessages
  );
  const out: DocsAiPersistedRuntimeState = {
    sessionId: s.sessionId,
    llmHistory: history,
    updatedAt: typeof s.updatedAt === 'number' && Number.isFinite(s.updatedAt) ? s.updatedAt : Date.now(),
  };
  if (typeof s.contextSummary === 'string' && s.contextSummary) {
    out.contextSummary = s.contextSummary.slice(0, DOCS_AI_RUNTIME_PERSIST_POLICY.maxContextSummaryChars);
  }
  const usage = sanitizeUsageField(s.usage);
  if (usage) out.usage = usage;
  if (typeof s.policyVersion === 'number' && Number.isFinite(s.policyVersion)) {
    out.policyVersion = Math.floor(s.policyVersion);
  }
  return out;
}

function readLocalArray(key: string): unknown[] {
  const storage = safeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn(`[docsAiPersistence] failed to parse ${key}:`, err);
    return [];
  }
}

function writeLocalArray(key: string, items: unknown[]): void {
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(items));
  } catch (err) {
    console.warn(`[docsAiPersistence] failed to write ${key}:`, err);
  }
}

export function loadLocalProposals(): DocsAiProposal[] {
  return readLocalArray(DOCS_AI_PROPOSALS_LOCAL_KEY)
    .map(sanitizePersistedProposal)
    .filter((p): p is DocsAiProposal => Boolean(p))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, DOCS_AI_RUNTIME_PERSIST_POLICY.maxProposals);
}

function writeLocalProposals(list: DocsAiProposal[]): void {
  const bounded = list
    .map(sanitizePersistedProposal)
    .filter((p): p is DocsAiProposal => Boolean(p))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, DOCS_AI_RUNTIME_PERSIST_POLICY.maxProposals);
  writeLocalArray(DOCS_AI_PROPOSALS_LOCAL_KEY, bounded);
}

function serializedSizeOk(payloadJson: string): boolean {
  return payloadJson.length > 0 && payloadJson.length <= DOCS_AI_RUNTIME_PERSIST_POLICY.maxDesktopPayloadChars;
}

export function persistProposal(proposal: DocsAiProposal): void {
  const clean = sanitizePersistedProposal(proposal);
  if (!clean) return;
  const local = loadLocalProposals().filter((p) => p.id !== clean.id);
  local.unshift(clean);
  writeLocalProposals(local);
  if (!hasDesktopRuntime()) return;
  const payloadJson = JSON.stringify(clean);
  if (!serializedSizeOk(payloadJson)) {
    console.warn('[docsAiPersistence] proposal payload too large for desktop store:', clean.id);
    return;
  }
  void desktopInvoke('ai_store_put', {
    kind: 'proposal',
    id: clean.id,
    payloadJson,
    updatedAt: clean.updatedAt,
  }).catch((err) => {
    console.warn('[docsAiPersistence] desktop proposal persist failed:', err);
  });
}

export function removePersistedProposal(id: string): void {
  if (!id) return;
  writeLocalProposals(loadLocalProposals().filter((p) => p.id !== id));
  if (!hasDesktopRuntime()) return;
  void desktopInvoke('ai_store_delete', { kind: 'proposal', id }).catch((err) => {
    console.warn('[docsAiPersistence] desktop proposal delete failed:', err);
  });
}

export function clearPersistedProposals(): void {
  const storage = safeStorage();
  if (storage) {
    try {
      storage.removeItem(DOCS_AI_PROPOSALS_LOCAL_KEY);
    } catch (err) {
      console.warn('[docsAiPersistence] failed to clear local proposals:', err);
    }
  }
  if (!hasDesktopRuntime()) return;
  void desktopInvoke('ai_store_clear', { kind: 'proposal' }).catch((err) => {
    console.warn('[docsAiPersistence] desktop proposal clear failed:', err);
  });
}

export async function hydratePersistedProposalsAsync(): Promise<DocsAiProposal[]> {
  if (!hasDesktopRuntime()) return [];
  try {
    const records = await desktopInvoke<DesktopStoreRecord[]>('ai_store_load', { kind: 'proposal' });
    if (!Array.isArray(records)) return [];
    const out: DocsAiProposal[] = [];
    for (const rec of records) {
      if (!rec || typeof rec.payloadJson !== 'string') continue;
      try {
        const parsed = JSON.parse(rec.payloadJson) as unknown;
        const clean = sanitizePersistedProposal(parsed);
        if (clean) out.push(clean);
      } catch (err) {
        console.warn('[docsAiPersistence] failed to parse desktop proposal record:', err);
      }
    }
    return out
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0) || (b.createdAt || 0) - (a.createdAt || 0))
      .slice(0, DOCS_AI_RUNTIME_PERSIST_POLICY.maxProposals);
  } catch (err) {
    console.warn('[docsAiPersistence] failed to load desktop proposals:', err);
    return [];
  }
}

export function loadLocalRuntimeStates(): DocsAiPersistedRuntimeState[] {
  return readLocalArray(DOCS_AI_RUNTIME_LOCAL_KEY)
    .map(sanitizeRuntimeState)
    .filter((s): s is DocsAiPersistedRuntimeState => Boolean(s))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, DOCS_AI_RUNTIME_PERSIST_POLICY.maxRuntimeStates);
}

function writeLocalRuntimeStates(list: DocsAiPersistedRuntimeState[]): void {
  const bounded = list
    .map(sanitizeRuntimeState)
    .filter((s): s is DocsAiPersistedRuntimeState => Boolean(s))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, DOCS_AI_RUNTIME_PERSIST_POLICY.maxRuntimeStates);
  writeLocalArray(DOCS_AI_RUNTIME_LOCAL_KEY, bounded);
}

export function mergeLocalRuntimeStates(
  incoming: readonly DocsAiPersistedRuntimeState[]
): DocsAiPersistedRuntimeState[] {
  const bySession = new Map<string, DocsAiPersistedRuntimeState>();
  for (const existing of loadLocalRuntimeStates()) {
    bySession.set(existing.sessionId, existing);
  }
  for (const raw of incoming || []) {
    const clean = sanitizeRuntimeState(raw);
    if (!clean) continue;
    const existing = bySession.get(clean.sessionId);
    if (!existing || clean.updatedAt >= existing.updatedAt) {
      bySession.set(clean.sessionId, clean);
    }
  }
  const merged = Array.from(bySession.values())
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, DOCS_AI_RUNTIME_PERSIST_POLICY.maxRuntimeStates);
  writeLocalRuntimeStates(merged);
  return merged;
}

export function persistRuntimeState(state: DocsAiPersistedRuntimeState): void {
  const clean = sanitizeRuntimeState(state);
  if (!clean) return;
  const local = loadLocalRuntimeStates().filter((s) => s.sessionId !== clean.sessionId);
  local.unshift(clean);
  writeLocalRuntimeStates(local);
  if (!hasDesktopRuntime()) return;
  const payloadJson = JSON.stringify(clean);
  if (!serializedSizeOk(payloadJson)) {
    console.warn('[docsAiPersistence] runtime state payload too large for desktop store:', clean.sessionId);
    return;
  }
  void desktopInvoke('ai_store_put', {
    kind: 'session_state',
    id: clean.sessionId,
    payloadJson,
    updatedAt: clean.updatedAt,
  }).catch((err) => {
    console.warn('[docsAiPersistence] desktop runtime state persist failed:', err);
  });
}

export function removePersistedRuntimeState(sessionId: string): void {
  if (!sessionId) return;
  writeLocalRuntimeStates(loadLocalRuntimeStates().filter((s) => s.sessionId !== sessionId));
  if (!hasDesktopRuntime()) return;
  void desktopInvoke('ai_store_delete', { kind: 'session_state', id: sessionId }).catch((err) => {
    console.warn('[docsAiPersistence] desktop runtime state delete failed:', err);
  });
}

export function clearPersistedRuntimeStates(): void {
  const storage = safeStorage();
  if (storage) {
    try {
      storage.removeItem(DOCS_AI_RUNTIME_LOCAL_KEY);
    } catch (err) {
      console.warn('[docsAiPersistence] failed to clear local runtime states:', err);
    }
  }
  if (!hasDesktopRuntime()) return;
  void desktopInvoke('ai_store_clear', { kind: 'session_state' }).catch((err) => {
    console.warn('[docsAiPersistence] desktop runtime state clear failed:', err);
  });
}

export async function hydratePersistedRuntimeStatesAsync(): Promise<DocsAiPersistedRuntimeState[]> {
  if (!hasDesktopRuntime()) return [];
  try {
    const records = await desktopInvoke<DesktopStoreRecord[]>('ai_store_load', { kind: 'session_state' });
    if (!Array.isArray(records)) return [];
    const out: DocsAiPersistedRuntimeState[] = [];
    for (const rec of records) {
      if (!rec || typeof rec.payloadJson !== 'string') continue;
      try {
        const parsed = JSON.parse(rec.payloadJson) as unknown;
        const clean = sanitizeRuntimeState(parsed);
        if (clean) out.push(clean);
      } catch (err) {
        console.warn('[docsAiPersistence] failed to parse desktop runtime state record:', err);
      }
    }
    return out
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, DOCS_AI_RUNTIME_PERSIST_POLICY.maxRuntimeStates);
  } catch (err) {
    console.warn('[docsAiPersistence] failed to load desktop runtime states:', err);
    return [];
  }
}
