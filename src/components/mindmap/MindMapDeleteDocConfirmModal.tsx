import React, { useEffect } from 'react';
import { AlertTriangle, FileText, Trash2, X } from 'lucide-react';
import type { AffectedBoundDocItem } from './mindmapDocSynergyEngine.ts';
import { Dialog, DialogContent } from '../ui/Dialog.tsx';

export interface MindMapDeleteDocConfirmModalProps {
  open: boolean;
  items: AffectedBoundDocItem[];
  onCancel: () => void;
  onConfirmKeepDocs: () => void;
  onConfirmTrashDocs: () => void;
}

export const MindMapDeleteDocConfirmModal: React.FC<MindMapDeleteDocConfirmModalProps> = ({
  open,
  items,
  onCancel,
  onConfirmKeepDocs,
  onConfirmTrashDocs,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [open, onCancel]);

  if (!open || items.length === 0) return null;

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen) onCancel(); }}>
      <DialogContent
        data-testid="mindmap-delete-doc-confirm-modal"
        data-synergy-scope="delete-modal"
        ariaTitle="删除含关联文档的导图节点确认"
        hideCloseButton
        className="w-full max-w-md rounded-xl vk-surface-popover border border-border-default shadow-vk-4 overflow-hidden p-0"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-border-subtle flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-intent-warning-bg text-intent-warning-fg flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-ui-135 font-semibold text-fg-primary truncate">
                待删节点关联了有效文档内容
              </h3>
              <p className="text-ui-xs text-fg-muted">
                共涉及 {items.length} 篇已撰写正文的节点文档，请确认处理方式
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="取消删除"
            onClick={onCancel}
            className="p-1 rounded-md text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Affected docs list */}
        <div className="px-4 py-3 max-h-56 overflow-y-auto space-y-2">
          {items.map((item) => (
            <div
              key={item.nodeId}
              data-affected-doc-node={item.nodeId}
              className="p-2.5 rounded-lg bg-canvas-inset/60 border border-border-subtle flex items-start gap-2.5"
            >
              <FileText className="w-4 h-4 text-brand-primary shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-ui-md font-medium text-fg-primary truncate">
                    {item.nodeTitle || '未命名主题'}
                  </span>
                  <span className="text-ui-105 font-mono tabular-nums text-fg-muted shrink-0">
                    {item.wordCount} 字{item.isDirectTarget ? '' : ' · 子节点'}
                  </span>
                </div>
                {item.preview && (
                  <p className="mt-1 text-ui-xs text-fg-muted line-clamp-2 leading-relaxed">
                    {item.preview}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Actions */}
        <div className="px-4 py-3 border-t border-border-subtle bg-canvas-sidebar/60 flex flex-col gap-2">
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              data-testid="delete-doc-confirm-cancel-btn"
              onClick={onCancel}
              className="h-8 px-3 rounded-lg text-ui-sm text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              data-testid="delete-doc-confirm-keep-btn"
              onClick={onConfirmKeepDocs}
              className="h-8 px-3 rounded-lg text-ui-sm font-medium vk-btn-primary transition-colors cursor-pointer"
            >
              仅删除节点（保留文档）
            </button>
            <button
              type="button"
              data-testid="delete-doc-confirm-trash-btn"
              onClick={onConfirmTrashDocs}
              className="h-8 px-3 rounded-lg text-ui-sm font-medium bg-intent-danger-bg text-intent-danger-fg border border-intent-danger-border hover:bg-intent-danger/25 flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>删除并移入回收站</span>
            </button>
          </div>
          <p className="text-ui-105 text-fg-subtle text-right">
            提示：「仅删除节点」后按 Ctrl+Z 撤回可原样恢复节点与文档绑定
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
};
