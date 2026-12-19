/**
 * L4 Presentation: Conversation message list for Docs AI panel.
 * Rich Markdown rendering, collapsible tool groups, per-message copy/retry,
 * error action cards, proposals, choices and citation lists.
 */
import React from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  FileText,
  ListTree,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import type {
  DocsAiChoice,
  DocsAiUiMessage,
} from '../../../types/docsAi.ts';
import {
  AI_TOOL_LABELS,
} from './docsAiCatalog.ts';
import { DocsAiMarkdown, DocsAiCitationList } from './DocsAiMarkdown.tsx';
import { DocsAiProposalCard } from './DocsAiProposalCard.tsx';
import { DocsAiErrorCard } from './DocsAiErrorCard.tsx';
import { getProposal } from '../../../services/docsAiTools.ts';

export interface DocsAiMessageListProps {
  messages: DocsAiUiMessage[];
  isStreaming: boolean;
  chosenChoiceIds: Set<string>;
  proposalBusyId: string | null;
  proposalNotices: Record<string, string>;
  copiedMessageId: string | null;
  retryAvailable: boolean;
  messageListRef: React.Ref<HTMLDivElement>;
  onListScroll: (e: React.UIEvent<HTMLDivElement>) => void;
  onChoose: (choice: DocsAiChoice) => void;
  onApplyProposal: (id: string) => void;
  onRejectProposal: (id: string) => void;
  onUndoProposal: (id: string) => void;
  onOpenWideDiff?: (id: string) => void;
  onRetry: () => void;
  onRetryMessage: (messageId: string) => void;
  onCopyMessage: (messageId: string) => void;
  onOpenSettings: () => void;
  onCompact: () => void;
  onNavigateCitation: (pageId: string, blockId?: string) => void;
}

export const DocsAiMessageList: React.FC<DocsAiMessageListProps> = ({
  messages,
  isStreaming,
  chosenChoiceIds,
  proposalBusyId,
  proposalNotices,
  copiedMessageId,
  retryAvailable,
  messageListRef,
  onListScroll,
  onChoose,
  onApplyProposal,
  onRejectProposal,
  onUndoProposal,
  onOpenWideDiff,
  onRetry,
  onRetryMessage,
  onCopyMessage,
  onOpenSettings,
  onCompact,
  onNavigateCitation,
}) => {
  return (
    <div
      ref={messageListRef}
      data-testid="ai-message-list"
      onScroll={onListScroll}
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
              <div key={msg.id} data-testid="ai-msg-user" className="flex flex-col items-end gap-0.5">
                <div className="max-w-[88%] rounded-panel bg-brand-subtle border border-brand-border px-2.5 py-1.5 text-ui-sm text-fg-primary whitespace-pre-wrap break-words">
                  {msg.content}
                </div>
                {msg.content && (
                  <div className="flex items-center gap-1 text-ui-2xs text-fg-muted">
                    {copiedMessageId === msg.id && (
                      <span data-testid="ai-msg-copy-status" className="text-intent-success-fg">
                        已复制
                      </span>
                    )}
                    <button
                      type="button"
                      data-testid="ai-msg-copy"
                      onClick={() => onCopyMessage(msg.id)}
                      title="复制消息"
                      aria-label="复制消息"
                      className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded-micro hover:text-fg-primary hover:bg-mist-hover cursor-pointer"
                    >
                      <Copy size={9} />
                      复制
                    </button>
                  </div>
                )}
              </div>
            );
          }

          const proposal = msg.proposalId ? getProposal(msg.proposalId) : null;
          const isMsgStreaming = msg.status === 'streaming';
          const hasRenderableContent = Boolean(msg.content || isMsgStreaming);
          return (
            <div
              key={msg.id}
              data-testid="ai-msg-assistant"
              data-status={msg.status || 'done'}
              data-message-id={msg.id}
              className="min-w-0"
            >
              {msg.reasoning && (
                <details
                  data-testid="ai-reasoning"
                  className="mb-1.5 rounded-panel border border-border-subtle bg-canvas-inset/60 px-2 py-1 text-ui-2xs text-fg-muted"
                >
                  <summary className="cursor-pointer select-none">思考过程</summary>
                  <div className="mt-1 whitespace-pre-wrap break-words border-l border-border-subtle pl-2">
                    {msg.reasoning}
                  </div>
                </details>
              )}

              {msg.steps && msg.steps.length > 0 && (
                <details
                  data-testid="ai-tool-group"
                  open
                  className="mb-2 rounded-panel border border-border-subtle bg-canvas-inset/40 px-2 py-1"
                >
                  <summary className="cursor-pointer select-none text-ui-2xs text-fg-muted mb-1">
                    工具步骤（{msg.steps.length}）
                  </summary>
                  <div className="space-y-1" data-testid="ai-tool-steps">
                    {msg.steps.map((step) => (
                      <div
                        key={step.id}
                        data-testid="ai-tool-step"
                        data-status={step.status}
                        data-tool={step.tool}
                        data-args-repaired={step.argsRepaired?.length ? step.argsRepaired.join(',') : undefined}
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
                            <span className="font-medium text-fg-secondary shrink-0">
                              {step.label || AI_TOOL_LABELS[step.tool] || step.tool}
                            </span>
                            {step.argsSummary && (
                              <span className="text-fg-muted truncate">{step.argsSummary}</span>
                            )}
                          </div>
                          {step.argsRepaired && step.argsRepaired.length > 0 && (
                            <div className="text-ui-2xs text-intent-warning-fg truncate">
                              已修复参数：{step.argsRepaired.join('、')}
                            </div>
                          )}
                          {step.summary && (
                            <div className="text-fg-muted truncate">{step.summary}</div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </details>
              )}

              {hasRenderableContent && (
                <div className="text-ui-sm text-fg-primary break-words leading-relaxed">
                  {msg.content ? (
                    <DocsAiMarkdown content={msg.content} onNavigateCitation={onNavigateCitation} />
                  ) : (
                    <span className="whitespace-pre-wrap">
                      {msg.streamingToolStatus || '正在思考…'}
                    </span>
                  )}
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

              {msg.citations && msg.citations.length > 0 && (
                <DocsAiCitationList citations={msg.citations} onNavigate={onNavigateCitation} />
              )}

              {msg.finishReason === 'length' && (
                <div
                  data-testid="ai-output-truncated"
                  className="mt-1.5 rounded-panel border border-intent-warning-border bg-intent-warning-bg px-2 py-1.5 text-ui-2xs text-intent-warning-fg flex items-center justify-between gap-2"
                >
                  <span>模型输出达到最大 Tokens 被截断，可在设置中调大最大 Tokens 或分段生成。</span>
                  <button
                    type="button"
                    data-testid="ai-truncated-open-settings"
                    onClick={onOpenSettings}
                    className="px-1.5 py-0.5 rounded-control vk-btn text-ui-2xs shrink-0 cursor-pointer"
                  >
                    调大 Tokens
                  </button>
                </div>
              )}

              {msg.degradedFeature === 'tools' && msg.status !== 'error' && (
                <div
                  data-testid="ai-degraded-tools"
                  className="mt-1.5 rounded-panel border border-intent-warning-border bg-intent-warning-bg px-2 py-1.5 text-ui-2xs text-intent-warning-fg"
                >
                  当前模型不支持工具调用，本轮仅按文本回答。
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
                        onClick={() => onChoose(choice)}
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
                <DocsAiProposalCard
                  proposal={proposal}
                  busy={proposalBusyId === proposal.id}
                  notice={proposalNotices[proposal.id]}
                  onApply={() => onApplyProposal(proposal.id)}
                  onReject={() => onRejectProposal(proposal.id)}
                  onUndo={() => onUndoProposal(proposal.id)}
                  onOpenWideDiff={
                    onOpenWideDiff && proposal.diff.length > 0
                      ? () => onOpenWideDiff(proposal.id)
                      : undefined
                  }
                />
              )}

              {msg.status === 'stopped' && (
                <div
                  data-testid="ai-stopped-status"
                  className="mt-1.5 flex items-center gap-2 text-ui-2xs text-fg-muted"
                >
                  <span>已停止生成</span>
                  {retryAvailable && !isStreaming && (
                    <button
                      type="button"
                      data-testid="ai-retry-btn"
                      onClick={onRetry}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-control vk-btn text-ui-2xs cursor-pointer"
                    >
                      <RotateCcw size={10} />
                      重试
                    </button>
                  )}
                </div>
              )}

              {msg.status === 'error' && msg.error && (
                <DocsAiErrorCard
                  error={msg.error}
                  canRetry={retryAvailable && !isStreaming}
                  onRetry={onRetry}
                  onOpenSettings={onOpenSettings}
                  onCompact={onCompact}
                />
              )}

              {!isMsgStreaming && (msg.content || msg.status === 'done') && (
                <div className="mt-1 flex items-center gap-1 text-ui-2xs text-fg-muted">
                  {copiedMessageId === msg.id && (
                    <span data-testid="ai-msg-copy-status" className="text-intent-success-fg">
                      已复制
                    </span>
                  )}
                  <button
                    type="button"
                    data-testid="ai-msg-copy"
                    onClick={() => onCopyMessage(msg.id)}
                    title="复制消息"
                    aria-label="复制消息"
                    className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded-micro hover:text-fg-primary hover:bg-mist-hover cursor-pointer"
                  >
                    <Copy size={9} />
                    复制
                  </button>
                  <button
                    type="button"
                    data-testid="ai-msg-retry"
                    disabled={isStreaming}
                    onClick={() => onRetryMessage(msg.id)}
                    title="重新生成"
                    aria-label="重新生成"
                    className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded-micro hover:text-fg-primary hover:bg-mist-hover cursor-pointer disabled:opacity-40"
                  >
                    <RotateCcw size={9} />
                    重试
                  </button>
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
};
