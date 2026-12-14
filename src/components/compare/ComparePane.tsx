import React, { useRef, useState } from 'react';
import {
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FilePlus,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  FolderTree,
  History,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Pin,
  PinOff,
  RefreshCw,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  CompareFileRef,
  CompareFilterGroupId,
  ComparePaneState,
  DecodedCompareDocument,
  PaneSearchResult,
  PinnedDirectoryItem,
} from '../../types/compare.ts';
import { extractDirLabel, stripOuterPathQuotes } from '../../utils/folderQueueEngine.ts';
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
  pinnedDirs: PinnedDirectoryItem[];
  recentDirs: string[];
  filterGroup: CompareFilterGroupId;
  nativeEngineOff?: boolean;
  nativeFailedReason?: string | null;
  onToggleNativeEngine?: (paneId: string) => void;
  onNativeAttachFailed?: (paneId: string, reason: string) => void;
  onFocusPane: (paneId: string) => void;
  onTogglePin: (paneId: string) => void;
  onStepFolder: (paneId: string, delta: number) => void;
  onSelectFolderIndex: (paneId: string, index: number) => void;
  onOpenLocalFile: (paneId: string) => void;
  onBindFolderToPane: (paneId: string) => void;
  onBindFolderPathToPane: (paneId: string, dirPath: string, includeSubdirs?: boolean) => void;
  onToggleIncludeSubdirs: (paneId: string, includeSubdirs: boolean) => void;
  onChangeFilterGroup: (paneId: string, filterGroup: CompareFilterGroupId) => void;
  onClearPaneError: (paneId: string) => void;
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
  pinnedDirs,
  recentDirs,
  filterGroup,
  nativeEngineOff = false,
  nativeFailedReason = null,
  onToggleNativeEngine,
  onNativeAttachFailed,
  onFocusPane,
  onTogglePin,
  onStepFolder,
  onSelectFolderIndex,
  onOpenLocalFile,
  onBindFolderToPane,
  onBindFolderPathToPane,
  onToggleIncludeSubdirs,
  onChangeFilterGroup,
  onClearPaneError,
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
  const [historyPopoverOpen, setHistoryPopoverOpen] = useState(false);
  const [morePopoverOpen, setMorePopoverOpen] = useState(false);
  const [paneFolderDraft, setPaneFolderDraft] = useState('');
  const filePickerRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    setPaneFolderDraft(pane.boundFolder?.dirPath || pane.activeFile?.parentDir || '');
  }, [pane.boundFolder?.dirPath, pane.activeFile?.parentDir]);

  const queue = pane.boundFolder;
  const queueTotal = queue?.entries.length ?? 0;
  const queuePos = queue && queue.currentIndex >= 0 ? queue.currentIndex + 1 : 0;
  const subFolders = queue?.subFolders ?? [];
  const showViewToggle = Boolean(decodedDoc?.nativePreviewAvailable && !nativeFailedReason);

  const quickDirCandidates = React.useMemo(() => {
    const seen = new Set<string>();
    const items: Array<{ path: string; label: string }> = [];
    for (const pin of pinnedDirs) {
      const key = pin.path.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ path: pin.path, label: pin.label });
    }
    for (const dir of recentDirs) {
      const key = dir.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ path: dir, label: extractDirLabel(dir) });
    }
    return items.slice(0, 10);
  }, [pinnedDirs, recentDirs]);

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
          ? 'bg-canvas-elevated/15'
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

      {/* 极简双层栏头：仅 2 行，无多余子条 */}
      <div className="border-b border-border-subtle vk-header-bar shrink-0 min-w-0">
        {/* 第 1 行：栏位 + Pin + 文件名 + 队列轮播 + 原生/内置切换 + 更多 */}
        <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
            <span
              className={`px-1.5 py-0.5 rounded text-ui-2xs font-mono shrink-0 ${
                isActive ? 'vk-seg-active text-brand-sky' : 'vk-pill-soft text-fg-muted'
              }`}
            >
              栏{paneIndex + 1}
            </span>

            <button
              type="button"
              data-testid={`pane-pin-${pane.id}`}
              aria-pressed={pane.isPinned}
              onClick={() => onTogglePin(pane.id)}
              title={pane.isPinned ? '取消锁定基准栏' : '锁定此栏（防止自动/同步替换）'}
              className={`h-6 w-6 shrink-0 flex items-center justify-center rounded-control transition-colors ${
                pane.isPinned
                  ? 'vk-seg-active text-brand-sky'
                  : 'vk-btn-ghost text-fg-muted'
              }`}
            >
              {pane.isPinned ? <Pin className="w-3 h-3" /> : <PinOff className="w-3 h-3" />}
            </button>

            <span
              className="text-xs font-medium text-fg-primary truncate flex-1 min-w-0"
              title={pane.activeFile?.path || queue?.dirPath || '空栏位'}
            >
              {pane.activeFile
                ? pane.activeFile.name
                : queue
                ? `${queue.dirLabel}（${queueTotal} 份）`
                : '未打开文档'}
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

          <div className="flex items-center gap-1 shrink-0">
            {queue && (
              <div
                data-testid={`pane-folder-carousel-${pane.id}`}
                className="inline-flex items-center gap-0.5 rounded-control vk-track px-1 h-6 max-w-full"
              >
                <button
                  type="button"
                  data-testid={`pane-prev-${pane.id}`}
                  disabled={queueTotal <= 1}
                  onClick={() => onStepFolder(pane.id, -1)}
                  title="上一份文档 (Alt+←)"
                  className="h-5 w-5 shrink-0 flex items-center justify-center rounded hover:bg-mist-hover text-fg-primary disabled:opacity-35"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>

                <Popover open={queuePopoverOpen} onOpenChange={setQueuePopoverOpen}>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      data-testid={`pane-queue-trigger-${pane.id}`}
                      className="h-5 px-1.5 rounded hover:bg-mist-hover text-ui-2xs font-mono text-fg-primary flex items-center gap-1 tabular-nums min-w-0 max-w-28"
                      title={`当前队列：${queue.dirPath}`}
                    >
                      <span className="truncate">{queue.dirLabel}</span>
                      <span className="text-brand-sky shrink-0">
                        {queuePos}/{queueTotal}
                      </span>
                      <ChevronDown className="w-2.5 h-2.5 shrink-0 text-fg-muted" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-72 p-2 space-y-1">
                    <div className="px-2 py-1 text-ui-2xs font-mono text-fg-muted truncate border-b border-border-subtle">
                      {queue.dirPath}
                    </div>
                    {queue.entries.length === 0 ? (
                      <div className="py-4 text-center text-ui-xs text-fg-muted">
                        目录下暂无直属匹配文档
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
                  title="下一份文档 (Alt+→)"
                  className="h-5 w-5 shrink-0 flex items-center justify-center rounded hover:bg-mist-hover text-fg-primary disabled:opacity-35"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {showViewToggle && (
              <button
                type="button"
                data-testid={`compare-switch-oss-view-${pane.id}`}
                onClick={() => onToggleNativeEngine?.(pane.id)}
                title={
                  nativeEngineOff
                    ? `切回原生预览 (${decodedDoc?.nativeHandlerName || 'Office/WPS'})`
                    : '若原生预览空白或需搜索高亮，可切到内置视图'
                }
                className="h-6 px-2 rounded-control vk-btn-ghost text-ui-2xs text-fg-secondary hover:text-brand-sky shrink-0"
              >
                {nativeEngineOff ? '原生' : '内置'}
              </button>
            )}

            {pane.externallyModified && (
              <button
                type="button"
                onClick={() => onReloadPaneFile(pane.id)}
                title="文件已变更，点击重新加载"
                className="h-6 px-1.5 rounded-control bg-intent-warning/20 text-intent-warning-fg text-ui-2xs flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" />
                <span>更新</span>
              </button>
            )}

            <Popover open={morePopoverOpen} onOpenChange={setMorePopoverOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  data-testid={`pane-more-btn-${pane.id}`}
                  title="更多视图与工具"
                  className="h-6 w-6 flex items-center justify-center rounded-control vk-btn-ghost text-fg-muted hover:text-fg-primary"
                >
                  <MoreHorizontal className="w-3.5 h-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-56 p-1.5 space-y-1">
                {pane.activeFile && (
                  <div className="px-2 py-1 flex items-center justify-between border-b border-border-subtle">
                    <span className="text-ui-xs text-fg-muted">视图缩放</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onChangeZoom(pane.id, -10)}
                        className="h-6 w-6 flex items-center justify-center rounded-control vk-btn-ghost"
                      >
                        <ZoomOut className="w-3 h-3" />
                      </button>
                      <span className="text-ui-xs font-mono tabular-nums w-9 text-center">
                        {pane.zoomPercent}%
                      </span>
                      <button
                        type="button"
                        onClick={() => onChangeZoom(pane.id, 10)}
                        className="h-6 w-6 flex items-center justify-center rounded-control vk-btn-ghost"
                      >
                        <ZoomIn className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                )}

                {queue && (
                  <button
                    type="button"
                    data-testid={`pane-subdirs-toggle-${pane.id}`}
                    aria-pressed={queue.includeSubdirs}
                    onClick={() => {
                      onToggleIncludeSubdirs(pane.id, !queue.includeSubdirs);
                      setMorePopoverOpen(false);
                    }}
                    className="w-full h-7 px-2 rounded-control vk-btn-ghost flex items-center justify-between text-ui-xs text-fg-secondary hover:text-fg-primary"
                  >
                    <span className="flex items-center gap-1.5">
                      <FolderTree className="w-3.5 h-3.5" />
                      <span>扫描含子目录</span>
                    </span>
                    <span className="text-ui-2xs text-brand-sky">
                      {queue.includeSubdirs ? '已开启' : '关闭'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onOpenLocalFile(pane.id);
                    setMorePopoverOpen(false);
                  }}
                  className="w-full h-7 px-2 rounded-control vk-btn-ghost flex items-center gap-1.5 text-ui-xs text-fg-secondary hover:text-fg-primary"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>打开单个本地文件</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onOpenInternalDocModal(pane.id);
                    setMorePopoverOpen(false);
                  }}
                  className="w-full h-7 px-2 rounded-control vk-btn-ghost flex items-center gap-1.5 text-ui-xs text-fg-secondary hover:text-fg-primary"
                >
                  <FilePlus className="w-3.5 h-3.5" />
                  <span>打开玄枢文档笔记</span>
                </button>

                {pane.activeFile?.sourceKind === 'local_file' && (
                  <button
                    type="button"
                    onClick={() => {
                      onRevealExternal(pane.activeFile!.path, true);
                      setMorePopoverOpen(false);
                    }}
                    className="w-full h-7 px-2 rounded-control vk-btn-ghost flex items-center gap-1.5 text-ui-xs text-fg-secondary hover:text-fg-primary"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>独立窗口打开</span>
                  </button>
                )}

                {pane.activeFile && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onPushToTask(pane.id, getSelectionOrPreview());
                        setMorePopoverOpen(false);
                      }}
                      className="w-full h-7 px-2 rounded-control vk-btn-ghost flex items-center gap-1.5 text-ui-xs text-fg-secondary hover:text-fg-primary"
                    >
                      <CheckSquare className="w-3.5 h-3.5" />
                      <span>摘录发送到待办</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onPushToDoc(pane.id, getSelectionOrPreview());
                        setMorePopoverOpen(false);
                      }}
                      className="w-full h-7 px-2 rounded-control vk-btn-ghost flex items-center gap-1.5 text-ui-xs text-fg-secondary hover:text-fg-primary"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>摘录生成玄枢文档</span>
                    </button>
                  </>
                )}
              </PopoverContent>
            </Popover>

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

        {/* 第 2 行：干净的独立目录条（仅 选文件夹 + 路径输入 + 确认 + 历史快选） */}
        <div className="px-2.5 py-1 border-t border-border-subtle flex items-center gap-1 min-w-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = stripOuterPathQuotes(paneFolderDraft);
              if (clean) onBindFolderPathToPane(pane.id, clean);
            }}
            className="flex items-center gap-1 min-w-0 flex-1"
          >
            <button
              type="button"
              data-testid={`pane-bind-folder-btn-${pane.id}`}
              onClick={() => onBindFolderToPane(pane.id)}
              title={`为第 ${paneIndex + 1} 栏选择文件夹`}
              className="h-6 w-6 shrink-0 flex items-center justify-center rounded-control vk-btn-ghost text-brand-sky hover:bg-mist-hover"
            >
              <FolderOpen className="w-3.5 h-3.5" />
            </button>
            <input
              type="text"
              value={paneFolderDraft}
              onChange={(e) => setPaneFolderDraft(e.target.value)}
              placeholder={`输入或粘贴栏 ${paneIndex + 1} 路径，回车直达...`}
              data-testid={`pane-inline-path-input-${pane.id}`}
              aria-label={`栏 ${paneIndex + 1} 独立目录路径`}
              className="flex-1 min-w-0 h-6 px-2 rounded-control vk-input text-ui-xs font-mono text-fg-secondary focus:text-fg-primary"
            />
            <button
              type="submit"
              data-testid={`pane-inline-path-go-${pane.id}`}
              disabled={!stripOuterPathQuotes(paneFolderDraft)}
              title="前往并绑定"
              className="h-6 w-6 shrink-0 flex items-center justify-center rounded-control vk-btn-ghost text-fg-muted hover:text-fg-primary disabled:opacity-35 disabled:pointer-events-none"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </form>

          {quickDirCandidates.length > 0 && (
            <Popover open={historyPopoverOpen} onOpenChange={setHistoryPopoverOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  data-testid={`pane-history-dir-btn-${pane.id}`}
                  title={`从最近/置顶目录快选至栏 ${paneIndex + 1}`}
                  className="h-6 w-6 shrink-0 flex items-center justify-center rounded-control vk-btn-ghost text-fg-muted hover:text-fg-primary"
                >
                  <History className="w-3.5 h-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 p-2 space-y-1">
                <div className="px-2 py-1 text-ui-2xs text-fg-muted border-b border-border-subtle">
                  最近 / 置顶目录 → 栏 {paneIndex + 1}
                </div>
                <div className="max-h-56 overflow-y-auto space-y-0.5">
                  {quickDirCandidates.map((item) => (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => {
                        onBindFolderPathToPane(pane.id, item.path);
                        setHistoryPopoverOpen(false);
                      }}
                      title={item.path}
                      className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-control text-left text-ui-xs hover:bg-mist-hover text-fg-secondary hover:text-fg-primary"
                    >
                      <span className="truncate font-medium shrink-0 max-w-28">{item.label}</span>
                      <span className="truncate font-mono text-ui-2xs text-fg-muted flex-1 text-right">
                        {item.path}
                      </span>
                    </button>
                  ))}
                </div>
              </PopoverContent>
            </Popover>
          )}
        </div>
      </div>

      {/* 栏主体内容区 */}
      <div className="flex-1 min-h-0 overflow-hidden relative">
        {pane.loadStatus === 'loading' ? (
          <div className="h-full flex items-center justify-center text-xs text-fg-muted gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-brand-sky" />
            <span>正在打开文档...</span>
          </div>
        ) : pane.loadStatus === 'error' && pane.loadError ? (
          <div
            data-testid={`pane-error-card-${pane.id}`}
            className="h-full flex flex-col items-center justify-center p-6 text-center space-y-3"
          >
            <div className="text-xs text-intent-danger-fg max-w-md break-words">
              {pane.loadError}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => onBindFolderToPane(pane.id)}
                className="h-7 px-3 rounded-control vk-btn-primary text-ui-xs flex items-center gap-1"
              >
                <FolderOpen className="w-3 h-3" />
                <span>重新选择文件夹</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenLocalFile(pane.id)}
                className="h-7 px-3 rounded-control vk-btn-ghost text-ui-xs"
              >
                选择单个文件
              </button>
              <button
                type="button"
                onClick={() => onClearPaneError(pane.id)}
                className="h-7 px-3 rounded-control vk-btn-ghost text-ui-xs text-fg-muted"
              >
                返回
              </button>
            </div>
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
            nativeEngineOff={nativeEngineOff}
            nativeFailedReason={nativeFailedReason}
            onNativeAttachFailed={(reason) => onNativeAttachFailed?.(pane.id, reason)}
            onEnsureFallbackView={onEnsureFallbackView ? () => onEnsureFallbackView(pane.id) : undefined}
            onRequestIndex={onRequestIndex ? () => onRequestIndex(pane.id) : undefined}
            onConvertDocxToPdf={onConvertDocxToPdf ? () => onConvertDocxToPdf(pane.id) : undefined}
            onRevealExternal={onRevealExternal}
            onScrollRatioChange={onScrollRatioChange}
            registerScrollContainer={registerScrollContainer}
          />
        ) : queue && queueTotal === 0 ? (
          <div
            data-testid={`pane-empty-queue-${pane.id}`}
            className="h-full overflow-y-auto p-6 flex flex-col items-center justify-center"
          >
            <div className="w-full max-w-lg rounded-panel vk-tile p-5 space-y-4">
              <div className="space-y-1">
                <div className="text-sm font-medium text-fg-primary">
                  {subFolders.length > 0
                    ? `当前目录下暂无直属文档，检测到 ${subFolders.length} 个子文件夹`
                    : '当前目录与筛选条件下暂无匹配文档'}
                </div>
                <div className="text-ui-xs font-mono text-fg-muted break-all">
                  {queue.dirPath}
                </div>
              </div>

              {subFolders.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-ui-xs text-fg-secondary">点击子文件夹直接进入：</div>
                  <div className="max-h-52 overflow-y-auto grid grid-cols-2 gap-1.5">
                    {subFolders.slice(0, 40).map((sub, sIdx) => (
                      <button
                        key={sub.path}
                        type="button"
                        data-testid={`pane-subfolder-item-${pane.id}-${sIdx}`}
                        onClick={() => onBindFolderPathToPane(pane.id, sub.path)}
                        title={sub.path}
                        className="h-8 px-2.5 rounded-control vk-btn-ghost flex items-center gap-1.5 text-left text-ui-xs text-fg-primary hover:text-brand-sky min-w-0"
                      >
                        <Folder className="w-3.5 h-3.5 text-intent-amber shrink-0" />
                        <span className="truncate">{sub.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {subFolders.length > 0 && !queue.includeSubdirs && (
                  <button
                    type="button"
                    data-testid={`pane-empty-scan-subdirs-${pane.id}`}
                    onClick={() => onToggleIncludeSubdirs(pane.id, true)}
                    className="h-7 px-3 rounded-control vk-btn-primary text-ui-xs flex items-center gap-1.5"
                  >
                    <FolderTree className="w-3.5 h-3.5" />
                    <span>扫描全部子目录文档</span>
                  </button>
                )}
                {filterGroup !== 'all' && (
                  <button
                    type="button"
                    onClick={() => onChangeFilterGroup(pane.id, 'all')}
                    className="h-7 px-3 rounded-control vk-btn-ghost text-ui-xs text-brand-sky"
                  >
                    显示全部格式
                  </button>
                )}
                <button
                  type="button"
                  data-testid={`pane-empty-bind-folder-${pane.id}`}
                  onClick={() => onBindFolderToPane(pane.id)}
                  className="h-7 px-3 rounded-control vk-btn-ghost text-ui-xs flex items-center gap-1"
                >
                  <FolderOpen className="w-3 h-3" />
                  <span>重选文件夹</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLocalFile(pane.id)}
                  className="h-7 px-3 rounded-control vk-btn-ghost text-ui-xs flex items-center gap-1"
                >
                  <Upload className="w-3 h-3" />
                  <span>打开文件</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-3">
            <FileSpreadsheet className="w-8 h-8 text-fg-muted/50" />
            <div className="text-xs text-fg-muted">
              点击上方文件夹或粘贴路径即可左右切换对比文档
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                data-testid={`pane-empty-bind-folder-${pane.id}`}
                onClick={() => onBindFolderToPane(pane.id)}
                className="h-7 px-3 rounded-control vk-btn-primary text-ui-xs flex items-center gap-1.5"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>选择文件夹</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenLocalFile(pane.id)}
                className="h-7 px-2.5 rounded-control vk-btn-ghost text-ui-xs flex items-center gap-1"
              >
                <Upload className="w-3 h-3" />
                <span>打开文件</span>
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
