import React, { useCallback, useEffect, useState } from 'react';
import {
  Camera,
  Clock,
  GitCompareArrows,
  RotateCcw,
  Trash2,
  X,
  Plus,
  Bot,
  User,
} from 'lucide-react';
import type { MindMapDocument } from '../../types/mindmap.ts';
import type { MindMapDiffReport, MindMapSnapshotRecord } from '../../types/mindmapCapability.ts';
import {
  createMindMapSnapshot,
  deleteMindMapSnapshot,
  getMindMapSnapshot,
  listMindMapSnapshots,
} from '../../services/db.ts';
import { normalizeDocumentSheets } from './catalogs.ts';
import { computeDocumentDiff, countSubtreeNodes } from './mindmapCommandExecutor.ts';
import { Dialog, DialogContent } from '../ui/Dialog.tsx';

interface MindMapSnapshotModalProps {
  open: boolean;
  document: MindMapDocument;
  revision: number;
  onRestoreDocument: (restoredDoc: MindMapDocument, label: string) => void;
  onClose: () => void;
}

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return String(ts);
  }
}

export const MindMapSnapshotModal: React.FC<MindMapSnapshotModalProps> = ({
  open,
  document: activeDoc,
  revision,
  onRestoreDocument,
  onClose,
}) => {
  const [snapshots, setSnapshots] = useState<MindMapSnapshotRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [labelInput, setLabelInput] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<MindMapDocument | null>(null);
  const [diffReport, setDiffReport] = useState<MindMapDiffReport | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const reloadSnapshots = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await listMindMapSnapshots(activeDoc.id, 50);
      setSnapshots(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '加载快照失败');
    } finally {
      setLoading(false);
    }
  }, [activeDoc.id]);

  useEffect(() => {
    if (!open) return;
    setSelectedId(null);
    setSelectedDoc(null);
    setDiffReport(null);
    void reloadSnapshots();
  }, [open, reloadSnapshots]);

  const handleSelectSnapshot = useCallback(
    async (snap: MindMapSnapshotRecord) => {
      setSelectedId(snap.id);
      setErrorMsg(null);
      try {
        const full = await getMindMapSnapshot(snap.id);
        if (!full || !full.docJson) {
          setErrorMsg('无法读取该快照完整数据');
          return;
        }
        const parsed = normalizeDocumentSheets(JSON.parse(full.docJson) as MindMapDocument);
        setSelectedDoc(parsed);
        setDiffReport(computeDocumentDiff(parsed, normalizeDocumentSheets(activeDoc)));
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : '解析快照失败');
      }
    },
    [activeDoc],
  );

  const handleCreateManualSnapshot = useCallback(async () => {
    const label = labelInput.trim() || `手动快照 ${new Date().toLocaleTimeString('zh-CN')}`;
    const norm = normalizeDocumentSheets(activeDoc);
    const activeSheet = norm.sheets?.find((s) => s.id === norm.activeSheetId) ?? norm.sheets?.[0];
    const nodeCount = activeSheet ? countSubtreeNodes(activeSheet.root) : countSubtreeNodes(norm.root);
    try {
      await createMindMapSnapshot({
        id: `snap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        docId: activeDoc.id,
        label,
        actor: 'user',
        summary: `${nodeCount} 节点 · 手动快照`,
        revision,
        docJson: JSON.stringify(norm),
      });
      setLabelInput('');
      await reloadSnapshots();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '创建快照失败');
    }
  }, [activeDoc, labelInput, revision, reloadSnapshots]);

  const handleDelete = useCallback(
    async (id: string) => {
      await deleteMindMapSnapshot(id);
      if (selectedId === id) {
        setSelectedId(null);
        setSelectedDoc(null);
        setDiffReport(null);
      }
      await reloadSnapshots();
    },
    [selectedId, reloadSnapshots],
  );

  const selectedMeta = snapshots.find((s) => s.id === selectedId);

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen) onClose(); }}>
      <DialogContent
        data-testid="mindmap-snapshot-modal"
        ariaTitle="历史快照与差异对比"
        hideCloseButton
        className="w-full max-w-4xl max-h-[82vh] flex flex-col rounded-xl vk-surface-modal border border-border-default shadow-vk-4 overflow-hidden text-fg-primary p-0"
      >
        <div className="px-4 py-3 border-b border-border-default flex items-center justify-between bg-canvas-sidebar">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-intent-warning" />
            <span className="text-sm font-semibold text-fg-primary">历史快照与差异对比</span>
            <span className="text-ui-xs text-fg-muted font-mono tabular-nums">rev #{revision}</span>
          </div>
          <button
            type="button"
            aria-label="关闭弹窗"
            onClick={onClose}
            className="p-1 rounded-md text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors cursor-pointer"
            title="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-2.5 border-b border-border-subtle flex items-center gap-2 bg-canvas-default">
          <input
            type="text"
            value={labelInput}
            onChange={(e) => setLabelInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleCreateManualSnapshot();
            }}
            placeholder="输入快照备注（可选），如：结构定稿前"
            className="flex-1 px-3 py-1.5 rounded-lg vk-input text-xs text-fg-primary placeholder:text-fg-muted focus:outline-none"
          />
          <button
            type="button"
            data-testid="mindmap-snapshot-create-btn"
            onClick={() => void handleCreateManualSnapshot()}
            className="px-3 py-1.5 rounded-lg bg-intent-warning-bg hover:bg-intent-warning/25 border border-intent-warning-border text-intent-warning-fg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>立即留存快照</span>
          </button>
        </div>

        {errorMsg && (
          <div className="px-4 py-2 text-xs text-intent-danger-fg bg-intent-danger-bg border-b border-intent-danger-border">
            {errorMsg}
          </div>
        )}

        <div className="flex-1 min-h-0 grid grid-cols-12 divide-x divide-border-subtle">
          <div className="col-span-5 overflow-y-auto p-3 space-y-1.5">
            {loading && snapshots.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">加载快照列表...</div>
            ) : snapshots.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 space-y-2">
                <Camera className="w-6 h-6 mx-auto opacity-40" />
                <div>暂无快照，点击上方留存或等待 Agent 编辑自动生成</div>
              </div>
            ) : (
              snapshots.map((snap) => {
                const isActive = snap.id === selectedId;
                return (
                  <div
                    key={snap.id}
                    role="button"
                    tabIndex={0}
                    data-testid={`mindmap-snapshot-item-${snap.id}`}
                    onClick={() => void handleSelectSnapshot(snap)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        void handleSelectSnapshot(snap);
                      }
                    }}
                    className={`p-2.5 rounded-lg border cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-amber-500/15 border-amber-400/50'
                        : 'bg-slate-950/60 border-white/10 hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {snap.actor !== 'user' ? (
                            <Bot className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                          ) : (
                            <User className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          )}
                          <span className="text-xs font-medium text-slate-100 truncate">
                            {snap.label}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-ui-2xs text-slate-400 font-mono">
                          <span>{formatTime(snap.createdAt)}</span>
                          <span>·</span>
                          <span className="truncate">{snap.summary || snap.actor}</span>
                          <span>·</span>
                          <span>rev #{snap.revision}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDelete(snap.id);
                        }}
                        className="p-1 rounded text-slate-500 hover:text-rose-300 hover:bg-rose-500/10"
                        title="删除快照"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="col-span-7 overflow-y-auto p-4 bg-slate-950/40">
            {!diffReport || !selectedDoc || !selectedMeta ? (
              <div className="h-full flex flex-col items-center justify-center text-xs text-slate-500 gap-2 py-12">
                <GitCompareArrows className="w-7 h-7 opacity-40" />
                <div>点击左侧任意快照，预览与当前导图的结构化差异</div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
                  <div>
                    <div className="text-xs font-semibold text-white">{selectedMeta.label}</div>
                    <div className="text-ui-xs text-slate-400 mt-0.5">{diffReport.summary}</div>
                  </div>
                  <button
                    type="button"
                    data-testid="mindmap-snapshot-restore-btn"
                    onClick={() => {
                      onRestoreDocument(selectedDoc, selectedMeta.label);
                      onClose();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 text-xs font-medium flex items-center gap-1.5 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>回滚至此快照</span>
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                    <div className="text-lg font-bold text-emerald-300">
                      +{diffReport.addedNodeIds.length}
                    </div>
                    <div className="text-ui-2xs text-slate-400">当前较快照新增</div>
                  </div>
                  <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20">
                    <div className="text-lg font-bold text-amber-300">
                      ~{diffReport.modifiedNodes.length}
                    </div>
                    <div className="text-ui-2xs text-slate-400">修改节点</div>
                  </div>
                  <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/20">
                    <div className="text-lg font-bold text-rose-300">
                      -{diffReport.removedNodeIds.length}
                    </div>
                    <div className="text-ui-2xs text-slate-400">已删除节点</div>
                  </div>
                </div>

                {diffReport.addedNodeIds.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-ui-xs font-medium text-emerald-300">新增节点 ID</div>
                    <div className="space-y-1 max-h-32 overflow-y-auto">
                      {diffReport.addedNodeIds.slice(0, 20).map((nid) => (
                        <div
                          key={nid}
                          className="px-2 py-1 rounded bg-emerald-500/10 text-ui-xs font-mono text-emerald-200 truncate"
                        >
                          + {nid}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {diffReport.modifiedNodes.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-ui-xs font-medium text-amber-300">修改节点</div>
                    <div className="space-y-1 max-h-32 overflow-y-auto">
                      {diffReport.modifiedNodes.slice(0, 20).map((n) => (
                        <div
                          key={n.nodeId}
                          className="px-2 py-1 rounded bg-amber-500/10 text-ui-xs text-amber-200 flex items-center justify-between gap-2"
                        >
                          <span className="truncate">~ {n.nextTitle}</span>
                          <span className="text-ui-2xs text-slate-400 shrink-0">
                            {n.changedFields.join(', ')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {diffReport.removedNodeIds.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-ui-xs font-medium text-rose-300">已移除节点 ID</div>
                    <div className="space-y-1 max-h-32 overflow-y-auto">
                      {diffReport.removedNodeIds.slice(0, 20).map((nid) => (
                        <div
                          key={nid}
                          className="px-2 py-1 rounded bg-rose-500/10 text-ui-xs font-mono text-rose-200 truncate"
                        >
                          - {nid}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
