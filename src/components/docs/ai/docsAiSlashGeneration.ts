/**
 * L4 UI action: `/ai` slash generation (streaming, proposal build, stop/race guards).
 * All policy/labels come from L1; state access is injected by `useDocsAiConversation`.
 */
import type {
  AiChatRequest,
  AiStreamEvent,
  DocsAiConfigPublic,
  DocsAiGatewayError as DocsAiErrorInfo,
  DocsAiHost,
  DocsAiUiMessage,
} from '../../../types/docsAi.ts';
import { DOCS_AI_SLASH_SYSTEM_PROMPT, buildSlashPrompt } from './docsAiCatalog.ts';
import { DocsAiGatewayError, streamAiChat } from '../../../services/docsAiGateway.ts';
import { buildSlashProposal } from '../../../services/docsAiTools.ts';
import {
  describePreflight,
  errorToInfo,
  nextId,
  stripOuterFence,
  type RetrySnapshot,
} from './docsAiConversationHelpers.ts';

export interface DocsAiSlashGenerationDeps {
  host: DocsAiHost;
  isStreaming: () => boolean;
  getSessionId: () => string | null;
  getSlashTarget: () => { pageId: string; blockId: string } | null;
  resolveConfig: () => Promise<DocsAiConfigPublic | null>;
  ensureSession: (titleSeed: string) => string;
  updateMessages: (updater: (prev: DocsAiUiMessage[]) => DocsAiUiMessage[]) => void;
  updateAssistant: (id: string, updater: (msg: DocsAiUiMessage) => DocsAiUiMessage) => void;
  reportPreflightError: (info: DocsAiErrorInfo, opts?: { snapshot?: RetrySnapshot }) => void;
  persistSession: () => void;
  setRetry: (next: RetrySnapshot | null) => void;
  setSlash: (next: { pageId: string; blockId: string } | null) => void;
  bumpProposalTick: () => void;
  setStreaming: (streaming: boolean) => void;
  refs: {
    chatRunId: { current: number };
    requestId: { current: string | null };
    streamingAssistantId: { current: string | null };
    cancelRequested: { current: boolean };
    shouldAutoScroll: { current: boolean };
  };
}

export async function runDocsAiSlashGeneration(
  deps: DocsAiSlashGenerationDeps,
  instructionRaw: string,
  cfgInput?: DocsAiConfigPublic | null
): Promise<void> {
  const instruction = instructionRaw.trim();
  if (!instruction || deps.isStreaming()) return;
  const cfg = cfgInput || (await deps.resolveConfig());
  if (deps.isStreaming()) return;
  const preflight = describePreflight(cfg);
  if (preflight) {
    deps.reportPreflightError(preflight, {
      snapshot: { prompt: instruction, kind: 'slash' },
    });
    return;
  }
  if (!cfg) return;

  const pageId = deps.getSlashTarget()?.pageId || deps.host.getActivePageId();
  const activeBlocks = deps.host.getActiveBlocks() || [];
  const targetBlockId =
    deps.getSlashTarget()?.blockId || activeBlocks[activeBlocks.length - 1]?.id || '';

  const appendSlashError = (code: string, message: string) => {
    deps.ensureSession('AI 生成');
    const now = Date.now();
    deps.updateMessages((prev) => [
      ...prev,
      { id: nextId('msg'), role: 'user', content: `/ai ${instruction}`, createdAt: now },
      {
        id: nextId('msg'),
        role: 'assistant',
        content: '',
        createdAt: now + 1,
        status: 'error',
        error: { code, message, retryable: false },
      },
    ]);
    deps.persistSession();
  };

  if (!pageId) {
    appendSlashError('PAGE_NOT_FOUND', '请先打开一篇文档');
    return;
  }
  if (!targetBlockId) {
    appendSlashError('BLOCK_NOT_FOUND', '未找到可插入的段落块');
    return;
  }

  deps.ensureSession(`AI 生成：${instruction}`);
  const userId = nextId('msg');
  const assistantId = nextId('msg');
  const now = Date.now();
  deps.updateMessages((prev) => [
    ...prev,
    { id: userId, role: 'user', content: `/ai ${instruction}`, createdAt: now },
    {
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: now + 1,
      status: 'streaming',
      steps: [],
    },
  ]);
  deps.setRetry(null);

  const { refs } = deps;
  const runId = ++refs.chatRunId.current;
  const isCurrentRun = () => refs.chatRunId.current === runId;
  const isCancelledRun = () => !isCurrentRun() || refs.cancelRequested.current;
  refs.cancelRequested.current = false;
  refs.streamingAssistantId.current = assistantId;
  refs.shouldAutoScroll.current = true;
  deps.setStreaming(true);

  const requestId = `${nextId('aireq')}_slash`;
  refs.requestId.current = requestId;
  const acc = {
    delta: '',
    doneContent: null as string | null,
    reasoning: '',
    error: null as DocsAiErrorInfo | null,
  };
  try {
    const sessionId = deps.getSessionId();
    const request: AiChatRequest = {
      ...(cfg.model ? { model: cfg.model } : {}),
      messages: [
        { role: 'system', content: DOCS_AI_SLASH_SYSTEM_PROMPT },
        { role: 'user', content: buildSlashPrompt(instruction) },
      ],
      temperature: cfg.temperature,
      maxTokens: cfg.maxTokens,
      ...(sessionId ? { sessionId } : {}),
    };
    await streamAiChat({
      requestId,
      request,
      onEvent: (event: AiStreamEvent) => {
        if (!isCurrentRun() || refs.cancelRequested.current) return;
        if (event.type === 'delta') {
          acc.delta += event.content;
          deps.updateAssistant(assistantId, (m) => ({
            ...m,
            content: (m.content || '') + event.content,
          }));
        } else if (event.type === 'reasoning') {
          acc.reasoning += event.content;
          deps.updateAssistant(assistantId, (m) => ({
            ...m,
            reasoning: (m.reasoning || '') + event.content,
          }));
        } else if (event.type === 'done') {
          acc.doneContent = event.message.content || '';
        } else if (event.type === 'error') {
          acc.error = { code: event.code, message: event.message, retryable: event.retryable };
        }
      },
    });
    if (!isCurrentRun()) return;
    if (isCancelledRun()) {
      throw new DocsAiGatewayError({ code: 'cancelled', message: '已停止生成', retryable: false });
    }
    if (acc.error) {
      throw new DocsAiGatewayError(acc.error);
    }
    const finalRaw = stripOuterFence(acc.doneContent || acc.delta).trim();
    if (!finalRaw) {
      throw new DocsAiGatewayError({
        code: 'OPERATION_INVALID',
        message: '模型未返回可解析内容',
        retryable: false,
      });
    }
    const res = await buildSlashProposal(deps.host, {
      pageId,
      targetBlockId,
      markdown: finalRaw,
      instruction,
    });
    if (!isCurrentRun()) return;
    if (isCancelledRun()) {
      throw new DocsAiGatewayError({ code: 'cancelled', message: '已停止生成', retryable: false });
    }
    if (!res.ok || !res.proposal) {
      throw new DocsAiGatewayError({
        code: res.code || 'OPERATION_INVALID',
        message: res.message || '生成内容提案失败',
        retryable: false,
      });
    }
    deps.updateAssistant(assistantId, (m) => ({
      ...m,
      content: (acc.doneContent || acc.delta).trim() || '已生成内容提案，请在下方确认后插入。',
      ...(acc.reasoning ? { reasoning: acc.reasoning } : {}),
      status: 'done',
      proposalId: res.proposal!.id,
      source: 'slash',
    }));
    deps.setSlash(null);
    deps.bumpProposalTick();
    deps.persistSession();
  } catch (err) {
    if (!isCurrentRun()) return;
    const info = errorToInfo(err);
    if (isCancelledRun() || info.code === 'cancelled') {
      deps.updateAssistant(assistantId, (m) => ({
        ...m,
        status: 'stopped',
        streamingToolStatus: undefined,
      }));
    } else {
      deps.updateAssistant(assistantId, (m) => ({
        ...m,
        status: 'error',
        error: info,
        streamingToolStatus: undefined,
      }));
    }
    deps.persistSession();
  } finally {
    if (refs.chatRunId.current === runId) {
      refs.cancelRequested.current = false;
      refs.requestId.current = null;
      refs.streamingAssistantId.current = null;
      deps.setStreaming(false);
    }
  }
}
