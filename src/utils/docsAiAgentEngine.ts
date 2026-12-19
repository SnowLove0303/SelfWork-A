/**
 * L2 Pure Engine: generic multi-turn LLM tool-calling loop.
 * Provider/tool/business agnostic: schemas, model caller, tool executor, limits,
 * context/retry policies and callbacks are injected.
 */
import type {
  AiChatMessage,
  AiToolCall,
  AiToolChoice,
  AiToolSchema,
  AiUsage,
  DocsAiChoice,
  DocsAiContextTelemetry,
} from '../types/docsAi.ts';
import {
  compactMessages,
  computeContextTelemetry,
  detectContextOverflow,
  mergeUsage,
  prepareContextMessages,
  type DocsAiContextPolicy,
} from './docsAiContextEngine.ts';

export interface AgentModelResponse {
  content: string;
  reasoning?: string;
  toolCalls: AiToolCall[];
  degradedFeature?: string;
  degradedMessage?: string;
  finishReason?: string | null;
  usage?: AiUsage;
  truncated?: boolean;
}

export interface AgentModelStreamHandlers {
  onDelta: (text: string) => void;
  onReasoning: (text: string) => void;
  onToolProgress?: (info: { index: number; name: string; argBytes: number }) => void;
  isCancelled: () => boolean;
}

export interface AgentToolOutcome {
  content: string;
  choices?: DocsAiChoice[];
  proposalId?: string;
  stopAgent?: boolean;
  errorCode?: string;
  summary?: string;
}

export interface AgentRetryPolicy {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
  retryableCodes: readonly string[];
  maxOverflowRecoveries: number;
}

export type AgentLoopEvent =
  | { type: 'turn_start'; step: number }
  | { type: 'completion_corrective'; step: number }
  | { type: 'context'; step: number; telemetry: DocsAiContextTelemetry; prunedCount: number; compacted: boolean }
  | { type: 'context_compacted'; step: number; droppedCount: number; summaryChars: number }
  | { type: 'model_retry'; step: number; attempt: number; maxAttempts: number; delayMs: number; code: string; message: string }
  | { type: 'delta'; step: number; text: string }
  | { type: 'reasoning'; step: number; text: string }
  | { type: 'tool_progress'; step: number; index: number; name: string; argBytes: number }
  | { type: 'tool_start'; step: number; call: AiToolCall; args: unknown; argsValid: boolean }
  | { type: 'tool_end'; step: number; call: AiToolCall; outcome: AgentToolOutcome }
  | { type: 'done'; finalText: string; steps: number; status: AgentRunStatus }
  | { type: 'cancelled'; steps: number }
  | { type: 'max_steps'; steps: number }
  | { type: 'error'; steps: number; error: { code: string; message: string; retryable: boolean } };

export type AgentRunStatus =
  | 'completed'
  | 'awaiting_confirmation'
  | 'cancelled'
  | 'max_steps'
  | 'error';

export interface AgentRunResult {
  status: AgentRunStatus;
  messages: AiChatMessage[];
  finalText: string;
  steps: number;
  proposalIds: string[];
  choices: DocsAiChoice[];
  error?: { code: string; message: string; retryable: boolean };
  stepsLog: Array<{
    step: number;
    callId: string;
    tool: string;
    argsValid: boolean;
    errorCode?: string;
    stopAgent?: boolean;
    proposalId?: string;
  }>;
  usage?: AiUsage;
  finishReason?: string | null;
  degradedFeature?: string;
  correctiveUsed?: boolean;
  toolChoiceUsed?: AiToolChoice;
  truncated?: boolean;
  telemetry?: DocsAiContextTelemetry;
  compacted?: boolean;
}

export interface RunDocsAiAgentDeps {
  tools: readonly AiToolSchema[];
  toolChoice?: AiToolChoice;
  requireToolEvidence?: boolean;
  requireProposalEvidence?: boolean;
  correctiveToolChoice?: AiToolChoice;
  correctivePrompt?: string;
  callModel: (
    input: { messages: AiChatMessage[]; tools: AiToolSchema[]; toolChoice?: AiToolChoice },
    handlers: AgentModelStreamHandlers
  ) => Promise<AgentModelResponse>;
  executeTool: (
    call: AiToolCall,
    args: unknown,
    ctx: { step: number; toolCallId: string }
  ) => Promise<AgentToolOutcome>;
  maxSteps: number;
  maxToolResultChars?: number;
  parseToolArguments?: (raw: string) => unknown;
  isCancelled?: () => boolean;
  onEvent?: (event: AgentLoopEvent) => void;
  contextPolicy?: DocsAiContextPolicy;
  retryPolicy?: AgentRetryPolicy;
  sleep?: (ms: number, isCancelled: () => boolean) => Promise<void>;
}

const CANCEL_POLL_MS = 25;
const DEFAULT_MAX_OVERFLOW_RECOVERIES = 1;
const LENGTH_FINISH_REASON = 'length';

function normalizeThrownError(err: unknown): {
  code: string;
  message: string;
  retryable: boolean;
  nonRetryable?: boolean;
} {
  if (err && typeof err === 'object') {
    const obj = err as { code?: unknown; message?: unknown; retryable?: unknown };
    if (typeof obj.code === 'string' && obj.code) {
      return {
        code: obj.code,
        message: typeof obj.message === 'string' ? obj.message : String(err),
        retryable: obj.retryable === true,
        ...(obj.retryable === false ? { nonRetryable: true } : {}),
      };
    }
    if (typeof obj.message === 'string') {
      return { code: 'model_error', message: obj.message, retryable: false };
    }
  }
  return { code: 'model_error', message: String(err), retryable: false };
}

function stripJsonFence(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  if (fenceMatch) return fenceMatch[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export function sanitizeToolCallArgumentsForHistory(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '{}';
  try {
    JSON.parse(trimmed);
    return trimmed;
  } catch (err) {
    return JSON.stringify({ _invalid_json: true, rawPreview: trimmed.slice(0, 200), parseError: err instanceof Error ? err.message : String(err) });
  }
}

export function safeParseToolArgs(
  raw: string,
  customParser?: (raw: string) => unknown
): { ok: true; args: unknown } | { ok: false; message: string } {
  if (customParser) {
    try {
      const args = customParser(raw);
      if (args === null || typeof args !== 'object' || Array.isArray(args)) {
        return { ok: false, message: 'arguments must be a JSON object' };
      }
      return { ok: true, args };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  }
  const trimmed = (raw || '').trim();
  if (!trimmed) return { ok: true, args: {} };
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, message: 'arguments must be a JSON object' };
    }
    return { ok: true, args: parsed };
  } catch (err) {
    const extracted = stripJsonFence(trimmed);
    if (extracted !== trimmed) {
      try {
        const parsed = JSON.parse(extracted);
        if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return { ok: true, args: parsed };
        }
      } catch (nestedErr) {
        // fall through to original parse error, annotate nested failure for debugging
        return {
          ok: false,
          message: `${err instanceof Error ? err.message : String(err)} (fence retry: ${nestedErr instanceof Error ? nestedErr.message : String(nestedErr)})`,
        };
      }
    }
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

function clampToolContent(content: string, maxChars?: number): string {
  if (typeof maxChars !== 'number' || maxChars <= 0 || content.length <= maxChars) return content;
  return JSON.stringify({
    ok: true,
    truncated: true,
    preview: content.slice(0, maxChars),
  });
}

function structuredToolError(code: string, message: string): AgentToolOutcome {
  return {
    content: JSON.stringify({ ok: false, errorCode: code, message }),
    errorCode: code,
  };
}

function computeRetryDelayMs(policy: AgentRetryPolicy, attemptIndex: number): number {
  const base = Math.max(0, policy.baseDelayMs);
  const max = Math.max(base, policy.maxDelayMs);
  const raw = base * Math.pow(2, Math.max(0, attemptIndex));
  return Math.min(max, Math.floor(raw));
}

async function defaultSleep(ms: number, isCancelled: () => boolean): Promise<void> {
  if (!Number.isFinite(ms) || ms <= 0) return;
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (isCancelled()) return;
    const left = end - Date.now();
    await new Promise<void>((resolve) => setTimeout(resolve, Math.min(CANCEL_POLL_MS, Math.max(0, left))));
  }
}

export async function runDocsAiAgent(
  initialMessages: readonly AiChatMessage[],
  deps: RunDocsAiAgentDeps
): Promise<AgentRunResult> {
  let messages: AiChatMessage[] = initialMessages.map((m) => ({
    ...m,
    ...(m.toolCalls ? { toolCalls: m.toolCalls.map((tc) => ({ ...tc })) } : {}),
  }));
  const isCancelled = deps.isCancelled ?? (() => false);
  const emit = (event: AgentLoopEvent): void => {
    deps.onEvent?.(event);
  };
  const maxSteps = Math.max(1, Math.floor(deps.maxSteps));
  const tools = Array.from(deps.tools);
  const proposalIds: string[] = [];
  const choices: DocsAiChoice[] = [];
  const stepsLog: AgentRunResult['stepsLog'] = [];
  const contextPolicy = deps.contextPolicy ?? null;
  const retryPolicy = deps.retryPolicy ?? null;
  const sleepFn = deps.sleep ?? defaultSleep;
  const maxAttempts = retryPolicy ? Math.max(1, Math.floor(retryPolicy.maxAttempts)) : 1;
  const maxOverflowRecoveries = retryPolicy
    ? Math.max(0, Math.floor(retryPolicy.maxOverflowRecoveries))
    : DEFAULT_MAX_OVERFLOW_RECOVERIES;
  let finalText = '';
  let completedSteps = 0;
  let correctivePending = false;
  let correctiveTurnsUsed = 0;
  let successfulToolEvidence = false;
  let lastDegradedFeature: string | undefined;
  let toolChoiceUsed: AiToolChoice | undefined;
  let consecutiveFailedTurns = 0;
  let lastToolErrorDetail = '';
  let totalUsage: AiUsage | undefined;
  let lastFinishReason: string | null | undefined;
  let lastTruncated: boolean | undefined;
  let lastTelemetry: DocsAiContextTelemetry | undefined;
  let compactionCount = 0;
  let anyCompacted = false;

  const decorate = (result: AgentRunResult): AgentRunResult => ({
    ...result,
    ...(totalUsage ? { usage: { ...totalUsage } } : {}),
    ...(lastFinishReason !== undefined ? { finishReason: lastFinishReason } : {}),
    ...(lastTruncated !== undefined ? { truncated: lastTruncated } : {}),
    ...(lastTelemetry ? { telemetry: lastTelemetry } : {}),
    ...(anyCompacted ? { compacted: true } : {}),
    ...(correctiveTurnsUsed > 0 ? { correctiveUsed: true } : {}),
    ...(toolChoiceUsed !== undefined ? { toolChoiceUsed } : {}),
    ...(lastDegradedFeature ? { degradedFeature: lastDegradedFeature } : {}),
  });

  const cancelledResult = (): AgentRunResult => {
    emit({ type: 'cancelled', steps: completedSteps });
    return decorate({
      status: 'cancelled',
      messages,
      finalText,
      steps: completedSteps,
      proposalIds,
      choices,
      stepsLog,
    });
  };

  const errorResult = (error: { code: string; message: string; retryable: boolean; nonRetryable?: boolean }): AgentRunResult => {
    const publicError = { code: error.code, message: error.message, retryable: error.retryable };
    emit({ type: 'error', steps: completedSteps, error: publicError });
    return decorate({
      status: 'error',
      messages,
      finalText,
      steps: completedSteps,
      proposalIds,
      choices,
      error: publicError,
      stepsLog,
    });
  };

  for (let step = 1; step <= maxSteps; step += 1) {
    if (isCancelled()) return cancelledResult();
    emit({ type: 'turn_start', step });

    if (contextPolicy) {
      const prep = prepareContextMessages(messages, contextPolicy, { compactionCount });
      messages = prep.messages;
      if (prep.compacted) {
        compactionCount += 1;
        anyCompacted = true;
      }
      const preparedTelemetry =
        compactionCount > 0
          ? computeContextTelemetry(messages, contextPolicy, {
              prunedCount: prep.prunedCount,
              compacted: true,
              compactionCount,
            })
          : prep.telemetry;
      lastTelemetry = preparedTelemetry;
      emit({
        type: 'context',
        step,
        telemetry: preparedTelemetry,
        prunedCount: prep.prunedCount,
        compacted: prep.compacted,
      });
      if (prep.compacted) {
        emit({
          type: 'context_compacted',
          step,
          droppedCount: prep.droppedCount,
          summaryChars: prep.summary.length,
        });
      }
    }

    let response: AgentModelResponse | null = null;
    let modelError: { code: string; message: string; retryable: boolean } | null = null;
    let retriesUsed = 0;
    let overflowRecoveries = 0;

    while (response === null) {
      let streamedAny = false;
      try {
        response = await deps.callModel(
          {
            messages,
            tools,
            toolChoice:
              correctivePending
                ? (deps.correctiveToolChoice ?? 'required')
                : deps.toolChoice,
          },
          {
            onDelta: (text) => {
              if (text) streamedAny = true;
              emit({ type: 'delta', step, text });
            },
            onReasoning: (text) => {
              if (text) streamedAny = true;
              emit({ type: 'reasoning', step, text });
            },
            onToolProgress: (info) => {
              streamedAny = true;
              emit({ type: 'tool_progress', step, index: info.index, name: info.name, argBytes: info.argBytes });
            },
            isCancelled,
          }
        );
        break;
      } catch (err) {
        if (isCancelled()) return cancelledResult();
        const error = normalizeThrownError(err);
        const isOverflow =
          error.code === 'context_overflow' ||
          (contextPolicy ? detectContextOverflow(error.message, contextPolicy.overflowPatterns) : false);
        if (isOverflow && contextPolicy && overflowRecoveries < maxOverflowRecoveries) {
          overflowRecoveries += 1;
          const cp = compactMessages(messages, contextPolicy, { force: true });
          if (cp.compacted) {
            messages = cp.messages;
            compactionCount += 1;
            anyCompacted = true;
            lastTelemetry = computeContextTelemetry(messages, contextPolicy, {
              compacted: true,
              compactionCount,
            });
            emit({
              type: 'context',
              step,
              telemetry: lastTelemetry,
              prunedCount: 0,
              compacted: true,
            });
            emit({
              type: 'context_compacted',
              step,
              droppedCount: cp.droppedCount,
              summaryChars: cp.summary.length,
            });
            continue;
          }
        }
        if (streamedAny) {
          modelError = error;
          break;
        }
        const retryable =
          !error.nonRetryable &&
          Boolean(retryPolicy) &&
          retriesUsed < maxAttempts - 1 &&
          Boolean(retryPolicy && retryPolicy.retryableCodes.includes(error.code));
        if (retryable && retryPolicy) {
          const delayMs = computeRetryDelayMs(retryPolicy, retriesUsed);
          retriesUsed += 1;
          emit({
            type: 'model_retry',
            step,
            attempt: retriesUsed + 1,
            maxAttempts,
            delayMs,
            code: error.code,
            message: error.message,
          });
          await sleepFn(delayMs, isCancelled);
          if (isCancelled()) return cancelledResult();
          continue;
        }
        modelError = error;
        break;
      }
    }

    if (modelError) return errorResult(modelError);
    if (!response) return errorResult({ code: 'model_error', message: 'empty_model_response', retryable: false });
    if (isCancelled()) return cancelledResult();

    const resolvedResponse = response;
    toolChoiceUsed = correctivePending
      ? (deps.correctiveToolChoice ?? 'required')
      : deps.toolChoice;
    correctivePending = false;
    if (resolvedResponse.degradedFeature) {
      lastDegradedFeature = resolvedResponse.degradedFeature;
    }
    const hasEvidenceSoFar = deps.requireProposalEvidence
      ? proposalIds.length > 0
      : successfulToolEvidence;
    if (
      deps.requireToolEvidence &&
      resolvedResponse.degradedFeature === 'tools' &&
      !hasEvidenceSoFar
    ) {
      return errorResult({
        code: 'CAPABILITY_DEGRADED_TOOLS',
        message: '模型服务不支持工具调用，生产任务已停止；没有生成可确认的文档变更。',
        retryable: false,
      });
    }
    totalUsage = mergeUsage(totalUsage, resolvedResponse.usage);
    if (resolvedResponse.finishReason !== undefined) {
      lastFinishReason = resolvedResponse.finishReason;
    }
    lastTruncated =
      resolvedResponse.truncated === true || resolvedResponse.finishReason === LENGTH_FINISH_REASON;

    completedSteps = step;
    const toolCalls = Array.isArray(resolvedResponse.toolCalls) ? resolvedResponse.toolCalls : [];
    const assistantMsg: AiChatMessage = {
      role: 'assistant',
      content: resolvedResponse.content || '',
      ...(resolvedResponse.reasoning ? { reasoning: resolvedResponse.reasoning } : {}),
      ...(toolCalls.length > 0
        ? {
            toolCalls: toolCalls.map((tc) => ({
              ...tc,
              arguments: sanitizeToolCallArgumentsForHistory(tc.arguments),
            })),
          }
        : {}),
    };
    messages.push(assistantMsg);

    if (toolCalls.length === 0) {
      finalText = resolvedResponse.content || '';
      const hasRequiredEvidence = deps.requireProposalEvidence
        ? proposalIds.length > 0
        : successfulToolEvidence;
      if (deps.requireToolEvidence && !hasRequiredEvidence) {
        if (correctiveTurnsUsed === 0 && step < maxSteps) {
          correctiveTurnsUsed += 1;
          correctivePending = true;
          messages.push({
            role: 'user',
            content:
              deps.correctivePrompt ??
              '上一条回复没有产生完成任务所需的可验证结果，因此任务尚未完成。请立即调用工具完成请求，不要只用文字承诺已经完成。',
          });
          emit({ type: 'completion_corrective', step });
          continue;
        }
        return errorResult({
          code: 'COMPLETION_CONTRACT_VIOLATION',
          message: '模型未调用工具完成任务，已停止并标记失败；没有生成可确认的文档变更。',
          retryable: true,
        });
      }
      emit({ type: 'done', finalText, steps: completedSteps, status: 'completed' });
      return decorate({
        status: 'completed',
        messages,
        finalText,
        steps: completedSteps,
        proposalIds,
        choices,
        stepsLog,
      });
    }

    let stopRequested = false;
    let turnHadSuccess = false;
    let turnHadFailure = false;
    let turnTruncatedInvalidArgs = false;
    for (const call of toolCalls) {
      if (isCancelled()) return cancelledResult();
      if (stopRequested) {
        const skipped = structuredToolError('SKIPPED_AFTER_STOP', 'stopped for user confirmation');
        messages.push({
          role: 'tool',
          toolCallId: call.id,
          name: call.name,
          content: skipped.content,
        });
        emit({ type: 'tool_start', step, call, args: null, argsValid: false });
        emit({ type: 'tool_end', step, call, outcome: skipped });
        stepsLog.push({
          step,
          callId: call.id,
          tool: call.name,
          argsValid: false,
          errorCode: 'SKIPPED_AFTER_STOP',
        });
        continue;
      }

      const parsed = safeParseToolArgs(call.arguments || '', deps.parseToolArguments);
      if (!parsed.ok) {
        const truncatedByLength = resolvedResponse.finishReason === LENGTH_FINISH_REASON;
        const reasonMsg = truncatedByLength
          ? `arguments_truncated_by_max_tokens: ${parsed.message}`
          : parsed.message;
        const invalid = structuredToolError('TOOL_ARGUMENT_INVALID', reasonMsg);
        emit({ type: 'tool_start', step, call, args: null, argsValid: false });
        messages.push({
          role: 'tool',
          toolCallId: call.id,
          name: call.name,
          content: invalid.content,
        });
        emit({ type: 'tool_end', step, call, outcome: invalid });
        stepsLog.push({
          step,
          callId: call.id,
          tool: call.name,
          argsValid: false,
          errorCode: 'TOOL_ARGUMENT_INVALID',
        });
        turnHadFailure = true;
        if (truncatedByLength) turnTruncatedInvalidArgs = true;
        lastToolErrorDetail = reasonMsg;
        continue;
      }

      emit({ type: 'tool_start', step, call, args: parsed.args, argsValid: true });
      let outcome: AgentToolOutcome;
      try {
        outcome = await deps.executeTool(call, parsed.args, { step, toolCallId: call.id });
      } catch (err) {
        outcome = structuredToolError(
          'TOOL_EXECUTION_FAILED',
          err instanceof Error ? err.message : String(err)
        );
      }
      const clampedContent = clampToolContent(outcome.content || '', deps.maxToolResultChars);
      const finalOutcome: AgentToolOutcome = { ...outcome, content: clampedContent };
      messages.push({
        role: 'tool',
        toolCallId: call.id,
        name: call.name,
        content: clampedContent,
      });
      if (Array.isArray(outcome.choices) && outcome.choices.length > 0) {
        choices.push(...outcome.choices);
      }
      if (outcome.proposalId && !proposalIds.includes(outcome.proposalId)) {
        proposalIds.push(outcome.proposalId);
      }
      if (outcome.stopAgent) stopRequested = true;
      stepsLog.push({
        step,
        callId: call.id,
        tool: call.name,
        argsValid: true,
        ...(outcome.errorCode ? { errorCode: outcome.errorCode } : {}),
        ...(outcome.stopAgent ? { stopAgent: true } : {}),
        ...(outcome.proposalId ? { proposalId: outcome.proposalId } : {}),
      });
      emit({ type: 'tool_end', step, call, outcome: finalOutcome });
      if (outcome.errorCode && outcome.errorCode !== 'cancelled') {
        turnHadFailure = true;
        lastToolErrorDetail = outcome.summary || outcome.errorCode;
      } else if (!outcome.errorCode) {
        turnHadSuccess = true;
      }
      if (outcome.errorCode === 'cancelled') {
        return cancelledResult();
      }
    }

    if (turnHadSuccess) {
      successfulToolEvidence = true;
      consecutiveFailedTurns = 0;
    } else if (turnHadFailure) {
      consecutiveFailedTurns += 1;
    }

    if (consecutiveFailedTurns >= 2) {
      finalText = resolvedResponse.content || '';
      const circuitError = turnTruncatedInvalidArgs
        ? {
            code: 'OUTPUT_TRUNCATED',
            message: '模型输出过长导致工具参数被截断，请在设置中调大最大 Tokens，或分段生成。',
            retryable: false,
          }
        : {
            code: 'TOOL_LOOP_BREAKER',
            message: lastToolErrorDetail
              ? `工具连续失败已停止自动重试（${lastToolErrorDetail}）。`
              : '工具连续失败已停止自动重试，请修正参数后重试。',
            retryable: false,
          };
      return errorResult(circuitError);
    }

    if (stopRequested) {
      if (deps.requireToolEvidence && deps.requireProposalEvidence && proposalIds.length === 0) {
        return errorResult({
          code: 'COMPLETION_CONTRACT_VIOLATION',
          message: '模型未生成可确认的文档变更，已停止并标记失败。',
          retryable: true,
        });
      }
      finalText = resolvedResponse.content || '';
      emit({ type: 'done', finalText, steps: completedSteps, status: 'awaiting_confirmation' });
      return decorate({
        status: 'awaiting_confirmation',
        messages,
        finalText,
        steps: completedSteps,
        proposalIds,
        choices,
        stepsLog,
      });
    }
    finalText = resolvedResponse.content || '';
  }

  if (
    deps.requireToolEvidence &&
    !(deps.requireProposalEvidence ? proposalIds.length > 0 : successfulToolEvidence)
  ) {
    return errorResult({
      code: 'COMPLETION_CONTRACT_VIOLATION',
      message: '模型未调用工具完成任务，已停止并标记失败；没有生成可确认的文档变更。',
      retryable: true,
    });
  }
  emit({ type: 'max_steps', steps: completedSteps });
  return decorate({
    status: 'max_steps',
    messages,
    finalText,
    steps: completedSteps,
    proposalIds,
    choices,
    error: { code: 'MAX_STEPS', message: `max_steps_${maxSteps}`, retryable: false },
    stepsLog,
  });
}
