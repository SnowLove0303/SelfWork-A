/**
 * L4 UI state hook: Docs AI conversation runtime (streaming, tools, proposals,
 * persistence, context telemetry, inline selection review and robust preflight).
 * All policy values come from L1 `docsAiPolicies` / `docsAiCatalog`.
 */
import { useEffect, useRef, useState } from 'react';
import type { UIEvent } from 'react';
import type {
  AiChatMessage,
  AiToolChoice,
  AiUsage,
  DocsAiChoice,
  DocsAiConfigPublic,
  DocsAiContextTelemetry,
  DocsAiGatewayError as DocsAiErrorInfo,
  DocsAiSelectionContext,
  DocsAiSession,
  DocsAiTurnIntent,
  DocsAiTurnSummary,
  DocsAiUiMessage,
} from '../../../types/docsAi.ts';
import {
  DOCS_AI_CONFIG_EVENT,
  DOCS_AI_POLICY,
  DOCS_AI_QUICK_ACTIONS,
  DOCS_AI_TOOLS,
  buildDocsAiRuntimeContext,
  buildDocsAiSystemPrompt,
  buildQuickActionPrompt,
  type DocsAiQuickAction,
} from './docsAiCatalog.ts';
import {
  DOCS_AI_AGENT_RETRY_POLICY,
  DOCS_AI_CONTEXT_POLICY,
  DOCS_AI_POLICY_VERSION,
  DOCS_AI_RUNTIME_PERSIST_POLICY,
  DOCS_AI_TURN_INTENT_POLICY,
  classifyDocsAiTurnIntent,
} from './docsAiPolicies.ts';

export { classifyDocsAiTurnIntent };
import { OPEN_SETTINGS_EVENT } from '../../settings/settingsCatalog.ts';
import {
  DocsAiGatewayError,
  cancelAiStream,
  getAiConfig,
  parseGatewayError,
} from '../../../services/docsAiGateway.ts';
import {
  deleteAiSession,
  loadAiSessions,
  saveAiSession,
  subscribeDocsAiStore,
} from '../../../services/docsAiStore.ts';
import { subscribeProposalStore } from '../../../services/docsAiProposalStore.ts';
import {
  buildRuntimeDocumentDigest,
  createDocsAiToolExecutor,
} from '../../../services/docsAiTools.ts';
import { buildSmallDocAutoContext } from '../../../services/docsAiRuntimeContext.ts';
import {
  compactMessages,
  computeContextTelemetry,
  mergeContextSummaries,
  mergeUsage,
  sanitizeHistoryMessages,
} from '../../../utils/docsAiContextEngine.ts';
import { runDocsAiAgent } from '../../../utils/docsAiAgentEngine.ts';
import {
  copyTextToClipboard,
  describePreflight,
  errorToInfo,
  extractHistoryAndSummary,
  nextId,
  truncate,
  type PinnedChoice,
  type RetrySnapshot,
  type StartInlineReviewParams,
  type UseDocsAiConversationInput,
} from './docsAiConversationHelpers.ts';
import { streamDocsAiModelTurn, validateDocsAiCitations } from './docsAiConversationStream.ts';
import { runDocsAiSlashGeneration } from './docsAiSlashGeneration.ts';
import { projectDocsAiAgentEvent } from './docsAiAgentEventProjection.ts';
import { useDocsAiInlineReview } from './useDocsAiInlineReview.ts';
import { useDocsAiProposalActions } from './useDocsAiProposalActions.ts';

export type {
  PinnedChoice,
  RetrySnapshot,
  StartInlineReviewParams,
  UseDocsAiConversationInput,
};

/** L1 turn-intent classifier re-exported from `docsAiPolicies` (wordlists live in L1 policy). */

function buildTurnSummary(input: {
  intent: DocsAiTurnIntent;
  model?: string;
  toolChoiceUsed?: AiToolChoice;
  toolCallCount: number;
  successfulToolCount: number;
  proposalIds: string[];
  degradedFeature?: string;
  errorCode?: string;
  status: DocsAiTurnSummary['status'];
}): DocsAiTurnSummary {
  return {
    intent: input.intent,
    toolChoice: input.toolChoiceUsed
      ? typeof input.toolChoiceUsed === 'string'
        ? input.toolChoiceUsed
        : 'named'
      : input.intent === 'production'
        ? 'auto'
        : 'none',
    ...(input.model ? { model: input.model } : {}),
    toolCallCount: input.toolCallCount,
    successfulToolCount: input.successfulToolCount,
    proposalIds: [...input.proposalIds],
    ...(input.degradedFeature ? { degradedFeature: input.degradedFeature } : {}),
    ...(input.errorCode ? { errorCode: input.errorCode } : {}),
    status: input.status,
  };
}

export function useDocsAiConversation({
  host,
  isOpen,
  initialTrigger,
}: UseDocsAiConversationInput) {
  const [config, setConfig] = useState<DocsAiConfigPublic | null>(null);
  const configRef = useRef<DocsAiConfigPublic | null>(null);

  const [messages, setMessages] = useState<DocsAiUiMessage[]>([]);
  const messagesRef = useRef<DocsAiUiMessage[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const isStreamingRef = useRef(false);

  const [sessions, setSessions] = useState<DocsAiSession[]>(() => loadAiSessions());
  const [sessionId, setSessionId] = useState<string | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const sessionTitleRef = useRef('新对话');
  const sessionCreatedAtRef = useRef(Date.now());
  const sessionPageIdRef = useRef<string | undefined>(undefined);
  const llmHistoryRef = useRef<AiChatMessage[]>([]);
  const contextSummaryRef = useRef<string | null>(null);
  const sessionUsageRef = useRef<AiUsage | null>(null);
  const [sessionUsage, setSessionUsage] = useState<AiUsage | null>(null);
  const sessionTelemetryRef = useRef<DocsAiContextTelemetry | null>(null);
  const [sessionTelemetry, setSessionTelemetry] = useState<DocsAiContextTelemetry | null>(null);
  const compactionCountRef = useRef(0);
  const [compactionNotice, setCompactionNotice] = useState<string | null>(null);

  const [showSessions, setShowSessions] = useState(false);
  const [selectionCtx, setSelectionCtx] = useState<DocsAiSelectionContext | null>(null);
  const selectionCtxRef = useRef<DocsAiSelectionContext | null>(null);
  const [pinnedChoice, setPinnedChoice] = useState<PinnedChoice | null>(null);
  const pinnedChoiceRef = useRef<PinnedChoice | null>(null);
  const [slashTarget, setSlashTarget] = useState<{ pageId: string; blockId: string } | null>(null);
  const slashTargetRef = useRef<{ pageId: string; blockId: string } | null>(null);
  const [chosenChoiceIds, setChosenChoiceIds] = useState<Set<string>>(new Set());
  const [, setProposalTick] = useState(0);
  const [retrySnapshot, setRetrySnapshot] = useState<RetrySnapshot | null>(null);
  const retryRef = useRef<RetrySnapshot | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const retrySnapshotsByAssistantIdRef = useRef<Map<string, RetrySnapshot>>(new Map());

  const requestIdRef = useRef<string | null>(null);
  const streamingAssistantIdRef = useRef<string | null>(null);
  const cancelRequestedRef = useRef(false);
  const chatRunIdRef = useRef(0);
  const lastTriggerKeyRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const messageListRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef(true);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const streamBufRef = useRef<{
    assistantId: string | null;
    content: string;
    reasoning: string;
    rafId: number | null;
  }>({ assistantId: null, content: '', reasoning: '', rafId: null });

  const activePageId = host.getActivePageId();
  const activePage = activePageId ? host.getPages().find((p) => p.id === activePageId) : undefined;
  const activePageTitle = activePage?.title || '未命名笔记';
  const hasActivePage = Boolean(activePage);
  const needsKey = config !== null && !config.hasApiKey;
  const needsBaseUrl = config !== null && !config.baseUrl.trim();
  const needsModel = config !== null && config.hasApiKey && !config.model.trim();
  const canSend = Boolean(config && config.baseUrl.trim() && config.hasApiKey && config.model.trim());
  const telemetry = sessionTelemetry ?? computeContextTelemetry(llmHistoryRef.current, DOCS_AI_CONTEXT_POLICY);
  const retryAvailable = Boolean(retrySnapshot);
  const visibleQuickActions: readonly DocsAiQuickAction[] = DOCS_AI_QUICK_ACTIONS.filter(
    (action) => action.group === 'document' || Boolean(selectionCtx?.selectedText)
  );

  const updateMessages = (updater: (prev: DocsAiUiMessage[]) => DocsAiUiMessage[]) => {
    const next = updater(messagesRef.current);
    messagesRef.current = next;
    if (mountedRef.current) setMessages(next);
  };

  const updateAssistant = (id: string, updater: (msg: DocsAiUiMessage) => DocsAiUiMessage) => {
    updateMessages((prev) => prev.map((m) => (m.id === id ? updater(m) : m)));
  };

  const flushStreamBuffer = () => {
    const buf = streamBufRef.current;
    if (buf.rafId !== null) {
      cancelAnimationFrame(buf.rafId);
      buf.rafId = null;
    }
    const targetId = buf.assistantId;
    const deltaContent = buf.content;
    const deltaReasoning = buf.reasoning;
    buf.content = '';
    buf.reasoning = '';
    if (!targetId || (!deltaContent && !deltaReasoning)) return;
    updateAssistant(targetId, (m) => ({
      ...m,
      content: (m.content || '') + deltaContent,
      ...(deltaReasoning ? { reasoning: (m.reasoning || '') + deltaReasoning } : {}),
      streamingToolStatus: undefined,
    }));
  };

  const clearStreamBuffer = () => {
    const buf = streamBufRef.current;
    if (buf.rafId !== null) {
      cancelAnimationFrame(buf.rafId);
      buf.rafId = null;
    }
    buf.assistantId = null;
    buf.content = '';
    buf.reasoning = '';
  };

  const queueStreamChunk = (targetId: string, kind: 'content' | 'reasoning', text: string) => {
    if (!text) return;
    const buf = streamBufRef.current;
    if (buf.assistantId && buf.assistantId !== targetId) {
      flushStreamBuffer();
    }
    buf.assistantId = targetId;
    if (kind === 'content') {
      buf.content += text;
    } else {
      buf.reasoning += text;
    }
    if (buf.rafId === null) {
      buf.rafId = requestAnimationFrame(() => {
        flushStreamBuffer();
      });
    }
  };

  const setSelection = (next: DocsAiSelectionContext | null) => {
    selectionCtxRef.current = next;
    if (mountedRef.current) setSelectionCtx(next);
  };
  const setPinned = (next: PinnedChoice | null) => {
    pinnedChoiceRef.current = next;
    if (mountedRef.current) setPinnedChoice(next);
  };
  const setSlash = (next: { pageId: string; blockId: string } | null) => {
    slashTargetRef.current = next;
    if (mountedRef.current) setSlashTarget(next);
  };
  const setRetry = (next: RetrySnapshot | null) => {
    retryRef.current = next;
    if (mountedRef.current) setRetrySnapshot(next);
  };
  const setStreamingFlag = (streaming: boolean) => {
    isStreamingRef.current = streaming;
    if (mountedRef.current) setIsStreaming(streaming);
  };
  const applyTelemetry = (tel: DocsAiContextTelemetry | null) => {
    sessionTelemetryRef.current = tel;
    if (mountedRef.current) setSessionTelemetry(tel);
  };
  const applyUsage = (usage: AiUsage | undefined | null) => {
    if (!usage) return;
    const merged = mergeUsage(sessionUsageRef.current || undefined, usage);
    if (merged) {
      sessionUsageRef.current = merged;
      if (mountedRef.current) setSessionUsage(merged);
    }
  };
  const revertTelemetry = (history: readonly AiChatMessage[]) => {
    const tel = computeContextTelemetry(history, DOCS_AI_CONTEXT_POLICY, {
      ...(compactionCountRef.current > 0
        ? { compacted: true, compactionCount: compactionCountRef.current }
        : {}),
    });
    applyTelemetry(tel);
  };

  const refreshConfig = async () => {
    try {
      const cfg = await getAiConfig();
      configRef.current = cfg;
      if (mountedRef.current) setConfig(cfg);
    } catch (err) {
      console.warn('[DocsAiPanel] load config failed:', parseGatewayError(err).message);
    }
  };

  const resolveConfig = async (): Promise<DocsAiConfigPublic | null> => {
    const current = configRef.current;
    if (current) return current;
    try {
      const cfg = await getAiConfig();
      configRef.current = cfg;
      if (mountedRef.current) setConfig(cfg);
      return cfg;
    } catch (err) {
      console.warn('[DocsAiPanel] resolve config failed:', parseGatewayError(err).message);
      return null;
    }
  };

  const {
    inlineReview,
    inlineBusy,
    startInlineReview,
    acceptInlineReview,
    discardInlineReview,
    retryInlineReview,
    undoInlineReview,
    cancelInlineReview,
    closeInlineReview,
  } = useDocsAiInlineReview({
    host,
    isMounted: () => mountedRef.current,
    isStreaming: () => isStreamingRef.current,
    getSessionId: () => sessionIdRef.current,
    getSelection: () => selectionCtxRef.current,
    resolveConfig,
    bumpProposalTick: () => setProposalTick((t) => t + 1),
  });

  const {
    proposalBusyId,
    proposalNotices,
    clearAllProposalNotices,
    handleApplyProposal,
    handleRejectProposal,
    handleUndoProposal,
  } = useDocsAiProposalActions({
    host,
    isMounted: () => mountedRef.current,
    bumpProposalTick: () => setProposalTick((t) => t + 1),
  });

  const openSettings = () => {
    window.dispatchEvent(new CustomEvent(OPEN_SETTINGS_EVENT, { detail: { section: 'ai' } }));
  };

  const persistSession = () => {
    const id = sessionIdRef.current;
    if (!id) return;
    const safeMessages: DocsAiUiMessage[] = messagesRef.current.map((m) => ({
      ...m,
      status: m.status === 'streaming' ? 'stopped' : m.status,
    }));
    const history = sanitizeHistoryMessages(llmHistoryRef.current).slice(
      -DOCS_AI_RUNTIME_PERSIST_POLICY.maxLlmHistoryMessages
    );
    const sess: DocsAiSession = {
      id,
      title: sessionTitleRef.current || '新对话',
      ...(sessionPageIdRef.current ? { pageId: sessionPageIdRef.current } : {}),
      createdAt: sessionCreatedAtRef.current,
      updatedAt: Date.now(),
      messages: safeMessages,
      ...(history.length > 0 ? { llmHistory: history } : {}),
      ...(contextSummaryRef.current
        ? {
            contextSummary: contextSummaryRef.current.slice(
              0,
              DOCS_AI_RUNTIME_PERSIST_POLICY.maxContextSummaryChars
            ),
          }
        : {}),
      ...(sessionUsageRef.current ? { usage: { ...sessionUsageRef.current } } : {}),
      ...(sessionTelemetryRef.current ? { contextTelemetry: { ...sessionTelemetryRef.current } } : {}),
      policyVersion: DOCS_AI_POLICY_VERSION,
    };
    try {
      const next = saveAiSession(sess);
      if (mountedRef.current) setSessions(next);
    } catch (err) {
      console.warn('[DocsAiPanel] persist session failed:', err);
    }
  };

  const ensureSession = (titleSeed: string): string => {
    if (sessionIdRef.current) return sessionIdRef.current;
    const id = nextId('aisess');
    sessionIdRef.current = id;
    sessionTitleRef.current = truncate(titleSeed || '新对话', 24) || '新对话';
    sessionCreatedAtRef.current = Date.now();
    sessionPageIdRef.current = host.getActivePageId() || undefined;
    if (mountedRef.current) setSessionId(id);
    return id;
  };

  const resetConversation = () => {
    chatRunIdRef.current += 1;
    cancelRequestedRef.current = false;
    requestIdRef.current = null;
    streamingAssistantIdRef.current = null;
    clearStreamBuffer();
    sessionIdRef.current = null;
    if (mountedRef.current) setSessionId(null);
    sessionTitleRef.current = '新对话';
    sessionCreatedAtRef.current = Date.now();
    sessionPageIdRef.current = undefined;
    messagesRef.current = [];
    if (mountedRef.current) setMessages([]);
    llmHistoryRef.current = [];
    contextSummaryRef.current = null;
    sessionUsageRef.current = null;
    if (mountedRef.current) setSessionUsage(null);
    sessionTelemetryRef.current = null;
    if (mountedRef.current) setSessionTelemetry(null);
    compactionCountRef.current = 0;
    if (mountedRef.current) setCompactionNotice(null);
    setChosenChoiceIds(new Set());
    setPinned(null);
    setSelection(null);
    setSlash(null);
    setRetry(null);
    clearAllProposalNotices();
    setInput('');
    retrySnapshotsByAssistantIdRef.current.clear();
    closeInlineReview();
  };

  const reportPreflightError = (info: DocsAiErrorInfo, opts: { snapshot?: RetrySnapshot } = {}) => {
    ensureSession(opts.snapshot?.displayText || opts.snapshot?.prompt || '新对话');
    const now = Date.now();
    const assistantId = nextId('msg');
    updateMessages((prev) => [
      ...prev,
      {
        id: assistantId,
        role: 'assistant',
        content: '',
        createdAt: now,
        status: 'error',
        error: info,
      },
    ]);
    if (opts.snapshot) {
      retrySnapshotsByAssistantIdRef.current.set(assistantId, opts.snapshot);
      setRetry(opts.snapshot);
    } else {
      setRetry(null);
    }
    persistSession();
  };

  const handleLoadSession = (s: DocsAiSession) => {
    if (isStreamingRef.current) return;
    chatRunIdRef.current += 1;
    cancelRequestedRef.current = false;
    requestIdRef.current = null;
    streamingAssistantIdRef.current = null;
    clearStreamBuffer();
    sessionIdRef.current = s.id;
    if (mountedRef.current) setSessionId(s.id);
    sessionTitleRef.current = s.title || '新对话';
    sessionCreatedAtRef.current = s.createdAt || Date.now();
    sessionPageIdRef.current = s.pageId;
    const safeMessages = (s.messages || []).map((m) => ({
      ...m,
      status: m.status === 'streaming' ? ('stopped' as const) : m.status,
    }));
    messagesRef.current = safeMessages;
    if (mountedRef.current) setMessages(safeMessages);
    let history: AiChatMessage[];
    if (Array.isArray(s.llmHistory) && s.llmHistory.length > 0) {
      history = sanitizeHistoryMessages(s.llmHistory.filter((m) => m && m.role !== 'system'));
    } else {
      const rebuilt: AiChatMessage[] = [];
      for (const m of safeMessages) {
        if (m.role === 'user') {
          rebuilt.push({ role: 'user', content: m.content });
        } else if (m.role === 'assistant' && m.content && m.status !== 'error') {
          rebuilt.push({ role: 'assistant', content: m.content });
        }
      }
      history = sanitizeHistoryMessages(rebuilt);
    }
    llmHistoryRef.current = history;
    contextSummaryRef.current = s.contextSummary || null;
    sessionUsageRef.current = s.usage || null;
    if (mountedRef.current) setSessionUsage(s.usage || null);
    sessionTelemetryRef.current = s.contextTelemetry || null;
    if (mountedRef.current) setSessionTelemetry(s.contextTelemetry || null);
    compactionCountRef.current = s.contextTelemetry?.compactionCount ?? 0;
    if (mountedRef.current) setCompactionNotice(null);
    setChosenChoiceIds(new Set());
    setPinned(null);
    setSelection(null);
    setSlash(null);
    setRetry(null);
    clearAllProposalNotices();
    retrySnapshotsByAssistantIdRef.current.clear();
    shouldAutoScrollRef.current = true;
    closeInlineReview();
    setShowSessions(false);
  };

  const handleNewSession = () => {
    if (isStreamingRef.current) return;
    resetConversation();
    setShowSessions(false);
  };

  const handleDeleteSession = (id: string) => {
    if (isStreamingRef.current) return;
    const next = deleteAiSession(id);
    setSessions(next);
    if (sessionIdRef.current === id) {
      resetConversation();
    }
  };

  const handleStop = () => {
    cancelRequestedRef.current = true;
    const rid = requestIdRef.current;
    if (rid) {
      void cancelAiStream(rid);
    }
    const assistantId = streamingAssistantIdRef.current;
    flushStreamBuffer();
    if (assistantId) {
      updateAssistant(assistantId, (m) => ({
        ...m,
        status: 'stopped',
        streamingToolStatus: undefined,
      }));
    }
    isStreamingRef.current = false;
    if (mountedRef.current) setIsStreaming(false);
  };

  const runSlashGeneration = (instructionRaw: string, cfgInput?: DocsAiConfigPublic | null) =>
    runDocsAiSlashGeneration(
      {
        host,
        isStreaming: () => isStreamingRef.current,
        getSessionId: () => sessionIdRef.current,
        getSlashTarget: () => slashTargetRef.current,
        resolveConfig,
        ensureSession,
        updateMessages,
        updateAssistant,
        reportPreflightError,
        persistSession,
        setRetry,
        setSlash,
        bumpProposalTick: () => setProposalTick((t) => t + 1),
        setStreaming: setStreamingFlag,
        refs: {
          chatRunId: chatRunIdRef,
          requestId: requestIdRef,
          streamingAssistantId: streamingAssistantIdRef,
          cancelRequested: cancelRequestedRef,
          shouldAutoScroll: shouldAutoScrollRef,
        },
      },
      instructionRaw,
      cfgInput
    );

  const sendUserPrompt = async (
    textRaw: string,
    opts: { displayText?: string; hiddenHistoryText?: string; cfg?: DocsAiConfigPublic } = {}
  ) => {
    const text = textRaw.trim();
    if (!text || isStreamingRef.current) return;
    const cfg = opts.cfg || (await resolveConfig());
    if (isStreamingRef.current) return;
    const preflight = describePreflight(cfg);
    if (preflight) {
      reportPreflightError(preflight, {
        snapshot: {
          prompt: text,
          ...(opts.displayText ? { displayText: opts.displayText } : {}),
          ...(opts.hiddenHistoryText ? { hiddenHistoryText: opts.hiddenHistoryText } : {}),
        },
      });
      return;
    }
    if (!cfg) return;

    const selSnapshot = selectionCtxRef.current ? { ...selectionCtxRef.current } : null;
    const pinnedSnapshot = pinnedChoiceRef.current ? { ...pinnedChoiceRef.current } : null;
    const activeIdSnapshot = host.getActivePageId();
    const activePageSnapshot = activeIdSnapshot
      ? host.getPages().find((p) => p.id === activeIdSnapshot)
      : undefined;
    const displayText = opts.displayText || text;

    ensureSession(displayText);
    const userId = nextId('msg');
    const assistantId = nextId('msg');
    const now = Date.now();
    updateMessages((prev) => [
      ...prev,
      { id: userId, role: 'user', content: displayText, createdAt: now },
      {
        id: assistantId,
        role: 'assistant',
        content: '',
        createdAt: now + 1,
        status: 'streaming',
        steps: [],
        choices: [],
      },
    ]);
    const historyBeforeRun = llmHistoryRef.current.slice();
    llmHistoryRef.current = [
      ...llmHistoryRef.current,
      { role: 'user', content: opts.hiddenHistoryText ?? text },
    ];
    if (selSnapshot) {
      setSelection(null);
    }
    const snapshotRetry: RetrySnapshot = {
      prompt: text,
      ...(opts.displayText ? { displayText: opts.displayText } : {}),
      ...(opts.hiddenHistoryText ? { hiddenHistoryText: opts.hiddenHistoryText } : {}),
    };
    retrySnapshotsByAssistantIdRef.current.set(assistantId, snapshotRetry);
    setRetry(snapshotRetry);

    const runId = ++chatRunIdRef.current;
    const isCurrentRun = () => chatRunIdRef.current === runId;
    const isCancelledRun = () => !isCurrentRun() || cancelRequestedRef.current;
    cancelRequestedRef.current = false;
    streamingAssistantIdRef.current = assistantId;
    shouldAutoScrollRef.current = true;
    isStreamingRef.current = true;
    if (mountedRef.current) {
      setIsStreaming(true);
      setCompactionNotice(null);
    }

    const activeBlocks = host.getActiveBlocks() || [];
    const smallDoc = buildSmallDocAutoContext(activeBlocks);
    const systemContent = `${buildDocsAiSystemPrompt(cfg.customInstructions)}\n\n${buildDocsAiRuntimeContext({
      pageId: activeIdSnapshot || undefined,
      pageTitle: activePageSnapshot?.title || (activeIdSnapshot ? '未命名笔记' : undefined),
      docDigest: buildRuntimeDocumentDigest(activeBlocks),
      selection: selSnapshot
        ? {
            blockId: selSnapshot.blockId,
            selectedText: selSnapshot.selectedText,
            occurrence: selSnapshot.occurrence,
          }
        : null,
      pinnedChoice: pinnedSnapshot
        ? {
            kind: pinnedSnapshot.kind,
            pageId: pinnedSnapshot.pageId,
            title: pinnedSnapshot.title,
            blockId: pinnedSnapshot.blockId,
            headingPath: pinnedSnapshot.headingPath,
            preview: pinnedSnapshot.preview,
          }
        : null,
      autoApplyLowRisk: cfg.autoApplyLowRisk,
      smallDocContext: smallDoc?.text ?? null,
      contextSummary: contextSummaryRef.current || null,
      customInstructions: cfg.customInstructions || null,
    })}`;

    const executor = createDocsAiToolExecutor(host, { autoApplyLowRisk: cfg.autoApplyLowRisk });
    const turnIntent = classifyDocsAiTurnIntent({
      text: opts.hiddenHistoryText ?? text,
      hasSelection: Boolean(selSnapshot?.selectedText),
      hasPinned: Boolean(pinnedSnapshot),
    });
    const isProductionTurn = turnIntent === 'production';
    let degradedFeature: string | undefined;
    const baseReqId = nextId('aireq');
    let turnCounter = 0;

    const eventDeps = {
      assistantId,
      isMounted: () => mountedRef.current,
      updateAssistant,
      queueStreamChunk,
      flushStreamBuffer,
      applyTelemetry,
      getCompactionCount: () => compactionCountRef.current,
      setCompactionNotice: (text: string) => {
        if (mountedRef.current) setCompactionNotice(text);
      },
      bumpProposalTick: () => setProposalTick((t) => t + 1),
    };

    try {
      const result = await runDocsAiAgent([...llmHistoryRef.current], {
        tools: DOCS_AI_TOOLS,
        toolChoice: isProductionTurn ? 'auto' : 'none',
        requireToolEvidence: isProductionTurn,
        requireProposalEvidence: isProductionTurn,
        correctiveToolChoice: 'required',
        correctivePrompt: DOCS_AI_TURN_INTENT_POLICY.correctivePrompt,
        maxSteps: DOCS_AI_POLICY.maxSteps,
        maxToolResultChars: DOCS_AI_POLICY.maxToolResultChars,
        contextPolicy: DOCS_AI_CONTEXT_POLICY,
        retryPolicy: DOCS_AI_AGENT_RETRY_POLICY,
        isCancelled: isCancelledRun,
        onEvent: (event) => {
          if (!isCurrentRun() || cancelRequestedRef.current) return;
          if (event.type === 'completion_corrective') {
            updateAssistant(assistantId, (m) => ({
              ...m,
              streamingToolStatus: '上一条回复未调用工具，正在要求模型实际执行任务…',
            }));
            return;
          }
          projectDocsAiAgentEvent(event, eventDeps);
        },
        callModel: async (modelInput, handlers) => {
          turnCounter += 1;
          const turnReqId = `${baseReqId}_t${turnCounter}`;
          if (isCancelledRun()) {
            throw new DocsAiGatewayError({
              code: 'cancelled',
              message: '已停止生成',
              retryable: false,
            });
          }
          requestIdRef.current = turnReqId;
          return streamDocsAiModelTurn({
            requestId: turnReqId,
            cfg,
            systemContent,
            history: modelInput.messages,
            tools: modelInput.tools,
            toolChoice: modelInput.toolChoice,
            sessionId: sessionIdRef.current,
            isCancelled: isCancelledRun,
            handlers: {
              ...handlers,
              onRetry: (info) => {
                if (!isCurrentRun()) return;
                updateAssistant(assistantId, (m) => ({
                  ...m,
                  streamingToolStatus: `模型响应失败，正在重试（${info.attempt}/${info.maxAttempts}）…`,
                }));
              },
              onDegraded: (info) => {
                if (!isCurrentRun()) return;
                degradedFeature = info.feature;
                updateAssistant(assistantId, (m) => ({
                  ...m,
                  degradedFeature: info.feature,
                  streamingToolStatus: `模型能力降级：${info.message || info.feature}`,
                }));
              },
            },
          });
        },
        executeTool: async (call, args, ctx) => {
          if (isCancelledRun()) {
            return {
              content: JSON.stringify({ ok: false, errorCode: 'cancelled', message: '已停止' }),
              errorCode: 'cancelled',
              stopAgent: true,
            };
          }
          return executor(call, args, ctx);
        },
      });

      if (!isCurrentRun()) return;
      flushStreamBuffer();
      const resultDegradedFeature = result.degradedFeature ?? degradedFeature;
      if (result.status === 'cancelled' || cancelRequestedRef.current) {
        llmHistoryRef.current = historyBeforeRun;
        updateAssistant(assistantId, (m) => ({
          ...m,
          status: 'stopped',
          streamingToolStatus: undefined,
          turnIntent,
          degradedFeature: resultDegradedFeature,
          turnSummary: buildTurnSummary({
            intent: turnIntent,
            model: cfg.model,
            toolChoiceUsed: result.toolChoiceUsed,
            toolCallCount: result.stepsLog.length,
            successfulToolCount: result.stepsLog.filter((step) => !step.errorCode).length,
            proposalIds: result.proposalIds || [],
            degradedFeature: resultDegradedFeature,
            status: 'cancelled',
          }),
        }));
        revertTelemetry(historyBeforeRun);
      } else if (result.status === 'error') {
        const info: DocsAiErrorInfo = result.error
          ? { code: result.error.code, message: result.error.message, retryable: result.error.retryable }
          : { code: 'internal_error', message: '未知错误', retryable: false };
        llmHistoryRef.current = historyBeforeRun;
        updateAssistant(assistantId, (m) => ({
          ...m,
          status: 'error',
          error: info,
          streamingToolStatus: undefined,
          turnIntent,
          degradedFeature: resultDegradedFeature,
          turnSummary: buildTurnSummary({
            intent: turnIntent,
            model: cfg.model,
            toolChoiceUsed: result.toolChoiceUsed,
            toolCallCount: result.stepsLog.length,
            successfulToolCount: result.stepsLog.filter((step) => !step.errorCode).length,
            proposalIds: result.proposalIds || [],
            degradedFeature: resultDegradedFeature,
            errorCode: info.code,
            status: 'error',
          }),
        }));
        revertTelemetry(historyBeforeRun);
      } else if (result.status === 'max_steps') {
        llmHistoryRef.current = historyBeforeRun;
        const info: DocsAiErrorInfo = result.error
          ? { code: result.error.code, message: result.error.message, retryable: result.error.retryable }
          : {
              code: 'MAX_STEPS',
              message: `max_steps_${DOCS_AI_POLICY.maxSteps}`,
              retryable: false,
            };
        updateAssistant(assistantId, (m) => ({
          ...m,
          status: 'error',
          error: info,
          streamingToolStatus: undefined,
          turnIntent,
          degradedFeature: resultDegradedFeature,
          turnSummary: buildTurnSummary({
            intent: turnIntent,
            model: cfg.model,
            toolChoiceUsed: result.toolChoiceUsed,
            toolCallCount: result.stepsLog.length,
            successfulToolCount: result.stepsLog.filter((step) => !step.errorCode).length,
            proposalIds: result.proposalIds || [],
            degradedFeature: resultDegradedFeature,
            errorCode: info.code,
            status: 'max_steps',
          }),
        }));
        revertTelemetry(historyBeforeRun);
      } else {
        const parsedHistory = extractHistoryAndSummary(result.messages);
        llmHistoryRef.current = parsedHistory.history;
        if (parsedHistory.summary) {
          contextSummaryRef.current = mergeContextSummaries(
            contextSummaryRef.current,
            parsedHistory.summary,
            DOCS_AI_RUNTIME_PERSIST_POLICY.maxContextSummaryChars
          );
        }
        if (result.compacted) {
          const runCompactions = Math.max(1, Math.floor(result.telemetry?.compactionCount ?? 1));
          compactionCountRef.current += runCompactions;
        }
        if (result.usage) applyUsage(result.usage);
        const finalTelemetry = computeContextTelemetry(parsedHistory.history, DOCS_AI_CONTEXT_POLICY, {
          ...(result.telemetry?.prunedCount ? { prunedCount: result.telemetry.prunedCount } : {}),
          ...(compactionCountRef.current > 0
            ? { compacted: true, compactionCount: compactionCountRef.current }
            : {}),
        });
        applyTelemetry(finalTelemetry);

        const proposalIds = result.proposalIds || [];
        const finalText = result.finalText || '';
        const citations = await validateDocsAiCitations(host, finalText);
        if (!isCurrentRun()) return;
        if (cancelRequestedRef.current) {
          persistSession();
          return;
        }
        updateAssistant(assistantId, (m) => {
          const next: DocsAiUiMessage = {
            ...m,
            content:
              finalText ||
              m.content ||
              (proposalIds.length > 0 || m.proposalId ? '已生成变更提案，请在下方确认。' : ''),
            status: 'done',
            streamingToolStatus: undefined,
            ...(citations ? { citations } : {}),
            ...(result.usage ? { usage: result.usage } : {}),
            finishReason: result.finishReason ?? null,
            contextTelemetry: finalTelemetry,
            source: 'chat',
            turnIntent,
            degradedFeature: resultDegradedFeature,
            turnSummary: buildTurnSummary({
              intent: turnIntent,
              model: cfg.model,
              toolChoiceUsed: result.toolChoiceUsed,
              toolCallCount: result.stepsLog.length,
              successfulToolCount: result.stepsLog.filter((step) => !step.errorCode).length,
              proposalIds,
              degradedFeature: resultDegradedFeature,
              status: result.status,
            }),
          };
          if (!next.proposalId && proposalIds.length > 0) {
            next.proposalId = proposalIds[proposalIds.length - 1];
          }
          return next;
        });
        if (proposalIds.length > 0) {
          setProposalTick((t) => t + 1);
        }
      }
      persistSession();
    } catch (err) {
      if (!isCurrentRun()) return;
      flushStreamBuffer();
      const info = errorToInfo(err);
      llmHistoryRef.current = historyBeforeRun;
      if (isCancelledRun() || info.code === 'cancelled') {
        updateAssistant(assistantId, (m) => ({
          ...m,
          status: 'stopped',
          streamingToolStatus: undefined,
          turnIntent,
          degradedFeature,
          turnSummary: buildTurnSummary({
            intent: turnIntent,
            model: cfg.model,
            toolChoiceUsed: isProductionTurn ? 'auto' : 'none',
            toolCallCount: m.steps?.length ?? 0,
            successfulToolCount: (m.steps ?? []).filter((s) => s.status !== 'error').length,
            proposalIds: m.proposalId ? [m.proposalId] : [],
            degradedFeature,
            status: 'cancelled',
          }),
        }));
      } else {
        updateAssistant(assistantId, (m) => ({
          ...m,
          status: 'error',
          error: info,
          streamingToolStatus: undefined,
          turnIntent,
          degradedFeature,
          turnSummary: buildTurnSummary({
            intent: turnIntent,
            model: cfg.model,
            toolChoiceUsed: isProductionTurn ? 'auto' : 'none',
            toolCallCount: m.steps?.length ?? 0,
            successfulToolCount: (m.steps ?? []).filter((s) => s.status !== 'error').length,
            proposalIds: m.proposalId ? [m.proposalId] : [],
            degradedFeature,
            errorCode: info.code,
            status: 'error',
          }),
        }));
      }
      revertTelemetry(historyBeforeRun);
      persistSession();
    } finally {
      if (chatRunIdRef.current === runId) {
        flushStreamBuffer();
        cancelRequestedRef.current = false;
        requestIdRef.current = null;
        streamingAssistantIdRef.current = null;
        isStreamingRef.current = false;
        if (mountedRef.current) setIsStreaming(false);
      }
    }
  };

  const handleRetry = async () => {
    const snap = retryRef.current;
    if (!snap || isStreamingRef.current) return;
    const cfg = await resolveConfig();
    if (isStreamingRef.current) return;
    if (snap.kind === 'slash') {
      await runSlashGeneration(snap.prompt, cfg);
      return;
    }
    await sendUserPrompt(snap.prompt, {
      ...(snap.displayText ? { displayText: snap.displayText } : {}),
      ...(snap.hiddenHistoryText ? { hiddenHistoryText: snap.hiddenHistoryText } : {}),
      ...(cfg ? { cfg } : {}),
    });
  };

  const handleRetryMessage = async (messageId: string) => {
    if (isStreamingRef.current) return;
    let snap = retrySnapshotsByAssistantIdRef.current.get(messageId);
    if (!snap) {
      const list = messagesRef.current;
      const idx = list.findIndex((m) => m.id === messageId);
      if (idx > 0) {
        for (let i = idx - 1; i >= 0; i -= 1) {
          if (list[i].role === 'user') {
            snap = { prompt: list[i].content, displayText: list[i].content };
            break;
          }
        }
      }
    }
    if (!snap) return;
    const cfg = await resolveConfig();
    await sendUserPrompt(snap.prompt, {
      ...(snap.displayText ? { displayText: snap.displayText } : {}),
      ...(snap.hiddenHistoryText ? { hiddenHistoryText: snap.hiddenHistoryText } : {}),
      ...(cfg ? { cfg } : {}),
    });
  };

  const handleCopyMessage = async (messageId: string) => {
    const msg = messagesRef.current.find((m) => m.id === messageId);
    const text = msg?.content || '';
    if (!text) return;
    await copyTextToClipboard(text);
    if (!mountedRef.current) return;
    setCopiedMessageId(messageId);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      if (mountedRef.current) setCopiedMessageId(null);
    }, 1600);
  };

  const handleQuickAction = async (actionId: string) => {
    if (isStreamingRef.current) return;
    const action = DOCS_AI_QUICK_ACTIONS.find((a) => a.id === actionId);
    if (!action) return;
    const selText =
      action.scope === 'selection' || action.scope === 'any'
        ? selectionCtxRef.current?.selectedText
        : undefined;
    const prompt = buildQuickActionPrompt(action.id, selText);
    if (!prompt) return;
    const cfg = await resolveConfig();
    const label = `${action.label}${selText && action.group === 'selection' ? '（选区）' : ''}`;
    await sendUserPrompt(prompt, { displayText: label, ...(cfg ? { cfg } : {}) });
  };

  const handleCompact = async () => {
    if (isStreamingRef.current) return;
    const before = llmHistoryRef.current;
    const res = compactMessages(before, DOCS_AI_CONTEXT_POLICY, { force: true });
    if (!res.compacted) {
      if (mountedRef.current) setCompactionNotice('当前历史较短，无需压实上下文。');
      return;
    }
    const clean = sanitizeHistoryMessages(res.messages.filter((m) => m.role !== 'system'));
    llmHistoryRef.current = clean;
    const summary = (res.summary || '').trim();
    if (summary) {
      contextSummaryRef.current = mergeContextSummaries(
        contextSummaryRef.current,
        summary,
        DOCS_AI_RUNTIME_PERSIST_POLICY.maxContextSummaryChars
      );
    }
    compactionCountRef.current += 1;
    const tel = computeContextTelemetry(clean, DOCS_AI_CONTEXT_POLICY, {
      compacted: true,
      compactionCount: compactionCountRef.current,
    });
    applyTelemetry(tel);
    if (mountedRef.current) {
      setCompactionNotice(
        `历史上下文已压实：压缩 ${res.droppedCount} 条消息为摘要（${summary.length} 字），未调用模型。`
      );
    }
    persistSession();
  };

  const handleSend = async () => {
    if (isStreamingRef.current) return;
    const raw = input.trim();
    if (!raw) return;
    const lower = raw.toLowerCase();
    if (lower === '/compact' || lower.startsWith('/compact ')) {
      setInput('');
      await handleCompact();
      return;
    }
    const cfg = await resolveConfig();
    if (isStreamingRef.current) return;
    const preflight = describePreflight(cfg);
    if (preflight) {
      const isSlash = Boolean(slashTargetRef.current);
      reportPreflightError(preflight, {
        snapshot: { prompt: raw, ...(isSlash ? { kind: 'slash' as const } : {}) },
      });
      return;
    }
    setInput('');
    if (slashTargetRef.current) {
      await runSlashGeneration(raw, cfg);
    } else {
      await sendUserPrompt(raw, { ...(cfg ? { cfg } : {}) });
    }
  };

  const handleChoose = (choice: DocsAiChoice) => {
    if (isStreamingRef.current || chosenChoiceIds.has(choice.id)) return;
    if (choice.kind === 'document' && choice.document) {
      const doc = choice.document;
      setChosenChoiceIds((prev) => new Set(prev).add(choice.id));
      const pin: PinnedChoice = {
        kind: 'document',
        pageId: doc.pageId,
        title: doc.title,
      };
      setPinned(pin);
      host.navigateToPage(doc.pageId);
      void sendUserPrompt(`继续处理已选文档《${doc.title || '未命名笔记'}》`, {
        displayText: `选择文档：${doc.title || '未命名笔记'}`,
        hiddenHistoryText: `用户已选择目标文档：pageId=${doc.pageId}，标题=${doc.title || '未命名笔记'}。请基于该文档继续处理用户的请求。`,
      });
    } else if (choice.kind === 'content' && choice.content) {
      const content = choice.content;
      setChosenChoiceIds((prev) => new Set(prev).add(choice.id));
      const pin: PinnedChoice = {
        kind: 'content',
        pageId: content.pageId,
        title: content.pageTitle,
        blockId: content.blockId,
        headingPath: content.headingPath,
        preview: content.preview,
      };
      setPinned(pin);
      host.navigateToBlock(content.pageId, content.blockId);
      const pathText = content.headingPath?.length
        ? `，headingPath=${JSON.stringify(content.headingPath)}`
        : '';
      void sendUserPrompt('继续处理已选内容', {
        displayText: `选择内容：${truncate(content.preview || content.blockId, 30)}`,
        hiddenHistoryText: `用户已选择目标内容：pageId=${content.pageId}，blockId=${content.blockId}${pathText}。请基于该内容继续处理用户的请求。`,
      });
    }
  };

  // Load config on mount, hydrate stores and sync after settings changes / window focus.
  useEffect(() => {
    mountedRef.current = true;
    void refreshConfig();
    const onConfig = () => {
      void refreshConfig();
    };
    const onFocus = () => {
      void refreshConfig();
    };
    window.addEventListener(DOCS_AI_CONFIG_EVENT, onConfig);
    window.addEventListener('focus', onFocus);
    const unsubscribeProposals = subscribeProposalStore(() => {
      setProposalTick((t) => t + 1);
    });
    const unsubscribeStore = subscribeDocsAiStore(() => {
      setSessions(loadAiSessions());
    });
    return () => {
      mountedRef.current = false;
      window.removeEventListener(DOCS_AI_CONFIG_EVENT, onConfig);
      window.removeEventListener('focus', onFocus);
      unsubscribeProposals();
      unsubscribeStore();
      const buf = streamBufRef.current;
      if (buf.rafId !== null) {
        cancelAnimationFrame(buf.rafId);
        buf.rafId = null;
      }
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setSessions(loadAiSessions());
    void refreshConfig();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Process host triggers (selection toolbar, slash menu, /ai command, prompt).
  useEffect(() => {
    const trig = initialTrigger;
    if (!trig || lastTriggerKeyRef.current === trig.key) return;
    lastTriggerKeyRef.current = trig.key;

    if (trig.mode === 'selection' || trig.mode === 'panel') {
      const liveSel = host.getSelection();
      const selectedText = (trig.selectedText || liveSel?.selectedText || '').trim();
      const pageId = host.getActivePageId() || undefined;
      const page = pageId ? host.getPages().find((p) => p.id === pageId) : undefined;
      if (selectedText) {
        setSelection({
          ...(pageId ? { pageId } : {}),
          ...(page?.title ? { pageTitle: page.title } : {}),
          blockId: trig.blockId || liveSel?.blockId,
          selectedText,
          occurrence: trig.occurrence ?? liveSel?.occurrence ?? 1,
        });
      }
      if (trig.mode === 'selection' && trig.actionId) {
        const action = DOCS_AI_QUICK_ACTIONS.find((a) => a.id === trig.actionId);
        const prompt = buildQuickActionPrompt(trig.actionId, selectedText);
        if (prompt) {
          void (async () => {
            const cfg = await resolveConfig();
            await sendUserPrompt(prompt, {
              displayText: `${action?.label || '选区处理'}${selectedText ? '（选区）' : ''}`,
              ...(cfg ? { cfg } : {}),
            });
          })();
        }
      } else if (trig.mode === 'selection' && trig.initialPrompt?.trim()) {
        const prompt = trig.initialPrompt.trim();
        void (async () => {
          const cfg = await resolveConfig();
          await sendUserPrompt(prompt, {
            displayText: prompt,
            ...(cfg ? { cfg } : {}),
          });
        })();
      }
    } else if (trig.mode === 'slash') {
      const pageId = host.getActivePageId();
      const blocks = host.getActiveBlocks() || [];
      const targetBlockId = trig.blockId || blocks[blocks.length - 1]?.id || '';
      if (pageId) {
        setSlash({ pageId, blockId: targetBlockId });
      }
      const initial = (trig.initialPrompt || '').trim();
      if (initial) {
        void (async () => {
          const cfg = await resolveConfig();
          await runSlashGeneration(initial, cfg);
        })();
      } else {
        setTimeout(() => inputRef.current?.focus(), 30);
      }
    } else if (trig.mode === 'prompt') {
      const prompt = (trig.initialPrompt || '').trim();
      if (prompt) {
        if (trig.autoSend) {
          void (async () => {
            const cfg = await resolveConfig();
            await sendUserPrompt(prompt, {
              displayText: prompt,
              ...(cfg ? { cfg } : {}),
            });
          })();
        } else {
          setInput(prompt);
          setTimeout(() => inputRef.current?.focus(), 30);
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTrigger]);

  const onListScroll = (e: UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    shouldAutoScrollRef.current = el.scrollHeight - el.scrollTop - el.clientHeight <= 80;
  };

  return {
    config,
    messages,
    input,
    setInput,
    isStreaming,
    sessions,
    sessionId,
    sessionUsage,
    compactionNotice,
    showSessions,
    setShowSessions,
    refreshSessions: () => setSessions(loadAiSessions()),
    selectionCtx,
    pinnedChoice,
    slashTarget,
    chosenChoiceIds,
    proposalBusyId,
    proposalNotices,
    copiedMessageId,
    retryAvailable,
    telemetry,
    activePageTitle,
    hasActivePage,
    visibleQuickActions,
    needsKey,
    needsBaseUrl,
    needsModel,
    canSend,
    messageListRef,
    shouldAutoScrollRef,
    inputRef,
    handleLoadSession,
    handleNewSession,
    handleDeleteSession,
    handleStop,
    handleSend,
    handleQuickAction,
    handleChoose,
    handleApplyProposal,
    handleRejectProposal,
    handleUndoProposal,
    handleRetry,
    handleRetryMessage,
    handleCopyMessage,
    handleCompact,
    clearSelection: () => setSelection(null),
    clearPinnedChoice: () => setPinned(null),
    clearSlashTarget: () => setSlash(null),
    openSettings,
    inlineReview,
    inlineBusy,
    startInlineReview,
    acceptInlineReview,
    discardInlineReview,
    retryInlineReview,
    undoInlineReview,
    cancelInlineReview,
    closeInlineReview,
    onListScroll,
  };
}
