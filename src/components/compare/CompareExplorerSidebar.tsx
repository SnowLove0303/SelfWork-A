import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUp,
  ChevronDown,
  Columns2,
  ExternalLink,
  Folder,
  FolderOpen,
  FolderPlus,
  PanelLeftClose,
  Pin,
  PinOff,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type {
  CompareFileRef,
  CompareFilterGroupId,
  ExplorerPaneSlotState,
  PinnedDirectoryItem,
} from '../../types/compare.ts';
import { COMPARE_FILTER_GROUPS, resolveFormatSpec } from './formatRegistry.ts';
import {
  directoryEntryToFileRef,
  extractDirLabel,
  isIgnoredTempFileName,
  matchesFilterGroup,
  sortCompareFileRefs,
  stripOuterPathQuotes,
} from '../../utils/folderQueueEngine.ts';
import { isDesktopTauriRuntime } from '../../services/compareBridge.ts';
import { Select } from '../ui/Select.tsx';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/Popover.tsx';
import { CompareDirectoryBreadcrumbs } from './CompareDirectoryBreadcrumbs.tsx';

interface CompareExplorerSidebarProps {
  width: number;
  isResizing: boolean;
  slots: ExplorerPaneSlotState[];
  paneTitles: string[];
  panesPinned: boolean[];
  activePaneFilePaths: (string | null)[];
  activeSlotIdx: number;
  dualMode: boolean;
  pinnedDirs: PinnedDirectoryItem[];
  recentDirs: string[];
  onSelectSlotIdx: (idx: number) => void;
  onToggleDualMode: () => void;
  onSyncDirToAllPanes: (dirPath: string) => void;
  onChangeFilterGroupForPane: (paneIdx: number, group: CompareFilterGroupId) => void;
  onNavigateDirForPane: (paneIdx: number, dirPath: string) => void;
  onPickDirectoryNativeForPane: (paneIdx: number) => void;
  onImportBrowserDirectoryForPane: (paneIdx: number, files: FileList) => void;
  onTogglePinDir: (dirPath: string) => void;
  onOpenFileInPane: (fileRef: CompareFileRef, targetPaneIdx?: number) => void;
  onBindFolderToPane: (dirPath: string, targetPaneIdx?: number) => void;
  onRevealInExplorer: (filePath: string) => void;
  onCollapse: () => void;
}

interface ExplorerSlotPanelProps {
  paneIndex: number;
  paneTitle: string;
  panePinned: boolean;
  activeFilePath: string | null;
  slot: ExplorerPaneSlotState;
  visiblePaneCount: number;
  isPrimaryPanel: boolean;
  isDualSplit: boolean;
  pinnedDirs: PinnedDirectoryItem[];
  recentDirs: string[];
  onFocusSlot: () => void;
  onChangeFilterGroup: (group: CompareFilterGroupId) => void;
  onNavigateDir: (dirPath: string) => void;
  onPickDirectoryNative: () => void;
  onSyncDirToAllPanes?: (dirPath: string) => void;
  onTriggerBrowserDir?: () => void;
  onTogglePinDir: (dirPath: string) => void;
  onOpenFileInPane: (fileRef: CompareFileRef, targetPaneIdx?: number) => void;
  onBindFolderToPane: (dirPath: string, targetPaneIdx?: number) => void;
  onRevealInExplorer: (filePath: string) => void;
}

const ExplorerSlotPanel: React.FC<ExplorerSlotPanelProps> = ({
  paneIndex,
  paneTitle,
  panePinned,
  activeFilePath,
  slot,
  visiblePaneCount,
  isPrimaryPanel,
  isDualSplit,
  pinnedDirs,
  recentDirs,
  onFocusSlot,
  onChangeFilterGroup,
  onNavigateDir,
  onPickDirectoryNative,
  onSyncDirToAllPanes,
  onTriggerBrowserDir,
  onTogglePinDir,
  onOpenFileInPane,
  onBindFolderToPane,
  onRevealInExplorer,
}) => {
  const [pathDraft, setPathDraft] = useState(slot.currentDir);
  const [dirPopoverOpen, setDirPopoverOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const isDesktop = isDesktopTauriRuntime();

  useEffect(() => {
    setPathDraft(slot.currentDir);
  }, [slot.currentDir]);

  const isCurrentPinned = Boolean(
    slot.currentDir &&
      pinnedDirs.some((p) => p.path.toLowerCase() === slot.currentDir.toLowerCase())
  );

  const kwLower = keyword.trim().toLowerCase();
  const dirFolders = slot.entries.filter(
    (e) => e.isDir && (!kwLower || e.name.toLowerCase().includes(kwLower))
  );
  const visibleFiles = sortCompareFileRefs(
    slot.entries
      .filter((e) => !e.isDir && !isIgnoredTempFileName(e.name))
      .filter((e) => matchesFilterGroup(e.ext || e.name, slot.filterGroup))
      .filter((e) => !kwLower || e.name.toLowerCase().includes(kwLower))
      .map(directoryEntryToFileRef),
    'name_asc'
  );

  const currentDirLabel = slot.currentDir ? extractDirLabel(slot.currentDir) : '未选目录';

  return (
    <div
      data-testid={`compare-explorer-panel-${slot.paneId}`}
      onPointerDown={onFocusSlot}
      className="flex-1 min-h-0 flex flex-col overflow-hidden"
    >
      {/* 拆分双树模式下显示所属栏标识条 */}
      {isDualSplit && (
        <div className="px-2 py-1 border-b border-border-subtle vk-header-bar flex items-center justify-between gap-1 shrink-0 min-w-0">
          <div className="flex items-center gap-1 min-w-0">
            <span className="text-ui-xs font-medium text-brand-sky shrink-0">
              {paneTitle}
            </span>
            <span
              className="text-ui-xs font-mono text-fg-muted truncate"
              title={slot.currentDir || '未选目录'}
            >
              · {currentDirLabel}
            </span>
          </div>
          <button
            type="button"
            onClick={onPickDirectoryNative}
            title={`为 ${paneTitle} 选择目录`}
            className="h-5 w-5 shrink-0 flex items-center justify-center rounded-control vk-btn-ghost text-fg-muted hover:text-brand-sky"
          >
            <FolderOpen className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* 精简目录选择器 + 筛选行：告别截断长路径输入框与杂乱胶囊墙 */}
      <div className="px-2 py-2 space-y-1.5 border-b border-border-subtle shrink-0">
        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            disabled={!slot.parentDir}
            onClick={() => slot.parentDir && onNavigateDir(slot.parentDir)}
            title="上级目录"
            className="h-7 w-7 shrink-0 flex items-center justify-center rounded-control vk-btn-ghost disabled:opacity-35 disabled:pointer-events-none"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>

          <Popover open={dirPopoverOpen} onOpenChange={setDirPopoverOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                data-testid={
                  isPrimaryPanel
                    ? 'compare-explorer-dir-popover-btn'
                    : `compare-explorer-dir-popover-btn-${slot.paneId}`
                }
                title={slot.currentDir || `选择 ${paneTitle} 文件夹或粘贴路径`}
                className="flex-1 min-w-0 h-7 px-2 rounded-control vk-btn flex items-center justify-between gap-1.5 text-ui-xs"
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <FolderOpen className="w-3.5 h-3.5 text-brand-sky shrink-0" />
                  <span className="truncate font-medium text-fg-primary">
                    {slot.currentDir ? currentDirLabel : '选择目录...'}
                  </span>
                </span>
                <ChevronDown className="w-3 h-3 text-fg-muted shrink-0" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-80 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-ui-2xs text-fg-muted">
                <span>{paneTitle} 目录地址</span>
                <div className="flex items-center gap-1">
                  {slot.currentDir && (
                    <>
                      <button
                        type="button"
                        onClick={() => onTogglePinDir(slot.currentDir)}
                        className={`h-5 px-1.5 rounded text-ui-2xs flex items-center gap-1 ${
                          isCurrentPinned
                            ? 'vk-seg-active text-brand-sky'
                            : 'vk-btn-ghost text-fg-muted'
                        }`}
                      >
                        {isCurrentPinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
                        <span>{isCurrentPinned ? '已置顶' : '置顶'}</span>
                      </button>
                      {onSyncDirToAllPanes && (
                        <button
                          type="button"
                          data-testid="compare-explorer-sync-all-btn"
                          onClick={() => {
                            onSyncDirToAllPanes(slot.currentDir);
                            setDirPopoverOpen(false);
                          }}
                          className="h-5 px-1.5 rounded vk-btn-ghost text-ui-2xs flex items-center gap-1"
                          title="将当前目录同步到所有未锁定栏"
                        >
                          <ArrowLeftRight className="w-3 h-3" />
                          <span>同步各栏</span>
                        </button>
                      )}
                    </>
                  )}
                  <button
                    type="button"
                    data-testid={isPrimaryPanel ? 'compare-pick-dir-btn' : undefined}
                    onClick={() => {
                      setDirPopoverOpen(false);
                      onPickDirectoryNative();
                    }}
                    className="h-5 px-2 rounded vk-btn-primary text-ui-2xs"
                  >
                    浏览...
                  </button>
                  {!isDesktop && onTriggerBrowserDir && (
                    <button
                      type="button"
                      data-testid={isPrimaryPanel ? 'compare-browser-dir-btn' : undefined}
                      onClick={() => {
                        onFocusSlot();
                        setDirPopoverOpen(false);
                        onTriggerBrowserDir();
                      }}
                      className="h-5 px-1.5 rounded vk-btn-ghost text-ui-2xs"
                      title="浏览器目录选择"
                    >
                      <FolderPlus className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = stripOuterPathQuotes(pathDraft);
                  if (clean) {
                    onNavigateDir(clean);
                    setDirPopoverOpen(false);
                  }
                }}
                className="flex items-center gap-1"
              >
                <input
                  type="text"
                  value={pathDraft}
                  onChange={(e) => setPathDraft(e.target.value)}
                  placeholder={`粘贴${paneTitle}目录路径回车直达...`}
                  data-testid={
                    isPrimaryPanel
                      ? 'compare-explorer-path-input'
                      : `compare-explorer-path-input-${slot.paneId}`
                  }
                  className="flex-1 min-w-0 h-7 px-2 rounded-control vk-input text-ui-xs font-mono text-fg-primary"
                />
                <button
                  type="submit"
                  className="h-7 px-2.5 rounded-control vk-btn-primary text-ui-xs shrink-0"
                >
                  前往
                </button>
              </form>

              {(pinnedDirs.length > 0 || recentDirs.length > 0) && (
                <div className="space-y-1 pt-1 border-t border-border-subtle">
                  <div className="text-ui-2xs text-fg-muted">置顶与最近目录</div>
                  <div className="max-h-44 overflow-y-auto vk-compare-scroll space-y-0.5">
                    {pinnedDirs.map((pin) => (
                      <div key={pin.path} className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onNavigateDir(pin.path);
                            setDirPopoverOpen(false);
                          }}
                          title={pin.path}
                          className="flex-1 min-w-0 flex items-center justify-between gap-2 px-2 py-1 rounded-control text-left text-ui-xs hover:bg-mist-hover text-fg-primary"
                        >
                          <span className="truncate font-medium flex items-center gap-1">
                            <Pin className="w-2.5 h-2.5 text-brand-sky shrink-0" />
                            <span>{pin.label}</span>
                          </span>
                          <span className="truncate font-mono text-ui-2xs text-fg-muted">
                            {pin.path}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onTogglePinDir(pin.path)}
                          aria-label={`移除置顶 ${pin.label}`}
                          className="h-6 w-6 flex items-center justify-center rounded-control text-fg-muted hover:text-intent-danger shrink-0"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                    {recentDirs
                      .filter(
                        (dir) => !pinnedDirs.some((p) => p.path.toLowerCase() === dir.toLowerCase())
                      )
                      .slice(0, 8)
                      .map((dir) => (
                        <button
                          key={dir}
                          type="button"
                          onClick={() => {
                            onNavigateDir(dir);
                            setDirPopoverOpen(false);
                          }}
                          title={dir}
                          className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded-control text-left text-ui-xs hover:bg-mist-hover text-fg-secondary hover:text-fg-primary"
                        >
                          <span className="truncate font-medium shrink-0 max-w-28">
                            {extractDirLabel(dir)}
                          </span>
                          <span className="truncate font-mono text-ui-2xs text-fg-muted flex-1 text-right">
                            {dir}
                          </span>
                        </button>
                      ))}
                  </div>
                </div>
              )}
            </PopoverContent>
          </Popover>

          {slot.currentDir && (
            <button
              type="button"
              onClick={() => onNavigateDir(slot.currentDir)}
              title="刷新目录"
              className="h-7 w-7 shrink-0 flex items-center justify-center rounded-control vk-btn-ghost"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${slot.loading ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 min-w-0">
          <div className="w-24 shrink-0">
            <Select
              value={slot.filterGroup}
              onValueChange={(v) => onChangeFilterGroup(v as CompareFilterGroupId)}
              options={COMPARE_FILTER_GROUPS.map((g) => ({ value: g.id, label: g.label }))}
              triggerClassName="h-7 px-2 text-ui-xs"
              ariaLabel={`${paneTitle} 文档格式筛选`}
              testId={
                isPrimaryPanel
                  ? 'compare-explorer-filter-select'
                  : `compare-explorer-filter-select-${slot.paneId}`
              }
            />
          </div>
          <div className="relative flex-1 min-w-0">
            <Search className="w-3 h-3 text-fg-muted absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索文件名..."
              className="w-full h-7 pl-6 pr-2 rounded-control vk-input text-ui-xs"
            />
          </div>
        </div>

        {slot.currentDir && (
          <CompareDirectoryBreadcrumbs
            dirPath={slot.currentDir}
            parentDir={slot.parentDir}
            showUpButton={false}
            hideSubFolders
            onNavigateDir={onNavigateDir}
            testIdPrefix={
              isPrimaryPanel ? 'compare-explorer-nav' : `compare-explorer-nav-${slot.paneId}`
            }
          />
        )}
      </div>

      {/* 目录树与文档列表 */}
      <div className="flex-1 overflow-y-auto vk-compare-scroll p-1.5 space-y-0.5 min-h-0">
        {slot.error && (
          <div className="p-2 rounded-control border border-intent-danger/30 bg-intent-danger/10 text-ui-xs text-intent-danger-fg break-all">
            {slot.error}
          </div>
        )}

        {!slot.currentDir && !slot.error && slot.entries.length === 0 && (
          <div className="p-3 text-ui-xs text-fg-muted leading-relaxed">
            为 <span className="text-fg-secondary font-medium">{paneTitle}</span>{' '}
            选择文件夹后将自动联动右侧 <span className="text-fg-secondary font-medium">{paneTitle}</span>{' '}
            打开对比文档。
          </div>
        )}

        {dirFolders.map((folder) => (
          <div
            key={folder.path}
            className="group flex items-center justify-between gap-1 px-1.5 h-7 rounded-item hover:bg-mist-hover text-ui-xs text-fg-secondary"
          >
            <button
              type="button"
              onClick={() => onNavigateDir(folder.path)}
              className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
              title={`进入 ${folder.path}`}
            >
              <Folder className="w-3.5 h-3.5 text-intent-amber shrink-0" />
              <span className="truncate">{folder.name}</span>
            </button>
            <button
              type="button"
              onClick={() => onBindFolderToPane(folder.path, paneIndex)}
              title={`绑定此子文件夹到 ${paneTitle}`}
              className="opacity-0 group-hover:opacity-100 px-1.5 h-5 rounded-control vk-btn-ghost text-ui-2xs text-brand-sky shrink-0 transition-opacity"
            >
              绑栏{paneIndex + 1}
            </button>
          </div>
        ))}

        {visibleFiles.map((file) => {
          const spec = resolveFormatSpec(file.ext || file.name);
          const isCurrentlyOpen = Boolean(activeFilePath && activeFilePath === file.path);
          return (
            <div
              key={file.id}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('application/x-selfwork-compare-file', JSON.stringify(file));
                e.dataTransfer.effectAllowed = 'copy';
              }}
              className={`group flex items-center justify-between gap-1 px-1.5 py-1 rounded-item text-ui-xs transition-colors ${
                isCurrentlyOpen
                  ? 'vk-seg-active text-fg-primary font-medium'
                  : 'hover:bg-mist-hover text-fg-secondary'
              }`}
            >
              <button
                type="button"
                onClick={() => onOpenFileInPane(file, panePinned ? undefined : paneIndex)}
                className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
                title={file.name}
              >
                <span className="w-8 shrink-0 text-center font-mono text-ui-2xs px-1 rounded vk-pill-soft">
                  {spec.badgeText}
                </span>
                <span className="truncate text-fg-primary">{file.name}</span>
              </button>
              <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 shrink-0 transition-opacity">
                {Array.from({ length: visiblePaneCount }, (_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onOpenFileInPane(file, idx)}
                    title={`在第 ${idx + 1} 栏打开`}
                    className="h-5 min-w-count-min px-1 rounded-control vk-btn-ghost text-ui-2xs font-mono hover:text-brand-sky"
                  >
                    {idx + 1}
                  </button>
                ))}
                {file.sourceKind === 'local_file' && (
                  <button
                    type="button"
                    onClick={() => onRevealInExplorer(file.path)}
                    title="在系统资源管理器中定位"
                    className="h-5 w-5 flex items-center justify-center rounded-control vk-btn-ghost"
                  >
                    <ExternalLink className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {slot.currentDir && !slot.loading && !slot.error && dirFolders.length === 0 && visibleFiles.length === 0 && (
          <div className="p-3 text-ui-xs text-fg-muted space-y-1.5">
            <p>当前筛选下暂无匹配文档。</p>
            {slot.filterGroup !== 'all' && (
              <button
                type="button"
                onClick={() => onChangeFilterGroup('all')}
                className="px-2 py-1 rounded-control vk-btn-ghost text-brand-sky"
              >
                显示全部文件
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export const CompareExplorerSidebar: React.FC<CompareExplorerSidebarProps> = ({
  width,
  isResizing,
  slots,
  paneTitles,
  panesPinned,
  activePaneFilePaths,
  activeSlotIdx,
  dualMode,
  pinnedDirs,
  recentDirs,
  onSelectSlotIdx,
  onToggleDualMode,
  onSyncDirToAllPanes,
  onChangeFilterGroupForPane,
  onNavigateDirForPane,
  onPickDirectoryNativeForPane,
  onImportBrowserDirectoryForPane,
  onTogglePinDir,
  onOpenFileInPane,
  onBindFolderToPane,
  onRevealInExplorer,
  onCollapse,
}) => {
  const dirInputRef = useRef<HTMLInputElement>(null);

  const visiblePaneCount = Math.max(1, slots.length);
  const safeActiveIdx = Math.max(0, Math.min(activeSlotIdx, visiblePaneCount - 1));

  const dualSlotIndices = React.useMemo(() => {
    if (!dualMode || visiblePaneCount < 2) return [safeActiveIdx];
    const secondaryIdx = safeActiveIdx > 0 ? safeActiveIdx : 1;
    return [0, secondaryIdx];
  }, [dualMode, safeActiveIdx, visiblePaneCount]);

  return (
    <aside
      data-testid="compare-explorer-sidebar"
      style={{ width }}
      className={`h-full flex flex-col vk-sidebar-surface vk-seam-r shrink-0 min-w-0 select-none ${
        isResizing ? '' : 'transition-[width] duration-150 ease-out'
      }`}
    >
      {/* 顶部合并 Strip 1：分栏页签 + 双树 / 同步 / 选目录 / 折叠 */}
      <div className="h-header border-b border-border-subtle vk-header-bar px-2 flex items-center justify-between gap-1 shrink-0 min-w-0">
        <div
          role="tablist"
          aria-label="分栏独立目录记忆"
          className="vk-track p-0.5 flex items-center gap-0.5 min-w-0 overflow-x-auto"
        >
          {slots.map((slot, idx) => {
            const isSelected = idx === safeActiveIdx;
            const hasDir = Boolean(slot.currentDir);
            return (
              <button
                key={slot.paneId}
                type="button"
                role="tab"
                data-testid={`compare-explorer-tab-pane-${idx + 1}`}
                aria-selected={isSelected}
                onClick={() => onSelectSlotIdx(idx)}
                title={
                  hasDir
                    ? `${paneTitles[idx] || `栏 ${idx + 1}`}：${slot.currentDir}`
                    : `切换到 ${paneTitles[idx] || `栏 ${idx + 1}`}`
                }
                className={`h-6 px-2 rounded-control text-ui-xs flex items-center gap-1 shrink-0 transition-colors ${
                  isSelected
                    ? 'vk-seg-active text-fg-primary font-medium'
                    : 'vk-btn-ghost text-fg-muted hover:text-fg-primary'
                }`}
              >
                <span>栏{idx + 1}</span>
                {hasDir && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      isSelected ? 'bg-brand-sky' : 'bg-fg-muted'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {visiblePaneCount >= 2 && (
            <button
              type="button"
              data-testid="compare-explorer-dual-toggle-btn"
              aria-pressed={dualMode}
              onClick={onToggleDualMode}
              title={dualMode ? '切回单页签浏览' : '拆分双树：同时显示两栏目录'}
              className={`h-7 w-7 flex items-center justify-center rounded-control transition-colors ${
                dualMode
                  ? 'vk-seg-active text-brand-sky'
                  : 'text-fg-muted hover:text-fg-primary hover:bg-mist-hover'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onCollapse}
            title="收起资源管理器"
            className="h-7 w-7 flex items-center justify-center rounded-control text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors"
          >
            <PanelLeftClose className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 隐藏浏览器文件夹兜底输入 */}
      <input
        ref={dirInputRef}
        type="file"
        multiple
        // @ts-expect-error non-standard webkitdirectory attribute for folder selection in Chromium
        webkitdirectory=""
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onImportBrowserDirectoryForPane(safeActiveIdx, e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* 单栏模式 或 拆分双树模式复用同一 ExplorerSlotPanel */}
      <div className="flex-1 min-h-0 flex flex-col divide-y divide-border-subtle overflow-hidden">
        {dualSlotIndices.map((slotIdx) => {
          const slot = slots[slotIdx];
          if (!slot) return null;
          return (
            <ExplorerSlotPanel
              key={slot.paneId}
              paneIndex={slotIdx}
              paneTitle={paneTitles[slotIdx] || `栏 ${slotIdx + 1}`}
              panePinned={Boolean(panesPinned[slotIdx])}
              activeFilePath={activePaneFilePaths[slotIdx] ?? null}
              slot={slot}
              visiblePaneCount={visiblePaneCount}
              isPrimaryPanel={slotIdx === safeActiveIdx}
              isDualSplit={dualMode && dualSlotIndices.length > 1}
              pinnedDirs={pinnedDirs}
              recentDirs={recentDirs}
              onFocusSlot={() => onSelectSlotIdx(slotIdx)}
              onChangeFilterGroup={(g) => onChangeFilterGroupForPane(slotIdx, g)}
              onNavigateDir={(d) => onNavigateDirForPane(slotIdx, d)}
              onPickDirectoryNative={() => onPickDirectoryNativeForPane(slotIdx)}
              onSyncDirToAllPanes={onSyncDirToAllPanes}
              onTriggerBrowserDir={() => dirInputRef.current?.click()}
              onTogglePinDir={onTogglePinDir}
              onOpenFileInPane={onOpenFileInPane}
              onBindFolderToPane={onBindFolderToPane}
              onRevealInExplorer={onRevealInExplorer}
            />
          );
        })}
      </div>
    </aside>
  );
};
