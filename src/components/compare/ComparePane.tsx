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
  ListTree,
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
import { COMPARE_ZOOM_POLICY } from './formatRegistry.ts';
import {
  normalizeZoomMode,
  resolveEffectiveZoomPercent,
} from '../../utils/compareZoomEngine.ts';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/Popover.tsx';
import { CompareDirectoryBreadcrumbs } from './CompareDirectoryBreadcrumbs.tsx';
import { CompareDocumentBody } from './CompareDocumentBody.tsx';
import { supportsNativePdfPlugin, type PdfViewEngineMode } from './ComparePdfView.tsx';
import type { ExcelViewMode } from './CompareExcelView.tsx';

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
  onNativeAttachFailed?: (paneId: string, reason: string, timedOut?: boolean) => void;
  onFocusPane: (paneId: string) => void;
  onTogglePin: (paneId: string) => void;
  onStepFolder: (paneId: string, delta: number) => void;
  onSelectFolderIndex: (paneId: string, index: number) => void;
  siblingCount?: number;
  siblingIndex?: number;
  onStepSiblingFolder?: (paneId: string, delta: number) => void;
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
  onResetZoomFitWidth?: (paneId: string) => void;
  fittedZoomPercent?: number;
  onFittedZoomChange?: (paneId: string, fittedPercent: number) => void;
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
  siblingCount = 0,
  siblingIndex = -1,
  onStepSiblingFolder,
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
  onResetZoomFitWidth,
  fittedZoomPercent,
  onFittedZoomChange,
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
  const [pathPopoverOpen, setPathPopoverOpen] = useState(false);
  const [morePopoverOpen, setMorePopoverOpen] = useState(false);
  const [paneFolderDraft, setPaneFolderDraft] = useState('');
  const [pdfViewMode, setPdfViewMode] = useState<PdfViewEngineMode>('pdfjs');
  const [pdfTotalPages, setPdfTotalPages] = useState<number>(0);
  const [tabularViewMode, setTabularViewMode] = useState<ExcelViewMode>('native');
  const [showOutline, setShowOutline] = useState(false);
  const filePickerRef = useRef<HTMLInputElement>(null);
  const bodyWheelHostRef = useRef<HTMLDivElement>(null);
  const onChangeZoomRef = useRef(onChangeZoom);
  onChangeZoomRef.current = onChangeZoom;

  React.useEffect(() => {
    setPaneFolderDraft(pane.boundFolder?.dirPath || pane.activeFile?.parentDir || '');
  }, [pane.boundFolder?.dirPath, pane.activeFile?.parentDir]);

  React.useEffect(() => {
    setPdfViewMode('pdfjs');
    setPdfTotalPages(0);
    setTabularViewMode('native');
    setShowOutline(false);
  }, [decodedDoc?.fileRef.path, decodedDoc?.loadedAtMs]);

  React.useEffect(() => {
    const len = decodedDoc?.pdfPages?.length ?? 0;
    if (len > 0) {
      setPdfTotalPages((prev) => (prev > 0 ? prev : len));
    }
  }, [decodedDoc?.pdfPages?.length]);

  const queue = pane.boundFolder;
  const queueTotal = queue?.entries.length ?? 0;
  const queuePos = queue && queue.currentIndex >= 0 ? queue.currentIndex + 1 : 0;
  const subFolders = queue?.subFolders ?? [];
  const showViewToggle = Boolean(decodedDoc?.nativePreviewAvailable && !nativeFailedReason);
  const isNativeRendered = Boolean(showViewToggle && !nativeEngineOff);
  const isPdfActive = Boolean(decodedDoc?.decoderKind === 'pdf' && !isNativeRendered);
  const isTabularActive = Boolean(decodedDoc?.decoderKind === 'tabular' && !isNativeRendered);
  const zoomMode = normalizeZoomMode(pane.zoomMode);
  const effectiveZoom = resolveEffectiveZoomPercent(
    { zoomMode, zoomPercent: pane.zoomPercent },
    fittedZoomPercent,
    COMPARE_ZOOM_POLICY
  );

  React.useEffect(() => {
    const el = bodyWheelHostRef.current;
    if (!el || !pane.activeFile) return;
    const handleWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      if (isNativeRendered) return;
      e.preventDefault();
      if (e.deltaY === 0) return;
      onChangeZoomRef.current(
        pane.id,
        e.deltaY > 0 ? -COMPARE_ZOOM_POLICY.stepPercent : COMPARE_ZOOM_POLICY.stepPercent
      );
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [pane.id, pane.activeFile, isNativeRendered]);
  const nativePdfSupported = supportsNativePdfPlugin();
  const effectivePdfTotal = pdfTotalPages || decodedDoc?.pdfPages?.length || 0;
  const canConvertOfficePdf = Boolean(
    decodedDoc?.decoderKind === 'docx' &&
      decodedDoc.fileRef.sourceKind === 'local_file' &&
      onConvertDocxToPdf
  );
  const currentDirDisplay = queue?.dirPath || pane.activeFile?.parentDir || '';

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

      {/* 统一单行极简栏头（全格式等高对齐，零多余堆叠横条） */}
      <div className="h-9 px-2 border-b border-border-subtle vk-header-bar flex items-center justify-between gap-1.5 shrink-0 min-w-0">
        {/* 左侧：栏号 + Pin + 文档标题 + 命中提示 */}
        <div className="flex items-center gap-1 min-w-0 flex-1 overflow-hidden">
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
              pane.isPinned ? 'vk-seg-active text-brand-sky' : 'vk-btn-ghost text-fg-muted'
            }`}
          >
            {pane.isPinned ? <Pin className="w-3 h-3" /> : <PinOff className="w-3 h-3" />}
          </button>

          <span
            className="text-xs font-medium text-fg-primary truncate flex-1 min-w-0"
            title={pane.activeFile?.path || currentDirDisplay || '空栏位'}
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

        {/* 右侧：队列轮播 + 路径/目录弹层 + 单一视图控制 + 更多 + 最大化 + 关闭 */}
        <div className="flex items-center gap-0.5 shrink-0">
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
                className="h-5 w-4 shrink-0 flex items-center justify-center rounded hover:bg-mist-hover text-fg-primary disabled:opacity-35"
              >
                <ChevronLeft className="w-3 h-3" />
              </button>

              <Popover open={queuePopoverOpen} onOpenChange={setQueuePopoverOpen}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    data-testid={`pane-queue-trigger-${pane.id}`}
                    className="h-5 px-1 rounded hover:bg-mist-hover text-ui-2xs font-mono text-fg-primary flex items-center gap-1 tabular-nums min-w-0 max-w-28"
                    title={`当前队列：${queue.dirPath}`}
                  >
                    <span className="truncate">{queue.dirLabel}</span>
                    <span className="text-brand-sky shrink-0">
                      {queuePos}/{queueTotal}
                    </span>
                    <ChevronDown className="w-2.5 h-2.5 shrink-0 text-fg-muted" />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-80 p-2.5 space-y-2">
                  <CompareDirectoryBreadcrumbs
                    dirPath={queue.dirPath}
                    parentDir={queue.parentDir}
                    subFolders={subFolders}
                    onNavigateDir={(targetDir) => {
                      onBindFolderPathToPane(pane.id, targetDir);
                      setQueuePopoverOpen(false);
                    }}
                    testIdPrefix={`pane-queue-nav-${pane.id}`}
                  />

                  <div className="pt-1 border-t border-border-subtle">
                    <div className="px-1 pb-1 text-ui-2xs text-fg-muted flex items-center justify-between">
                      <span>当前目录文档</span>
                      <span className="font-mono tabular-nums">{queue.entries.length}</span>
                    </div>
                    {queue.entries.length === 0 ? (
                      <div className="py-3 text-center text-ui-xs text-fg-muted">
                        {subFolders.length > 0 ? '请选择上方下级目录或返回上级' : '目录下暂无匹配文档'}
                      </div>
                    ) : (
                      <div className="max-h-52 overflow-y-auto vk-compare-scroll space-y-0.5">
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
                  </div>
                </PopoverContent>
              </Popover>

              <button
                type="button"
                data-testid={`pane-next-${pane.id}`}
                disabled={queueTotal <= 1}
                onClick={() => onStepFolder(pane.id, 1)}
                title="下一份文档 (Alt+→)"
                className="h-5 w-4 shrink-0 flex items-center justify-center rounded hover:bg-mist-hover text-fg-primary disabled:opacity-35"
              >
                <ChevronRight className="w-3 h-3" />
              </button>
            </div>
          )}

          {siblingCount > 1 && siblingIndex >= 0 && onStepSiblingFolder && (
            <div
              className="flex items-center gap-0.5 rounded-control bg-canvas-elevated border border-border-default px-0.5 py-0.5 shrink-0"
              title={`同级文件夹 ${siblingIndex + 1}/${siblingCount}`}
            >
              <button
                type="button"
                data-testid={`pane-prev-sibling-btn-${pane.id}`}
                onClick={() => onStepSiblingFolder(pane.id, -1)}
                title="上一个同级文件夹"
                className="h-5 w-4 flex items-center justify-center rounded hover:bg-mist-hover text-fg-primary active:scale-95 transition-transform"
              >
                <ChevronLeft className="w-3 h-3" />
              </button>
              <Folder className="w-3 h-3 text-intent-amber shrink-0" />
              <button
                type="button"
                data-testid={`pane-next-sibling-btn-${pane.id}`}
                onClick={() => onStepSiblingFolder(pane.id, 1)}
                title="下一个同级文件夹"
                className="h-5 w-4 flex items-center justify-center rounded hover:bg-mist-hover text-fg-primary active:scale-95 transition-transform"
              >
                <ChevronRight className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* 按需目录路径弹层：替代原先常驻占行的黑色路径输入栏 */}
          <Popover open={pathPopoverOpen} onOpenChange={setPathPopoverOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                data-testid={`pane-path-popover-btn-${pane.id}`}
                title={
                  currentDirDisplay
                    ? `当前路径：${currentDirDisplay}（点击切换/粘贴路径）`
                    : `为第 ${paneIndex + 1} 栏绑定目录或粘贴路径`
                }
                className="h-6 w-6 shrink-0 flex items-center justify-center rounded-control vk-btn-ghost text-brand-sky hover:bg-mist-hover"
              >
                <FolderOpen className="w-3.5 h-3.5" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-ui-2xs text-fg-muted">
                <span>栏 {paneIndex + 1} 独立目录 / 路径</span>
                <div className="flex items-center gap-1">
                  {queue && (
                    <button
                      type="button"
                      data-testid={`pane-subdirs-toggle-${pane.id}`}
                      aria-pressed={queue.includeSubdirs}
                      onClick={() => onToggleIncludeSubdirs(pane.id, !queue.includeSubdirs)}
                      className={`h-5 px-1.5 rounded text-ui-2xs flex items-center gap-1 ${
                        queue.includeSubdirs ? 'vk-seg-active text-brand-sky' : 'vk-btn-ghost text-fg-muted'
                      }`}
                    >
                      <FolderTree className="w-3 h-3" />
                      <span>子目录</span>
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid={`pane-bind-folder-btn-${pane.id}`}
                    onClick={() => {
                      setPathPopoverOpen(false);
                      onBindFolderToPane(pane.id);
                    }}
                    className="h-5 px-1.5 rounded vk-btn-primary text-ui-2xs"
                  >
                    浏览...
                  </button>
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = stripOuterPathQuotes(paneFolderDraft);
                  if (clean) {
                    onBindFolderPathToPane(pane.id, clean);
                    setPathPopoverOpen(false);
                  }
                }}
                className="flex items-center gap-1"
              >
                <input
                  type="text"
                  value={paneFolderDraft}
                  onChange={(e) => setPaneFolderDraft(e.target.value)}
                  placeholder={`输入或粘贴栏 ${paneIndex + 1} 文件夹/文件路径...`}
                  data-testid={`pane-inline-path-input-${pane.id}`}
                  aria-label={`栏 ${paneIndex + 1} 独立目录路径`}
                  className="flex-1 min-w-0 h-7 px-2 rounded-control vk-input text-ui-xs font-mono text-fg-primary"
                />
                <button
                  type="submit"
                  data-testid={`pane-inline-path-go-${pane.id}`}
                  disabled={!stripOuterPathQuotes(paneFolderDraft)}
                  className="h-7 px-2.5 rounded-control vk-btn-primary text-ui-xs shrink-0 disabled:opacity-35"
                >
                  前往
                </button>
              </form>

              {currentDirDisplay && (
                <div className="pt-1 border-t border-border-subtle">
                  <CompareDirectoryBreadcrumbs
                    dirPath={currentDirDisplay}
                    parentDir={queue?.parentDir}
                    subFolders={subFolders}
                    onNavigateDir={(targetDir) => {
                      onBindFolderPathToPane(pane.id, targetDir);
                      setPathPopoverOpen(false);
                    }}
                    testIdPrefix={`pane-path-nav-${pane.id}`}
                  />
                </div>
              )}

              {quickDirCandidates.length > 0 && (
                <div className="space-y-1 pt-1 border-t border-border-subtle">
                  <div className="text-ui-2xs text-fg-muted">最近 / 置顶目录</div>
                  <div className="max-h-44 overflow-y-auto vk-compare-scroll space-y-0.5">
                    {quickDirCandidates.map((item) => (
                      <button
                        key={item.path}
                        type="button"
                        onClick={() => {
                          onBindFolderPathToPane(pane.id, item.path);
                          setPathPopoverOpen(false);
                        }}
                        title={item.path}
                        className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded-control text-left text-ui-xs hover:bg-mist-hover text-fg-secondary hover:text-fg-primary"
                      >
                        <span className="truncate font-medium shrink-0 max-w-28">{item.label}</span>
                        <span className="truncate font-mono text-ui-2xs text-fg-muted flex-1 text-right">
                          {item.path}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </PopoverContent>
          </Popover>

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

          {/* 100% 对称：全格式控制项统一收拢于结构化「···」抽屉，确保任意格式栏头零偏移/零堆叠 */}
          <Popover open={morePopoverOpen} onOpenChange={setMorePopoverOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                data-testid={`pane-more-btn-${pane.id}`}
                title="视图切换、缩放与文档工具"
                className="h-6 w-6 flex items-center justify-center rounded-control vk-btn-ghost text-fg-muted hover:text-fg-primary"
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-60 p-2 space-y-1.5">
              {showViewToggle && (
                <div className="pb-1.5 border-b border-border-subtle flex items-center justify-between gap-2">
                  <span className="text-ui-xs text-fg-muted">预览引擎</span>
                  <button
                    type="button"
                    data-testid={`compare-switch-oss-view-${pane.id}`}
                    onClick={() => {
                      onToggleNativeEngine?.(pane.id);
                      setMorePopoverOpen(false);
                    }}
                    className="h-6 px-2 rounded-control vk-btn-ghost text-ui-xs text-brand-sky"
                  >
                    {nativeEngineOff ? '切回原生视图' : '切为内置视图'}
                  </button>
                </div>
              )}

              {isPdfActive && (
                <div className="pb-1.5 border-b border-border-subtle space-y-1.5">
                  {pdfViewMode !== 'native' && effectivePdfTotal > 0 && (
                    <div className="flex items-center justify-between">
                      <span className="text-ui-xs text-fg-muted">PDF 页码</span>
                      <div className="inline-flex items-center gap-1 rounded-control vk-track px-1 h-6">
                        <button
                          type="button"
                          disabled={pane.activePageNumber <= 1}
                          onClick={() =>
                            onChangePageNumber(pane.id, Math.max(1, pane.activePageNumber - 1))
                          }
                          className="h-5 w-5 flex items-center justify-center rounded hover:bg-mist-hover disabled:opacity-35"
                        >
                          <ChevronLeft className="w-3 h-3" />
                        </button>
                        <span className="text-ui-xs font-mono tabular-nums px-1">
                          {Math.min(pane.activePageNumber, effectivePdfTotal)}/{effectivePdfTotal}
                        </span>
                        <button
                          type="button"
                          disabled={pane.activePageNumber >= effectivePdfTotal}
                          onClick={() =>
                            onChangePageNumber(
                              pane.id,
                              Math.min(effectivePdfTotal, pane.activePageNumber + 1)
                            )
                          }
                          className="h-5 w-5 flex items-center justify-center rounded hover:bg-mist-hover disabled:opacity-35"
                        >
                          <ChevronRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-ui-xs text-fg-muted shrink-0">PDF 引擎</span>
                    <div className="flex items-center gap-0.5 rounded-control vk-track p-0.5">
                      <button
                        type="button"
                        data-testid={`compare-pdf-mode-pdfjs-${pane.id}`}
                        onClick={() => setPdfViewMode('pdfjs')}
                        className={`h-5 px-1.5 rounded text-ui-2xs ${
                          pdfViewMode === 'pdfjs' ? 'vk-seg-active text-fg-primary font-medium' : 'text-fg-muted'
                        }`}
                      >
                        PDF.js
                      </button>
                      {nativePdfSupported && (
                        <button
                          type="button"
                          data-testid={`compare-pdf-mode-native-${pane.id}`}
                          onClick={() => setPdfViewMode('native')}
                          className={`h-5 px-1.5 rounded text-ui-2xs ${
                            pdfViewMode === 'native' ? 'vk-seg-active text-fg-primary font-medium' : 'text-fg-muted'
                          }`}
                        >
                          原生
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid={`compare-pdf-mode-text-${pane.id}`}
                        onClick={() => {
                          setPdfViewMode('text');
                          if (!decodedDoc?.indexed) onRequestIndex?.(pane.id);
                        }}
                        className={`h-5 px-1.5 rounded text-ui-2xs ${
                          pdfViewMode === 'text' ? 'vk-seg-active text-fg-primary font-medium' : 'text-fg-muted'
                        }`}
                      >
                        文本
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {isTabularActive && (
                <div className="pb-1.5 border-b border-border-subtle flex items-center justify-between gap-2">
                  <span className="text-ui-xs text-fg-muted">表格视图</span>
                  <button
                    type="button"
                    data-testid={`compare-excel-mode-toggle-${pane.id}`}
                    onClick={() => {
                      const next = tabularViewMode === 'native' ? 'search_grid' : 'native';
                      setTabularViewMode(next);
                      if (next === 'search_grid' && !decodedDoc?.indexed) onRequestIndex?.(pane.id);
                    }}
                    className="h-6 px-2 rounded-control vk-btn-ghost text-ui-xs text-brand-sky"
                  >
                    {tabularViewMode === 'native' ? '切至检索定位表' : '切回原生工作簿'}
                  </button>
                </div>
              )}

              {pane.activeFile && (
                <div className="pb-1.5 flex items-center justify-between gap-2 border-b border-border-subtle">
                  <span className="text-ui-xs text-fg-muted shrink-0">视图缩放</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      data-testid={`compare-pane-zoom-out-${pane.id}`}
                      onClick={() => onChangeZoom(pane.id, -COMPARE_ZOOM_POLICY.stepPercent)}
                      disabled={zoomMode === 'manual' && effectiveZoom <= COMPARE_ZOOM_POLICY.minPercent}
                      title={`缩小 (Ctrl+滚轮，最小 ${COMPARE_ZOOM_POLICY.minPercent}%)`}
                      className="h-6 w-6 flex items-center justify-center rounded-control vk-btn-ghost disabled:opacity-35"
                    >
                      <ZoomOut className="w-3 h-3" />
                    </button>
                    <span
                      data-testid={`compare-pane-zoom-label-${pane.id}`}
                      className="text-ui-xs font-mono tabular-nums min-w-14 text-center"
                    >
                      {zoomMode === 'fit_width'
                        ? typeof fittedZoomPercent === 'number'
                          ? `适宽 ${fittedZoomPercent}%`
                          : '适宽'
                        : `${effectiveZoom}%`}
                    </span>
                    <button
                      type="button"
                      data-testid={`compare-pane-zoom-in-${pane.id}`}
                      onClick={() => onChangeZoom(pane.id, COMPARE_ZOOM_POLICY.stepPercent)}
                      disabled={zoomMode === 'manual' && effectiveZoom >= COMPARE_ZOOM_POLICY.maxPercent}
                      title={`放大 (Ctrl+滚轮，最大 ${COMPARE_ZOOM_POLICY.maxPercent}%)`}
                      className="h-6 w-6 flex items-center justify-center rounded-control vk-btn-ghost disabled:opacity-35"
                    >
                      <ZoomIn className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      data-testid={`compare-pane-zoom-fit-${pane.id}`}
                      aria-pressed={zoomMode === 'fit_width'}
                      onClick={() => onResetZoomFitWidth?.(pane.id)}
                      title="自适应栏目宽度"
                      className={`h-6 px-1.5 rounded-control text-ui-2xs shrink-0 transition-colors ${
                        zoomMode === 'fit_width'
                          ? 'bg-brand-sky/15 text-brand-sky font-medium'
                          : 'vk-btn-ghost text-fg-secondary hover:text-fg-primary'
                      }`}
                    >
                      适宽
                    </button>
                  </div>
                </div>
              )}

              {decodedDoc && (decodedDoc.decoderKind === 'docx' || decodedDoc.outline.length > 0) && !isNativeRendered && (
                <button
                  type="button"
                  onClick={() => {
                    const next = !showOutline;
                    setShowOutline(next);
                    if (next && !decodedDoc.indexed) onRequestIndex?.(pane.id);
                    setMorePopoverOpen(false);
                  }}
                  className="w-full h-7 px-2 rounded-control vk-btn-ghost flex items-center justify-between text-ui-xs text-fg-secondary hover:text-fg-primary"
                >
                  <span className="flex items-center gap-1.5">
                    <ListTree className="w-3.5 h-3.5" />
                    <span>文档大纲</span>
                  </span>
                  <span className="text-ui-2xs text-brand-sky">{showOutline ? '已展开' : '关闭'}</span>
                </button>
              )}

              {canConvertOfficePdf && (
                <button
                  type="button"
                  disabled={convertingToPdf}
                  data-testid={`compare-docx-to-pdf-${pane.id}`}
                  onClick={() => {
                    onConvertDocxToPdf?.(pane.id);
                    setMorePopoverOpen(false);
                  }}
                  className="w-full h-7 px-2 rounded-control vk-btn-ghost flex items-center gap-1.5 text-ui-xs text-brand-sky disabled:opacity-50"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{convertingToPdf ? '正在生成 PDF...' : '转为 Office 印刷 PDF'}</span>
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

      {/* 栏主体内容区 */}
      <div ref={bodyWheelHostRef} className="flex-1 min-h-0 overflow-hidden relative">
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
            zoomMode={zoomMode}
            fittedZoomPercent={fittedZoomPercent}
            onFittedPercentChange={(fitted) => onFittedZoomChange?.(pane.id, fitted)}
            activeSheetIndex={pane.activeSheetIndex}
            onChangeSheetIndex={(idx) => onChangeSheetIndex(pane.id, idx)}
            activePageNumber={pane.activePageNumber}
            onChangePageNumber={(pg) => onChangePageNumber(pane.id, pg)}
            pdfViewMode={pdfViewMode}
            onPdfTotalPagesChange={setPdfTotalPages}
            tabularViewMode={tabularViewMode}
            showOutline={showOutline}
            searchQuery={searchQuery}
            searchMatches={searchResult?.matches || []}
            nativeSuspended={nativeSuspended}
            nativeEngineOff={nativeEngineOff}
            nativeFailedReason={nativeFailedReason}
            onNativeAttachFailed={(reason, timedOut) => onNativeAttachFailed?.(pane.id, reason, timedOut)}
            onEnsureFallbackView={onEnsureFallbackView ? () => onEnsureFallbackView(pane.id) : undefined}
            onRequestIndex={onRequestIndex ? () => onRequestIndex(pane.id) : undefined}
            onRevealExternal={onRevealExternal}
            onScrollRatioChange={onScrollRatioChange}
            registerScrollContainer={registerScrollContainer}
          />
        ) : queue && queueTotal === 0 ? (
          <div
            data-testid={`pane-empty-queue-${pane.id}`}
            className="h-full overflow-y-auto vk-compare-scroll p-6 flex flex-col items-center justify-center"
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
                <CompareDirectoryBreadcrumbs
                  dirPath={queue.dirPath}
                  parentDir={queue.parentDir}
                  hideSubFolders
                  onNavigateDir={(targetDir) => onBindFolderPathToPane(pane.id, targetDir)}
                  testIdPrefix={`pane-empty-nav-${pane.id}`}
                />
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
              点击下方选择文件夹或直接粘贴路径，立即开启左右切换对比
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const clean = stripOuterPathQuotes(paneFolderDraft);
                if (clean) onBindFolderPathToPane(pane.id, clean);
              }}
              className="w-full max-w-sm flex items-center gap-1.5"
            >
              <input
                type="text"
                value={paneFolderDraft}
                onChange={(e) => setPaneFolderDraft(e.target.value)}
                placeholder={`粘贴或输入栏 ${paneIndex + 1} 路径，回车直达...`}
                className="flex-1 min-w-0 h-7 px-2.5 rounded-control vk-input text-ui-xs font-mono text-fg-primary"
              />
              <button
                type="submit"
                disabled={!stripOuterPathQuotes(paneFolderDraft)}
                className="h-7 px-2.5 rounded-control vk-btn-primary text-ui-xs shrink-0 disabled:opacity-35"
              >
                前往
              </button>
            </form>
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
