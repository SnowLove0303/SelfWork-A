import React, { useState, useRef } from 'react';
import {
  Upload,
  FileText,
  X,
  Check,
  Folder,
  Loader2,
} from 'lucide-react';
import { DocPage, DocPartition } from '../../types/docs.ts';
import { saveDocPage } from '../../services/docsDb.ts';
import { parseMarkdownToBlocks } from '../../services/markdownImport.ts';
import { Dialog, DialogContent } from '../ui/Dialog.tsx';
import { Select } from '../ui/Select.tsx';

interface DocBatchImporterProps {
  isOpen: boolean;
  onClose: () => void;
  partitions: DocPartition[];
  currentPartitionId?: string | null;
  onImportSuccess: (newPages: DocPage[]) => void;
}

interface SelectedFileInfo {
  file: File;
  name: string;
  size: number;
}

export const DocBatchImporter: React.FC<DocBatchImporterProps> = ({
  isOpen,
  onClose,
  partitions,
  currentPartitionId,
  onImportSuccess,
}) => {
  const [selectedFiles, setSelectedFiles] = useState<SelectedFileInfo[]>([]);
  const [targetPartitionId, setTargetPartitionId] = useState<string>(
    currentPartitionId || 'part_private'
  );
  const [isImporting, setIsImporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleFilesChosen = (files: FileList | null) => {
    if (!files) return;
    const mdFiles: SelectedFileInfo[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (f.name.endsWith('.md') || f.name.endsWith('.markdown')) {
        mdFiles.push({
          file: f,
          name: f.name,
          size: f.size,
        });
      }
    }
    setSelectedFiles((prev) => [...prev, ...mdFiles]);
  };

  const handleRemoveFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleStartImport = async () => {
    if (selectedFiles.length === 0 || isImporting) return;

    setIsImporting(true);
    setProgress(0);

    const newlyCreatedPages: DocPage[] = [];

    for (let i = 0; i < selectedFiles.length; i++) {
      const { file, name } = selectedFiles[i];
      const rawText = await file.text();
      const fallbackTitle = name.replace(/\.(md|markdown)$/i, '');
      const pageId = `page_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

      const { title, icon, blocks } = parseMarkdownToBlocks(
        rawText,
        pageId,
        fallbackTitle
      );

      const newPage: DocPage = {
        id: pageId,
        partitionId: targetPartitionId,
        title: title || fallbackTitle,
        icon: icon || '📄',
        isFavorite: false,
        isArchived: false,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

      // 1. 持久化页面
      await saveDocPage(newPage);

      // 2. 持久化块数据
      localStorage.setItem(`selfwork_doc_blocks_${pageId}`, JSON.stringify(blocks));

      newlyCreatedPages.push(newPage);
      setProgress(Math.round(((i + 1) / selectedFiles.length) * 100));
    }

    setIsImporting(false);
    onImportSuccess(newlyCreatedPages);
    onClose();
  };

  const subPartitions = partitions.filter(
    (p) => p.parentId === 'part_private' || (p.parentId && p.parentId !== null)
  );

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        ariaTitle="批量导入 Markdown"
        hideCloseButton
        className="w-full max-w-lg vk-surface-modal border border-border-default rounded-modal shadow-vk-4 overflow-hidden flex flex-col max-h-[80vh] p-0"
      >
        {/* 顶部标题栏 */}
        <div className="h-12 border-b border-border-default px-4 flex items-center justify-between bg-canvas-sidebar">
          <div className="flex items-center gap-2">
            <Upload size={15} className="text-brand-primary" />
            <span className="text-xs font-semibold text-fg-primary">
              批量导入 Markdown
            </span>
          </div>
          <button
            type="button"
            aria-label="关闭弹窗"
            onClick={onClose}
            className="p-1 text-fg-muted hover:text-fg-primary rounded hover:bg-mist-hover cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        {/* 主体交互区 */}
        <div className="p-4 space-y-4 overflow-y-auto flex-1 text-xs">
          {/* 上传拖放区域 */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full border-2 border-dashed border-border-default hover:border-brand-border rounded-modal p-6 flex flex-col items-center justify-center cursor-pointer transition-colors bg-canvas-inset/50 hover:bg-mist-hover group"
          >
            <Upload
              size={24}
              className="text-fg-muted group-hover:text-brand-primary transition-colors mb-2"
            />
            <span className="text-xs font-medium text-fg-primary">
              点击选择或拖拽本地 Markdown 文件
            </span>
            <span className="text-ui-2xs text-fg-muted mt-1">
              支持多选 .md / .markdown 文件自动解析还原为多维块
            </span>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".md,.markdown"
              className="hidden"
              onChange={(e) => handleFilesChosen(e.target.files)}
            />
          </button>

          {/* 目标分区选择 */}
          <div className="flex items-center justify-between bg-canvas-inset/70 p-2.5 rounded-panel border border-border-subtle gap-3">
            <div className="flex items-center gap-1.5 text-fg-secondary shrink-0">
              <Folder size={13} className="text-intent-warning" />
              <span>导入目标分区:</span>
            </div>
            <Select
              value={targetPartitionId}
              onValueChange={setTargetPartitionId}
              ariaLabel="导入目标分区"
              triggerClassName="w-48 h-7 text-xs"
              options={[
                { value: 'part_private', label: '私人 (根分区)' },
                ...subPartitions.map((sub) => ({ value: sub.id, label: sub.name })),
              ]}
            />
          </div>

          {/* 已选文件列表 */}
          {selectedFiles.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-ui-xs text-fg-muted px-1">
                <span className="tabular-nums">待导入文件 ({selectedFiles.length})</span>
                <button
                  type="button"
                  onClick={() => setSelectedFiles([])}
                  className="text-intent-danger-fg hover:underline cursor-pointer"
                >
                  清空列表
                </button>
              </div>
              <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                {selectedFiles.map((f, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between p-2 rounded bg-canvas-inset/50 border border-border-subtle text-xs text-fg-secondary"
                  >
                    <div className="flex items-center gap-2 truncate min-w-0 mr-2">
                      <FileText size={13} className="text-brand-primary shrink-0" />
                      <span className="truncate">{f.name}</span>
                      <span className="text-ui-2xs text-fg-muted tabular-nums shrink-0">
                        ({Math.round(f.size / 1024)} KB)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveFile(i)}
                      className="p-0.5 text-fg-muted hover:text-intent-danger-fg rounded cursor-pointer"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 导入进度条 */}
          {isImporting && (
            <div className="space-y-1 bg-canvas-inset p-3 rounded-panel border border-border-subtle">
              <div className="flex items-center justify-between text-ui-xs text-fg-muted">
                <span className="flex items-center gap-1.5">
                  <Loader2 size={12} className="animate-spin text-brand-primary" />
                  正在解析并持久化存库...
                </span>
                <span className="font-mono tabular-nums text-brand-primary">{progress}%</span>
              </div>
              <div className="w-full bg-mist-hover h-1.5 rounded-full overflow-hidden">
                <div
                  className="bg-brand-primary h-full transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* 底部按钮栏 */}
        <div className="h-12 border-t border-border-default px-4 flex items-center justify-between bg-canvas-sidebar shrink-0">
          <span className="text-ui-2xs text-fg-muted">
            高保真解析标题/代码/表格/任务/引用
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isImporting}
              className="px-3 py-1.5 rounded-control vk-btn text-xs transition-colors cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleStartImport}
              disabled={selectedFiles.length === 0 || isImporting}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-control text-xs font-medium vk-btn-primary transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Check size={13} />
              <span>开始导入</span>
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
