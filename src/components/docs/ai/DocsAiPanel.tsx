import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  FileText,
  History,
  ListTree,
  Loader2,
  Plus,
  RotateCcw,
  Send,
  Settings,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type {
  AiChatMessage,
  AiChatRequest,
  AiStreamEvent,
  AiToolCall,
  AiToolSchema,
  DocsAiChoice,
  DocsAiConfigPublic,
  DocsAiGatewayError as DocsAiErrorInfo,
  DocsAiHost,
  DocsAiProposal,
  DocsAiSelectionContext,
  DocsAiSession,
  DocsAiToolStep,
  DocsAiTrigger,
  DocsAiUiMessage,
} from '../../../types/docsAi.ts';
import {
  AI_DIFF_KIND_LABELS,
  AI_ERROR_LABELS,
  AI_PROPOSAL_STATUS_LABELS,
  AI_RISK_LABELS,
  AI_TOOL_LABELS,
  DOCS_AI_CONFIG_EVENT,
  DOCS_AI_POLICY,
  DOCS_AI_QUICK_ACTIONS,
  DOCS_AI_SLASH_SYSTEM_PROMPT,
  DOCS_AI_SYSTEM_PROMPT,
  DOCS_AI_TOOLS,
  buildDocsAiRuntimeContext,
  buildQuickActionPrompt,
  buildSlashPrompt,
} from './docsAiCatalog.ts';
import { OPEN_SETTINGS_EVENT } from '../../settings/settingsCatalog.ts';
import {
  DocsAiGatewayError,
  cancelAiStream,
  getAiConfig,
  parseGatewayError,
  streamAiChat,
} from '../../../services/docsAiGateway.ts';
import {
  deleteAiSession,
  loadAiSessions,
  saveAiSession,
} from '../../../services/docsAiStore.ts';
import {
  applyProposal,
  buildRuntimeDocumentDigest,
  buildSlashProposal,
  createDocsAiToolExecutor,
  getProposal,
  rejectProposal,
  summarizeToolCall,
  undoAppliedProposal,
} from '../../../services/docsAiTools.ts';
import { runDocsAiAgent } from '../../../utils/docsAiAgentEngine.ts';

export interface DocsAiPanelProps {
  isOpen: boolean;
  onClose: () => void;
  host: DocsAiHost;
  initialTrigger?: DocsAiTrigger | null;
}

interface PinnedChoice {
  kind: 'document' | 'content';
  pageId: string;
  title?: string;
  blockId?: string;
  headingPath?: string[];
  preview?: string;
}

interface RetrySnapshot {
  prompt: string;
  displayText?: string;
  hiddenHistoryText?: string;
}

let panelIdCounter = 0;

function nextId(prefix: string): string {
  panelIdCounter += 1;
  return `${prefix}_${Date.now()}_${panelIdCounter}_${Math.random().toString(36).slice(2, 6)}`;
}

function truncate(text: string, max: number): string {
  const flat = (text || '').replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

function formatSessionTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch (err) {
    console.warn('[DocsAiPanel] formatSessionTime failed:', err);
    return '';
  }
}

function stripOuterFence(markdown: string): string {
  const trimmed = markdown.trim();
  if (!trimmed.startsWith('```')) return markdown;
  const lines = trimmed.split(/\r?\n/);
  if (lines.length >= 2 && lines[lines.length - 1].trim() === '```') {
    return lines.slice(1, -1).join('\n');
  }
  return markdown;
}

function errorToInfo(err: unknown): DocsAiErrorInfo {
  const parsed = parseGatewayError(err);
  return { code: parsed.code, message: parsed.message, retryable: parsed.retryable };
}

function errorLabel(code?: string): string {
  if (!code) return '发生错误';
  return AI_ERROR_LABELS[code] || code;
}

interface ProposalCardProps {
  proposal: DocsAiProposal;
  busy: boolean;
  notice?: string;
  onApply: () => void;
  onReject: () => void;
  onUndo: () => void;
}

const ProposalCard: React.FC<ProposalCardProps> = ({
  proposal,
  busy,
  notice,
  onApply,
  onReject,
  onUndo,
}) => {
  const riskClass =
    proposal.risk === 'low'
      ? 'bg-intent-success-bg text-intent-success-fg border-intent-success-border'
      : proposal.risk === 'high'
        ? 'bg-intent-danger-bg text-intent-danger-fg border-intent-danger-border'
        : 'bg-intent-warning-bg text-intent-warning-fg border-intent-warning-border';
  const statusClass =
    proposal.status === 'pending'
      ? 'bg-brand-subtle text-intent-info-fg border-brand-border'
      : proposal.status === 'applied'
        ? 'bg-intent-success-bg text-intent-success-fg border-intent-success-border'
        : proposal.status === 'stale'
          ? 'bg-intent-warning-bg text-intent-warning-fg border-intent-warning-border'
          : 'bg-canvas-elevated text-fg-muted border-border-default';
  const heading =
    proposal.kind === 'create'
      ? `新建《${proposal.title || '未命名笔记'}》`
      : `编辑《${proposal.pageTitle || proposal.pageId || '文档'}》`;

  return (
    <div
      data-testid="ai-proposal-card"
      data-proposal-id={proposal.id}
      data-proposal-status={proposal.status}
      data-proposal-kind={proposal.kind}
      className="mt-2 rounded-surface border border-border-default bg-canvas-inset/80 p-2.5 text-ui-xs space-y-2"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="font-medium text-fg-primary min-w-0 break-words">{heading}</div>
        <div className="flex items-center gap-1 shrink-0">
          <span
            data-testid="ai-proposal-risk"
            className={`px-1.5 py-0.5 rounded-micro border text-ui-2xs ${riskClass}`}
          >
            {AI_RISK_LABELS[proposal.risk] || proposal.risk}
          </span>
          <span
            data-testid="ai-proposal-status"
            className={`px-1.5 py-0.5 rounded-micro border text-ui-2xs ${statusClass}`}
          >
            {AI_PROPOSAL_STATUS_LABELS[proposal.status] || proposal.status}
          </span>
        </div>
      </div>

      <div className="text-fg-secondary break-words">{proposal.summary}</div>

      {proposal.operationsSummary.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {proposal.operationsSummary.slice(0, 8).map((op, idx) => (
            <span
              key={`${op}_${idx}`}
              className="px-1.5 py-0.5 rounded-micro bg-canvas-elevated border border-border-subtle text-ui-2xs font-mono text-fg-muted break-all"
            >
              {op}
            </span>
          ))}
        </div>
      )}

      {proposal.autoApplied && (
        <div className="text-ui-2xs text-intent-success-fg">已按低风险策略自动应用</div>
      )}

      <details
        className="rounded-panel border border-border-subtle bg-canvas-default/60 px-2 py-1.5"
        data-testid="ai-proposal-diff"
      >
        <summary className="cursor-pointer select-none text-ui-2xs text-fg-secondary flex items-center gap-1">
          <ChevronRight size={11} />
          变更预览（{proposal.diff.length} 项）
        </summary>
        <div className="mt-1.5 space-y-1.5 max-h-48 overflow-y-auto">
          {proposal.diff.length === 0 ? (
            <div className="text-ui-2xs text-fg-muted">无内容差异</div>
          ) : (
            proposal.diff.slice(0, 20).map((entry, idx) => (
              <div key={`${entry.blockId}_${idx}`} className="space-y-0.5 text-ui-2xs">
                <div className="flex items-center gap-1 text-fg-muted">
                  <span className="font-mono">{AI_DIFF_KIND_LABELS[entry.kind] || entry.kind}</span>
                  <span>{entry.blockType}</span>
                </div>
                {entry.before && (
                  <div className="text-intent-danger-fg line-through break-words">
                    {truncate(entry.before, 220)}
                  </div>
                )}
                {entry.after && (
                  <div className="text-intent-success-fg break-words">
                    {truncate(entry.after, 220)}
                  </div>
                )}
              </div>
            ))
          )}
          {proposal.diff.length > 20 && (
            <div className="text-ui-2xs text-fg-muted">…另有 {proposal.diff.length - 20} 项</div>
          )}
        </div>
      </details>

      {notice && (
        <div className="text-ui-2xs text-intent-danger-fg break-words" data-testid="ai-proposal-notice">
          {notice}
        </div>
      )}

      <div className="flex items-center gap-1.5 pt-0.5">
        {proposal.status === 'pending' && (
          <>
            <button
              type="button"
              data-testid="ai-proposal-apply"
              disabled={busy}
              onClick={onApply}
              className="px-2.5 py-1 rounded-control vk-btn-primary text-ui-xs font-medium disabled:opacity-50 cursor-pointer"
            >
              {proposal.kind === 'create' ? '确认新建' : '应用修改'}
            </button>
            <button
              type="button"
              data-testid="ai-proposal-reject"
              disabled={busy}
              onClick={onReject}
              className="px-2.5 py-1 rounded-control vk-btn text-ui-xs disabled:opacity-50 cursor-pointer"
            >
              取消
            </button>
          </>
        )}
        {proposal.status === 'applied' && proposal.kind === 'edit' && (
          <button
            type="button"
            data-testid="ai-proposal-undo"
            disabled={busy}
            onClick={onUndo}
            className="px-2.5 py-1 rounded-control vk-btn text-ui-xs flex items-center gap-1 disabled:opacity-50 cursor-pointer"
          >
            <Undo2 size={11} />
            撤回修改
          </button>
        )}
      </div>
    </div>
  );
};

export const DocsAiPanel: React.FC<DocsAiPanelProps> = ({
  isOpen,
  onClose,
  host,
  initialTrigger,
}) => {
  const [config, setConfig] = useState<DocsAiConfigPublic | null>(null);
  const configRef = useRef<DocsAiConfigPublic | null>(null);
  configRef.current = config;

  const [messages, setMessages] = useState<DocsAiUiMessage[]>([]);
  const messagesRef = useRef<DocsAiUiMessage[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const isStreamingRef = useRef(false);
  isStreamingRef.current = isStreaming;

  const [sessions, setSessions] = useState<DocsAiSession[]>(() => loadAiSessions());
  const [sessionId, setSessionId] = useState<string | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const sessionTitleRef = useRef('新对话');
  const sessionCreatedAtRef = useRef(Date.now());
  const sessionPageIdRef = useRef<string | undefined>(undefined);
  const llmHistoryRef = useRef<AiChatMessage[]>([]);

  const [showSessions, setShowSessions] = useState(false);
  const [selectionCtx, setSelectionCtx] = useState<DocsAiSelectionContext | null>(null);
  const selectionCtxRef = useRef<DocsAiSelectionContext | null>(null);
  const [pinnedChoice, setPinnedChoice] = useState<PinnedChoice | null>(null);
  const pinnedChoiceRef = useRef<PinnedChoice | null>(null);
  const [slashTarget, setSlashTarget] = useState<{ pageId: string; blockId: string } | null>(null);
  const slashTargetRef = useRef<{ pageId: string; blockId: string } | null>(null);
  const [chosenChoiceIds, setChosenChoiceIds] = useState<Set<string>>(new Set());
  const [proposalBusyId, setProposalBusyId] = useState<string | null>(null);
  const [proposalNotices, setProposalNotices] = useState<Record<string, string>>({});
  const [, setProposalTick] = useState(0);
  const [retrySnapshot, setRetrySnapshot] = useState<RetrySnapshot | null>(null);
  const retryRef = useRef<RetrySnapshot | null>(null);

  const requestIdRef = useRef<string | null>(null);
  const streamingAssistantIdRef = useRef<string | null>(null);
  const cancelRequestedRef = useRef(false);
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
  const needsKey = config !== null && !config.hasApiKey;

  const updateMessages = useCallback(
    (updater: (prev: DocsAiUiMessage[]) => DocsAiUiMessage[]) => {
      const next = updater(messagesRef.current);
      messagesRef.current = next;
      if (mountedRef.current) setMessages(next);
    },
    []
  );

  const updateAssistant = useCallback(
    (id: string, updater: (msg: DocsAiUiMessage) => DocsAiUiMessage) => {
      updateMessages((prev) => prev.map((m) => (m.id === id ? updater(m) : m)));
    },
    [updateMessages]
  );

  const flushStreamBuffer = useCallback(() => {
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
  }, [updateAssistant]);

  const queueStreamChunk = useCallback(
    (targetId: string, kind: 'content' | 'reasoning', text: string) => {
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
    },
    [flushStreamBuffer]
  );

  const setSelection = useCallback((next: DocsAiSelectionContext | null) => {
    selectionCtxRef.current = next;
    if (mountedRef.current) setSelectionCtx(next);
  }, []);

  const setPinned = useCallback((next: PinnedChoice | null) => {
    pinnedChoiceRef.current = next;
    if (mountedRef.current) setPinnedChoice(next);
  }, []);

  const setSlash = useCallback((next: { pageId: string; blockId: string } | null) => {
    slashTargetRef.current = next;
    if (mountedRef.current) setSlashTarget(next);
  }, []);

  const setRetry = useCallback((next: RetrySnapshot | null) => {
    retryRef.current = next;
    if (mountedRef.current) setRetrySnapshot(next);
  }, []);

  const refreshConfig = useCallback(async () => {
    try {
      const cfg = await getAiConfig();
      configRef.current = cfg;
      if (mountedRef.current) setConfig(cfg);
    } catch (err) {
      console.warn('[DocsAiPanel] load config failed:', parseGatewayError(err).message);
    }
  }, []);

  const resolveConfig = useCallback(async (): Promise<DocsAiConfigPublic | null> => {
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
  }, []);

  const persistSession = useCallback(() => {
    const id = sessionIdRef.current;
    if (!id) return;
    const safeMessages: DocsAiUiMessage[] = messagesRef.current.map((m) => ({
      ...m,
      status: m.status === 'streaming' ? 'stopped' : m.status,
    }));
    const sess: DocsAiSession = {
      id,
      title: sessionTitleRef.current || '新对话',
      ...(sessionPageIdRef.current ? { pageId: sessionPageIdRef.current } : {}),
      createdAt: sessionCreatedAtRef.current,
      updatedAt: Date.now(),
      messages: safeMessages,
    };
    try {
      const next = saveAiSession(sess);
      if (mountedRef.current) setSessions(next);
    } catch (err) {
      console.warn('[DocsAiPanel] persist session failed:', err);
    }
  }, []);

  const ensureSession = useCallback(
    (titleSeed: string): string => {
      if (sessionIdRef.current) return sessionIdRef.current;
      const id = nextId('aisess');
      sessionIdRef.current = id;
      sessionTitleRef.current = truncate(titleSeed || '新对话', 24) || '新对话';
      sessionCreatedAtRef.current = Date.now();
      sessionPageIdRef.current = host.getActivePageId() || undefined;
      if (mountedRef.current) setSessionId(id);
      return id;
    },
    [host]
  );

  const resetConversation = useCallback(() => {
    sessionIdRef.current = null;
    if (mountedRef.current) setSessionId(null);
    sessionTitleRef.current = '新对话';
    sessionCreatedAtRef.current = Date.now();
    sessionPageIdRef.current = undefined;
    messagesRef.current = [];
    if (mountedRef.current) setMessages([]);
    llmHistoryRef.current = [];
    setChosenChoiceIds(new Set());
    setPinned(null);
    setSelection(null);
    setSlash(null);
    setRetry(null);
    setProposalNotices({});
    setProposalBusyId(null);
    setInput('');
  }, [setPinned, setRetry, setSelection, setSlash]);

  const handleLoadSession = useCallback(
    (s: DocsAiSession) => {
      if (isStreamingRef.current) return;
      sessionIdRef.current = s.id;
      setSessionId(s.id);
      sessionTitleRef.current = s.title || '新对话';
      sessionCreatedAtRef.current = s.createdAt || Date.now();
      sessionPageIdRef.current = s.pageId;
      const safeMessages = (s.messages || []).map((m) => ({
        ...m,
        status: m.status === 'streaming' ? ('stopped' as const) : m.status,
      }));
      messagesRef.current = safeMessages;
      setMessages(safeMessages);
      const history: AiChatMessage[] = [];
      for (const m of safeMessages) {
        if (m.role === 'user') {
          history.push({ role: 'user', content: m.content });
        } else if (m.role === 'assistant' && m.content && m.status !== 'error') {
          history.push({ role: 'assistant', content: m.content });
        }
      }
      llmHistoryRef.current = history;
      setChosenChoiceIds(new Set());
      setPinned(null);
      setSelection(null);
      setSlash(null);
      setRetry(null);
      setProposalNotices({});
      setShowSessions(false);
    },
    [setPinned, setRetry, setSelection, setSlash]
  );

  const handleNewSession = useCallback(() => {
    if (isStreamingRef.current) return;
    resetConversation();
    setShowSessions(false);
  }, [resetConversation]);

  const handleDeleteSession = useCallback(
    (id: string) => {
      if (isStreamingRef.current) return;
      const next = deleteAiSession(id);
      setSessions(next);
      if (sessionIdRef.current === id) {
        resetConversation();
      }
    },
    [resetConversation]
  );

  const handleStop = useCallback(() => {
    cancelRequestedRef.current = true;
    const rid = requestIdRef.current;
    if (rid) {
      void cancelAiStream(rid);
    }
    const assistantId = streamingAssistantIdRef.current;
    flushStreamBuffer();
    if (assistantId) {
      updateMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId ? { ...m, status: 'stopped' as const, streamingToolStatus: undefined } : m
        )
      );
    }
    isStreamingRef.current = false;
    if (mountedRef.current) setIsStreaming(false);
  }, [flushStreamBuffer, updateMessages]);

  const openSettings = useCallback(() => {
    window.dispatchEvent(new CustomEvent(OPEN_SETTINGS_EVENT, { detail: { section: 'ai' } }));
  }, []);

  const streamModelTurn = useCallback(
    async (
      requestId: string,
      cfg: DocsAiConfigPublic,
      systemContent: string,
      history: AiChatMessage[],
      tools: readonly AiToolSchema[],
      handlers: {
        onDelta: (text: string) => void;
        onReasoning: (text: string) => void;
        onToolProgress?: (info: { index: number; name: string; argBytes: number }) => void;
        isCancelled: () => boolean;
      }
    ): Promise<{
      content: string;
      reasoning?: string;
      toolCalls: AiToolCall[];
      finishReason?: string | null;
    }> => {
      requestIdRef.current = requestId;
      const acc = {
        content: '',
        reasoning: '',
        doneContent: null as string | null,
        doneReasoning: undefined as string | undefined,
        toolCalls: [] as AiToolCall[],
        finishReason: null as string | null,
        error: null as DocsAiErrorInfo | null,
      };
      const request: AiChatRequest = {
        ...(cfg.model ? { model: cfg.model } : {}),
        messages: [
          { role: 'system', content: systemContent },
          ...history.map((m) => ({
            ...m,
            ...(m.toolCalls ? { toolCalls: m.toolCalls.map((tc) => ({ ...tc })) } : {}),
          })),
        ],
        ...(tools.length > 0 ? { tools: [...tools] } : {}),
        temperature: cfg.temperature,
        maxTokens: cfg.maxTokens,
        ...(sessionIdRef.current ? { sessionId: sessionIdRef.current } : {}),
      };

      await streamAiChat({
        requestId,
        request,
        onEvent: (event: AiStreamEvent) => {
          if (event.type === 'delta') {
            acc.content += event.content;
            if (!handlers.isCancelled()) handlers.onDelta(event.content);
          } else if (event.type === 'reasoning') {
            acc.reasoning += event.content;
            if (!handlers.isCancelled()) handlers.onReasoning(event.content);
          } else if (event.type === 'tool_progress') {
            if (!handlers.isCancelled()) {
              handlers.onToolProgress?.({
                index: event.index,
                name: event.name,
                argBytes: event.argBytes,
              });
            }
          } else if (event.type === 'done') {
            acc.doneContent = event.message.content || '';
            acc.doneReasoning = event.message.reasoning || acc.reasoning || undefined;
            acc.finishReason = event.finishReason ?? null;
            acc.toolCalls = Array.isArray(event.message.toolCalls)
              ? event.message.toolCalls.map((tc) => ({ ...tc }))
              : [];
          } else if (event.type === 'error') {
            acc.error = { code: event.code, message: event.message, retryable: event.retryable };
          }
        },
      });

      if (cancelRequestedRef.current || handlers.isCancelled()) {
        throw new DocsAiGatewayError({ code: 'cancelled', message: '已停止生成', retryable: false });
      }
      if (acc.error) {
        throw new DocsAiGatewayError(acc.error);
      }
      const content = acc.doneContent !== null && acc.doneContent !== '' ? acc.doneContent : acc.content;
      const reasoning = acc.doneReasoning || (acc.reasoning ? acc.reasoning : undefined);
      return {
        content,
        ...(reasoning ? { reasoning } : {}),
        toolCalls: acc.toolCalls,
        finishReason: acc.finishReason,
      };
    },
    []
  );

  const runSlashGeneration = async (instructionRaw: string, cfgInput?: DocsAiConfigPublic | null) => {
    const instruction = instructionRaw.trim();
    if (!instruction || isStreamingRef.current) return;
    const cfg = cfgInput || (await resolveConfig());
    if (!cfg || !cfg.hasApiKey) return;

    const pageId = slashTargetRef.current?.pageId || host.getActivePageId();
    const activeBlocks = host.getActiveBlocks() || [];
    const targetBlockId =
      slashTargetRef.current?.blockId || activeBlocks[activeBlocks.length - 1]?.id || '';

    const appendSlashError = (code: string, message: string) => {
      ensureSession('AI 生成');
      const now = Date.now();
      updateMessages((prev) => [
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
      persistSession();
    };

    if (!pageId) {
      appendSlashError('PAGE_NOT_FOUND', '请先打开一篇文档');
      return;
    }
    if (!targetBlockId) {
      appendSlashError('BLOCK_NOT_FOUND', '未找到可插入的段落块');
      return;
    }

    ensureSession(`AI 生成：${instruction}`);
    const userId = nextId('msg');
    const assistantId = nextId('msg');
    const now = Date.now();
    updateMessages((prev) => [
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
    setRetry(null);
    cancelRequestedRef.current = false;
    streamingAssistantIdRef.current = assistantId;
    isStreamingRef.current = true;
    setIsStreaming(true);

    const requestId = `${nextId('aireq')}_slash`;
    requestIdRef.current = requestId;
    const acc = {
      delta: '',
      doneContent: null as string | null,
      reasoning: '',
      error: null as DocsAiErrorInfo | null,
    };
    try {
      const request: AiChatRequest = {
        ...(cfg.model ? { model: cfg.model } : {}),
        messages: [
          { role: 'system', content: DOCS_AI_SLASH_SYSTEM_PROMPT },
          { role: 'user', content: buildSlashPrompt(instruction) },
        ],
        temperature: cfg.temperature,
        maxTokens: cfg.maxTokens,
        ...(sessionIdRef.current ? { sessionId: sessionIdRef.current } : {}),
      };
      await streamAiChat({
        requestId,
        request,
        onEvent: (event: AiStreamEvent) => {
          if (event.type === 'delta') {
            acc.delta += event.content;
            updateAssistant(assistantId, (m) => ({ ...m, content: (m.content || '') + event.content }));
          } else if (event.type === 'reasoning') {
            acc.reasoning += event.content;
            updateAssistant(assistantId, (m) => ({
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
      if (cancelRequestedRef.current) {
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
      const res = await buildSlashProposal(host, {
        pageId,
        targetBlockId,
        markdown: finalRaw,
        instruction,
      });
      if (!res.ok || !res.proposal) {
        throw new DocsAiGatewayError({
          code: res.code || 'OPERATION_INVALID',
          message: res.message || '生成内容提案失败',
          retryable: false,
        });
      }
      updateAssistant(assistantId, (m) => ({
        ...m,
        content: (acc.doneContent || acc.delta).trim() || '已生成内容提案，请在下方确认后插入。',
        ...(acc.reasoning ? { reasoning: acc.reasoning } : {}),
        status: 'done',
        proposalId: res.proposal!.id,
      }));
      setSlash(null);
      setProposalTick((t) => t + 1);
      persistSession();
    } catch (err) {
      const info = errorToInfo(err);
      if (cancelRequestedRef.current || info.code === 'cancelled') {
        updateAssistant(assistantId, (m) => ({ ...m, status: 'stopped' }));
      } else {
        updateAssistant(assistantId, (m) => ({ ...m, status: 'error', error: info }));
      }
      persistSession();
    } finally {
      cancelRequestedRef.current = false;
      requestIdRef.current = null;
      streamingAssistantIdRef.current = null;
      isStreamingRef.current = false;
      if (mountedRef.current) setIsStreaming(false);
    }
  };

  const sendUserPrompt = async (
    textRaw: string,
    opts: { displayText?: string; hiddenHistoryText?: string; cfg?: DocsAiConfigPublic } = {}
  ) => {
    const text = textRaw.trim();
    if (!text || isStreamingRef.current) return;
    const cfg = opts.cfg || (await resolveConfig());
    if (!cfg || !cfg.hasApiKey) return;

    const selSnapshot = selectionCtxRef.current
      ? { ...selectionCtxRef.current }
      : null;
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
    setRetry({
      prompt: text,
      ...(opts.displayText ? { displayText: opts.displayText } : {}),
      ...(opts.hiddenHistoryText ? { hiddenHistoryText: opts.hiddenHistoryText } : {}),
    });

    cancelRequestedRef.current = false;
    streamingAssistantIdRef.current = assistantId;
    shouldAutoScrollRef.current = true;
    isStreamingRef.current = true;
    setIsStreaming(true);

    const systemContent = `${DOCS_AI_SYSTEM_PROMPT}\n\n${buildDocsAiRuntimeContext({
      pageId: activeIdSnapshot || undefined,
      pageTitle: activePageSnapshot?.title || (activeIdSnapshot ? '未命名笔记' : undefined),
      docDigest: buildRuntimeDocumentDigest(host.getActiveBlocks()),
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
    })}`;

    const executor = createDocsAiToolExecutor(host, { autoApplyLowRisk: cfg.autoApplyLowRisk });
    const baseReqId = nextId('aireq');
    let turnCounter = 0;

    try {
      const result = await runDocsAiAgent([...llmHistoryRef.current], {
        tools: DOCS_AI_TOOLS,
        maxSteps: DOCS_AI_POLICY.maxSteps,
        maxToolResultChars: DOCS_AI_POLICY.maxToolResultChars,
        isCancelled: () => cancelRequestedRef.current,
        onEvent: (event) => {
          if (event.type === 'delta') {
            queueStreamChunk(assistantId, 'content', event.text);
          } else if (event.type === 'reasoning') {
            queueStreamChunk(assistantId, 'reasoning', event.text);
          } else if (event.type === 'tool_progress') {
            const label = AI_TOOL_LABELS[event.name] || event.name;
            const kb = (event.argBytes / 1024).toFixed(1);
            updateAssistant(assistantId, (m) => ({
              ...m,
              streamingToolStatus: `正在生成 ${label} 参数（${kb} KB）…`,
            }));
          } else if (event.type === 'tool_start') {
            flushStreamBuffer();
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
            const outcome = event.outcome;
            updateAssistant(assistantId, (m) => {
              const steps = [...(m.steps || [])];
              const idx = steps.findIndex(
                (s) => s.id === event.call.id || s.callId === event.call.id
              );
              const patch: Partial<DocsAiToolStep> = {
                status: outcome.errorCode ? 'error' : 'done',
                ...(outcome.summary ? { summary: outcome.summary } : {}),
                ...(outcome.errorCode ? { errorCode: outcome.errorCode } : {}),
                ...(outcome.proposalId ? { proposalId: outcome.proposalId } : {}),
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
                });
              }
              const incoming = Array.isArray(outcome.choices) ? outcome.choices : [];
              let nextChoices = m.choices || [];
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
              setProposalTick((t) => t + 1);
            }
          }
        },
        callModel: async (modelInput, handlers) => {
          turnCounter += 1;
          const turnReqId = `${baseReqId}_t${turnCounter}`;
          return streamModelTurn(
            turnReqId,
            cfg,
            systemContent,
            modelInput.messages,
            modelInput.tools,
            handlers
          );
        },
        executeTool: async (call, args, ctx) => {
          if (cancelRequestedRef.current) {
            return {
              content: JSON.stringify({ ok: false, errorCode: 'cancelled', message: '已停止' }),
              errorCode: 'cancelled',
              stopAgent: true,
            };
          }
          return executor(call, args, ctx);
        },
      });

      flushStreamBuffer();
      if (result.status === 'cancelled' || cancelRequestedRef.current) {
        llmHistoryRef.current = historyBeforeRun;
        updateAssistant(assistantId, (m) => ({ ...m, status: 'stopped', streamingToolStatus: undefined }));
      } else if (result.status === 'error') {
        llmHistoryRef.current = historyBeforeRun;
        const info = result.error || {
          code: 'internal_error',
          message: '未知错误',
          retryable: false,
        };
        updateAssistant(assistantId, (m) => ({ ...m, status: 'error', error: info }));
      } else if (result.status === 'max_steps') {
        llmHistoryRef.current = historyBeforeRun;
        const info = result.error || {
          code: 'MAX_STEPS',
          message: `max_steps_${DOCS_AI_POLICY.maxSteps}`,
          retryable: false,
        };
        updateAssistant(assistantId, (m) => ({ ...m, status: 'error', error: info }));
      } else {
        llmHistoryRef.current = result.messages;
        const proposalIds = result.proposalIds;
        const finalText = result.finalText || '';
        updateAssistant(assistantId, (m) => {
          const next: DocsAiUiMessage = {
            ...m,
            content:
              finalText ||
              m.content ||
              (proposalIds.length > 0 || m.proposalId ? '已生成变更提案，请在下方确认。' : ''),
            status: 'done',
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
      flushStreamBuffer();
      const info = errorToInfo(err);
      llmHistoryRef.current = historyBeforeRun;
      if (cancelRequestedRef.current || info.code === 'cancelled') {
        updateAssistant(assistantId, (m) => ({ ...m, status: 'stopped', streamingToolStatus: undefined }));
      } else {
        updateAssistant(assistantId, (m) => ({ ...m, status: 'error', error: info, streamingToolStatus: undefined }));
      }
      persistSession();
    } finally {
      flushStreamBuffer();
      cancelRequestedRef.current = false;
      requestIdRef.current = null;
      streamingAssistantIdRef.current = null;
      isStreamingRef.current = false;
      if (mountedRef.current) setIsStreaming(false);
    }
  };

  const handleRetry = async () => {
    const snap = retryRef.current;
    if (!snap || isStreamingRef.current) return;
    const cfg = await resolveConfig();
    if (!cfg?.hasApiKey) return;
    await sendUserPrompt(snap.prompt, {
      ...(snap.displayText ? { displayText: snap.displayText } : {}),
      ...(snap.hiddenHistoryText ? { hiddenHistoryText: snap.hiddenHistoryText } : {}),
      cfg,
    });
  };

  const handleQuickAction = async (actionId: string) => {
    if (isStreamingRef.current) return;
    const action = DOCS_AI_QUICK_ACTIONS.find((a) => a.id === actionId);
    if (!action) return;
    const cfg = await resolveConfig();
    if (!cfg?.hasApiKey) return;
    const selText =
      action.scope === 'selection' || action.scope === 'any'
        ? selectionCtxRef.current?.selectedText
        : undefined;
    const prompt = buildQuickActionPrompt(action.id, selText);
    if (!prompt) return;
    const label = `${action.label}${selText && action.group === 'selection' ? '（选区）' : ''}`;
    await sendUserPrompt(prompt, { displayText: label, cfg });
  };

  const handleSend = async () => {
    if (isStreamingRef.current) return;
    const raw = input.trim();
    if (!raw) return;
    const cfg = await resolveConfig();
    if (!cfg?.hasApiKey) return;
    setInput('');
    if (slashTargetRef.current) {
      await runSlashGeneration(raw, cfg);
    } else {
      await sendUserPrompt(raw, { cfg });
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

  const handleApplyProposal = async (id: string) => {
    if (proposalBusyId) return;
    setProposalBusyId(id);
    setProposalNotices((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    try {
      const res = await applyProposal(id, host, { actor: 'human' });
      if (!res.ok) {
        const message =
          res.code === 'STALE_TARGET'
            ? AI_ERROR_LABELS.STALE_TARGET || '文档已变化，提案已过期'
            : res.message || errorLabel(res.code);
        setProposalNotices((prev) => ({ ...prev, [id]: message }));
      }
    } catch (err) {
      const info = errorToInfo(err);
      setProposalNotices((prev) => ({ ...prev, [id]: `${errorLabel(info.code)}：${info.message}` }));
    } finally {
      setProposalTick((t) => t + 1);
      if (mountedRef.current) setProposalBusyId(null);
    }
  };

  const handleRejectProposal = async (id: string) => {
    if (proposalBusyId) return;
    setProposalBusyId(id);
    try {
      await rejectProposal(id, host, { actor: 'human' });
    } catch (err) {
      console.warn('[DocsAiPanel] reject proposal failed:', parseGatewayError(err).message);
    } finally {
      setProposalTick((t) => t + 1);
      if (mountedRef.current) setProposalBusyId(null);
    }
  };

  const handleUndoProposal = async (id: string) => {
    if (proposalBusyId) return;
    setProposalBusyId(id);
    setProposalNotices((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    try {
      const res = await undoAppliedProposal(id, host, { actor: 'human' });
      if (!res.ok) {
        const message =
          res.code === 'STALE_TARGET'
            ? AI_ERROR_LABELS.STALE_TARGET || '文档已变化，提案已过期'
            : res.message || errorLabel(res.code);
        setProposalNotices((prev) => ({ ...prev, [id]: message }));
      }
    } catch (err) {
      const info = errorToInfo(err);
      setProposalNotices((prev) => ({ ...prev, [id]: `${errorLabel(info.code)}：${info.message}` }));
    } finally {
      setProposalTick((t) => t + 1);
      if (mountedRef.current) setProposalBusyId(null);
    }
  };

  // Load config on mount and sync after settings changes / window focus.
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
    return () => {
      mountedRef.current = false;
      window.removeEventListener(DOCS_AI_CONFIG_EVENT, onConfig);
      window.removeEventListener('focus', onFocus);
    };
  }, [refreshConfig]);

  useEffect(() => {
    if (!isOpen) return;
    setSessions(loadAiSessions());
    void refreshConfig();
  }, [isOpen, refreshConfig]);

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
            if (cfg?.hasApiKey) {
              await sendUserPrompt(prompt, {
                displayText: `${action?.label || '选区处理'}${selectedText ? '（选区）' : ''}`,
                cfg,
              });
            }
          })();
        }
      } else if (trig.mode === 'selection' && trig.initialPrompt?.trim()) {
        const prompt = trig.initialPrompt.trim();
        void (async () => {
          const cfg = await resolveConfig();
          if (cfg?.hasApiKey) {
            await sendUserPrompt(prompt, { displayText: prompt, cfg });
          }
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
          if (cfg?.hasApiKey) {
            await runSlashGeneration(initial, cfg);
          }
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
            if (cfg?.hasApiKey) {
              await sendUserPrompt(prompt, { displayText: prompt, cfg });
            }
          })();
        } else {
          setInput(prompt);
          setTimeout(() => inputRef.current?.focus(), 30);
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTrigger]);

  // Escape close (settings modal handles its own Escape first).
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('[data-testid="global-settings-modal"]')) return;
      if (showSessions) {
        setShowSessions(false);
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, showSessions, onClose]);

  // Auto-scroll messages to bottom only when user is near the bottom.
  useEffect(() => {
    if (!isOpen || !shouldAutoScrollRef.current) return;
    const el = messageListRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [isOpen, messages, isStreaming]);

  if (!isOpen) return null;

  const visibleQuickActions = DOCS_AI_QUICK_ACTIONS.filter(
    (action) => action.group === 'document' || Boolean(selectionCtx?.selectedText)
  );

  return (
    <div
      data-testid="docs-ai-panel"
      className="absolute right-3 top-[57px] bottom-3 z-30 w-[380px] max-w-[calc(100%-24px)] flex flex-col rounded-surface border border-border-default bg-canvas-popover/95 backdrop-blur-xl shadow-vk-4 overflow-hidden text-fg-primary"
    >
      {/* Header */}
      <div className="relative flex items-center justify-between gap-2 px-3 py-2 border-b border-border-subtle shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles size={14} className="text-brand-sky shrink-0" />
          <span className="text-ui-md font-semibold text-fg-primary truncate">AI 助手</span>
          {isStreaming && (
            <span className="text-ui-2xs text-brand-sky flex items-center gap-1 shrink-0">
              <Loader2 size={10} className="animate-spin" />
              生成中
            </span>
          )}
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            data-testid="ai-new-session"
            disabled={isStreaming}
            onClick={handleNewSession}
            title="新对话"
            aria-label="新对话"
            className="w-7 h-7 rounded-control flex items-center justify-center text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors cursor-pointer disabled:opacity-40"
          >
            <Plus size={13} />
          </button>
          <button
            type="button"
            data-testid="ai-history-btn"
            onClick={() => {
              setShowSessions((prev) => {
                const next = !prev;
                if (next) setSessions(loadAiSessions());
                return next;
              });
            }}
            title="历史会话"
            aria-label="历史会话"
            className={`w-7 h-7 rounded-control flex items-center justify-center transition-colors cursor-pointer ${
              showSessions
                ? 'bg-brand-subtle text-brand-sky'
                : 'text-fg-muted hover:text-fg-primary hover:bg-mist-hover'
            }`}
          >
            <History size={13} />
          </button>
          <button
            type="button"
            data-testid="ai-settings-btn"
            onClick={openSettings}
            title="AI 设置"
            aria-label="AI 设置"
            className="w-7 h-7 rounded-control flex items-center justify-center text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors cursor-pointer"
          >
            <Settings size={13} />
          </button>
          <button
            type="button"
            data-testid="ai-panel-close"
            onClick={onClose}
            title="关闭 (Esc)"
            aria-label="关闭 AI 助手"
            className="w-7 h-7 rounded-control flex items-center justify-center text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>

        {showSessions && (
          <div
            data-testid="ai-session-menu"
            className="absolute right-2 top-9 z-20 w-64 max-h-64 overflow-y-auto rounded-surface border border-border-default bg-canvas-popover/95 backdrop-blur-xl shadow-vk-4 p-1.5"
          >
            <div className="flex items-center justify-between px-1.5 py-1 text-ui-2xs text-fg-muted">
              <span>历史会话</span>
              <span className="font-mono tabular-nums">{sessions.length}</span>
            </div>
            {sessions.length === 0 ? (
              <div className="px-1.5 py-3 text-center text-ui-xs text-fg-muted">暂无历史会话</div>
            ) : (
              <div className="space-y-0.5">
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    className={`flex items-center gap-1 rounded-control px-1 transition-colors ${
                      sessionId === s.id ? 'bg-brand-subtle' : 'hover:bg-mist-hover'
                    }`}
                  >
                    <button
                      type="button"
                      data-testid="ai-session-item"
                      data-session-id={s.id}
                      disabled={isStreaming}
                      onClick={() => handleLoadSession(s)}
                      className="flex-1 min-w-0 text-left py-1.5 px-0.5 disabled:opacity-50 cursor-pointer"
                    >
                      <div className="text-ui-sm text-fg-primary truncate">{s.title}</div>
                      <div className="text-ui-2xs text-fg-muted font-mono">
                        {s.messages.length} 条 · {formatSessionTime(s.updatedAt)}
                      </div>
                    </button>
                    <button
                      type="button"
                      data-testid="ai-session-delete"
                      disabled={isStreaming}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteSession(s.id);
                      }}
                      title="删除会话"
                      aria-label="删除会话"
                      className="w-6 h-6 rounded-control flex items-center justify-center text-fg-muted hover:text-intent-danger-fg hover:bg-mist-hover transition-colors shrink-0 disabled:opacity-40 cursor-pointer"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {needsKey && (
        <div
          data-testid="ai-no-key-notice"
          className="mx-3 mt-2 px-2.5 py-2 rounded-panel border border-intent-warning-border bg-intent-warning-bg text-ui-xs text-intent-warning-fg flex items-center justify-between gap-2 shrink-0"
        >
          <span>尚未配置 AI API Key</span>
          <button
            type="button"
            data-testid="ai-open-settings-btn"
            onClick={openSettings}
            className="px-2 py-0.5 rounded-control border border-intent-warning-border bg-canvas-popover/70 text-intent-warning-fg text-ui-xs font-medium shrink-0 cursor-pointer hover:bg-canvas-popover"
          >
            打开 AI 设置
          </button>
        </div>
      )}

      {/* Messages */}
      <div
        ref={messageListRef}
        data-testid="ai-message-list"
        onScroll={(e) => {
          const el = e.currentTarget;
          shouldAutoScrollRef.current = el.scrollHeight - el.scrollTop - el.clientHeight <= 80;
        }}
        className="flex-1 overflow-y-auto px-3 py-3 space-y-3 min-h-0"
      >
        {messages.length === 0 ? (
          <div
            data-testid="ai-empty-hint"
            className="h-full min-h-[120px] flex items-center justify-center text-center px-6"
          >
            <p className="text-ui-xs text-fg-muted leading-relaxed">
              选中文本可使用行内 AI，或输入指令查找并编辑文档。
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} data-testid="ai-msg-user" className="flex justify-end">
                  <div className="max-w-[88%] rounded-panel bg-brand-subtle border border-brand-border px-2.5 py-1.5 text-ui-sm text-fg-primary whitespace-pre-wrap break-words">
                    {msg.content}
                  </div>
                </div>
              );
            }
            const proposal = msg.proposalId ? getProposal(msg.proposalId) : null;
            const isMsgStreaming = msg.status === 'streaming';
            return (
              <div
                key={msg.id}
                data-testid="ai-msg-assistant"
                data-status={msg.status || 'done'}
                className="min-w-0"
              >
                {msg.reasoning && (
                  <details className="mb-1.5 rounded-panel border border-border-subtle bg-canvas-inset/60 px-2 py-1 text-ui-2xs text-fg-muted">
                    <summary className="cursor-pointer select-none">思考过程</summary>
                    <div className="mt-1 whitespace-pre-wrap break-words border-l border-border-subtle pl-2">
                      {msg.reasoning}
                    </div>
                  </details>
                )}

                {msg.steps && msg.steps.length > 0 && (
                  <div className="mb-2 space-y-1" data-testid="ai-tool-steps">
                    {msg.steps.map((step) => (
                      <div
                        key={step.id}
                        data-testid="ai-tool-step"
                        data-status={step.status}
                        data-tool={step.tool}
                        className="flex items-start gap-1.5 text-ui-2xs"
                      >
                        <span className="mt-0.5 shrink-0">
                          {step.status === 'running' ? (
                            <Loader2 size={10} className="animate-spin text-brand-sky" />
                          ) : step.status === 'error' ? (
                            <AlertTriangle size={10} className="text-intent-danger-fg" />
                          ) : (
                            <Check size={10} className="text-intent-success-fg" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-medium text-fg-secondary shrink-0">{step.label}</span>
                            {step.argsSummary && (
                              <span className="text-fg-muted truncate">{step.argsSummary}</span>
                            )}
                          </div>
                          {step.summary && (
                            <div className="text-fg-muted truncate">{step.summary}</div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {(msg.content || isMsgStreaming) && (
                  <div className="text-ui-sm text-fg-primary whitespace-pre-wrap break-words leading-relaxed">
                    {msg.content || (isMsgStreaming ? msg.streamingToolStatus || '正在思考…' : '')}
                    {msg.content && isMsgStreaming && msg.streamingToolStatus && (
                      <div className="mt-1 text-ui-2xs text-brand-sky flex items-center gap-1">
                        <Loader2 size={10} className="animate-spin shrink-0" />
                        <span>{msg.streamingToolStatus}</span>
                      </div>
                    )}
                    {isMsgStreaming && (
                      <span className="inline-block w-1.5 h-3 bg-brand-sky ml-0.5 align-middle animate-pulse" />
                    )}
                  </div>
                )}

                {msg.choices && msg.choices.length > 0 && (
                  <div className="mt-2 flex flex-col gap-1" data-testid="ai-choice-list">
                    {msg.choices.map((choice) => {
                      const chosen = chosenChoiceIds.has(choice.id);
                      return (
                        <button
                          key={choice.id}
                          type="button"
                          data-testid={`ai-choice-${choice.kind}`}
                          data-choice-id={choice.id}
                          disabled={isStreaming || chosen}
                          onClick={() => handleChoose(choice)}
                          className={`w-full text-left px-2.5 py-2 rounded-panel border transition-colors cursor-pointer disabled:cursor-default ${
                            chosen
                              ? 'border-intent-success-border bg-intent-success-bg text-intent-success-fg'
                              : 'border-border-default bg-canvas-inset/70 text-fg-primary hover:border-border-emphasis hover:bg-canvas-elevated disabled:opacity-60'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            {choice.kind === 'document' ? (
                              <FileText size={12} className="text-brand-sky shrink-0" />
                            ) : (
                              <ListTree size={12} className="text-intent-violet shrink-0" />
                            )}
                            <span className="text-ui-sm font-medium truncate">{choice.label}</span>
                            {chosen && (
                              <span className="ml-auto text-ui-2xs shrink-0">已选择</span>
                            )}
                          </div>
                          {choice.sublabel && (
                            <div className="mt-0.5 text-ui-2xs text-fg-muted truncate">
                              {choice.sublabel}
                            </div>
                          )}
                          {choice.kind === 'document' && choice.document?.snippet && (
                            <div className="mt-0.5 text-ui-2xs text-fg-secondary line-clamp-2 break-words">
                              {choice.document.snippet}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {proposal && (
                  <ProposalCard
                    proposal={proposal}
                    busy={proposalBusyId === proposal.id}
                    notice={proposalNotices[proposal.id]}
                    onApply={() => void handleApplyProposal(proposal.id)}
                    onReject={() => void handleRejectProposal(proposal.id)}
                    onUndo={() => void handleUndoProposal(proposal.id)}
                  />
                )}

                {msg.status === 'stopped' && (
                  <div
                    data-testid="ai-stopped-status"
                    className="mt-1.5 flex items-center gap-2 text-ui-2xs text-fg-muted"
                  >
                    <span>已停止生成</span>
                    {retrySnapshot && !isStreaming && (
                      <button
                        type="button"
                        data-testid="ai-retry-btn"
                        onClick={() => void handleRetry()}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-control vk-btn text-ui-2xs cursor-pointer"
                      >
                        <RotateCcw size={10} />
                        重试
                      </button>
                    )}
                  </div>
                )}

                {msg.status === 'error' && msg.error && (
                  <div
                    data-testid="ai-error-box"
                    data-error-code={msg.error.code}
                    className="mt-1.5 rounded-panel border border-intent-danger-border bg-intent-danger-bg px-2.5 py-2 text-ui-xs text-intent-danger-fg space-y-1"
                  >
                    <div className="flex items-center gap-1.5 font-medium">
                      <AlertTriangle size={12} className="shrink-0" />
                      <span>{errorLabel(msg.error.code)}</span>
                    </div>
                    {msg.error.message && (
                      <div className="text-ui-2xs break-words opacity-90">{msg.error.message}</div>
                    )}
                    {retrySnapshot && !isStreaming && (
                      <button
                        type="button"
                        data-testid="ai-retry-btn"
                        onClick={() => void handleRetry()}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-control vk-btn text-ui-2xs cursor-pointer"
                      >
                        <RotateCcw size={10} />
                        重试
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Context chips */}
      {(activePage || selectionCtx?.selectedText || pinnedChoice || slashTarget) && (
        <div className="px-3 pt-2 flex flex-wrap items-center gap-1 shrink-0">
          {activePage && (
            <span
              data-testid="ai-context-doc"
              className="px-1.5 py-0.5 rounded-micro bg-canvas-inset border border-border-subtle text-ui-2xs text-fg-muted max-w-full truncate"
            >
              当前：{activePageTitle}
            </span>
          )}
          {selectionCtx?.selectedText && (
            <span
              data-testid="ai-selection-chip"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-micro bg-brand-subtle border border-brand-border text-ui-2xs text-fg-primary max-w-full"
            >
              <span className="truncate max-w-[200px]">
                选区：{truncate(selectionCtx.selectedText, 32)}
              </span>
              <button
                type="button"
                aria-label="清除选区"
                data-testid="ai-selection-clear"
                onClick={() => setSelection(null)}
                className="text-fg-muted hover:text-fg-primary shrink-0 cursor-pointer"
              >
                <X size={10} />
              </button>
            </span>
          )}
          {pinnedChoice && (
            <span
              data-testid="ai-pinned-choice-chip"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-micro bg-canvas-inset border border-border-subtle text-ui-2xs text-fg-secondary max-w-full"
            >
              <span className="truncate max-w-[200px]">
                {pinnedChoice.kind === 'document'
                  ? `文档：${pinnedChoice.title || pinnedChoice.pageId}`
                  : `内容：${truncate(pinnedChoice.preview || pinnedChoice.blockId || '', 24)}`}
              </span>
              <button
                type="button"
                aria-label="清除已选目标"
                data-testid="ai-pinned-choice-clear"
                onClick={() => setPinned(null)}
                className="text-fg-muted hover:text-fg-primary shrink-0 cursor-pointer"
              >
                <X size={10} />
              </button>
            </span>
          )}
          {slashTarget && (
            <span
              data-testid="ai-slash-chip"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-micro bg-brand-subtle border border-brand-border text-ui-2xs text-fg-primary"
            >
              <span>插入当前块</span>
              <button
                type="button"
                aria-label="取消 AI 生成"
                data-testid="ai-slash-cancel"
                onClick={() => setSlash(null)}
                className="text-fg-muted hover:text-fg-primary shrink-0 cursor-pointer"
              >
                <X size={10} />
              </button>
            </span>
          )}
        </div>
      )}

      {/* Quick actions */}
      {!slashTarget && visibleQuickActions.length > 0 && (
        <div className="px-3 py-1.5 flex items-center gap-1 overflow-x-auto shrink-0 border-t border-border-subtle mt-2">
          {visibleQuickActions.map((action) => (
            <button
              key={action.id}
              type="button"
              data-testid={`ai-quick-${action.id}`}
              disabled={isStreaming}
              onClick={() => void handleQuickAction(action.id)}
              title={action.prompt}
              className="px-2 py-0.5 rounded-full border border-border-subtle bg-canvas-inset text-ui-2xs text-fg-secondary hover:text-fg-primary hover:border-border-emphasis whitespace-nowrap transition-colors shrink-0 cursor-pointer disabled:opacity-40"
            >
              {action.label}
            </button>
          ))}
        </div>
      )}

      {/* Composer */}
      <div className="p-3 pt-2 space-y-2 shrink-0 border-t border-border-subtle">
        <textarea
          ref={inputRef}
          data-testid="ai-input"
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void handleSend();
            }
          }}
          placeholder={
            slashTarget
              ? '描述要生成的内容，例如：项目复盘清单和对比表'
              : '输入指令编辑文档，Enter 发送'
          }
          className="w-full resize-none vk-input rounded-panel px-2.5 py-2 text-ui-sm text-fg-primary placeholder-fg-muted outline-none max-h-28"
        />
        <div className="flex items-center justify-end gap-1.5">
          {isStreaming ? (
            <button
              type="button"
              data-testid="ai-stop-btn"
              onClick={handleStop}
              className="px-2.5 h-7 rounded-control border border-intent-danger-border bg-intent-danger-bg text-intent-danger-fg text-ui-xs font-medium flex items-center gap-1 cursor-pointer hover:bg-canvas-elevated transition-colors"
            >
              <Square size={10} />
              停止
            </button>
          ) : (
            <button
              type="button"
              data-testid="ai-send-btn"
              disabled={!input.trim() || !config?.hasApiKey}
              onClick={() => void handleSend()}
              className="px-2.5 h-7 rounded-control vk-btn-primary text-ui-xs font-medium flex items-center gap-1 disabled:opacity-40 cursor-pointer disabled:cursor-default"
            >
              <Send size={11} />
              {slashTarget ? '生成' : '发送'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
