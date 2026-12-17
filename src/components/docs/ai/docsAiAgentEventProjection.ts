/**
 * L4 UI projection: map generic agent loop events onto the visible assistant
 * message (streamed text/reasoning, tool steps, context telemetry and notices).
 */
import type {
  DocsAiChoice,
  DocsAiContextTelemetry,
  DocsAiToolStep,
  DocsAiUiMessage,
} from '../../../types/docsAi.ts';
import type { AgentLoopEvent } from '../../../utils/docsAiAgentEngine.ts';
import { AI_TOOL_LABELS } from './docsAiCatalog.ts';
import { summarizeToolCall } from '../../../services/docsAiTools.ts';

export interface DocsAiAgentEventProjectionDeps {
  assistantId: string;
  isMounted: () => boolean;
  updateAssistant: (id: string, updater: (msg: DocsAiUiMessage) => DocsAiUiMessage) => void;
  queueStreamChunk: (targetId: string, kind: 'content' | 'reasoning', text: string) => void;
  flushStreamBuffer: () => void;
  applyTelemetry: (tel: DocsAiContextTelemetry) => void;
  getCompactionCount: () => number;
  setCompactionNotice: (text: string) => void;
  bumpProposalTick: () => void;
}

export function projectDocsAiAgentEvent(
  event: AgentLoopEvent,
  deps: DocsAiAgentEventProjectionDeps
): void {
  const { assistantId, updateAssistant } = deps;
  if (event.type === 'delta') {
    deps.queueStreamChunk(assistantId, 'content', event.text);
  } else if (event.type === 'reasoning') {
    deps.queueStreamChunk(assistantId, 'reasoning', event.text);
  } else if (event.type === 'tool_progress') {
    const label = AI_TOOL_LABELS[event.name] || event.name;
    const kb = (event.argBytes / 1024).toFixed(1);
    updateAssistant(assistantId, (m) => ({
      ...m,
      streamingToolStatus: `正在生成 ${label} 参数（${kb} KB）…`,
    }));
  } else if (event.type === 'tool_start') {
    deps.flushStreamBuffer();
    const label = AI_TOOL_LABELS[event.call.name] || event.call.name;
    const argsSummary = event.argsValid
      ? summarizeToolCall(event.call.name, event.args)
      : '参数格式错误';
    updateAssistant(assistantId, (m) => {
      const steps = [...(m.steps || [])];
      const idx = steps.findIndex((s) => s.id === event.call.id || s.callId === event.call.id);
      const nextStep: DocsAiToolStep = {
        id: event.call.id,
        callId: event.call.id,
        tool: event.call.name,
        label,
        argsSummary,
        status: 'running',
      };
      if (idx >= 0) {
        steps[idx] = { ...steps[idx], ...nextStep };
      } else {
        steps.push(nextStep);
      }
      return { ...m, steps, streamingToolStatus: undefined };
    });
  } else if (event.type === 'tool_end') {
    const outcome = event.outcome as typeof event.outcome & { argsRepaired?: unknown };
    const repaired = Array.isArray(outcome.argsRepaired)
      ? outcome.argsRepaired.filter((r): r is string => typeof r === 'string')
      : [];
    updateAssistant(assistantId, (m) => {
      const steps = [...(m.steps || [])];
      const idx = steps.findIndex((s) => s.id === event.call.id || s.callId === event.call.id);
      const patch: Partial<DocsAiToolStep> = {
        status: outcome.errorCode ? 'error' : 'done',
        ...(outcome.summary ? { summary: outcome.summary } : {}),
        ...(outcome.errorCode ? { errorCode: outcome.errorCode } : {}),
        ...(outcome.proposalId ? { proposalId: outcome.proposalId } : {}),
        ...(repaired.length > 0 ? { argsRepaired: repaired } : {}),
      };
      if (idx >= 0) {
        steps[idx] = { ...steps[idx], ...patch };
      } else {
        steps.push({
          id: event.call.id,
          callId: event.call.id,
          tool: event.call.name,
          label: AI_TOOL_LABELS[event.call.name] || event.call.name,
          argsSummary: summarizeToolCall(event.call.name, undefined),
          status: patch.status || 'done',
          ...(patch.summary ? { summary: patch.summary } : {}),
          ...(patch.errorCode ? { errorCode: patch.errorCode } : {}),
          ...(patch.proposalId ? { proposalId: patch.proposalId } : {}),
          ...(patch.argsRepaired ? { argsRepaired: patch.argsRepaired } : {}),
        });
      }
      const incoming = Array.isArray(outcome.choices) ? outcome.choices : [];
      let nextChoices: DocsAiChoice[] = m.choices || [];
      if (incoming.length > 0) {
        const seen = new Set(nextChoices.map((c) => c.id));
        nextChoices = [...nextChoices, ...incoming.filter((c) => !seen.has(c.id))];
      }
      return {
        ...m,
        steps,
        ...(nextChoices.length > 0 ? { choices: nextChoices } : {}),
        ...(outcome.proposalId ? { proposalId: outcome.proposalId } : {}),
      };
    });
    if (outcome.proposalId) {
      deps.bumpProposalTick();
    }
  } else if (event.type === 'context') {
    const compactionCount = deps.getCompactionCount();
    const liveTel: DocsAiContextTelemetry = {
      ...event.telemetry,
      ...(compactionCount > 0 ? { compacted: true, compactionCount } : {}),
    };
    updateAssistant(assistantId, (m) => ({ ...m, contextTelemetry: liveTel }));
    deps.applyTelemetry(liveTel);
  } else if (event.type === 'context_compacted') {
    updateAssistant(assistantId, (m) => ({
      ...m,
      streamingToolStatus: `上下文已自动压实（丢弃 ${event.droppedCount} 条）…`,
    }));
    if (deps.isMounted()) {
      deps.setCompactionNotice(
        `历史上下文已自动压实：压缩 ${event.droppedCount} 条消息（摘要 ${event.summaryChars} 字）。`
      );
    }
  } else if (event.type === 'model_retry') {
    updateAssistant(assistantId, (m) => ({
      ...m,
      streamingToolStatus: `模型响应重试（${event.attempt}/${event.maxAttempts}）…`,
    }));
  }
}
