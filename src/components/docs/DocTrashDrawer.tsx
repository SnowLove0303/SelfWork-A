import React, { useState } from 'react';
import {
  Trash2,
  RotateCcw,
  AlertTriangle,
  X,
  Clock,
  Check,
} from 'lucide-react';
import { DocPage } from '../../types/docs.ts';
import {
  restoreDocPage,
  permanentlyDeleteDocPage,
  emptyDocTrash,
  getTrashRemainingDays,
} from '../../services/docTrash.ts';
import { Dialog, DialogContent } from '../ui/Dialog.tsx';

interface DocTrashDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  pages: DocPage[];
  onPagesChange: (updatedPages: DocPage[]) => void;
  onNavigatePage: (pageId: string) => void;
}

export const DocTrashDrawer: React.FC<DocTrashDrawerProps> = ({
  isOpen,
  onClose,
  pages,
  onPagesChange,
  onNavigatePage,
}) => {
  const [confirmingPurgeId, setConfirmingPurgeId] = useState<string | null>(null);
  const [confirmingEmptyAll, setConfirmingEmptyAll] = useState(false);

  if (!isOpen) return null;

  const trashPages = pages.filter((p) => p.isDeleted);

  const handleRestore = async (pageId: string) => {
    const updated = await restoreDocPage(pageId);
    onPagesChange(updated);
    onNavigatePage(pageId);
  };

  const handlePurge = async (pageId: string) => {
    const updated = await permanentlyDeleteDocPage(pageId);
    onPagesChange(updated);
    setConfirmingPurgeId(null);
  };

  const handleEmptyAll = async () => {
    const updated = await emptyDocTrash(trashPages);
    onPagesChange(updated);
    setConfirmingEmptyAll(false);
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        ariaTitle="废纸篓"
        hideCloseButton
        className="left-auto right-0 top-0 bottom-0 translate-x-0 translate-y-0 w-full max-w-md h-full rounded-none bg-canvas-sidebar border-l border-border-default shadow-vk-4 flex flex-col p-0"
      >
        {/* 顶部标题栏 */}
        <div className="h-header border-b border-border-default px-4 flex items-center justify-between shrink-0 bg-canvas-sidebar">
          <div className="flex items-center gap-2">
            <Trash2 size={15} className="text-intent-danger" />
            <span className="text-ui font-semibold text-fg-primary">废纸篓</span>
            <span className="px-1.5 py-0.2 text-ui-105 bg-intent-danger-bg text-intent-danger-fg rounded-micro tabular-nums">
              {trashPages.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {trashPages.length > 0 && (
              <>
                {confirmingEmptyAll ? (
                  <div className="flex items-center gap-1.5 bg-intent-danger-bg border border-intent-danger-border rounded px-2 py-0.5">
                    <span className="text-ui-xs text-intent-danger-fg">清空所有？</span>
                    <button
                      type="button"
                      onClick={handleEmptyAll}
                      className="p-0.5 text-intent-danger-fg hover:text-fg-primary cursor-pointer"
                      title="确认清空"
                    >
                      <Check size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmingEmptyAll(false)}
                      className="p-0.5 text-fg-muted hover:text-fg-primary cursor-pointer"
                      title="取消"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmingEmptyAll(true)}
                    className="text-ui-xs text-fg-muted hover:text-intent-danger-fg px-2 py-1 rounded hover:bg-mist-hover transition-colors cursor-pointer"
                  >
                    清空废纸篓
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              aria-label="关闭废纸篓"
              onClick={onClose}
              className="p-1 text-fg-muted hover:text-fg-primary rounded hover:bg-mist-hover cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* 保留周期 */}
        <div className="px-4 py-2 border-b border-border-subtle bg-canvas-inset/60 text-ui-xs text-fg-muted flex items-center gap-1.5">
          <Clock size={12} className="text-fg-muted shrink-0" />
          <span>保留 30 天</span>
        </div>

        {/* 文档列表 */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {trashPages.length === 0 ? (
            <div className="py-20 flex flex-col items-center justify-center text-xs text-fg-muted gap-2">
              <Trash2 size={28} className="text-fg-subtle" />
              <span>废纸篓为空</span>
            </div>
          ) : (
            trashPages.map((page) => {
              const remainingDays = getTrashRemainingDays(page.deletedAt);
              const isConfirmingPurge = confirmingPurgeId === page.id;

              return (
                <div
                  key={page.id}
                  className="group flex items-center justify-between p-2.5 rounded-panel border border-border-subtle bg-canvas-elevated/40 hover:bg-mist-hover transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1 mr-2">
                    <span className="text-sm shrink-0">{page.icon || '📄'}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-fg-primary truncate">
                        {page.title || '未命名笔记'}
                      </div>
                      <div className="text-ui-2xs text-fg-muted mt-0.5 flex items-center gap-2">
                        <span>
                          {page.deletedAt
                            ? new Date(page.deletedAt).toLocaleDateString()
                            : '已删除'}
                        </span>
                        <span className="text-intent-warning-fg tabular-nums">
                          剩余 {remainingDays} 天
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleRestore(page.id)}
                      className="flex items-center gap-1 px-2 py-1 text-ui-xs text-intent-info-fg hover:bg-brand-subtle rounded transition-colors cursor-pointer"
                      title="还原到文档列表"
                    >
                      <RotateCcw size={12} />
                      <span>还原</span>
                    </button>

                    {isConfirmingPurge ? (
                      <div className="flex items-center gap-1 bg-intent-danger-bg border border-intent-danger-border rounded px-1.5 py-0.5 ml-1">
                        <AlertTriangle size={11} className="text-intent-danger-fg" />
                        <span className="text-ui-2xs text-intent-danger-fg">粉碎？</span>
                        <button
                          type="button"
                          onClick={() => handlePurge(page.id)}
                          className="p-0.5 text-intent-danger-fg hover:text-fg-primary cursor-pointer"
                          title="确认彻底删除"
                        >
                          <Check size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingPurgeId(null)}
                          className="p-0.5 text-fg-muted hover:text-fg-primary cursor-pointer"
                          title="取消"
                        >
                          <X size={11} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmingPurgeId(page.id)}
                        className="p-1.5 text-fg-muted hover:text-intent-danger-fg rounded hover:bg-intent-danger-bg transition-colors cursor-pointer"
                        title="彻底粉碎"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
