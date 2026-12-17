/**
 * L2 Pure Engine: generic multi-turn LLM tool-calling loop.
 * Provider/tool/business agnostic: schemas, model caller, tool executor, limits and callbacks are injected.
 */
import type {
  AiChatMessage,
  AiToolCall,
  AiToolSchema,
  DocsAiChoice,
} from '../types/docsAi.ts';

export interface AgentModelResponse {
  content: string;
  reasoning?: string;
  toolCalls: AiToolCall[];
  finishReason?: string | null;
}

export interface AgentModelStreamHandlers {
  onDelta: (text: string) => void;
  onReasoning: (text: string) => void;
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

export type AgentLoopEvent =
  | { type: 'turn_start'; step: number }
  | { type: 'delta'; step: number; text: string }
  | { type: 'reasoning'; step: number; text: string }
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
}

export interface RunDocsAiAgentDeps {
  tools: readonly AiToolSchema[];
  callModel: (
    input: { messages: AiChatMessage[]; tools: AiToolSchema[] },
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
}

function normalizeThrownError(err: unknown): { code: string; message: string; retryable: boolean } {
  if (err && typeof err === 'object') {
    const obj = err as { code?: unknown; message?: unknown; retryable?: unknown };
    if (typeof obj.code === 'string' && obj.code) {
      return {
        code: obj.code,
        message: typeof obj.message === 'string' ? obj.message : String(err),
        retryable: obj.retryable === true,
      };
    }
    if (typeof obj.message === 'string') {
      return { code: 'model_error', message: obj.message, retryable: false };
    }
  }
  return { code: 'model_error', message: String(err), retryable: false };
}

function safeParseToolArgs(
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

export async function runDocsAiAgent(
  initialMessages: readonly AiChatMessage[],
  deps: RunDocsAiAgentDeps
): Promise<AgentRunResult> {
  const messages: AiChatMessage[] = initialMessages.map((m) => ({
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
  let finalText = '';
  let completedSteps = 0;
  let consecutiveToolFailures = 0;

  for (let step = 1; step <= maxSteps; step += 1) {
    if (isCancelled()) {
      emit({ type: 'cancelled', steps: completedSteps });
      return {
        status: 'cancelled',
        messages,
        finalText,
        steps: completedSteps,
        proposalIds,
        choices,
        stepsLog,
      };
    }
    emit({ type: 'turn_start', step });
    let response: AgentModelResponse;
    try {
      response = await deps.callModel(
        { messages, tools },
        {
          onDelta: (text) => emit({ type: 'delta', step, text }),
          onReasoning: (text) => emit({ type: 'reasoning', step, text }),
          isCancelled,
        }
      );
    } catch (err) {
      if (isCancelled()) {
        emit({ type: 'cancelled', steps: completedSteps });
        return {
          status: 'cancelled',
          messages,
          finalText,
          steps: completedSteps,
          proposalIds,
          choices,
          stepsLog,
        };
      }
      const error = normalizeThrownError(err);
      emit({ type: 'error', steps: completedSteps, error });
      return {
        status: 'error',
        messages,
        finalText,
        steps: completedSteps,
        proposalIds,
        choices,
        error,
        stepsLog,
      };
    }
    if (isCancelled()) {
      emit({ type: 'cancelled', steps: completedSteps });
      return {
        status: 'cancelled',
        messages,
        finalText,
        steps: completedSteps,
        proposalIds,
        choices,
        stepsLog,
      };
    }

    completedSteps = step;
    const toolCalls = Array.isArray(response.toolCalls) ? response.toolCalls : [];
    const assistantMsg: AiChatMessage = {
      role: 'assistant',
      content: response.content || '',
      ...(response.reasoning ? { reasoning: response.reasoning } : {}),
      ...(toolCalls.length > 0 ? { toolCalls: toolCalls.map((tc) => ({ ...tc })) } : {}),
    };
    messages.push(assistantMsg);

    if (toolCalls.length === 0) {
      finalText = response.content || '';
      emit({ type: 'done', finalText, steps: completedSteps, status: 'completed' });
      return {
        status: 'completed',
        messages,
        finalText,
        steps: completedSteps,
        proposalIds,
        choices,
        stepsLog,
      };
    }

    let stopRequested = false;
    for (const call of toolCalls) {
      if (isCancelled()) {
        emit({ type: 'cancelled', steps: completedSteps });
        return {
          status: 'cancelled',
          messages,
          finalText,
          steps: completedSteps,
          proposalIds,
          choices,
          stepsLog,
        };
      }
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
        const invalid = structuredToolError('TOOL_ARGUMENT_INVALID', parsed.message);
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
        consecutiveToolFailures += 1;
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
        consecutiveToolFailures += 1;
      } else if (!outcome.errorCode) {
        consecutiveToolFailures = 0;
      }
    }

    const modelGaveUpAfterFailures =
      consecutiveToolFailures >= 2 &&
      (response.content || '').trim().length > 0 &&
      !toolCalls.some((c) => c.name === 'propose_doc_edits' || c.name === 'propose_create_document');
    if (modelGaveUpAfterFailures) {
      finalText = response.content || '';
      const circuitError = {
        code: 'TOOL_LOOP_BREAKER',
        message:
          '工具连续失败已停止自动重试，请根据最近的工具错误修正参数，或直接说明问题。',
        retryable: false,
      };
      emit({ type: 'error', steps: completedSteps, error: circuitError });
      return {
        status: 'error',
        messages,
        finalText,
        steps: completedSteps,
        proposalIds,
        choices,
        error: circuitError,
        stepsLog,
      };
    }

    if (stopRequested) {
      finalText = response.content || '';
      emit({ type: 'done', finalText, steps: completedSteps, status: 'awaiting_confirmation' });
      return {
        status: 'awaiting_confirmation',
        messages,
        finalText,
        steps: completedSteps,
        proposalIds,
        choices,
        stepsLog,
      };
    }
    finalText = response.content || '';
  }

  emit({ type: 'max_steps', steps: completedSteps });
  return {
    status: 'max_steps',
    messages,
    finalText,
    steps: completedSteps,
    proposalIds,
    choices,
    error: { code: 'MAX_STEPS', message: `max_steps_${maxSteps}`, retryable: false },
    stepsLog,
  };
}
