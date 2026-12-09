import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, X, CornerDownLeft } from 'lucide-react';
import type { MindMapNode, MindMapSheet } from '../../types/mindmap.ts';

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
    <div
      data-testid="mindmap-quick-entry-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl bg-slate-900 border border-white/15 shadow-2xl overflow-hidden text-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between bg-slate-950/80">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-semibold text-white">灵感速记 (Quick Entry)</span>
            <span className="text-[10px] font-mono text-slate-400">Ctrl+Shift+M</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10"
            title="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-400 shrink-0">目标画布</span>
            <select
              value={targetSheetId}
              onChange={(e) => setTargetSheetId(e.target.value)}
              className="flex-1 px-2.5 py-1 rounded-lg bg-slate-950 border border-white/10 text-xs text-slate-100 focus:outline-none focus:border-amber-400/50"
            >
              {sheets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
            {targetSheetId === activeSheetId && selectedNodeId && (
              <div className="flex rounded-lg border border-white/10 overflow-hidden text-[11px] shrink-0">
                <button
                  type="button"
                  onClick={() => setTargetMode('selected')}
                  className={`px-2 py-1 ${
                    targetMode === 'selected'
                      ? 'bg-amber-500/20 text-amber-200'
                      : 'bg-slate-950 text-slate-400 hover:text-white'
                  }`}
                >
                  当前节点
                </button>
                <button
                  type="button"
                  onClick={() => setTargetMode('root')}
                  className={`px-2 py-1 ${
                    targetMode === 'root'
                      ? 'bg-amber-500/20 text-amber-200'
                      : 'bg-slate-950 text-slate-400 hover:text-white'
                  }`}
                >
                  中心主题
                </button>
              </div>
            )}
          </div>

          <div className="text-[11px] text-slate-400">
            将追加至：
            <span className="text-amber-300 font-medium ml-1">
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
            className="w-full p-3 rounded-lg bg-slate-950 border border-white/10 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400/50 resize-y select-text"
          />

          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-400">
              已识别 <span className="text-amber-300 font-mono">{parsedLines.length}</span> 条新主题
            </span>
            <button
              type="button"
              data-testid="mindmap-quick-entry-submit"
              disabled={parsedLines.length === 0}
              onClick={handleSubmit}
              className="px-3.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 border border-amber-400/40 text-amber-200 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <CornerDownLeft className="w-3.5 h-3.5" />
              <span>一键写入导图 (Ctrl+Enter)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
