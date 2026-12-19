/**
 * L3 ACL: Docs AI gateway adapter (Tauri invoke/Channel with normalized errors + test-only preview hook).
 * API keys never persist in frontend storage; they stay in the desktop DPAPI credential store.
 */
import type {
  AiChatMessage,
  AiChatRequest,
  AiStreamEvent,
  DocsAiConfigInput,
  DocsAiConfigPublic,
  DocsAiConnectionTestResult,
  DocsAiGatewayError as DocsAiGatewayErrorInfo,
  DocsAiModelInfo,
} from '../types/docsAi.ts';
import { DOCS_AI_DEFAULT_CONFIG } from '../components/docs/ai/docsAiCatalog.ts';
import { sanitizeCustomInstructions } from '../components/docs/ai/docsAiPolicies.ts';

export interface DocsAiGatewayHook {
  getConfig?: () => DocsAiConfigPublic | Promise<DocsAiConfigPublic>;
  saveConfig?: (input: DocsAiConfigInput) => DocsAiConfigPublic | Promise<DocsAiConfigPublic>;
  listModels?: () => DocsAiModelInfo[] | Promise<DocsAiModelInfo[]>;
  testConnection?: () => DocsAiConnectionTestResult | Promise<DocsAiConnectionTestResult>;
  streamChat?: (args: {
    requestId: string;
    request: AiChatRequest;
    onEvent: (event: AiStreamEvent) => void;
  }) => void | Promise<void>;
  cancelStream?: (requestId: string) => boolean | Promise<boolean>;
}

declare global {
  interface Window {
    __SELFWORK_AI_TEST_HOOK__?: DocsAiGatewayHook;
  }
}

export class DocsAiGatewayError extends Error {
  code: string;
  retryable: boolean;
  constructor(error: DocsAiGatewayErrorInfo) {
    super(error.message);
    this.name = 'DocsAiGatewayError';
    this.code = error.code;
    this.retryable = error.retryable;
  }
}

const RETRYABLE_CODES = new Set(['rate_limited', 'timeout', 'network_error', 'provider_error']);

function isRetryable(code: string): boolean {
  return RETRYABLE_CODES.has(code);
}

export function parseGatewayError(err: unknown): DocsAiGatewayErrorInfo {
  if (err instanceof DocsAiGatewayError) {
    return { code: err.code, message: err.message, retryable: err.retryable };
  }
  if (err && typeof err === 'object') {
    const obj = err as { code?: unknown; message?: unknown; retryable?: unknown };
    if (typeof obj.code === 'string' && obj.code) {
      return {
        code: obj.code,
        message: typeof obj.message === 'string' ? obj.message : obj.code,
        retryable: typeof obj.retryable === 'boolean' ? obj.retryable : isRetryable(obj.code),
      };
    }
    if (typeof obj.message === 'string') {
      const parts = obj.message.split('|');
      if (parts.length >= 2 && parts[0] && /^[a-z0-9_]+$/i.test(parts[0])) {
        const code = parts[0];
        return { code, message: parts.slice(1).join('|'), retryable: isRetryable(code) };
      }
      return { code: 'internal_error', message: obj.message, retryable: false };
    }
  }
  const text = typeof err === 'string' ? err : String(err);
  const parts = text.split('|');
  if (parts.length >= 2 && parts[0] && /^[a-z0-9_]+$/i.test(parts[0])) {
    const code = parts[0];
    return { code, message: parts.slice(1).join('|'), retryable: isRetryable(code) };
  }
  return { code: 'internal_error', message: text || 'unknown_error', retryable: false };
}

function makeGatewayError(code: string, message: string): DocsAiGatewayError {
  return new DocsAiGatewayError({ code, message, retryable: isRetryable(code) });
}

function hasTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function getTestHook(): DocsAiGatewayHook | null {
  if (typeof window === 'undefined') return null;
  const hook = window.__SELFWORK_AI_TEST_HOOK__;
  return hook && typeof hook === 'object' ? hook : null;
}

async function loadTauriCore(): Promise<{
  invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
  Channel: new <T>() => { onmessage: ((message: T) => void) | null };
}> {
  const mod = await import('@tauri-apps/api/core');
  return { invoke: mod.invoke as never, Channel: mod.Channel as never };
}

function defaultPublicConfig(): DocsAiConfigPublic {
  return {
    providerPreset: DOCS_AI_DEFAULT_CONFIG.providerPreset,
    baseUrl: DOCS_AI_DEFAULT_CONFIG.baseUrl,
    model: DOCS_AI_DEFAULT_CONFIG.model,
    hasApiKey: false,
    temperature: DOCS_AI_DEFAULT_CONFIG.temperature,
    maxTokens: DOCS_AI_DEFAULT_CONFIG.maxTokens,
    timeoutMs: DOCS_AI_DEFAULT_CONFIG.timeoutMs,
    autoApplyLowRisk: DOCS_AI_DEFAULT_CONFIG.autoApplyLowRisk,
    defaultLanguage: DOCS_AI_DEFAULT_CONFIG.defaultLanguage,
    customInstructions: '',
  };
}

function normalizePublicConfig(raw: DocsAiConfigPublic | null | undefined): DocsAiConfigPublic {
  const base = defaultPublicConfig();
  if (!raw || typeof raw !== 'object') return base;
  return {
    providerPreset: typeof raw.providerPreset === 'string' && raw.providerPreset ? raw.providerPreset : base.providerPreset,
    baseUrl: typeof raw.baseUrl === 'string' && raw.baseUrl ? raw.baseUrl : base.baseUrl,
    model: typeof raw.model === 'string' ? raw.model : base.model,
    hasApiKey: raw.hasApiKey === true,
    temperature: typeof raw.temperature === 'number' ? raw.temperature : base.temperature,
    maxTokens: typeof raw.maxTokens === 'number' ? raw.maxTokens : base.maxTokens,
    timeoutMs: typeof raw.timeoutMs === 'number' ? raw.timeoutMs : base.timeoutMs,
    autoApplyLowRisk: raw.autoApplyLowRisk === true,
    defaultLanguage: typeof raw.defaultLanguage === 'string' && raw.defaultLanguage ? raw.defaultLanguage : base.defaultLanguage,
    customInstructions: sanitizeCustomInstructions(raw.customInstructions),
  };
}

function sanitizeWireToolArguments(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '{}';
  try {
    JSON.parse(trimmed);
    return trimmed;
  } catch {
    return JSON.stringify({ _invalid_json: true, rawPreview: trimmed.slice(0, 200) });
  }
}

function toWireMessage(msg: AiChatMessage): Record<string, unknown> {
  if (msg.role === 'assistant') {
    const out: Record<string, unknown> = { role: 'assistant', content: msg.content || '' };
    if (msg.toolCalls && msg.toolCalls.length > 0) {
      out.tool_calls = msg.toolCalls.map((tc) => ({
        id: tc.id,
        type: 'function',
        function: { name: tc.name, arguments: sanitizeWireToolArguments(tc.arguments) },
      }));
    }
    return out;
  }
  if (msg.role === 'tool') {
    return {
      role: 'tool',
      tool_call_id: msg.toolCallId,
      name: msg.name,
      content: msg.content || '',
    };
  }
  return { role: msg.role, content: msg.content || '' };
}

function toWireRequest(request: AiChatRequest): {
  model?: string;
  messages: Array<Record<string, unknown>>;
  tools?: unknown[];
  temperature?: number;
  maxTokens?: number;
  toolChoice?: unknown;
  sessionId?: string;
} {
  return {
    ...(request.model ? { model: request.model } : {}),
    messages: (request.messages || []).map(toWireMessage),
    ...(request.tools && request.tools.length > 0 ? { tools: request.tools } : {}),
    ...(typeof request.temperature === 'number' ? { temperature: request.temperature } : {}),
    ...(typeof request.maxTokens === 'number' ? { maxTokens: request.maxTokens } : {}),
    ...(request.toolChoice !== undefined ? { toolChoice: request.toolChoice } : {}),
    ...(request.sessionId ? { sessionId: request.sessionId } : {}),
  };
}

export async function getAiConfig(): Promise<DocsAiConfigPublic> {
  const hook = getTestHook();
  if (hook) {
    if (hook.getConfig) return normalizePublicConfig(await hook.getConfig());
    return defaultPublicConfig();
  }
  if (!hasTauriRuntime()) return defaultPublicConfig();
  try {
    const { invoke } = await loadTauriCore();
    const raw = await invoke<DocsAiConfigPublic>('ai_get_config');
    return normalizePublicConfig(raw);
  } catch (err) {
    throw new DocsAiGatewayError(parseGatewayError(err));
  }
}

export async function saveAiConfig(input: DocsAiConfigInput): Promise<DocsAiConfigPublic> {
  const hook = getTestHook();
  if (hook) {
    if (!hook.saveConfig) {
      throw makeGatewayError('desktop_runtime_required', 'AI test hook missing saveConfig');
    }
    return normalizePublicConfig(await hook.saveConfig(input));
  }
  if (!hasTauriRuntime()) {
    throw makeGatewayError('desktop_runtime_required', '需要桌面运行时以安全保存配置');
  }
  try {
    const { invoke } = await loadTauriCore();
    const raw = await invoke<DocsAiConfigPublic>('ai_save_config', { input });
    return normalizePublicConfig(raw);
  } catch (err) {
    throw new DocsAiGatewayError(parseGatewayError(err));
  }
}

export async function listAiModels(): Promise<DocsAiModelInfo[]> {
  const hook = getTestHook();
  if (hook) {
    if (!hook.listModels) {
      throw makeGatewayError('desktop_runtime_required', 'AI test hook missing listModels');
    }
    const list = await hook.listModels();
    return Array.isArray(list) ? list.filter((m) => m && typeof m.id === 'string' && m.id) : [];
  }
  if (!hasTauriRuntime()) {
    throw makeGatewayError('desktop_runtime_required', '需要桌面运行时拉取模型列表');
  }
  try {
    const { invoke } = await loadTauriCore();
    const list = await invoke<DocsAiModelInfo[]>('ai_list_models');
    return Array.isArray(list) ? list.filter((m) => m && typeof m.id === 'string' && m.id) : [];
  } catch (err) {
    throw new DocsAiGatewayError(parseGatewayError(err));
  }
}

export async function testAiConnection(): Promise<DocsAiConnectionTestResult> {
  const hook = getTestHook();
  if (hook) {
    if (!hook.testConnection) {
      throw makeGatewayError('desktop_runtime_required', 'AI test hook missing testConnection');
    }
    const res = await hook.testConnection();
    return {
      ok: res?.ok === true,
      status: typeof res?.status === 'number' ? res.status : null,
      latencyMs: typeof res?.latencyMs === 'number' ? res.latencyMs : 0,
      modelCount: typeof res?.modelCount === 'number' ? res.modelCount : 0,
      sampleModels: Array.isArray(res?.sampleModels) ? res.sampleModels : [],
      errorCode: typeof res?.errorCode === 'string' ? res.errorCode : null,
      message: typeof res?.message === 'string' ? res.message : null,
    };
  }
  if (!hasTauriRuntime()) {
    throw makeGatewayError('desktop_runtime_required', '需要桌面运行时测试连接');
  }
  try {
    const { invoke } = await loadTauriCore();
    const res = await invoke<DocsAiConnectionTestResult>('ai_test_connection');
    return res;
  } catch (err) {
    throw new DocsAiGatewayError(parseGatewayError(err));
  }
}

export async function cancelAiStream(requestId: string): Promise<boolean> {
  const hook = getTestHook();
  if (hook) {
    if (!hook.cancelStream) return false;
    const cancelled = await hook.cancelStream(requestId);
    return cancelled === true;
  }
  if (!hasTauriRuntime()) return false;
  try {
    const { invoke } = await loadTauriCore();
    const cancelled = await invoke<boolean>('ai_cancel_stream', { requestId });
    return cancelled === true;
  } catch (err) {
    console.warn('[docsAiGateway] cancelAiStream failed:', parseGatewayError(err).message);
    return false;
  }
}

export async function streamAiChat(args: {
  requestId: string;
  request: AiChatRequest;
  onEvent: (event: AiStreamEvent) => void;
}): Promise<void> {
  const hook = getTestHook();
  if (hook) {
    if (!hook.streamChat) {
      throw makeGatewayError('desktop_runtime_required', 'AI test hook missing streamChat');
    }
    try {
      await hook.streamChat(args);
    } catch (err) {
      throw new DocsAiGatewayError(parseGatewayError(err));
    }
    return;
  }
  if (!hasTauriRuntime()) {
    throw makeGatewayError('desktop_runtime_required', '需要桌面运行时调用模型');
  }
  try {
    const { invoke, Channel } = await loadTauriCore();
    const channel = new Channel<AiStreamEvent>();
    channel.onmessage = (event) => {
      args.onEvent(event);
    };
    const wire = toWireRequest(args.request);
    await invoke('ai_chat_stream', {
      requestId: args.requestId,
      request: wire,
      onEvent: channel,
    });
  } catch (err) {
    throw new DocsAiGatewayError(parseGatewayError(err));
  }
}
