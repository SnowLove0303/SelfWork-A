import React, { useRef, useState } from 'react';
import {
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FilePlus,
  FileSpreadsheet,
  FolderOpen,
  Maximize2,
  Minimize2,
  Pin,
  PinOff,
  RefreshCw,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
  FileText,
} from 'lucide-react';
import type {
  CompareFileRef,
  ComparePaneState,
  DecodedCompareDocument,
  PaneSearchResult,
} from '../../types/compare.ts';
import { resolveFormatSpec } from './formatRegistry.ts';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/Popover.tsx';
import { CompareDocumentBody } from './CompareDocumentBody.tsx';

interface ComparePaneProps {
  pane: ComparePaneState;
  paneIndex: number;
  isActive: boolean;
  isMaximized: boolean;
  decodedDoc?: DecodedCompareDocument;
  searchQuery: string;
  searchResult?: PaneSearchResult;
  onFocusPane: (paneId: string) => void;
  onTogglePin: (paneId: string) => void;
  onStepFolder: (paneId: string, delta: number) => void;
  onSelectFolderIndex: (paneId: string, index: number) => void;
  onOpenLocalFile: (paneId: string) => void;
  onBindFolderToPane: (paneId: string) => void;
  onBindFolderPathToPane: (paneId: string, dirPath: string) => void;
  onOpenInternalDocModal: (paneId: string) => void;
  onDropFilesOnPane: (paneId: string, files: FileList) => void;
  onDropInternalFileRefOnPane: (paneId: string, fileRef: CompareFileRef) => void;
  onReloadPaneFile: (paneId: string) => void;
  onClearPane: (paneId: string) => void;
  onToggleMaximize: (paneId: string) => void;
  onChangeZoom: (paneId: string, delta: number) => void;
  onChangeSheetIndex: (paneId: string, sheetIdx: number) => void;
  onChangePageNumber: (paneId: string, pageNum: number) => void;
  onRevealExternal: (path: string, openDirect: boolean) => void;
  onPushToTask: (paneId: string, selectedText: string) => void;
  onPushToDoc: (paneId: string, selectedText: string) => void;
  convertingToPdf?: boolean;
  nativeSuspended?: boolean;
  onEnsureFallbackView?: (paneId: string) => void;
  onRequestIndex?: (paneId: string) => void;
  onConvertDocxToPdf?: (paneId: string) => void;
  onScrollRatioChange?: (paneId: string, ratio: number) => void;
  registerScrollContainer?: (paneId: string, el: HTMLDivElement | null) => void;
}

export const ComparePane: React.FC<ComparePaneProps> = ({
  pane,
  paneIndex,
  isActive,
  isMaximized,
  decodedDoc,
  searchQuery,
  searchResult,
  onFocusPane,
  onTogglePin,
  onStepFolder,
  onSelectFolderIndex,
  onOpenLocalFile,
  onBindFolderToPane,
  onBindFolderPathToPane,
  onOpenInternalDocModal,
  onDropFilesOnPane,
  onDropInternalFileRefOnPane,
  onReloadPaneFile,
  onClearPane,
  onToggleMaximize,
  onChangeZoom,
  onChangeSheetIndex,
  onChangePageNumber,
  onRevealExternal,
  onPushToTask,
  onPushToDoc,
  convertingToPdf = false,
  nativeSuspended = false,
  onEnsureFallbackView,
  onRequestIndex,
  onConvertDocxToPdf,
  onScrollRatioChange,
  registerScrollContainer,
}) => {
  const [isDragOver, setIsDragOver] = useState(false);
  const [queuePopoverOpen, setQueuePopoverOpen] = useState(false);
  const [folderBindPopoverOpen, setFolderBindPopoverOpen] = useState(false);
  const [paneFolderDraft, setPaneFolderDraft] = useState('');
  const filePickerRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    setPaneFolderDraft(pane.boundFolder?.dirPath || pane.activeFile?.parentDir || '');
  }, [pane.boundFolder?.dirPath, pane.activeFile?.parentDir]);

  const fileSpec = pane.activeFile
    ? resolveFormatSpec(pane.activeFile.sourceKind === 'internal_doc' ? 'swdoc' : pane.activeFile.ext || pane.activeFile.name)
    : null;

  const queue = pane.boundFolder;
  const queueTotal = queue?.entries.length ?? 0;
  const queuePos = queue && queue.currentIndex >= 0 ? queue.currentIndex + 1 : 0;

  const getSelectionOrPreview = (): string => {
    const sel = typeof window !== 'undefined' ? window.getSelection()?.toString().trim() : '';
    if (sel) return sel;
    return decodedDoc?.plainText.slice(0, 260) || pane.activeFile?.name || '';
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    onFocusPane(pane.id);
    const customJson = e.dataTransfer.getData('application/x-selfwork-compare-file');
    if (customJson) {
      try {
        const ref = JSON.parse(customJson) as CompareFileRef;
        if (ref && ref.path) {
          onDropInternalFileRefOnPane(pane.id, ref);
          return;
        }
      } catch {
        // ignore invalid payload
      }
    }
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onDropFilesOnPane(pane.id, e.dataTransfer.files);
    }
  };

  return (
    <section
      data-testid={`compare-pane-${pane.id}`}
      onMouseDown={() => onFocusPane(pane.id)}
      onKeyDown={(e) => {
        if (e.altKey && e.key === 'ArrowLeft' && queue && queueTotal > 0) {
          e.preventDefault();
          onStepFolder(pane.id, -1);
        } else if (e.altKey && e.key === 'ArrowRight' && queue && queueTotal > 0) {
          e.preventDefault();
          onStepFolder(pane.id, 1);
        }
      }}
      onDragOver={handleDragOver}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDrop}
      tabIndex={0}
      className={`flex-1 flex flex-col h-full min-w-0 min-h-0 overflow-hidden transition-colors focus:outline-none ${
        isDragOver
          ? 'ring-2 ring-inset ring-brand-primary bg-brand-primary/5'
          : isActive
          ? 'bg-canvas-elevated/20'
          : 'bg-transparent'
      }`}
    >
      <input
        ref={filePickerRef}
        type="file"
        multiple
        accept=".docx,.doc,.md,.markdown,.txt,.pdf,.xlsx,.xls,.csv,.json,.log"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onDropFilesOnPane(pane.id, e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* 栏头控制栏（双层结构杜绝窄栏文件名与目录轮播器重叠） */}
      <div className="border-b border-border-subtle vk-panel-header shrink-0 min-w-0">
        <div className="px-2.5 py-1.5 flex items-center justify-between gap-1.5 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
            <span
              className={`px-1.5 py-0.5 rounded text-ui-2xs font-mono shrink-0 ${
                isActive ? 'vk-seg-active text-brand-sky' : 'bg-mist text-fg-muted'
              }`}
            >
              栏{paneIndex + 1}
            </span>

            <button
              type="button"
              data-testid={`pane-pin-${pane.id}`}
              aria-pressed={pane.isPinned}
              onClick={() => onTogglePin(pane.id)}
              title={pane.isPinned ? '取消锁定基准栏' : '锁定为基准参考栏（防止被替换）'}
              className={`h-6 w-6 shrink-0 flex items-center justify-center rounded-control transition-colors ${
                pane.isPinned
                  ? 'vk-seg-active text-brand-sky'
                  : 'vk-btn-ghost text-fg-muted'
              }`}
            >
              {pane.isPinned ? <Pin className="w-3 h-3" /> : <PinOff className="w-3 h-3" />}
            </button>

            {fileSpec && (
              <span className="px-1.5 py-0.5 rounded bg-mist-active text-ui-2xs font-mono text-brand-sky shrink-0">
                {fileSpec.badgeText}
              </span>
            )}

            <span
              className="text-xs font-medium text-fg-primary truncate flex-1 min-w-0"
              title={pane.activeFile?.path || '空栏位'}
            >
              {pane.activeFile ? pane.activeFile.name : '未打开文档'}
            </span>

            {searchQuery.trim() && (
              <span
                data-testid={`pane-hits-${pane.id}`}
                className="px-1.5 py-0.5 rounded bg-intent-warning/15 text-intent-warning-fg text-ui-2xs font-mono tabular-nums shrink-0"
              >
                命中 {searchResult?.totalHits ?? 0}
              </span>
            )}
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            {pane.externallyModified && (
              <button
                type="button"
                onClick={() => onReloadPaneFile(pane.id)}
                title="检测到磁盘文件已更新，点击重新加载并刷新对比"
                className="h-6 px-1.5 rounded-control bg-intent-warning/20 text-intent-warning-fg text-ui-2xs flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" />
                <span>已更新</span>
              </button>
            )}

            <Popover open={folderBindPopoverOpen} onOpenChange={setFolderBindPopoverOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  data-testid={`pane-bind-folder-btn-${pane.id}`}
                  title={`为栏 ${paneIndex + 1} 绑定独立文件夹路径并左右切换`}
                  className="h-6 w-6 flex items-center justify-center rounded-control vk-btn-ghost text-fg-muted hover:text-brand-sky"
                >
                  <FolderOpen className="w-3 h-3" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72 p-2.5 space-y-2">
                <div className="text-ui-xs font-medium text-fg-primary">
                  为栏 {paneIndex + 1} 绑定独立文件夹
                </div>
                <form
                  onSubmit={(ev) => {
                    ev.preventDefault();
                    const trimmed = paneFolderDraft.trim().replace(/^["']|["']$/g, '');
                    if (!trimmed) return;
                    onBindFolderPathToPane(pane.id, trimmed);
                    setFolderBindPopoverOpen(false);
                  }}
                  className="flex items-center gap-1"
                >
                  <input
                    type="text"
                    value={paneFolderDraft}
                    onChange={(ev) => setPaneFolderDraft(ev.target.value)}
                    placeholder="输入或粘贴此栏文件夹路径..."
                    data-testid={`pane-folder-path-input-${pane.id}`}
                    className="flex-1 min-w-0 h-7 px-2 rounded-control vk-input text-ui-xs font-mono"
                  />
                  <button
                    type="submit"
                    className="h-7 px-2 rounded-control vk-btn-primary text-ui-xs shrink-0"
                  >
                    绑定
                  </button>
                </form>
                <button
                  type="button"
                  onClick={() => {
                    setFolderBindPopoverOpen(false);
                    onBindFolderToPane(pane.id);
                  }}
                  className="w-full h-7 px-2 rounded-control vk-btn-ghost text-ui-xs flex items-center justify-center gap-1.5"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-brand-sky" />
                  <span>浏览并选择文件夹...</span>
                </button>
              </PopoverContent>
            </Popover>

            <button
              type="button"
              onClick={() => onOpenInternalDocModal(pane.id)}
              title="打开玄枢文档表格中的笔记"
              className="h-6 w-6 flex items-center justify-center rounded-control vk-btn-ghost text-fg-muted"
            >
              <FilePlus className="w-3 h-3" />
            </button>

            <button
              type="button"
              onClick={() => onToggleMaximize(pane.id)}
              title={isMaximized ? '恢复分栏并排' : '全屏放大此栏'}
              className="h-6 w-6 flex items-center justify-center rounded-control vk-btn-ghost text-fg-muted"
            >
              {isMaximized ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
            </button>

            {(pane.activeFile || pane.boundFolder) && (
              <button
                type="button"
                onClick={() => onClearPane(pane.id)}
                title="清空此栏"
                className="h-6 w-6 flex items-center justify-center rounded-control vk-btn-ghost text-fg-muted hover:text-intent-danger"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {(queue || pane.activeFile) && (
          <div className="px-2.5 py-1 border-t border-border-subtle flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0 flex-1 overflow-hidden flex items-center">
              {queue ? (
                <div
                  data-testid={`pane-folder-carousel-${pane.id}`}
                  className="inline-flex items-center gap-0.5 rounded-control vk-seg-track px-1 h-6 max-w-full"
                >
                  <button
                    type="button"
                    data-testid={`pane-prev-${pane.id}`}
                    disabled={queueTotal <= 1}
                    onClick={() => onStepFolder(pane.id, -1)}
                    title="切换同文件夹上一份文档 (Alt+←)"
                    className="h-5 w-5 shrink-0 flex items-center justify-center rounded hover:bg-mist-hover text-fg-primary disabled:opacity-35"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>

                  <Popover open={queuePopoverOpen} onOpenChange={setQueuePopoverOpen}>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        data-testid={`pane-queue-trigger-${pane.id}`}
                        className="h-5 px-1.5 rounded hover:bg-mist-hover text-ui-2xs font-mono text-fg-primary flex items-center gap-1 tabular-nums min-w-0 max-w-pill-max"
                        title={`当前绑定目录：${queue.dirPath}`}
                      >
                        <span className="truncate">{queue.dirLabel}</span>
                        <span className="text-brand-sky shrink-0">
                          {queuePos}/{queueTotal}
                        </span>
                        <ChevronDown className="w-2.5 h-2.5 shrink-0 text-fg-muted" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-72 p-2 space-y-1">
                      <div className="px-2 py-1 text-ui-2xs font-mono text-fg-muted truncate border-b border-border-subtle">
                        {queue.dirPath}
                      </div>
                      {queue.entries.length === 0 ? (
                        <div className="py-4 text-center text-ui-xs text-fg-muted">
                          目录下暂无匹配文档
                        </div>
                      ) : (
                        <div className="max-h-56 overflow-y-auto space-y-0.5">
                          {queue.entries.map((entry, idx) => {
                            const active = idx === queue.currentIndex;
                            return (
                              <button
                                key={entry.id}
                                type="button"
                                onClick={() => {
                                  onSelectFolderIndex(pane.id, idx);
                                  setQueuePopoverOpen(false);
                                }}
                                className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-control text-left text-ui-xs ${
                                  active
                                    ? 'vk-seg-active text-fg-primary font-medium'
                                    : 'hover:bg-mist-hover text-fg-secondary'
                                }`}
                              >
                                <span className="truncate flex-1">{entry.name}</span>
                                <span className="text-ui-2xs font-mono text-fg-muted uppercase shrink-0">
                                  {entry.ext}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </PopoverContent>
                  </Popover>

                  <button
                    type="button"
                    data-testid={`pane-next-${pane.id}`}
                    disabled={queueTotal <= 1}
                    onClick={() => onStepFolder(pane.id, 1)}
                    title="切换同文件夹下一份文档 (Alt+→)"
                    className="h-5 w-5 shrink-0 flex items-center justify-center rounded hover:bg-mist-hover text-fg-primary disabled:opacity-35"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-ui-2xs font-mono text-fg-muted truncate">
                    {pane.activeFile?.parentDir}
                  </span>
                  {pane.activeFile?.parentDir && pane.activeFile.sourceKind !== 'internal_doc' && (
                    <button
                      type="button"
                      onClick={() => onBindFolderPathToPane(pane.id, pane.activeFile!.parentDir)}
                      className="h-5 px-1.5 rounded-control vk-btn-ghost text-ui-2xs text-brand-sky shrink-0"
                      title="将该文件所在目录绑定为本栏可左右切换队列"
                    >
                      绑同级目录
                    </button>
                  )}
                </div>
              )}
            </div>

            {pane.activeFile && (
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onChangeZoom(pane.id, -10)}
                  title="缩小显示"
                  className="h-6 w-6 flex items-center justify-center rounded-control vk-btn-ghost text-fg-muted"
                >
                  <ZoomOut className="w-3 h-3" />
                </button>
                <span className="text-ui-2xs font-mono text-fg-muted tabular-nums px-0.5">
                  {pane.zoomPercent}%
                </span>
                <button
                  type="button"
                  onClick={() => onChangeZoom(pane.id, 10)}
                  title="放大显示"
                  className="h-6 w-6 flex items-center justify-center rounded-control vk-btn-ghost text-fg-muted"
                >
                  <ZoomIn className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onPushToTask(pane.id, getSelectionOrPreview())}
                  title="将选中内容转入待办清单"
                  className="h-6 w-6 flex items-center justify-center rounded-control vk-btn-ghost text-fg-muted hover:text-intent-success"
                >
                  <CheckSquare className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onPushToDoc(pane.id, getSelectionOrPreview())}
                  title="摘录生成玄枢文档"
                  className="h-6 w-6 flex items-center justify-center rounded-control vk-btn-ghost text-fg-muted hover:text-brand-sky"
                >
                  <FileText className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* 独立分栏内联地址栏：无需依赖左侧唯一路径，直接在任意栏头粘贴/回车或选取目录 */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = paneFolderDraft.trim();
            if (trimmed) onBindFolderPathToPane(pane.id, trimmed);
          }}
          className="px-2.5 py-1 border-t border-border-subtle flex items-center gap-1 min-w-0"
        >
          <button
            type="button"
            data-testid={`pane-inline-pick-folder-${pane.id}`}
            onClick={() => onBindFolderToPane(pane.id)}
            title={`为第 ${paneIndex + 1} 栏浏览选择本地文件夹`}
            className="h-6 w-6 shrink-0 flex items-center justify-center rounded-control vk-btn-ghost text-fg-muted hover:text-brand-sky"
          >
            <FolderOpen className="w-3 h-3" />
          </button>
          <input
            type="text"
            value={paneFolderDraft}
            onChange={(e) => setPaneFolderDraft(e.target.value)}
            placeholder={`栏 ${paneIndex + 1} 独立目录路径（回车绑定并左右切换）...`}
            data-testid={`pane-inline-path-input-${pane.id}`}
            aria-label={`栏 ${paneIndex + 1} 独立目录路径`}
            className="flex-1 min-w-0 h-6 px-2 rounded-control vk-input text-ui-xs font-mono text-fg-secondary focus:text-fg-primary"
          />
          <button
            type="submit"
            data-testid={`pane-inline-path-go-${pane.id}`}
            disabled={!paneFolderDraft.trim()}
            title="绑定并加载该目录队列"
            className="h-6 w-6 shrink-0 flex items-center justify-center rounded-control vk-btn-ghost text-fg-muted hover:text-fg-primary disabled:opacity-35 disabled:pointer-events-none"
          >
            <ChevronRight className="w-3 h-3" />
          </button>
        </form>
      </div>

      {/* 栏主体内容区 */}
      <div className="flex-1 min-h-0 overflow-hidden relative">
        {pane.loadStatus === 'loading' ? (
          <div className="h-full flex items-center justify-center text-xs text-fg-muted gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-brand-sky" />
            <span>正在打开文档...</span>
          </div>
        ) : pane.loadStatus === 'error' && pane.loadError ? (
          <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-3">
            <div className="text-xs text-intent-danger-fg max-w-md break-words">
              {pane.loadError}
            </div>
            <button
              type="button"
              onClick={() => filePickerRef.current?.click()}
              className="h-7 px-3 rounded-control vk-btn-ghost text-xs"
            >
              重新选择文件
            </button>
          </div>
        ) : decodedDoc ? (
          <CompareDocumentBody
            paneId={pane.id}
            doc={decodedDoc}
            zoomPercent={pane.zoomPercent}
            activeSheetIndex={pane.activeSheetIndex}
            onChangeSheetIndex={(idx) => onChangeSheetIndex(pane.id, idx)}
            activePageNumber={pane.activePageNumber}
            onChangePageNumber={(pg) => onChangePageNumber(pane.id, pg)}
            searchQuery={searchQuery}
            searchMatches={searchResult?.matches || []}
            convertingToPdf={convertingToPdf}
            nativeSuspended={nativeSuspended}
            onEnsureFallbackView={onEnsureFallbackView ? () => onEnsureFallbackView(pane.id) : undefined}
            onRequestIndex={onRequestIndex ? () => onRequestIndex(pane.id) : undefined}
            onConvertDocxToPdf={onConvertDocxToPdf ? () => onConvertDocxToPdf(pane.id) : undefined}
            onRevealExternal={onRevealExternal}
            onScrollRatioChange={onScrollRatioChange}
            registerScrollContainer={registerScrollContainer}
          />
        ) : (
          <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-3">
            <FileSpreadsheet className="w-8 h-8 text-fg-muted/50" />
            <div className="text-xs text-fg-muted">
              拖入 `.docx` / `.doc` / `.md` / `.pdf` / `.xlsx` 到此处
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => onOpenLocalFile(pane.id)}
                className="h-7 px-2.5 rounded-control vk-btn-primary text-ui-xs flex items-center gap-1"
              >
                <Upload className="w-3 h-3" />
                <span>打开文件</span>
              </button>
              <button
                type="button"
                data-testid={`pane-empty-bind-folder-${pane.id}`}
                onClick={() => onBindFolderToPane(pane.id)}
                className="h-7 px-2.5 rounded-control vk-btn-ghost text-ui-xs flex items-center gap-1"
              >
                <FolderOpen className="w-3 h-3" />
                <span>绑定文件夹切换</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenInternalDocModal(pane.id)}
                className="h-7 px-2.5 rounded-control vk-btn-ghost text-ui-xs flex items-center gap-1"
              >
                <FileText className="w-3 h-3" />
                <span>玄枢文档</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
