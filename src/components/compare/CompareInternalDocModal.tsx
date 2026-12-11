import React, { useEffect, useState } from 'react';
import { FileText, Search } from 'lucide-react';
import type { DocPage } from '../../types/docs.ts';
import type { CompareFileRef } from '../../types/compare.ts';
import { loadDocPages } from '../../services/docsDb.ts';
import { Dialog, DialogContent, DialogTitle } from '../ui/Dialog.tsx';

interface CompareInternalDocModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectDoc: (fileRef: CompareFileRef) => void;
}

export const CompareInternalDocModal: React.FC<CompareInternalDocModalProps> = ({
  isOpen,
  onClose,
  onSelectDoc,
}) => {
  const [pages, setPages] = useState<DocPage[]>([]);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    loadDocPages()
      .then((all) => setPages(all.filter((p) => !p.isArchived)))
      .catch(() => setPages([]));
  }, [isOpen]);

  const kw = query.trim().toLowerCase();
  const filtered = pages.filter((p) => !kw || (p.title || '').toLowerCase().includes(kw));

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-lg p-4 space-y-3" ariaTitle="选择玄枢内置文档">
        <DialogTitle className="text-sm font-semibold text-fg-primary">
          从玄枢「文档表格」选择对照文档
        </DialogTitle>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-fg-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索文档标题..."
            className="w-full h-8 pl-8 pr-3 rounded-control vk-input text-xs"
          />
        </div>
        <div className="max-h-72 overflow-y-auto space-y-1">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-fg-muted">暂无匹配的内置文档</div>
          ) : (
            filtered.map((page) => (
              <button
                key={page.id}
                type="button"
                onClick={() => {
                  onSelectDoc({
                    id: `internal_doc:swdoc://${page.id}`,
                    sourceKind: 'internal_doc',
                    name: `${page.title || '未命名笔记'}.swdoc`,
                    ext: 'swdoc',
                    path: `swdoc://${page.id}`,
                    parentDir: '玄枢文档',
                    sizeBytes: 0,
                    modifiedMs: page.updatedAt,
                    internalPageId: page.id,
                  });
                  onClose();
                }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-control hover:bg-mist-hover text-left transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-3.5 h-3.5 text-brand-sky shrink-0" />
                  <span className="text-xs text-fg-primary truncate">
                    {page.icon ? `${page.icon} ` : ''}
                    {page.title || '未命名笔记'}
                  </span>
                </div>
                <span className="text-ui-2xs text-fg-muted font-mono shrink-0">打开</span>
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
