/**
 * L4 UI helpers for Docs AI conversation: shared types, preflight/error shaping,
 * history extraction, text truncation and clipboard fallback.
 */
import type {
  AiChatMessage,
  DocsAiConfigPublic,
  DocsAiGatewayError as DocsAiErrorInfo,
  DocsAiHost,
  DocsAiTrigger,
} from '../../../types/docsAi.ts';
import { AI_ERROR_LABELS } from './docsAiCatalog.ts';
import { parseGatewayError } from '../../../services/docsAiGateway.ts';
import type { ToolOutcome } from '../../../services/docsAiRuntimeContext.ts';
import {
  HISTORY_SUMMARY_PREFIX,
  sanitizeHistoryMessages,
} from '../../../utils/docsAiContextEngine.ts';

export interface PinnedChoice {
  kind: 'document' | 'content';
  pageId: string;
  title?: string;
  blockId?: string;
  headingPath?: string[];
  preview?: string;
}

export interface RetrySnapshot {
  prompt: string;
  displayText?: string;
  hiddenHistoryText?: string;
  kind?: 'chat' | 'slash';
}

export interface StartInlineReviewParams {
  pageId?: string;
  blockId?: string;
  selectedText?: string;
  occurrence?: number;
  actionId?: string;
  instruction?: string;
}

export interface UseDocsAiConversationInput {
  host: DocsAiHost;
  isOpen: boolean;
  initialTrigger?: DocsAiTrigger | null;
}

let panelIdCounter = 0;

export function nextId(prefix: string): string {
  panelIdCounter += 1;
  return `${prefix}_${Date.now()}_${panelIdCounter}_${Math.random().toString(36).slice(2, 6)}`;
}

export function truncate(text: string, max: number): string {
  const flat = (text || '').replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

export function stripOuterFence(markdown: string): string {
  const trimmed = markdown.trim();
  if (!trimmed.startsWith('```')) return markdown;
  const lines = trimmed.split(/\r?\n/);
  if (lines.length >= 2 && lines[lines.length - 1].trim() === '```') {
    return lines.slice(1, -1).join('\n');
  }
  return markdown;
}

export function errorToInfo(err: unknown): DocsAiErrorInfo {
  const parsed = parseGatewayError(err);
  return { code: parsed.code, message: parsed.message, retryable: parsed.retryable };
}

export function errorLabel(code?: string): string {
  if (!code) return '发生错误';
  return AI_ERROR_LABELS[code] || code;
}

export function describePreflight(cfg: DocsAiConfigPublic | null): DocsAiErrorInfo | null {
  if (!cfg) {
    return {
      code: 'desktop_runtime_required',
      message: '无法读取 AI 配置，请在桌面应用中打开设置并保存。',
      retryable: false,
    };
  }
  if (!cfg.baseUrl || !cfg.baseUrl.trim()) {
    return { code: 'missing_base_url', message: '未配置 Base URL', retryable: false };
  }
  if (!cfg.hasApiKey) {
    return { code: 'missing_api_key', message: '尚未配置 AI API Key', retryable: false };
  }
  if (!cfg.model || !cfg.model.trim()) {
    return { code: 'model_required', message: '请先选择或填写模型 ID', retryable: false };
  }
  return null;
}

export function extractHistoryAndSummary(messages: readonly AiChatMessage[]): {
  history: AiChatMessage[];
  summary: string | null;
} {
  let summary: string | null = null;
  const nonSystem: AiChatMessage[] = [];
  for (const m of messages) {
    if (!m || typeof m !== 'object') continue;
    if (m.role === 'system') {
      const content = typeof m.content === 'string' ? m.content : '';
      if (content.startsWith(HISTORY_SUMMARY_PREFIX)) {
        const nl = content.indexOf('\n');
        const body =
          nl >= 0 ? content.slice(nl + 1) : content.slice(HISTORY_SUMMARY_PREFIX.length);
        const trimmed = body.trim();
        if (trimmed) summary = summary ? `${summary}\n${trimmed}` : trimmed;
      }
      continue;
    }
    if (m.role === 'user' || m.role === 'assistant' || m.role === 'tool') {
      nonSystem.push(m);
    }
  }
  return { history: sanitizeHistoryMessages(nonSystem), summary };
}

export function describeProposalFailure(outcome: ToolOutcome): DocsAiErrorInfo {
  let code = outcome.errorCode || 'OPERATION_INVALID';
  let message = outcome.summary || '';
  try {
    const parsed = JSON.parse(outcome.content || '{}') as {
      errorCode?: unknown;
      message?: unknown;
    };
    if (!outcome.errorCode && typeof parsed.errorCode === 'string' && parsed.errorCode) {
      code = parsed.errorCode;
    }
    if (typeof parsed.message === 'string' && parsed.message.trim()) {
      message = parsed.message.trim();
    }
  } catch (err) {
    console.warn('[DocsAiPanel] parse proposal failure content failed:', err);
  }
  return {
    code,
    message: message || errorLabel(code) || '生成改写提案失败',
    retryable: false,
  };
}

export async function copyTextToClipboard(text: string): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch (err) {
    console.warn('[DocsAiPanel] navigator clipboard failed, trying fallback:', err);
  }
  if (typeof document === 'undefined') return;
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    if (!ok) console.warn('[DocsAiPanel] clipboard fallback returned false');
  } catch (err) {
    console.warn('[DocsAiPanel] clipboard fallback failed:', err);
  }
}
