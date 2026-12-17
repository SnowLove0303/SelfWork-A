/**
 * L2 Pure Engine: generic AI chat context budgeting, telemetry, history sanitization,
 * tool-result pruning and deterministic compaction based on injected policy only.
 */
import type { AiChatMessage, AiToolCall, AiUsage, DocsAiContextTelemetry } from '../types/docsAi.ts';

export interface DocsAiContextPolicy {
  budgetTokens: number;
  charsPerToken: number;
  pruneTriggerRatio: number;
  compactTriggerRatio: number;
  maxToolResultChars: number;
  keepRecentToolResults: number;
  maxSummaryChars: number;
  keepRecentMessages: number;
  overflowPatterns: readonly string[];
}

export interface ContextPrepareResult {
  messages: AiChatMessage[];
  telemetry: DocsAiContextTelemetry;
  prunedCount: number;
  compacted: boolean;
  droppedCount: number;
  summary: string;
}

export interface CompactMessagesResult {
  messages: AiChatMessage[];
  summary: string;
  compacted: boolean;
  droppedCount: number;
}

const MESSAGE_OVERHEAD_TOKENS = 4;
const TOOL_CALL_OVERHEAD_TOKENS = 6;
const MIN_PRUNE_PREVIEW_CHARS = 32;
const MAX_PRUNE_PREVIEW_CHARS = 240;
const PRUNE_PREVIEW_RATIO = 0.02;
const MIN_SUMMARY_LINE_CHARS = 24;
const SUMMARY_LINE_DIVISOR = 8;
const MIN_TOOL_LINE_CHARS = 16;
const SUMMARY_TERMINATOR = '…';
export const HISTORY_SUMMARY_PREFIX = '[历史上下文摘要]';

function cloneMessage(m: AiChatMessage): AiChatMessage {
  const out: AiChatMessage = {
    role: m.role,
    content: typeof m.content === 'string' ? m.content : '',
  };
  if (typeof m.reasoning === 'string') out.reasoning = m.reasoning;
  if (typeof m.toolCallId === 'string') out.toolCallId = m.toolCallId;
  if (typeof m.name === 'string') out.name = m.name;
  if (Array.isArray(m.toolCalls)) {
    out.toolCalls = m.toolCalls.map((tc) => ({
      id: String(tc?.id ?? ''),
      name: String(tc?.name ?? ''),
      arguments:
        typeof tc?.arguments === 'string'
          ? tc.arguments
          : JSON.stringify(tc?.arguments ?? {}),
    }));
  }
  return out;
}

export function estimateTextTokens(
  text: string | undefined | null,
  charsPerToken: number
): number {
  if (!text) return 0;
  const safeRate = Number.isFinite(charsPerToken) && charsPerToken > 0 ? charsPerToken : 1;
  return Math.ceil(text.length / safeRate);
}

export function estimateMessageTokens(
  msg: AiChatMessage | null | undefined,
  charsPerToken: number
): number {
  if (!msg || typeof msg !== 'object') return 0;
  let tokens = MESSAGE_OVERHEAD_TOKENS;
  tokens += estimateTextTokens(msg.content, charsPerToken);
  tokens += estimateTextTokens(msg.reasoning, charsPerToken);
  tokens += estimateTextTokens(msg.toolCallId, charsPerToken);
  tokens += estimateTextTokens(msg.name, charsPerToken);
  if (Array.isArray(msg.toolCalls)) {
    for (const tc of msg.toolCalls) {
      if (!tc) continue;
      tokens += TOOL_CALL_OVERHEAD_TOKENS;
      tokens += estimateTextTokens(tc.id, charsPerToken);
      tokens += estimateTextTokens(tc.name, charsPerToken);
      tokens += estimateTextTokens(tc.arguments, charsPerToken);
    }
  }
  return tokens;
}

export function estimateMessagesTokens(
  messages: readonly AiChatMessage[],
  charsPerToken: number
): number {
  if (!Array.isArray(messages)) return 0;
  let total = 0;
  for (const m of messages) total += estimateMessageTokens(m, charsPerToken);
  return total;
}

export function computeContextTelemetry(
  messages: readonly AiChatMessage[],
  policy: Pick<DocsAiContextPolicy, 'budgetTokens' | 'charsPerToken' | 'pruneTriggerRatio' | 'compactTriggerRatio'>,
  extras?: { prunedCount?: number; compacted?: boolean; compactionCount?: number }
): DocsAiContextTelemetry {
  const budgetTokens = Math.max(1, Math.floor(policy.budgetTokens || 1));
  const estimatedTokens = estimateMessagesTokens(messages, policy.charsPerToken);
  const usageRatio = Number((estimatedTokens / budgetTokens).toFixed(3));
  const list = Array.isArray(messages) ? messages : [];
  const toolMessageCount = list.filter((m) => m && m.role === 'tool').length;
  const telemetry: DocsAiContextTelemetry = {
    estimatedTokens,
    budgetTokens,
    usageRatio,
    saturated: usageRatio >= policy.compactTriggerRatio,
    nearLimit: usageRatio >= policy.pruneTriggerRatio,
    messageCount: list.length,
    toolMessageCount,
  };
  if (typeof extras?.prunedCount === 'number' && extras.prunedCount > 0) {
    telemetry.prunedCount = extras.prunedCount;
  }
  if (extras?.compacted) telemetry.compacted = true;
  if (typeof extras?.compactionCount === 'number' && extras.compactionCount > 0) {
    telemetry.compactionCount = extras.compactionCount;
  }
  return telemetry;
}

export function detectContextOverflow(
  message: string | undefined | null,
  patterns: readonly string[]
): boolean {
  if (!message || !Array.isArray(patterns) || patterns.length === 0) return false;
  const lower = message.toLowerCase();
  for (const pattern of patterns) {
    if (typeof pattern === 'string' && pattern.trim() && lower.includes(pattern.trim().toLowerCase())) {
      return true;
    }
  }
  return false;
}

/**
 * Ensures every assistant tool call has a matching tool result in call order,
 * synthesizes missing results and drops orphan tool messages.
 */
export function sanitizeHistoryMessages(messages: readonly AiChatMessage[]): AiChatMessage[] {
  const out: AiChatMessage[] = [];
  if (!Array.isArray(messages)) return out;
  let i = 0;
  while (i < messages.length) {
    const msg = messages[i];
    if (!msg || typeof msg !== 'object') {
      i += 1;
      continue;
    }
    if (msg.role === 'assistant' && Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0) {
      const calls = msg.toolCalls.filter((tc: AiToolCall) => Boolean(tc && typeof tc.id === 'string' && tc.id));
      out.push(cloneMessage({ ...msg, toolCalls: calls }));
      i += 1;
      const found = new Map<string, AiChatMessage>();
      while (i < messages.length && messages[i] && messages[i].role === 'tool') {
        const tm = messages[i];
        if (tm.toolCallId && !found.has(tm.toolCallId)) {
          found.set(tm.toolCallId, cloneMessage(tm));
        }
        i += 1;
      }
      for (const call of calls) {
        const existing = found.get(call.id);
        if (existing) {
          out.push(existing);
        } else {
          out.push({
            role: 'tool',
            toolCallId: call.id,
            name: call.name,
            content: JSON.stringify({
              ok: false,
              errorCode: 'TOOL_RESULT_MISSING',
              message: 'tool result missing from history',
            }),
          });
        }
      }
      continue;
    }
    if (msg.role === 'tool') {
      // Orphan tool message without a preceding assistant tool call.
      i += 1;
      continue;
    }
    out.push(cloneMessage(msg));
    i += 1;
  }
  return out;
}

function prunePreviewBudget(maxToolResultChars: number): number {
  const raw = Math.floor(Math.max(0, maxToolResultChars) * PRUNE_PREVIEW_RATIO);
  return Math.max(MIN_PRUNE_PREVIEW_CHARS, Math.min(MAX_PRUNE_PREVIEW_CHARS, raw));
}

export function pruneToolResults(
  messages: readonly AiChatMessage[],
  policy: Pick<DocsAiContextPolicy, 'maxToolResultChars' | 'keepRecentToolResults'>
): { messages: AiChatMessage[]; prunedCount: number } {
  const out = (Array.isArray(messages) ? messages : []).map(cloneMessage);
  const toolIndexes: number[] = [];
  out.forEach((m, idx) => {
    if (m.role === 'tool') toolIndexes.push(idx);
  });
  const keepRecent = Math.max(0, Math.floor(policy.keepRecentToolResults));
  const olderCount = Math.max(0, toolIndexes.length - keepRecent);
  const maxChars = Math.max(1, Math.floor(policy.maxToolResultChars));
  const previewBudget = prunePreviewBudget(maxChars);
  const perMessageCap = Math.min(maxChars, previewBudget);
  let prunedCount = 0;
  toolIndexes.forEach((idx, ordinal) => {
    const msg = out[idx];
    const isOld = ordinal < olderCount;
    const limit = isOld ? perMessageCap : maxChars;
    if (msg.content.length <= limit) return;
    const previewLen = Math.max(0, limit - 48);
    const preview = msg.content.slice(0, previewLen);
    const marker = isOld
      ? JSON.stringify({ ok: true, pruned: true, preview })
      : JSON.stringify({ ok: true, truncated: true, preview });
    if (marker.length < msg.content.length) {
      msg.content = marker;
      prunedCount += 1;
    }
  });
  return { messages: out, prunedCount };
}

function safeLinePreview(text: string, limit: number): string {
  const single = (text || '').replace(/\s+/g, ' ').trim();
  if (single.length <= limit) return single;
  return `${single.slice(0, Math.max(0, limit - 1))}${SUMMARY_TERMINATOR}`;
}

function summarizeDroppedMessages(dropped: readonly AiChatMessage[], maxChars: number): string {
  const lineLimit = Math.max(
    MIN_SUMMARY_LINE_CHARS,
    Math.floor(Math.max(1, maxChars) / SUMMARY_LINE_DIVISOR)
  );
  const lines: string[] = [];
  for (const msg of dropped) {
    if (!msg || msg.role === 'system') continue;
    if (msg.role === 'user') {
      const text = safeLinePreview(msg.content, lineLimit);
      if (text) lines.push(`用户: ${text}`);
    } else if (msg.role === 'assistant') {
      const pieces: string[] = [];
      if (msg.content) pieces.push(safeLinePreview(msg.content, lineLimit));
      if (Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0) {
        pieces.push(`调用工具 ${msg.toolCalls.map((tc) => tc.name).join(', ')}`);
      }
      if (pieces.length > 0) lines.push(`助手: ${pieces.join(' ')}`);
    } else if (msg.role === 'tool') {
      const toolLimit = Math.max(MIN_TOOL_LINE_CHARS, Math.floor(lineLimit / 2));
      lines.push(`工具[${msg.name || 'tool'}]: ${safeLinePreview(msg.content, toolLimit)}`);
    }
  }
  let summary = lines.join('\n').trim();
  if (summary.length > maxChars) {
    summary = `${summary.slice(0, Math.max(0, maxChars - 1)).trimEnd()}${SUMMARY_TERMINATOR}`;
  }
  return summary;
}

export function mergeContextSummaries(
  prev: string | null | undefined,
  next: string | null | undefined,
  maxChars: number
): string {
  const limit = Number.isFinite(maxChars) ? Math.max(0, Math.floor(maxChars)) : 0;
  if (limit <= 0) return '';
  const a = typeof prev === 'string' ? prev.trim() : '';
  const b = typeof next === 'string' ? next.trim() : '';
  if (!a) return b.slice(0, limit);
  if (!b) return a.slice(0, limit);
  if (a === b || a.includes(b)) return a.slice(0, limit);
  if (b.includes(a)) return b.slice(0, limit);
  const merged = `${a}\n${b}`;
  return merged.length > limit ? merged.slice(0, limit) : merged;
}

function mergeSummaryParts(parts: readonly string[], maxChars: number): string {
  let acc = '';
  for (const part of parts) acc = mergeContextSummaries(acc, part, maxChars);
  return acc;
}

function extractSummaryBody(content: string): string {
  if (!content.startsWith(HISTORY_SUMMARY_PREFIX)) return '';
  const nl = content.indexOf('\n');
  const body = nl >= 0 ? content.slice(nl + 1) : content.slice(HISTORY_SUMMARY_PREFIX.length);
  return body.trim();
}

export function compactMessages(
  messages: readonly AiChatMessage[],
  policy: Pick<DocsAiContextPolicy, 'keepRecentMessages' | 'maxSummaryChars'>,
  options: { force?: boolean } = {}
): CompactMessagesResult {
  const cloned = (Array.isArray(messages) ? messages : []).map(cloneMessage);
  const systemPrefix: AiChatMessage[] = [];
  const existingSummaries: string[] = [];
  let prefixEnd = 0;
  while (prefixEnd < cloned.length && cloned[prefixEnd].role === 'system') {
    const sm = cloned[prefixEnd];
    const content = typeof sm.content === 'string' ? sm.content : '';
    if (content.startsWith(HISTORY_SUMMARY_PREFIX)) {
      const body = extractSummaryBody(content);
      if (body) existingSummaries.push(body);
    } else {
      systemPrefix.push(sm);
    }
    prefixEnd += 1;
  }
  const rest = cloned.slice(prefixEnd);
  const keepRecent = Math.max(1, Math.floor(policy.keepRecentMessages));
  let dropTarget = Math.max(0, rest.length - keepRecent);
  if (options.force && dropTarget <= 0 && rest.length > 1) {
    dropTarget = 1;
  }
  // Keep complete assistant(toolCalls) + tool group together on the kept side.
  while (dropTarget > 0 && dropTarget < rest.length && rest[dropTarget].role === 'tool') {
    dropTarget -= 1;
  }
  if (dropTarget <= 0) {
    return { messages: cloned, summary: '', compacted: false, droppedCount: 0 };
  }
  const dropped = rest.slice(0, dropTarget);
  const kept = rest.slice(dropTarget);
  const maxChars = Math.max(1, Math.floor(policy.maxSummaryChars));
  const newSummary = summarizeDroppedMessages(dropped, maxChars);
  if (!newSummary && dropped.length === 0) {
    return { messages: cloned, summary: '', compacted: false, droppedCount: 0 };
  }
  const parts = [...existingSummaries];
  if (newSummary) parts.push(newSummary);
  const summary = mergeSummaryParts(parts, maxChars);
  const summaryMessage: AiChatMessage = {
    role: 'system',
    content: `${HISTORY_SUMMARY_PREFIX}\n${summary || '(无摘要)'}`,
  };
  return {
    messages: [...systemPrefix, summaryMessage, ...kept],
    summary,
    compacted: true,
    droppedCount: dropped.length,
  };
}

export function prepareContextMessages(
  messages: readonly AiChatMessage[],
  policy: DocsAiContextPolicy,
  options: { forceCompact?: boolean; compactionCount?: number } = {}
): ContextPrepareResult {
  const sanitized = sanitizeHistoryMessages(messages);
  let working = sanitized;
  let prunedCount = 0;
  let compacted = false;
  let droppedCount = 0;
  let summary = '';

  let telemetry = computeContextTelemetry(working, policy);
  const hasOversizedTool = working.some(
    (m) => m.role === 'tool' && m.content.length > policy.maxToolResultChars
  );
  if (telemetry.usageRatio >= policy.pruneTriggerRatio || hasOversizedTool) {
    const pruned = pruneToolResults(working, policy);
    working = pruned.messages;
    prunedCount = pruned.prunedCount;
    telemetry = computeContextTelemetry(working, policy, { prunedCount });
  }

  const shouldCompact = options.forceCompact === true || telemetry.usageRatio >= policy.compactTriggerRatio;
  if (shouldCompact) {
    const compactedRes = compactMessages(working, policy, { force: options.forceCompact === true });
    if (compactedRes.compacted) {
      working = compactedRes.messages;
      compacted = true;
      droppedCount = compactedRes.droppedCount;
      summary = compactedRes.summary;
      const nextCount = (options.compactionCount ?? 0) + 1;
      telemetry = computeContextTelemetry(working, policy, {
        prunedCount,
        compacted: true,
        compactionCount: nextCount,
      });
    }
  }
  if (!telemetry.compacted && typeof options.compactionCount === 'number' && options.compactionCount > 0) {
    telemetry = { ...telemetry, compactionCount: options.compactionCount };
  }
  return { messages: working, telemetry, prunedCount, compacted, droppedCount, summary };
}

export function mergeUsage(
  total: AiUsage | undefined | null,
  next: AiUsage | undefined | null
): AiUsage | undefined {
  if (!next) return total ? { ...total } : undefined;
  if (!total) return { ...next };
  const prompt = (total.promptTokens ?? 0) + (next.promptTokens ?? 0);
  const completion = (total.completionTokens ?? 0) + (next.completionTokens ?? 0);
  const totalRaw =
    (total.totalTokens ?? (total.promptTokens ?? 0) + (total.completionTokens ?? 0)) +
    (next.totalTokens ?? (next.promptTokens ?? 0) + (next.completionTokens ?? 0));
  return {
    ...(prompt > 0 ? { promptTokens: prompt } : {}),
    ...(completion > 0 ? { completionTokens: completion } : {}),
    ...(totalRaw > 0 ? { totalTokens: totalRaw } : {}),
  };
}
