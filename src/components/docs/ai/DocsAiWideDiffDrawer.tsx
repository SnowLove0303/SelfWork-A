/**
 * Wide side-by-side Before / After diff drawer for Docs AI edit proposals.
 * Allows inspecting full block diffs and selectively applying a subset of blocks.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Check, CheckSquare, Columns2, Square, X } from 'lucide-react';
import type { DocsAiDiffEntry, DocsAiProposal } from '../../../types/docsAi.ts';
import { Dialog, DialogContent } from '../../ui/Dialog.tsx';

export interface DocsAiWideDiffDrawerProps {
  proposal: DocsAiProposal | null;
  busy: boolean;
  onClose: () => void;
  onApplySelected: (proposalId: string, selectedBlockIds: ReadonlySet<string>) => void;
  onReject: (proposalId: string) => void;
}

const KIND_BADGE: Record<DocsAiDiffEntry['kind'], { label: string; cls: string }> = {
  added: { label: '新增', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  removed: { label: '删除', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
  changed: { label: '修改', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
};

export const DocsAiWideDiffDrawer: React.FC<DocsAiWideDiffDrawerProps> = ({
  proposal,
  busy,
  onClose,
  onApplySelected,
  onReject,
}) => {
  const diffEntries = useMemo(() => proposal?.diff ?? [], [proposal]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!proposal) {
      setSelectedIds(new Set());
      return;
    }
    setSelectedIds(new Set(proposal.diff.map((d) => d.blockId)));
  }, [proposal]);

  if (!proposal) return null;

  const totalCount = diffEntries.length;
  const selectedCount = diffEntries.filter((d) => selectedIds.has(d.blockId)).length;
  const allSelected = totalCount > 0 && selectedCount === totalCount;
  const canApply = proposal.status === 'pending' && selectedCount > 0 && !busy;

  const toggleBlock = (blockId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(blockId)) next.delete(blockId);
      else next.add(blockId);
      return next;
    });
  };

  const toggleAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(diffEntries.map((d) => d.blockId)));
    }
  };

  return (
    <Dialog open={Boolean(proposal)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        ariaTitle="AI 修改对比详情"
        hideCloseButton
        className="max-w-4xl w-[calc(100vw-3rem)] max-h-[84vh] flex flex-col p-0 overflow-hidden border border-border-default bg-canvas-elevated shadow-2xl"
      >
        <div
          data-testid="ai-wide-diff-drawer"
          className="flex flex-col h-full max-h-[84vh] select-text"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-border-subtle bg-canvas-base/60">
            <div className="flex items-center gap-2 min-w-0">
              <Columns2 className="w-4 h-4 text-sky-400 shrink-0" />
              <span className="text-[13px] font-semibold text-fg-primary truncate">
                {proposal.summary}
              </span>
              <span className="text-[11px] px-1.5 py-0.5 rounded bg-surface-hover text-fg-muted shrink-0">
                {totalCount} 处变更
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {proposal.status === 'pending' && totalCount > 0 && (
                <button
                  type="button"
                  data-testid="ai-wide-diff-toggle-all"
                  onClick={toggleAll}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-fg-secondary hover:bg-surface-hover border border-border-subtle cursor-pointer"
                >
                  {allSelected ? (
                    <CheckSquare className="w-3.5 h-3.5 text-sky-400" />
                  ) : (
                    <Square className="w-3.5 h-3.5 text-fg-muted" />
                  )}
                  <span>{allSelected ? '取消全选' : '全选'}</span>
                </button>
              )}
              <button
                type="button"
                data-testid="ai-wide-diff-close"
                onClick={onClose}
                aria-label="关闭对比抽屉"
                className="p-1 rounded text-fg-muted hover:text-fg-primary hover:bg-surface-hover cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Column Subheaders */}
          <div className="grid grid-cols-2 border-b border-border-subtle bg-canvas-base/30 text-[11px] font-medium text-fg-muted">
            <div className="px-4 py-1.5 border-r border-border-subtle">修改前 (Before)</div>
            <div className="px-4 py-1.5">修改后 (After)</div>
          </div>

          {/* Diff Rows */}
          <div className="flex-1 overflow-y-auto divide-y divide-border-subtle">
            {diffEntries.length === 0 ? (
              <div className="px-4 py-8 text-center text-[12px] text-fg-muted">
                当前提案没有可展示的块级差异。
              </div>
            ) : (
              diffEntries.map((entry) => {
                const checked = selectedIds.has(entry.blockId);
                const badge = KIND_BADGE[entry.kind];
                return (
                  <div
                    key={`${entry.blockId}-${entry.kind}`}
                    data-testid={`ai-wide-diff-row-${entry.blockId}`}
                    className={`transition-colors ${checked ? 'bg-transparent' : 'opacity-60 bg-canvas-base/20'}`}
                  >
                    <div className="flex items-center justify-between gap-2 px-4 py-1.5 bg-canvas-base/40 border-b border-border-subtle/50">
                      <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          data-testid={`ai-wide-diff-check-${entry.blockId}`}
                          checked={checked}
                          disabled={proposal.status !== 'pending' || busy}
                          onChange={() => toggleBlock(entry.blockId)}
                          className="accent-sky-500 rounded cursor-pointer"
                        />
                        <span className={`text-[10px] px-1.5 py-0.5 rounded border ${badge.cls}`}>
                          {badge.label}
                        </span>
                        <span className="text-[11px] font-mono text-fg-muted">
                          {entry.blockType} · {entry.blockId}
                        </span>
                      </label>
                    </div>
                    <div className="grid grid-cols-2 text-[12px] leading-relaxed">
                      <div className="px-4 py-2.5 border-r border-border-subtle whitespace-pre-wrap break-words bg-rose-500/5 text-fg-secondary font-mono">
                        {entry.before ? entry.before : <span className="italic text-fg-muted">（无）</span>}
                      </div>
                      <div className="px-4 py-2.5 whitespace-pre-wrap break-words bg-emerald-500/5 text-fg-primary font-mono">
                        {entry.after ? entry.after : <span className="italic text-fg-muted">（已删除）</span>}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-t border-border-subtle bg-canvas-base/60">
            <span className="text-[11px] text-fg-muted">
              {proposal.status === 'pending'
                ? `已选 ${selectedCount}/${totalCount} 处变更 · 应用后可一键撤销`
                : `提案状态：${proposal.status}`}
            </span>
            <div className="flex items-center gap-2">
              {proposal.status === 'pending' && (
                <>
                  <button
                    type="button"
                    data-testid="ai-wide-diff-reject"
                    disabled={busy}
                    onClick={() => {
                      onReject(proposal.id);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium bg-surface-hover hover:bg-surface-active text-fg-secondary cursor-pointer disabled:opacity-50"
                  >
                    <X className="w-3 h-3" />
                    <span>拒绝</span>
                  </button>
                  <button
                    type="button"
                    data-testid="ai-wide-diff-apply-selected"
                    disabled={!canApply}
                    onClick={() => {
                      onApplySelected(proposal.id, selectedIds);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded text-[11px] font-medium bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-500/30 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <Check className="w-3 h-3" />
                    <span>
                      应用所选 ({selectedCount}/{totalCount})
                    </span>
                  </button>
                </>
              )}
              {proposal.status !== 'pending' && (
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1 rounded text-[11px] font-medium bg-surface-hover text-fg-primary cursor-pointer"
                >
                  关闭
                </button>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
