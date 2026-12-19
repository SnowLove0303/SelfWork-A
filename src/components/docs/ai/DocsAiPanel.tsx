/**
 * L4 Presentation: Docs AI panel shell.
 * Thin composition layer over `useDocsAiConversation`; all sub-views live in
 * dedicated components (MessageList, ContextBar, Composer, InlineReview).
 */
import React, { useEffect, useState } from 'react';
import { History, Loader2, Plus, Settings, Sparkles, Trash2, X } from 'lucide-react';
import type { DocsAiHost, DocsAiSession, DocsAiTrigger } from '../../../types/docsAi.ts';
import { getProposal } from '../../../services/docsAiTools.ts';
import { useDocsAiConversation } from './useDocsAiConversation.ts';
import { formatUsageCompact } from './docsAiPolicies.ts';
import { DocsAiMessageList } from './DocsAiMessageList.tsx';
import { DocsAiContextBar } from './DocsAiContextBar.tsx';
import { DocsAiComposer } from './DocsAiComposer.tsx';
import { DocsAiInlineReview } from './DocsAiInlineReview.tsx';
import { DocsAiWideDiffDrawer } from './DocsAiWideDiffDrawer.tsx';

export interface DocsAiPanelProps {
  isOpen: boolean;
  onClose: () => void;
  host: DocsAiHost;
  initialTrigger?: DocsAiTrigger | null;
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

export const DocsAiPanel: React.FC<DocsAiPanelProps> = ({
  isOpen,
  onClose,
  host,
  initialTrigger,
}) => {
  const ai = useDocsAiConversation({ host, isOpen, initialTrigger });
  const [wideDiffProposalId, setWideDiffProposalId] = useState<string | null>(null);
  const wideDiffProposal = wideDiffProposalId ? getProposal(wideDiffProposalId) ?? null : null;

  // Esc closes the panel (or the history menu first) unless another modal is open.
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (wideDiffProposalId) return;
      if (document.querySelector('[data-testid="global-settings-modal"]')) return;
      if (ai.showSessions) {
        ai.setShowSessions(false);
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, wideDiffProposalId, ai.showSessions, ai.setShowSessions, onClose]);

  // Auto-scroll messages to bottom only when user is near the bottom.
  useEffect(() => {
    if (!isOpen || !ai.shouldAutoScrollRef.current) return;
    const el = ai.messageListRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [isOpen, ai.messages, ai.isStreaming, ai.messageListRef, ai.shouldAutoScrollRef]);

  if (!isOpen && !ai.inlineReview) return null;

  return (
    <>
      {isOpen && (
        <div
          data-testid="docs-ai-panel"
          className="relative h-full w-[372px] max-w-[42%] shrink-0 border-l border-border-default bg-canvas-sidebar flex flex-col overflow-hidden text-fg-primary"
        >
          {/* Header */}
          <div className="relative flex items-center justify-between gap-2 px-3 py-2 border-b border-border-subtle shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles size={14} className="text-brand-sky shrink-0" />
              <span className="text-ui-md font-semibold text-fg-primary truncate">AI 助手</span>
              {ai.isStreaming && (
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
                disabled={ai.isStreaming}
                onClick={ai.handleNewSession}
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
                  ai.setShowSessions((prev) => {
                    const next = !prev;
                    if (next) ai.refreshSessions();
                    return next;
                  });
                }}
                title="历史会话"
                aria-label="历史会话"
                className={`w-7 h-7 rounded-control flex items-center justify-center transition-colors cursor-pointer ${
                  ai.showSessions
                    ? 'bg-brand-subtle text-brand-sky'
                    : 'text-fg-muted hover:text-fg-primary hover:bg-mist-hover'
                }`}
              >
                <History size={13} />
              </button>
              <button
                type="button"
                data-testid="ai-settings-btn"
                onClick={ai.openSettings}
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

            {ai.showSessions && (
              <div
                data-testid="ai-session-menu"
                className="absolute right-2 top-9 z-20 w-64 max-h-64 overflow-y-auto rounded-surface border border-border-default bg-canvas-popover/95 backdrop-blur-xl shadow-vk-4 p-1.5"
              >
                <div className="flex items-center justify-between px-1.5 py-1 text-ui-2xs text-fg-muted">
                  <span>历史会话</span>
                  <span className="font-mono tabular-nums">{ai.sessions.length}</span>
                </div>
                {ai.sessions.length === 0 ? (
                  <div className="px-1.5 py-3 text-center text-ui-xs text-fg-muted">
                    暂无历史会话
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    {ai.sessions.map((s: DocsAiSession) => (
                      <div
                        key={s.id}
                        className={`flex items-center gap-1 rounded-control px-1 transition-colors ${
                          ai.sessionId === s.id ? 'bg-brand-subtle' : 'hover:bg-mist-hover'
                        }`}
                      >
                        <button
                          type="button"
                          data-testid="ai-session-item"
                          data-session-id={s.id}
                          disabled={ai.isStreaming}
                          onClick={() => ai.handleLoadSession(s)}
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
                          disabled={ai.isStreaming}
                          onClick={(e) => {
                            e.stopPropagation();
                            ai.handleDeleteSession(s.id);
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

          {ai.needsBaseUrl && (
            <div
              data-testid="ai-no-baseurl-notice"
              className="mx-3 mt-2 px-2.5 py-2 rounded-panel border border-intent-warning-border bg-intent-warning-bg text-ui-xs text-intent-warning-fg flex items-center justify-between gap-2 shrink-0"
            >
              <span>尚未配置 Base URL</span>
              <button
                type="button"
                data-testid="ai-baseurl-open-settings-btn"
                onClick={ai.openSettings}
                className="px-2 py-0.5 rounded-control border border-intent-warning-border bg-canvas-popover/70 text-intent-warning-fg text-ui-xs font-medium shrink-0 cursor-pointer hover:bg-canvas-popover"
              >
                打开 AI 设置
              </button>
            </div>
          )}

          {ai.needsKey && (
            <div
              data-testid="ai-no-key-notice"
              className="mx-3 mt-2 px-2.5 py-2 rounded-panel border border-intent-warning-border bg-intent-warning-bg text-ui-xs text-intent-warning-fg flex items-center justify-between gap-2 shrink-0"
            >
              <span>尚未配置 AI API Key</span>
              <button
                type="button"
                data-testid="ai-open-settings-btn"
                onClick={ai.openSettings}
                className="px-2 py-0.5 rounded-control border border-intent-warning-border bg-canvas-popover/70 text-intent-warning-fg text-ui-xs font-medium shrink-0 cursor-pointer hover:bg-canvas-popover"
              >
                打开 AI 设置
              </button>
            </div>
          )}

          {ai.needsModel && (
            <div
              data-testid="ai-no-model-notice"
              className="mx-3 mt-2 px-2.5 py-2 rounded-panel border border-intent-warning-border bg-intent-warning-bg text-ui-xs text-intent-warning-fg flex items-center justify-between gap-2 shrink-0"
            >
              <span>尚未选择模型 ID</span>
              <button
                type="button"
                data-testid="ai-model-open-settings-btn"
                onClick={ai.openSettings}
                className="px-2 py-0.5 rounded-control border border-intent-warning-border bg-canvas-popover/70 text-intent-warning-fg text-ui-xs font-medium shrink-0 cursor-pointer hover:bg-canvas-popover"
              >
                打开 AI 设置
              </button>
            </div>
          )}

          <DocsAiMessageList
            messages={ai.messages}
            isStreaming={ai.isStreaming}
            chosenChoiceIds={ai.chosenChoiceIds}
            proposalBusyId={ai.proposalBusyId}
            proposalNotices={ai.proposalNotices}
            copiedMessageId={ai.copiedMessageId}
            retryAvailable={ai.retryAvailable}
            messageListRef={ai.messageListRef}
            onListScroll={ai.onListScroll}
            onChoose={ai.handleChoose}
            onApplyProposal={(id) => void ai.handleApplyProposal(id)}
            onRejectProposal={(id) => void ai.handleRejectProposal(id)}
            onUndoProposal={(id) => void ai.handleUndoProposal(id)}
            onOpenWideDiff={(id) => setWideDiffProposalId(id)}
            onRetry={() => void ai.handleRetry()}
            onRetryMessage={(id) => void ai.handleRetryMessage(id)}
            onCopyMessage={(id) => void ai.handleCopyMessage(id)}
            onOpenSettings={ai.openSettings}
            onCompact={() => void ai.handleCompact()}
            onNavigateCitation={(pageId, blockId) => host.navigateToBlock(pageId, blockId)}
          />

          <DocsAiContextBar
            hasActivePage={ai.hasActivePage}
            activePageTitle={ai.activePageTitle}
            selectionCtx={ai.selectionCtx}
            pinnedChoice={ai.pinnedChoice}
            slashTarget={ai.slashTarget}
            telemetry={ai.telemetry}
            usageText={formatUsageCompact(ai.sessionUsage ?? undefined)}
            compactionNotice={ai.compactionNotice}
            isStreaming={ai.isStreaming}
            onClearSelection={ai.clearSelection}
            onClearPinned={ai.clearPinnedChoice}
            onClearSlash={ai.clearSlashTarget}
            onCompact={() => void ai.handleCompact()}
            onStartInlineReview={() => void ai.startInlineReview()}
          />

          <DocsAiComposer
            input={ai.input}
            onInputChange={ai.setInput}
            inputRef={ai.inputRef}
            slashTarget={ai.slashTarget}
            visibleQuickActions={ai.visibleQuickActions}
            isStreaming={ai.isStreaming}
            canSend={ai.canSend}
            onSend={() => void ai.handleSend()}
            onStop={ai.handleStop}
            onQuickAction={(id) => void ai.handleQuickAction(id)}
          />
        </div>
      )}

      <DocsAiInlineReview
        state={ai.inlineReview}
        busy={ai.inlineBusy}
        onAccept={() => void ai.acceptInlineReview()}
        onDiscard={() => void ai.discardInlineReview()}
        onRetry={() => void ai.retryInlineReview()}
        onUndo={() => void ai.undoInlineReview()}
        onCancel={ai.cancelInlineReview}
        onClose={ai.closeInlineReview}
        onOpenSettings={ai.openSettings}
      />

      <DocsAiWideDiffDrawer
        proposal={wideDiffProposal}
        busy={Boolean(wideDiffProposal && ai.proposalBusyId === wideDiffProposal.id)}
        onClose={() => setWideDiffProposalId(null)}
        onApplySelected={(id, selectedBlockIds) => void ai.handleApplyProposal(id, selectedBlockIds)}
        onReject={(id) => void ai.handleRejectProposal(id)}
      />
    </>
  );
};
