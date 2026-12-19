/**
 * L4 Presentation: Proposal confirmation card for Docs AI edits/creates.
 * Preserves all existing test ids and apply/reject/undo behavior.
 */
import React from 'react';
import { ChevronRight, Columns2, Undo2 } from 'lucide-react';
import type { DocsAiProposal } from '../../../types/docsAi.ts';
import {
  AI_DIFF_KIND_LABELS,
  AI_PROPOSAL_STATUS_LABELS,
  AI_RISK_LABELS,
} from './docsAiCatalog.ts';

function truncate(text: string, max: number): string {
  const flat = (text || '').replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

export interface DocsAiProposalCardProps {
  proposal: DocsAiProposal;
  busy: boolean;
  notice?: string;
  onApply: () => void;
  onReject: () => void;
  onUndo: () => void;
  onOpenWideDiff?: () => void;
}

export const DocsAiProposalCard: React.FC<DocsAiProposalCardProps> = ({
  proposal,
  busy,
  notice,
  onApply,
  onReject,
  onUndo,
  onOpenWideDiff,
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

      <div className="flex items-center gap-1.5 pt-0.5 flex-wrap">
        {onOpenWideDiff && proposal.diff.length > 0 && (
          <button
            type="button"
            data-testid="ai-proposal-wide-diff-btn"
            onClick={onOpenWideDiff}
            className="px-2 py-1 rounded-control vk-btn text-ui-xs flex items-center gap-1 cursor-pointer"
          >
            <Columns2 size={11} />
            展开对比
          </button>
        )}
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
