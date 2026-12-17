/**
 * L4 UI hook: inline selection review lifecycle (stream rewrite, propose, apply,
 * discard, retry, undo and cancellation).
 */
import { useRef, useState } from 'react';
import type {
  AiChatRequest,
  AiStreamEvent,
  DocsAiConfigPublic,
  DocsAiGatewayError as DocsAiErrorInfo,
  DocsAiHost,
  DocsAiInlineReviewState,
  DocsAiSelectionContext,
} from '../../../types/docsAi.ts';
import {
  DOCS_AI_INLINE_REVIEW_POLICY,
  buildInlineReviewInstruction,
  buildInlineReviewSystemPrompt,
  buildInlineReviewUserPrompt,
} from './docsAiPolicies.ts';
import { DocsAiGatewayError, cancelAiStream, streamAiChat } from '../../../services/docsAiGateway.ts';
import {
  applyProposal,
  getProposal,
  rejectProposal,
  runProposeDocEdits,
  undoAppliedProposal,
} from '../../../services/docsAiTools.ts';
import { genId } from '../../../services/docsAiRuntimeContext.ts';
import {
  describePreflight,
  describeProposalFailure,
  errorLabel,
  errorToInfo,
  stripOuterFence,
  truncate,
  type StartInlineReviewParams,
} from './docsAiConversationHelpers.ts';

export interface UseDocsAiInlineReviewParams {
  host: DocsAiHost;
  isMounted: () => boolean;
  isStreaming: () => boolean;
  getSessionId: () => string | null;
  getSelection: () => DocsAiSelectionContext | null;
  resolveConfig: () => Promise<DocsAiConfigPublic | null>;
  bumpProposalTick: () => void;
}

export function useDocsAiInlineReview({
  host,
  isMounted,
  isStreaming,
  getSessionId,
  getSelection,
  resolveConfig,
  bumpProposalTick,
}: UseDocsAiInlineReviewParams) {
  const [inlineReview, setInlineReview] = useState<DocsAiInlineReviewState | null>(null);
  const inlineReviewRef = useRef<DocsAiInlineReviewState | null>(null);
  const [inlineBusy, setInlineBusy] = useState(false);
  const inlineBusyRef = useRef(false);
  const inlineRequestIdRef = useRef<string | null>(null);
  const inlineCancelRef = useRef(false);
  const inlineStartSeqRef = useRef(0);

  const setInlineReviewState = (next: DocsAiInlineReviewState | null) => {
    inlineReviewRef.current = next;
    if (isMounted()) setInlineReview(next);
  };
  const updateInlineReviewById = (
    id: string,
    updater: (prev: DocsAiInlineReviewState) => DocsAiInlineReviewState
  ) => {
    const current = inlineReviewRef.current;
    if (!current || current.id !== id) return;
    const next = updater(current);
    inlineReviewRef.current = next;
    if (isMounted()) setInlineReview(next);
  };
  const setInlineBusyFlag = (next: boolean) => {
    inlineBusyRef.current = next;
    if (isMounted()) setInlineBusy(next);
  };

  const closeInlineReview = () => {
    const current = inlineReviewRef.current;
    inlineStartSeqRef.current += 1;
    if (current?.status === 'streaming') {
      inlineCancelRef.current = true;
      const rid = inlineRequestIdRef.current;
      inlineRequestIdRef.current = null;
      if (rid) void cancelAiStream(rid);
      setInlineBusyFlag(false);
    }
    setInlineReviewState(null);
  };

  const startInlineReview = async (params: StartInlineReviewParams = {}) => {
    if (isStreaming() || inlineBusyRef.current) return;
    const selection = getSelection();
    const pageId = params.pageId || selection?.pageId || host.getActivePageId() || '';
    const blockId = params.blockId || selection?.blockId || '';
    const selectedText = (
      params.selectedText ??
      selection?.selectedText ??
      ''
    ).trim();
    const occurrence = params.occurrence ?? selection?.occurrence ?? 1;
    const instruction = buildInlineReviewInstruction(params.actionId, params.instruction);
    const id = genId('aireview');
    const now = Date.now();
    const baseState: DocsAiInlineReviewState = {
      id,
      pageId,
      blockId,
      selectedText,
      occurrence,
      instruction,
      status: 'streaming',
      content: '',
      createdAt: now,
      updatedAt: now,
    };

    const failBeforeStream = (code: string, message: string) => {
      setInlineReviewState({
        ...baseState,
        status: 'error',
        error: { code, message, retryable: false },
        updatedAt: Date.now(),
      });
    };

    if (!pageId) {
      failBeforeStream('PAGE_NOT_FOUND', '请先打开一篇文档');
      return;
    }
    if (!blockId) {
      failBeforeStream('BLOCK_NOT_FOUND', '未定位到选区所在段落块，请在段落内重新选择文本');
      return;
    }
    if (!selectedText) {
      failBeforeStream('OPERATION_INVALID', '请先在文档中选择要改写的文本');
      return;
    }
    if (selectedText.length > DOCS_AI_INLINE_REVIEW_POLICY.maxSelectedChars) {
      failBeforeStream(
        'OPERATION_INVALID',
        `选区文本过长（${selectedText.length} 字），请缩小到 ${DOCS_AI_INLINE_REVIEW_POLICY.maxSelectedChars} 字以内`
      );
      return;
    }

    const runSeq = inlineStartSeqRef.current + 1;
    inlineStartSeqRef.current = runSeq;
    setInlineReviewState(baseState);
    setInlineBusyFlag(true);
    inlineCancelRef.current = false;

    const cfg = await resolveConfig();
    if (
      !isMounted() ||
      inlineCancelRef.current ||
      inlineStartSeqRef.current !== runSeq ||
      inlineReviewRef.current?.id !== id
    ) {
      if (inlineStartSeqRef.current === runSeq) {
        setInlineBusyFlag(false);
      }
      return;
    }
    const preflight = describePreflight(cfg);
    if (preflight) {
      updateInlineReviewById(id, (m) => ({
        ...m,
        status: 'error',
        error: preflight,
        updatedAt: Date.now(),
      }));
      setInlineBusyFlag(false);
      return;
    }
    if (!cfg) {
      setInlineBusyFlag(false);
      return;
    }

    const requestId = `${genId('aireq')}_inline`;
    inlineRequestIdRef.current = requestId;
    const isCurrentInlineRun = () =>
      inlineStartSeqRef.current === runSeq &&
      inlineRequestIdRef.current === requestId &&
      !inlineCancelRef.current;
    const pageTitle = host.getPages().find((p) => p.id === pageId)?.title;
    const request: AiChatRequest = {
      ...(cfg.model ? { model: cfg.model } : {}),
      messages: [
        { role: 'system', content: buildInlineReviewSystemPrompt() },
        {
          role: 'user',
          content: buildInlineReviewUserPrompt({
            selectedText,
            instruction,
            pageTitle,
            selection: { pageId, blockId, selectedText, occurrence },
          }),
        },
      ],
      temperature: cfg.temperature,
      maxTokens: cfg.maxTokens,
      ...(getSessionId() ? { sessionId: getSessionId() as string } : {}),
    };

    const acc = {
      delta: '',
      doneContent: null as string | null,
      reasoning: '',
      error: null as DocsAiErrorInfo | null,
    };

    try {
      await streamAiChat({
        requestId,
        request,
        onEvent: (event: AiStreamEvent) => {
          if (!isCurrentInlineRun()) return;
          if (event.type === 'delta') {
            acc.delta += event.content;
            updateInlineReviewById(id, (m) => ({
              ...m,
              content: (m.content || '') + event.content,
              updatedAt: Date.now(),
            }));
          } else if (event.type === 'reasoning') {
            acc.reasoning += event.content;
            updateInlineReviewById(id, (m) => ({
              ...m,
              reasoning: (m.reasoning || '') + event.content,
              updatedAt: Date.now(),
            }));
          } else if (event.type === 'done') {
            acc.doneContent = event.message.content || '';
          } else if (event.type === 'error') {
            acc.error = { code: event.code, message: event.message, retryable: event.retryable };
          }
        },
      });

      if (inlineRequestIdRef.current !== requestId || inlineCancelRef.current) {
        return;
      }
      if (acc.error) {
        throw new DocsAiGatewayError(acc.error);
      }
      const finalRaw = stripOuterFence(acc.doneContent || acc.delta).trim();
      if (!finalRaw) {
        throw new DocsAiGatewayError({
          code: 'OPERATION_INVALID',
          message: '模型未返回改写内容',
          retryable: false,
        });
      }
      const outcome = await runProposeDocEdits(
        host,
        {
          pageId,
          summary: `行内改写：${truncate(selectedText, 30)}`,
          operations: [
            {
              op: 'replace_text',
              blockId,
              search: selectedText,
              replacement: finalRaw,
              occurrence,
            },
          ],
        },
        { autoApplyLowRisk: false }
      );
      if (inlineRequestIdRef.current !== requestId || inlineCancelRef.current) {
        return;
      }
      if (outcome.errorCode || !outcome.proposalId) {
        const failure = describeProposalFailure(outcome);
        updateInlineReviewById(id, (m) => ({
          ...m,
          status: 'error',
          content: '',
          error: failure,
          updatedAt: Date.now(),
        }));
        return;
      }
      updateInlineReviewById(id, (m) => ({
        ...m,
        status: 'ready',
        content: finalRaw,
        reasoning: acc.reasoning || m.reasoning,
        proposalId: outcome.proposalId,
        error: undefined,
        updatedAt: Date.now(),
      }));
      bumpProposalTick();
    } catch (err) {
      if (inlineRequestIdRef.current !== requestId || inlineCancelRef.current) {
        return;
      }
      const info = errorToInfo(err);
      if (info.code === 'cancelled') {
        updateInlineReviewById(id, (m) => ({
          ...m,
          status: 'stopped',
          updatedAt: Date.now(),
        }));
      } else {
        updateInlineReviewById(id, (m) => ({
          ...m,
          status: 'error',
          content: '',
          error: info,
          updatedAt: Date.now(),
        }));
      }
    } finally {
      if (inlineRequestIdRef.current === requestId) {
        inlineRequestIdRef.current = null;
        inlineCancelRef.current = false;
        setInlineBusyFlag(false);
      }
    }
  };

  const acceptInlineReview = async () => {
    const state = inlineReviewRef.current;
    if (!state || state.status !== 'ready' || !state.proposalId || inlineBusyRef.current) return;
    setInlineBusyFlag(true);
    updateInlineReviewById(state.id, (m) => ({
      ...m,
      status: 'applying',
      error: undefined,
      updatedAt: Date.now(),
    }));
    try {
      const res = await applyProposal(state.proposalId, host, { actor: 'human' });
      if (res.ok) {
        updateInlineReviewById(state.id, (m) => ({
          ...m,
          status: 'applied',
          error: undefined,
          updatedAt: Date.now(),
        }));
      } else {
        const code = res.code || 'PERSIST_FAILED';
        updateInlineReviewById(state.id, (m) => ({
          ...m,
          status: 'error',
          error: {
            code,
            message: res.message || errorLabel(code) || '应用修改失败',
            retryable: false,
          },
          updatedAt: Date.now(),
        }));
      }
      bumpProposalTick();
    } catch (err) {
      const info = errorToInfo(err);
      updateInlineReviewById(state.id, (m) => ({
        ...m,
        status: 'error',
        error: info,
        updatedAt: Date.now(),
      }));
      bumpProposalTick();
    } finally {
      setInlineBusyFlag(false);
    }
  };

  const discardInlineReview = async () => {
    const state = inlineReviewRef.current;
    if (!state || inlineBusyRef.current) return;
    setInlineBusyFlag(true);
    try {
      if (state.proposalId) {
        const prop = getProposal(state.proposalId);
        if (prop && prop.status === 'pending') {
          try {
            await rejectProposal(prop.id, host, { actor: 'human' });
          } catch (err) {
            console.warn('[DocsAiPanel] discard inline proposal failed:', err);
          }
        }
      }
      updateInlineReviewById(state.id, (m) => ({
        ...m,
        status: 'discarded',
        error: undefined,
        updatedAt: Date.now(),
      }));
      bumpProposalTick();
    } finally {
      setInlineBusyFlag(false);
    }
  };

  const retryInlineReview = async () => {
    const state = inlineReviewRef.current;
    if (!state || inlineBusyRef.current || isStreaming()) return;
    setInlineBusyFlag(true);
    try {
      if (state.proposalId) {
        const prop = getProposal(state.proposalId);
        if (prop && prop.status === 'pending') {
          try {
            await rejectProposal(prop.id, host, { actor: 'human' });
          } catch (err) {
            console.warn('[DocsAiPanel] reject previous inline proposal failed:', err);
          }
        }
      }
    } finally {
      setInlineBusyFlag(false);
    }
    await startInlineReview({
      pageId: state.pageId,
      blockId: state.blockId,
      selectedText: state.selectedText,
      occurrence: state.occurrence,
      instruction: state.instruction,
    });
  };

  const undoInlineReview = async () => {
    const state = inlineReviewRef.current;
    if (!state || state.status !== 'applied' || !state.proposalId || inlineBusyRef.current) return;
    setInlineBusyFlag(true);
    try {
      const res = await undoAppliedProposal(state.proposalId, host, { actor: 'human' });
      if (res.ok) {
        updateInlineReviewById(state.id, (m) => ({
          ...m,
          status: 'undone',
          error: undefined,
          updatedAt: Date.now(),
        }));
      } else {
        const code = res.code || 'PERSIST_FAILED';
        updateInlineReviewById(state.id, (m) => ({
          ...m,
          status: 'error',
          error: {
            code,
            message: res.message || errorLabel(code) || '撤回修改失败',
            retryable: false,
          },
          updatedAt: Date.now(),
        }));
      }
      bumpProposalTick();
    } catch (err) {
      const info = errorToInfo(err);
      updateInlineReviewById(state.id, (m) => ({
        ...m,
        status: 'error',
        error: info,
        updatedAt: Date.now(),
      }));
    } finally {
      setInlineBusyFlag(false);
    }
  };

  const cancelInlineReview = () => {
    const current = inlineReviewRef.current;
    inlineStartSeqRef.current += 1;
    inlineCancelRef.current = true;
    const rid = inlineRequestIdRef.current;
    inlineRequestIdRef.current = null;
    if (rid) void cancelAiStream(rid);
    setInlineBusyFlag(false);
    if (current && current.status === 'streaming') {
      updateInlineReviewById(current.id, (m) => ({
        ...m,
        status: 'stopped',
        updatedAt: Date.now(),
      }));
    }
  };

  return {
    inlineReview,
    inlineBusy,
    startInlineReview,
    acceptInlineReview,
    discardInlineReview,
    retryInlineReview,
    undoInlineReview,
    cancelInlineReview,
    closeInlineReview,
  };
}
