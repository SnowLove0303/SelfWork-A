/**
 * L4 Presentation: Context chips, token telemetry meter and manual compaction bar.
 */
import React from 'react';
import { FileText, Minimize2, Sparkles, X } from 'lucide-react';
import type { DocsAiContextTelemetry, DocsAiSelectionContext } from '../../../types/docsAi.ts';

function truncate(text: string, max: number): string {
  const flat = (text || '').replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

export interface DocsAiPinnedChoiceView {
  kind: 'document' | 'content';
  pageId: string;
  title?: string;
  blockId?: string;
  preview?: string;
}

export interface DocsAiContextBarProps {
  hasActivePage: boolean;
  activePageTitle: string;
  selectionCtx: DocsAiSelectionContext | null;
  pinnedChoice: DocsAiPinnedChoiceView | null;
  slashTarget: { pageId: string; blockId: string } | null;
  telemetry: DocsAiContextTelemetry | null;
  usageText?: string;
  compactionNotice?: string | null;
  isStreaming: boolean;
  onClearSelection: () => void;
  onClearPinned: () => void;
  onClearSlash: () => void;
  onCompact: () => void;
  onStartInlineReview: () => void;
}

export const DocsAiContextBar: React.FC<DocsAiContextBarProps> = ({
  hasActivePage,
  activePageTitle,
  selectionCtx,
  pinnedChoice,
  slashTarget,
  telemetry,
  usageText,
  compactionNotice,
  isStreaming,
  onClearSelection,
  onClearPinned,
  onClearSlash,
  onCompact,
  onStartInlineReview,
}) => {
  const hasChips = Boolean(hasActivePage || selectionCtx?.selectedText || pinnedChoice || slashTarget);
  const ratio = telemetry ? Math.max(0, Math.min(1, telemetry.usageRatio || 0)) : 0;
  const pct = Math.round(ratio * 100);
  const saturated = telemetry?.saturated === true;
  const nearLimit = telemetry?.nearLimit === true;

  return (
    <div className="px-3 pt-2 space-y-1.5 shrink-0" data-testid="ai-context-bar">
      {hasChips && (
        <div className="flex flex-wrap items-center gap-1">
          {hasActivePage && (
            <span
              data-testid="ai-context-doc"
              className="px-1.5 py-0.5 rounded-micro bg-canvas-inset border border-border-subtle text-ui-2xs text-fg-muted max-w-full truncate"
            >
              当前：{activePageTitle}
            </span>
          )}
          {selectionCtx?.selectedText && (
            <>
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
                  onClick={onClearSelection}
                  className="text-fg-muted hover:text-fg-primary shrink-0 cursor-pointer"
                >
                  <X size={10} />
                </button>
              </span>
              <button
                type="button"
                data-testid="ai-inline-review-btn"
                disabled={isStreaming}
                onClick={onStartInlineReview}
                title="打开行内选区 AI 改写预览"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-micro border border-brand-border bg-canvas-inset text-ui-2xs text-brand-sky hover:border-border-emphasis cursor-pointer disabled:opacity-40"
              >
                <Sparkles size={10} />
                行内改写
              </button>
            </>
          )}
          {pinnedChoice && (
            <span
              data-testid="ai-pinned-choice-chip"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-micro bg-canvas-inset border border-border-subtle text-ui-2xs text-fg-secondary max-w-full"
            >
              <span className="truncate max-w-[200px]">
                {pinnedChoice.kind === 'document' ? (
                  <>
                    <FileText size={10} className="inline mr-0.5" />
                    文档：{pinnedChoice.title || pinnedChoice.pageId}
                  </>
                ) : (
                  `内容：${truncate(pinnedChoice.preview || pinnedChoice.blockId || '', 24)}`
                )}
              </span>
              <button
                type="button"
                aria-label="清除已选目标"
                data-testid="ai-pinned-choice-clear"
                onClick={onClearPinned}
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
                onClick={onClearSlash}
                className="text-fg-muted hover:text-fg-primary shrink-0 cursor-pointer"
              >
                <X size={10} />
              </button>
            </span>
          )}
        </div>
      )}

      {telemetry && (
        <div
          data-testid="ai-context-meter"
          data-usage-ratio={telemetry.usageRatio}
          data-saturated={saturated ? 'true' : 'false'}
          data-compacted={telemetry.compacted ? 'true' : 'false'}
          className="flex items-center gap-2 text-ui-2xs text-fg-muted"
        >
          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">
                上下文 {telemetry.estimatedTokens}/{telemetry.budgetTokens} tokens ({pct}%)
                {saturated ? ' · 已饱和' : nearLimit ? ' · 接近上限' : ''}
                {usageText ? ` · 用量 ${usageText}` : ''}
                {telemetry.compactionCount ? ` · 已压实 ${telemetry.compactionCount} 次` : ''}
              </span>
            </div>
            <div className="h-1 rounded-full bg-canvas-inset overflow-hidden">
              <div
                className={`h-full transition-all ${
                  saturated ? 'bg-intent-danger-fg' : nearLimit ? 'bg-intent-warning-fg' : 'bg-brand-sky'
                }`}
                style={{ width: `${Math.max(2, pct)}%` }}
              />
            </div>
          </div>
          <button
            type="button"
            data-testid="ai-compact-btn"
            disabled={isStreaming}
            onClick={onCompact}
            title="/compact：压缩历史上下文为摘要（不调用模型）"
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-micro border border-border-subtle bg-canvas-inset text-ui-2xs text-fg-secondary hover:text-fg-primary hover:border-border-emphasis cursor-pointer disabled:opacity-40 shrink-0"
          >
            <Minimize2 size={10} />
            压缩
          </button>
        </div>
      )}

      {compactionNotice && (
        <div
          data-testid="ai-context-compacted-notice"
          className="text-ui-2xs text-fg-muted rounded-micro border border-border-subtle bg-canvas-inset/70 px-1.5 py-0.5 break-words"
        >
          {compactionNotice}
        </div>
      )}
    </div>
  );
};
