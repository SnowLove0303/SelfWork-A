import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, X, CornerDownLeft } from 'lucide-react';
import type { MindMapNode, MindMapSheet } from '../../types/mindmap.ts';
import { Dialog, DialogContent } from '../ui/Dialog.tsx';
import { Select } from '../ui/Select.tsx';

interface MindMapQuickEntryModalProps {
  open: boolean;
  sheets: readonly MindMapSheet[];
  activeSheetId: string;
  selectedNodeId: string | null;
  selectedNodeTitle?: string;
  onCaptureLines: (payload: {
    targetSheetId: string;
    targetParentId: string;
    lines: string[];
  }) => void;
  onClose: () => void;
}

export const MindMapQuickEntryModal: React.FC<MindMapQuickEntryModalProps> = ({
  open,
  sheets,
  activeSheetId,
  selectedNodeId,
  selectedNodeTitle,
  onCaptureLines,
  onClose,
}) => {
  const [targetSheetId, setTargetSheetId] = useState(activeSheetId);
  const [targetMode, setTargetMode] = useState<'selected' | 'root'>('selected');
  const [draft, setDraft] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;
    setTargetSheetId(activeSheetId);
    setTargetMode(selectedNodeId ? 'selected' : 'root');
    setDraft('');
    requestAnimationFrame(() => textareaRef.current?.focus());
  }, [open, activeSheetId, selectedNodeId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  if (!open) return null;

  const targetSheet = sheets.find((s) => s.id === targetSheetId) ?? sheets[0];
  const rootNode: MindMapNode | undefined = targetSheet?.root;
  const resolvedParentId =
    targetMode === 'selected' && targetSheetId === activeSheetId && selectedNodeId
      ? selectedNodeId
      : rootNode?.id || 'root-mindmap-topic';

  const parsedLines = draft
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*•]\s+/, '').trim())
    .filter(Boolean);

  const handleSubmit = () => {
    if (parsedLines.length === 0 || !targetSheet) return;
    onCaptureLines({
      targetSheetId: targetSheet.id,
      targetParentId: resolvedParentId,
      lines: parsedLines,
    });
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen) onClose(); }}>
      <DialogContent
        data-testid="mindmap-quick-entry-modal"
        ariaTitle="灵感速记"
        hideCloseButton
        className="w-full max-w-lg rounded-modal vk-surface-modal border border-border-default shadow-vk-4 overflow-hidden text-fg-primary p-0"
      >
        <div className="px-4 py-3 border-b border-border-default flex items-center justify-between bg-canvas-sidebar">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-intent-warning" />
            <span className="text-sm font-semibold text-fg-primary">灵感速记 (Quick Entry)</span>
            <span className="text-ui-2xs font-mono text-fg-muted">Ctrl+Shift+M</span>
          </div>
          <button
            type="button"
            aria-label="关闭"
            onClick={onClose}
            className="p-1 rounded-md text-fg-muted hover:text-fg-primary hover:bg-mist-hover cursor-pointer"
            title="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-fg-muted shrink-0">目标画布</span>
            <Select
              value={targetSheetId}
              onValueChange={setTargetSheetId}
              ariaLabel="目标画布"
              triggerClassName="flex-1 h-7 rounded-panel text-xs"
              options={sheets.map((s) => ({ value: s.id, label: s.title }))}
            />
            {targetSheetId === activeSheetId && selectedNodeId && (
              <div className="flex rounded-panel border border-border-default overflow-hidden text-ui-xs shrink-0">
                <button
                  type="button"
                  onClick={() => setTargetMode('selected')}
                  className={`px-2 py-1 cursor-pointer ${
                    targetMode === 'selected'
                      ? 'bg-intent-warning-bg text-intent-warning-fg font-medium'
                      : 'bg-canvas-inset text-fg-muted hover:text-fg-primary'
                  }`}
                >
                  当前节点
                </button>
                <button
                  type="button"
                  onClick={() => setTargetMode('root')}
                  className={`px-2 py-1 cursor-pointer ${
                    targetMode === 'root'
                      ? 'bg-intent-warning-bg text-intent-warning-fg font-medium'
                      : 'bg-canvas-inset text-fg-muted hover:text-fg-primary'
                  }`}
                >
                  中心主题
                </button>
              </div>
            )}
          </div>

          <div className="text-ui-xs text-fg-muted">
            将追加至：
            <span className="text-intent-warning-fg font-medium ml-1">
              {targetMode === 'selected' && targetSheetId === activeSheetId && selectedNodeTitle
                ? selectedNodeTitle
                : rootNode?.title || '中心主题'}
            </span>
          </div>

          <textarea
            ref={textareaRef}
            data-testid="mindmap-quick-entry-textarea"
            rows={6}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder={'每行一条灵感，自动批量转为子节点...\n例如：\n- 完成客户端灰度发布\n- 复盘 Q4 增长指标'}
            className="w-full p-3 rounded-panel vk-input text-xs text-fg-primary placeholder:text-fg-muted focus:outline-none resize-y select-text"
          />

          <div className="flex items-center justify-between">
            <span className="text-ui-xs text-fg-muted tabular-nums">
              已识别 <span className="text-intent-warning-fg font-mono">{parsedLines.length}</span> 条新主题
            </span>
            <button
              type="button"
              data-testid="mindmap-quick-entry-submit"
              disabled={parsedLines.length === 0}
              onClick={handleSubmit}
              className="px-3.5 py-1.5 rounded-panel bg-intent-warning-bg hover:bg-intent-warning/25 disabled:opacity-40 border border-intent-warning-border text-intent-warning-fg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <CornerDownLeft className="w-3.5 h-3.5" />
              <span>一键写入导图 (Ctrl+Enter)</span>
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
