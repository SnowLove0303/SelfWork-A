/**
 * L4 Presentation: Inline selection review card anchored near the selected block.
 * Shows streaming rewrite preview and accept / discard / try-again / undo controls.
 */
import React, { useEffect, useState } from 'react';
import { Check, Loader2, RotateCcw, Settings, Undo2, X } from 'lucide-react';
import type { DocsAiInlineReviewState } from '../../../types/docsAi.ts';
import { AI_ERROR_LABELS } from './docsAiCatalog.ts';
import { resolveDocsAiErrorAction } from './docsAiPolicies.ts';

export interface DocsAiInlineReviewProps {
  state: DocsAiInlineReviewState | null;
  busy: boolean;
  onAccept: () => void;
  onDiscard: () => void;
  onRetry: () => void;
  onUndo: () => void;
  onCancel: () => void;
  onClose: () => void;
  onOpenSettings: () => void;
}

function computeAnchorStyle(blockId: string): React.CSSProperties {
  if (typeof window === 'undefined') return {};
  const el = blockId ? document.getElementById(`block-${blockId}`) : null;
  const width = Math.min(340, Math.max(260, window.innerWidth - 24));
  if (!el) {
    return { right: 404, top: 84, width };
  }
  const rect = el.getBoundingClientRect();
  const left = Math.max(12, Math.min(rect.right + 12, window.innerWidth - width - 12));
  const top = Math.max(64, Math.min(rect.top, window.innerHeight - 280));
  return { left, top, width };
}

export const DocsAiInlineReview: React.FC<DocsAiInlineReviewProps> = ({
  state,
  busy,
  onAccept,
  onDiscard,
  onRetry,
  onUndo,
  onCancel,
  onClose,
  onOpenSettings,
}) => {
  const [style, setStyle] = useState<React.CSSProperties>({});
  const blockId = state?.blockId || '';
  const reviewId = state?.id || '';
  const status = state?.status || '';

  useEffect(() => {
    if (!state) return;
    const update = () => setStyle(computeAnchorStyle(blockId));
    update();
    const onScroll = () => update();
    window.addEventListener('resize', onScroll);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [state, blockId, reviewId, status]);

  if (!state) return null;

  const errorHint = state.error ? resolveDocsAiErrorAction(state.error.code) : null;
  const canSettings =
    Boolean(state.error) && (errorHint?.action === 'open-settings' || errorHint?.action === 'edit-settings');

  return (
    <div
      data-testid="ai-inline-review"
      data-status={state.status}
      data-review-id={state.id}
      className="fixed z-30 rounded-surface border border-brand-border bg-canvas-popover/95 backdrop-blur-xl shadow-vk-4 p-2.5 text-ui-xs text-fg-primary space-y-2"
      style={style}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-medium text-ui-sm text-fg-primary">行内 AI 改写</span>
          {state.status === 'streaming' && <Loader2 size={11} className="animate-spin text-brand-sky" />}
          {state.status === 'applying' && <Loader2 size={11} className="animate-spin text-brand-sky" />}
        </div>
        <button
          type="button"
          aria-label="关闭行内改写"
          data-testid="ai-inline-close"
          onClick={onClose}
          className="w-5 h-5 rounded-micro flex items-center justify-center text-fg-muted hover:text-fg-primary cursor-pointer"
        >
          <X size={11} />
        </button>
      </div>

      {state.status === 'streaming' ? (
        <div className="space-y-1">
          <div className="text-ui-2xs text-fg-muted">正在生成改写建议…</div>
          <div
            data-testid="ai-inline-preview"
            className="whitespace-pre-wrap break-words rounded-panel border border-border-subtle bg-canvas-inset/70 px-2 py-1.5 text-fg-primary min-h-[36px]"
          >
            {state.content || '正在思考…'}
            <span className="inline-block w-1.5 h-3 bg-brand-sky ml-0.5 align-middle animate-pulse" />
          </div>
        </div>
      ) : null}

      {(state.status === 'ready' || state.status === 'applying' || state.status === 'applied') && (
        <div className="space-y-1">
          <div className="text-ui-2xs text-fg-muted">建议改写：</div>
          <div
            data-testid="ai-inline-preview"
            className="whitespace-pre-wrap break-words rounded-panel border border-brand-border bg-canvas-inset/70 px-2 py-1.5 text-fg-primary"
          >
            {state.content}
          </div>
          <div className="text-ui-2xs text-fg-muted line-through break-words" data-testid="ai-inline-original">
            {state.selectedText.length > 160 ? `${state.selectedText.slice(0, 160)}…` : state.selectedText}
          </div>
        </div>
      )}

      {state.status === 'error' && state.error && (
        <div className="rounded-panel border border-intent-danger-border bg-intent-danger-bg px-2 py-1.5 text-intent-danger-fg space-y-1">
          <div className="font-medium" data-testid="ai-inline-error">
            {AI_ERROR_LABELS[state.error.code] || state.error.code}
          </div>
          <div className="text-ui-2xs break-words opacity-90">{state.error.message}</div>
        </div>
      )}

      {state.status === 'stopped' && (
        <div className="text-ui-2xs text-fg-muted" data-testid="ai-inline-stopped">
          已停止生成改写建议。
        </div>
      )}
      {state.status === 'discarded' && (
        <div className="text-ui-2xs text-fg-muted" data-testid="ai-inline-discarded">
          已放弃改写，文档未改动。
        </div>
      )}
      {state.status === 'undone' && (
        <div className="text-ui-2xs text-fg-muted" data-testid="ai-inline-undone">
          已撤回改写，文档已恢复。
        </div>
      )}

      <div className="flex items-center gap-1.5 flex-wrap">
        {state.status === 'streaming' && (
          <button
            type="button"
            data-testid="ai-inline-cancel"
            onClick={onCancel}
            className="px-2 py-0.5 rounded-control vk-btn text-ui-2xs cursor-pointer"
          >
            停止
          </button>
        )}
        {state.status === 'ready' && (
          <>
            <button
              type="button"
              data-testid="ai-inline-accept"
              disabled={busy}
              onClick={onAccept}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-control vk-btn-primary text-ui-2xs font-medium disabled:opacity-50 cursor-pointer"
            >
              <Check size={10} />
              接受修改
            </button>
            <button
              type="button"
              data-testid="ai-inline-discard"
              disabled={busy}
              onClick={onDiscard}
              className="px-2 py-0.5 rounded-control vk-btn text-ui-2xs disabled:opacity-50 cursor-pointer"
            >
              放弃
            </button>
            <button
              type="button"
              data-testid="ai-inline-retry"
              disabled={busy}
              onClick={onRetry}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-control vk-btn text-ui-2xs disabled:opacity-50 cursor-pointer"
            >
              <RotateCcw size={10} />
              重试
            </button>
          </>
        )}
        {state.status === 'applying' && (
          <span className="text-ui-2xs text-fg-muted">正在应用修改…</span>
        )}
        {state.status === 'applied' && (
          <>
            <span className="text-ui-2xs text-intent-success-fg" data-testid="ai-inline-applied">
              已应用到文档
            </span>
            <button
              type="button"
              data-testid="ai-inline-undo"
              disabled={busy}
              onClick={onUndo}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-control vk-btn text-ui-2xs disabled:opacity-50 cursor-pointer"
            >
              <Undo2 size={10} />
              撤回
            </button>
          </>
        )}
        {(state.status === 'error' || state.status === 'stopped' || state.status === 'discarded') && (
          <>
            {canSettings && (
              <button
                type="button"
                data-testid="ai-inline-open-settings"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-control vk-btn text-ui-2xs cursor-pointer"
              >
                <Settings size={10} />
                {errorHint?.label || '打开设置'}
              </button>
            )}
            <button
              type="button"
              data-testid="ai-inline-retry"
              disabled={busy}
              onClick={onRetry}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-control vk-btn text-ui-2xs disabled:opacity-50 cursor-pointer"
            >
              <RotateCcw size={10} />
              重试
            </button>
          </>
        )}
        {state.status === 'undone' && (
          <button
            type="button"
            data-testid="ai-inline-retry"
            disabled={busy}
            onClick={onRetry}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-control vk-btn text-ui-2xs disabled:opacity-50 cursor-pointer"
          >
            <RotateCcw size={10} />
            重新生成
          </button>
        )}
      </div>
    </div>
  );
};
