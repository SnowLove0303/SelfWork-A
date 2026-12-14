import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUp,
  ChevronRight,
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
  Upload,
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
} from '../../utils/folderQueueEngine.ts';
import { Select } from '../ui/Select.tsx';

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
  onImportBrowserFilesForPane: (paneIdx: number, files: FileList) => void;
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
  onTogglePinDir,
  onOpenFileInPane,
  onBindFolderToPane,
  onRevealInExplorer,
}) => {
  const [pathDraft, setPathDraft] = useState(slot.currentDir);
  const [keyword, setKeyword] = useState('');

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

  const currentDirLabel = slot.currentDir ? extractDirLabel(slot.currentDir) : '未选择目录';

  return (
    <div
      data-testid={`compare-explorer-panel-${slot.paneId}`}
      onPointerDown={onFocusSlot}
      className="flex-1 min-h-0 flex flex-col overflow-hidden"
    >
      {/* 拆分双树模式下显示所属栏标识条 */}
      {isDualSplit && (
        <div className="px-2 py-1 border-b border-border-subtle vk-panel-header flex items-center justify-between gap-1 shrink-0 min-w-0">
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
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={onPickDirectoryNative}
              title={`为 ${paneTitle} 选择目录`}
              className="h-5 w-5 flex items-center justify-center rounded-control vk-btn-ghost text-fg-muted hover:text-fg-primary"
            >
              <FolderOpen className="w-3 h-3" />
            </button>
            {slot.currentDir && (
              <button
                type="button"
                data-testid={`compare-split-bind-self-${slot.paneId}`}
                onClick={() => onBindFolderToPane(slot.currentDir, paneIndex)}
                className="px-1.5 h-5 rounded-control vk-btn-ghost text-brand-sky text-ui-xs shrink-0"
                title={`将当前浏览目录绑定为 ${paneTitle} 的队列`}
              >
                绑本栏
              </button>
            )}
          </div>
        </div>
      )}

      {/* 地址栏 + 筛选栏 */}
      <div className="p-2 space-y-1.5 border-b border-border-subtle shrink-0">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = pathDraft.trim();
            if (trimmed) onNavigateDir(trimmed);
          }}
          className="flex items-center gap-1"
        >
          <button
            type="button"
            disabled={!slot.parentDir}
            onClick={() => slot.parentDir && onNavigateDir(slot.parentDir)}
            title="返回上级目录"
            className="h-7 w-7 shrink-0 flex items-center justify-center rounded-control vk-btn-ghost disabled:opacity-35 disabled:pointer-events-none"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <input
            type="text"
            value={pathDraft}
            onChange={(e) => setPathDraft(e.target.value)}
            placeholder={`输入${paneTitle}目录路径回车直达...`}
            data-testid={
              isPrimaryPanel
                ? 'compare-explorer-path-input'
                : `compare-explorer-path-input-${slot.paneId}`
            }
            className="flex-1 min-w-0 h-7 px-2 rounded-control vk-input text-ui-xs font-mono text-fg-primary"
          />
          <button
            type="submit"
            title="前往此路径"
            className="h-7 w-7 shrink-0 flex items-center justify-center rounded-control vk-btn-ghost text-fg-secondary hover:text-fg-primary"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </form>

        <div className="flex items-center gap-1 min-w-0">
          <div className="w-28 shrink-0">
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
              placeholder="筛选文件..."
              className="w-full h-7 pl-6 pr-2 rounded-control vk-input text-ui-xs"
            />
          </div>
          {slot.currentDir && (
            <button
              type="button"
              onClick={() => onTogglePinDir(slot.currentDir)}
              title={isCurrentPinned ? '取消置顶目录' : '置顶为常用目录'}
              className="h-7 w-7 shrink-0 flex items-center justify-center rounded-control vk-btn-ghost"
            >
              {isCurrentPinned ? (
                <PinOff className="w-3.5 h-3.5 text-brand-sky" />
              ) : (
                <Pin className="w-3.5 h-3.5 text-fg-muted" />
              )}
            </button>
          )}
        </div>

        {/* 将当前所浏览目录一键绑定到指定对比栏（实现独立多文件夹队列切换） */}
        {slot.currentDir && (
          <div className="flex items-center justify-between gap-1 pt-0.5">
            <div className="flex items-center gap-1 min-w-0 flex-1 overflow-x-auto">
              <span className="text-ui-2xs text-fg-muted shrink-0">绑至</span>
              {Array.from({ length: visiblePaneCount }, (_, idx) => (
                <button
                  key={idx}
                  type="button"
                  data-testid={
                    isPrimaryPanel
                      ? `compare-bind-pane-${idx + 1}-btn`
                      : `compare-split-bind-pane-${paneIndex + 1}-${idx + 1}-btn`
                  }
                  aria-current={idx === paneIndex ? 'true' : undefined}
                  onClick={() => onBindFolderToPane(slot.currentDir, idx)}
                  className={`h-6 px-2 rounded-control text-ui-xs shrink-0 transition-colors ${
                    idx === paneIndex
                      ? 'vk-seg-active text-fg-primary font-medium'
                      : 'vk-btn-ghost text-fg-secondary hover:text-fg-primary'
                  }`}
                  title={`将目录「${slot.currentDir}」绑定到第 ${idx + 1} 栏并左右切换查看`}
                >
                  栏 {idx + 1}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => onNavigateDir(slot.currentDir)}
              title="刷新当前目录"
              className="h-7 w-7 shrink-0 flex items-center justify-center rounded-control vk-btn-ghost"
            >
              <RefreshCw className={`w-3 h-3 ${slot.loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        )}
      </div>

      {/* 常用/最近目录快速跳转 */}
      {!isDualSplit && (pinnedDirs.length > 0 || recentDirs.length > 0) && (
        <div className="px-2 py-1.5 border-b border-border-subtle space-y-1 shrink-0 max-h-28 overflow-y-auto">
          {pinnedDirs.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {pinnedDirs.map((pin) => (
                <div
                  key={pin.path}
                  className="inline-flex items-center max-w-full rounded-control vk-btn-ghost px-1.5 h-6 text-ui-xs gap-1"
                >
                  <button
                    type="button"
                    onClick={() => onNavigateDir(pin.path)}
                    title={pin.path}
                    className="truncate max-w-pill-max text-fg-secondary hover:text-fg-primary flex items-center gap-1"
                  >
                    <Pin className="w-2.5 h-2.5 text-brand-sky shrink-0" />
                    <span className="truncate">{pin.label}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onTogglePinDir(pin.path)}
                    aria-label={`移除置顶 ${pin.label}`}
                    className="text-fg-muted hover:text-intent-danger"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
          {recentDirs.length > 0 && pinnedDirs.length === 0 && (
            <div className="flex flex-wrap gap-1">
              {recentDirs.slice(0, 4).map((dir) => {
                const seg = extractDirLabel(dir);
                return (
                  <button
                    key={dir}
                    type="button"
                    onClick={() => onNavigateDir(dir)}
                    title={dir}
                    className="h-6 px-1.5 rounded-control vk-btn-ghost text-ui-xs text-fg-muted hover:text-fg-primary truncate max-w-pill-max"
                  >
                    {seg}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 目录树与文档队列列表 */}
      <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5 min-h-0">
        {slot.error && (
          <div className="p-2 rounded-control border border-intent-danger/30 bg-intent-danger/10 text-ui-xs text-intent-danger-fg break-all">
            {slot.error}
          </div>
        )}

        {!slot.currentDir && !slot.error && slot.entries.length === 0 && (
          <div className="p-3 text-ui-xs text-fg-muted leading-relaxed">
            为 <span className="text-fg-secondary font-medium">{paneTitle}</span>{' '}
            选择文件夹或输入路径，进入含文档目录后将自动联动绑定右侧{' '}
            <span className="text-fg-secondary font-medium">{paneTitle}</span>。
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
              title={`将该子文件夹绑定到 ${paneTitle}`}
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
                title={
                  panePinned
                    ? `${file.name}（${paneTitle} 已锁定，将自动打开至其余未锁定栏）`
                    : `${file.name}（点击在 ${paneTitle} 中打开，或拖拽至任意对比栏）`
                }
              >
                <span className="w-8 shrink-0 text-center font-mono text-ui-2xs px-1 rounded vk-tag-chip">
                  {spec.badgeText}
                </span>
                <span className="truncate text-fg-primary group-hover:text-fg-primary">
                  {file.name}
                </span>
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
            <p>当前筛选下暂无匹配的文档。</p>
            {slot.filterGroup !== 'all' && (
              <button
                type="button"
                onClick={() => onChangeFilterGroup('all')}
                className="px-2 py-1 rounded-control vk-btn-ghost text-brand-sky"
              >
                切换为显示全部文件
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
  onImportBrowserFilesForPane,
  onTogglePinDir,
  onOpenFileInPane,
  onBindFolderToPane,
  onRevealInExplorer,
  onCollapse,
}) => {
  const dirInputRef = useRef<HTMLInputElement>(null);
  const filesInputRef = useRef<HTMLInputElement>(null);

  const visiblePaneCount = Math.max(1, slots.length);
  const safeActiveIdx = Math.max(0, Math.min(activeSlotIdx, visiblePaneCount - 1));
  const activeSlot = slots[safeActiveIdx];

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
      {/* 顶部标题栏 */}
      <div className="h-header border-b border-border-subtle vk-header-bar px-2.5 flex items-center justify-between gap-1 shrink-0 min-w-0">
        <span className="text-ui-md font-medium text-fg-primary truncate pl-0.5">
          目录资源管理器
        </span>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => filesInputRef.current?.click()}
            title={`选择本地文件加入 ${paneTitles[safeActiveIdx] || '当前栏'}`}
            className="h-7 w-7 flex items-center justify-center rounded-control text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onPickDirectoryNativeForPane.bind(null, safeActiveIdx)}
            title={`打开本地文件夹到 ${paneTitles[safeActiveIdx] || '当前栏'}`}
            data-testid="compare-pick-dir-btn"
            className="h-7 w-7 flex items-center justify-center rounded-control text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => dirInputRef.current?.click()}
            title="浏览器目录选择（Web 兼容）"
            data-testid="compare-browser-dir-btn"
            className="h-7 w-7 flex items-center justify-center rounded-control text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onCollapse}
            title="折叠资源管理器"
            className="h-7 w-7 flex items-center justify-center rounded-control text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors"
          >
            <PanelLeftClose className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 分栏目录记忆页签 + 双栏同显 / 同步全栏控制条 */}
      <div className="px-2 py-1.5 border-b border-border-subtle flex items-center justify-between gap-1 shrink-0 min-w-0">
        <div
          role="tablist"
          aria-label="分栏独立目录记忆"
          className="vk-seg-track p-0.5 flex items-center gap-0.5 min-w-0 flex-1 overflow-x-auto"
        >
          {slots.map((slot, idx) => {
            const isSelected = idx === safeActiveIdx;
            const label = slot.currentDir ? extractDirLabel(slot.currentDir) : '';
            return (
              <button
                key={slot.paneId}
                type="button"
                role="tab"
                data-testid={`compare-explorer-tab-pane-${idx + 1}`}
                aria-selected={isSelected}
                onClick={() => onSelectSlotIdx(idx)}
                title={
                  label
                    ? `${paneTitles[idx] || `栏 ${idx + 1}`}：${slot.currentDir}`
                    : `切换到 ${paneTitles[idx] || `栏 ${idx + 1}`} 独立目录`
                }
                className={`h-6 px-2 rounded-control text-ui-xs flex items-center gap-1 shrink-0 transition-colors ${
                  isSelected
                    ? 'vk-seg-active text-fg-primary font-medium'
                    : 'vk-btn-ghost text-fg-muted hover:text-fg-primary'
                }`}
              >
                <span>栏 {idx + 1}</span>
                {label && (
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
              title={dualMode ? '切回单栏目录页签视图' : '拆分双树：同时查看两栏各自目录'}
              className={`h-6 px-1.5 rounded-control text-ui-xs flex items-center gap-1 transition-colors ${
                dualMode
                  ? 'vk-seg-active text-brand-sky font-medium'
                  : 'vk-btn-ghost text-fg-muted hover:text-fg-primary'
              }`}
            >
              <Columns2 className="w-3 h-3 shrink-0" />
              <span>双树</span>
            </button>
          )}
          <button
            type="button"
            data-testid="compare-explorer-sync-all-btn"
            disabled={!activeSlot?.currentDir}
            onClick={() => activeSlot?.currentDir && onSyncDirToAllPanes(activeSlot.currentDir)}
            title="将当前目录同步到所有未锁定对比栏"
            className="h-6 px-1.5 rounded-control vk-btn-ghost text-ui-xs flex items-center gap-1 text-fg-muted hover:text-fg-primary disabled:opacity-35 disabled:pointer-events-none"
          >
            <ArrowLeftRight className="w-3 h-3 shrink-0" />
            <span>同步</span>
          </button>
        </div>
      </div>

      {/* 隐藏浏览器文件/文件夹兜底输入 */}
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
      <input
        ref={filesInputRef}
        type="file"
        multiple
        accept=".md,.markdown,.txt,.docx,.doc,.pdf,.xlsx,.xls,.csv"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onImportBrowserFilesForPane(safeActiveIdx, e.target.files);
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
