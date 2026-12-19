/**
 * L4 UI stream adapter for Docs AI conversation: single model turn streaming,
 * system-message consolidation, retry-budget coordination and citation validation.
 */
import type {
  AiChatMessage,
  AiChatRequest,
  AiStreamEvent,
  AiToolCall,
  AiToolChoice,
  AiToolSchema,
  AiUsage,
  DocsAiCitation,
  DocsAiConfigPublic,
  DocsAiGatewayError as DocsAiErrorInfo,
  DocsAiHost,
} from '../../../types/docsAi.ts';
import { DOCS_AI_CITATION_PROTOCOL } from './docsAiPolicies.ts';
import { DocsAiGatewayError, streamAiChat } from '../../../services/docsAiGateway.ts';
import { resolvePageBlocks } from '../../../services/docsAiRuntimeContext.ts';
import { extractDocumentCitations } from '../../../utils/docsAiCitationEngine.ts';

export interface StreamModelHandlers {
  onDelta: (text: string) => void;
  onReasoning: (text: string) => void;
  onToolProgress?: (info: { index: number; name: string; argBytes: number }) => void;
  onRetry?: (info: {
    attempt: number;
    maxAttempts: number;
    delayMs: number;
    code: string;
    message: string;
  }) => void;
  onDegraded?: (info: { feature: string; message: string }) => void;
  isCancelled: () => boolean;
}

export interface ModelTurnResult {
  content: string;
  reasoning?: string;
  toolCalls: AiToolCall[];
  degradedFeature?: string;
  degradedMessage?: string;
  finishReason?: string | null;
  usage?: AiUsage;
  truncated?: boolean;
}

export interface StreamDocsAiModelTurnArgs {
  requestId: string;
  cfg: DocsAiConfigPublic;
  systemContent: string;
  history: AiChatMessage[];
  tools: readonly AiToolSchema[];
  sessionId?: string | null;
  toolChoice?: AiToolChoice;
  handlers: StreamModelHandlers;
  isCancelled?: () => boolean;
}

export async function streamDocsAiModelTurn({
  requestId,
  cfg,
  systemContent,
  history,
  tools,
  sessionId,
  toolChoice,
  handlers,
  isCancelled,
}: StreamDocsAiModelTurnArgs): Promise<ModelTurnResult> {
  const cancelled = (): boolean => isCancelled?.() === true || handlers.isCancelled();
  const extraSystem: string[] = [];
  const wireHistory: AiChatMessage[] = [];
  for (const m of history) {
    if (!m || typeof m !== 'object') continue;
    if (m.role === 'system') {
      const content = typeof m.content === 'string' ? m.content.trim() : '';
      if (content) extraSystem.push(content);
      continue;
    }
    wireHistory.push({
      ...m,
      ...(m.toolCalls ? { toolCalls: m.toolCalls.map((tc) => ({ ...tc })) } : {}),
    });
  }
  const combinedSystem = [systemContent, ...extraSystem]
    .filter((part) => Boolean(part && part.trim()))
    .join('\n\n');
  const acc = {
    content: '',
    reasoning: '',
    doneContent: null as string | null,
    doneReasoning: undefined as string | undefined,
    toolCalls: [] as AiToolCall[],
    finishReason: null as string | null,
    usage: undefined as AiUsage | undefined,
    degradedFeature: undefined as string | undefined,
    degradedMessage: undefined as string | undefined,
    error: null as DocsAiErrorInfo | null,
  };
  let sawRetryEvent = false;
  const request: AiChatRequest = {
    ...(cfg.model ? { model: cfg.model } : {}),
    messages: [
      { role: 'system', content: combinedSystem },
      ...wireHistory,
    ],
    ...(tools.length > 0 ? { tools: [...tools] } : {}),
    ...(toolChoice ? { toolChoice } : {}),
    temperature: cfg.temperature,
    maxTokens: cfg.maxTokens,
    ...(sessionId ? { sessionId } : {}),
  };

  await streamAiChat({
    requestId,
    request,
    onEvent: (event: AiStreamEvent) => {
      if (event.type === 'delta') {
        acc.content += event.content;
        if (!cancelled()) handlers.onDelta(event.content);
      } else if (event.type === 'reasoning') {
        acc.reasoning += event.content;
        if (!cancelled()) handlers.onReasoning(event.content);
      } else if (event.type === 'tool_progress') {
        if (!cancelled()) {
          handlers.onToolProgress?.({
            index: event.index,
            name: event.name,
            argBytes: event.argBytes,
          });
        }
      } else if (event.type === 'retry') {
        sawRetryEvent = true;
        if (!cancelled()) {
          handlers.onRetry?.({
            attempt: event.attempt,
            maxAttempts: event.maxAttempts,
            delayMs: event.delayMs,
            code: event.code,
            message: event.message,
          });
        }
      } else if (event.type === 'capability_degraded') {
        acc.degradedFeature = event.feature;
        acc.degradedMessage = event.message;
        if (!cancelled()) {
          handlers.onDegraded?.({ feature: event.feature, message: event.message });
        }
      } else if (event.type === 'done') {
        acc.doneContent = event.message.content || '';
        acc.doneReasoning = event.message.reasoning || acc.reasoning || undefined;
        acc.finishReason = event.finishReason ?? null;
        acc.usage = event.usage;
        acc.toolCalls = Array.isArray(event.message.toolCalls)
          ? event.message.toolCalls.map((tc) => ({ ...tc }))
          : [];
      } else if (event.type === 'error') {
        acc.error = { code: event.code, message: event.message, retryable: event.retryable };
      }
    },
  });

  if (cancelled()) {
    throw new DocsAiGatewayError({ code: 'cancelled', message: '已停止生成', retryable: false });
  }
  if (acc.error) {
    // The Rust transport already owned retries when it emitted retry events; do not
    // let the agent loop multiply attempts again after the transport budget is spent.
    const finalError =
      sawRetryEvent && acc.error.retryable ? { ...acc.error, retryable: false } : acc.error;
    throw new DocsAiGatewayError(finalError);
  }
  const content =
    acc.doneContent !== null && acc.doneContent !== '' ? acc.doneContent : acc.content;
  const reasoning = acc.doneReasoning || (acc.reasoning ? acc.reasoning : undefined);
  return {
    content,
    ...(reasoning ? { reasoning } : {}),
    toolCalls: acc.toolCalls,
    ...(acc.degradedFeature ? { degradedFeature: acc.degradedFeature } : {}),
    ...(acc.degradedMessage ? { degradedMessage: acc.degradedMessage } : {}),
    finishReason: acc.finishReason,
    ...(acc.usage ? { usage: acc.usage } : {}),
    truncated: acc.finishReason === 'length',
  };
}

export async function validateDocsAiCitations(
  host: DocsAiHost,
  finalText: string
): Promise<DocsAiCitation[] | undefined> {
  if (
    !finalText ||
    !finalText.toLowerCase().includes(`${DOCS_AI_CITATION_PROTOCOL.scheme.toLowerCase()}://`)
  ) {
    return undefined;
  }
  const livePages = host.getPages().filter((p) => p && !p.isDeleted);
  const knownPages = new Set(livePages.map((p) => p.id));
  const firstPass = extractDocumentCitations(finalText, DOCS_AI_CITATION_PROTOCOL, { knownPages });
  if (firstPass.length === 0) return undefined;
  const blockPages = new Set<string>();
  for (const c of firstPass) {
    if (c.valid && c.blockId) blockPages.add(c.pageId);
  }
  const knownBlocks = new Set<string>();
  for (const pid of blockPages) {
    try {
      const blocks = await resolvePageBlocks(host, pid);
      for (const b of blocks) {
        if (b?.id) knownBlocks.add(b.id);
      }
    } catch (err) {
      console.warn('[DocsAiPanel] failed to resolve blocks for citations:', pid, err);
    }
  }
  const validated = extractDocumentCitations(finalText, DOCS_AI_CITATION_PROTOCOL, {
    knownPages,
    knownBlocks,
  });
  return validated.length > 0 ? validated : undefined;
}
