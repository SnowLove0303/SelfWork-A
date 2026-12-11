import React, { useState, useRef } from 'react';
import {
  ArrowUp,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  PanelLeftClose,
  Pin,
  PinOff,
  RefreshCw,
  Search,
  Upload,
  ExternalLink,
  X,
} from 'lucide-react';
import type {
  CompareFileRef,
  CompareFilterGroupId,
  DirectoryEntryItem,
  PinnedDirectoryItem,
} from '../../types/compare.ts';
import {
  COMPARE_FILTER_GROUPS,
  resolveFormatSpec,
} from './formatRegistry.ts';
import {
  directoryEntryToFileRef,
  isIgnoredTempFileName,
  matchesFilterGroup,
  sortCompareFileRefs,
} from '../../utils/folderQueueEngine.ts';
import { Select } from '../ui/Select.tsx';

interface CompareExplorerSidebarProps {
  width: number;
  isResizing: boolean;
  currentDir: string;
  parentDir: string | null;
  entries: DirectoryEntryItem[];
  loading: boolean;
  error: string | null;
  filterGroup: CompareFilterGroupId;
  pinnedDirs: PinnedDirectoryItem[];
  recentDirs: string[];
  activePaneIndex: number;
  visiblePaneCount: number;
  onChangeFilterGroup: (group: CompareFilterGroupId) => void;
  onNavigateDir: (dirPath: string) => void;
  onPickDirectoryNative: () => void;
  onImportBrowserDirectory: (files: FileList) => void;
  onImportBrowserFiles: (files: FileList) => void;
  onTogglePinDir: (dirPath: string) => void;
  onOpenFileInPane: (fileRef: CompareFileRef, targetPaneIdx?: number) => void;
  onBindFolderToPane: (dirPath: string, targetPaneIdx?: number) => void;
  onRevealInExplorer: (path: string) => void;
  onCollapse: () => void;
}

function formatBytesShort(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const CompareExplorerSidebar: React.FC<CompareExplorerSidebarProps> = ({
  width,
  isResizing,
  currentDir,
  parentDir,
  entries,
  loading,
  error,
  filterGroup,
  pinnedDirs,
  recentDirs,
  activePaneIndex,
  visiblePaneCount,
  onChangeFilterGroup,
  onNavigateDir,
  onPickDirectoryNative,
  onImportBrowserDirectory,
  onImportBrowserFiles,
  onTogglePinDir,
  onOpenFileInPane,
  onBindFolderToPane,
  onRevealInExplorer,
  onCollapse,
}) => {
  const [pathDraft, setPathDraft] = useState(currentDir);
  const [keyword, setKeyword] = useState('');
  const dirInputRef = useRef<HTMLInputElement>(null);
  const filesInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    setPathDraft(currentDir);
  }, [currentDir]);

  const isCurrentPinned = Boolean(
    currentDir && pinnedDirs.some((p) => p.path.toLowerCase() === currentDir.toLowerCase())
  );

  const kwLower = keyword.trim().toLowerCase();
  const dirFolders = entries.filter(
    (e) => e.isDir && (!kwLower || e.name.toLowerCase().includes(kwLower))
  );

  const visibleFiles = sortCompareFileRefs(
    entries
      .filter((e) => !e.isDir)
      .filter((e) => !isIgnoredTempFileName(e.name))
      .filter((e) => matchesFilterGroup(e.ext || e.name, filterGroup))
      .filter((e) => !kwLower || e.name.toLowerCase().includes(kwLower))
      .map(directoryEntryToFileRef),
    'name_asc'
  );

  const handlePathSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pathDraft.trim().replace(/^["']|["']$/g, '');
    if (cleaned) {
      onNavigateDir(cleaned);
    }
  };

  return (
    <aside
      data-testid="compare-explorer-sidebar"
      style={{ width }}
      className={`h-full flex flex-col vk-sidebar-surface vk-seam-r shrink-0 min-w-0 select-none ${
        isResizing ? '' : 'transition-[width] duration-150 ease-out'
      }`}
    >
      {/* 顶栏对齐 h-header */}
      <div className="h-header border-b border-border-subtle vk-header-bar px-2.5 flex items-center justify-between gap-1 shrink-0 min-w-0">
        <span className="text-ui-md font-medium text-fg-primary truncate pl-0.5">
          目录资源管理器
        </span>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => filesInputRef.current?.click()}
            title="选择本地文件（跨平台兼容）"
            className="h-7 w-7 flex items-center justify-center rounded-control text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onPickDirectoryNative}
            title="选择文件夹路径"
            data-testid="compare-pick-dir-btn"
            className="h-7 w-7 flex items-center justify-center rounded-control text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => dirInputRef.current?.click()}
            title="挂载浏览器文件夹目录树"
            data-testid="compare-browser-dir-btn"
            className="h-7 w-7 flex items-center justify-center rounded-control text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onCollapse}
            title="收起目录栏"
            className="h-7 w-7 flex items-center justify-center rounded-control text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors"
          >
            <PanelLeftClose className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 隐藏原生文件/目录选择器（Web 预览及批量文件夹加载兜底） */}
      <input
        ref={dirInputRef}
        type="file"
        multiple
        // @ts-expect-error non-standard webkitdirectory attribute for folder selection in Chromium
        webkitdirectory=""
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onImportBrowserDirectory(e.target.files);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={filesInputRef}
        type="file"
        multiple
        accept=".docx,.doc,.md,.markdown,.txt,.pdf,.xlsx,.xls,.csv,.json,.log"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onImportBrowserFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* 路径直达地址栏 */}
      <div className="p-2 border-b border-border-subtle space-y-1.5 shrink-0">
        <form onSubmit={handlePathSubmit} className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            disabled={!parentDir}
            onClick={() => parentDir && onNavigateDir(parentDir)}
            title="返回上一级目录"
            className="h-7 w-7 shrink-0 flex items-center justify-center rounded-control vk-btn-ghost disabled:opacity-35 disabled:pointer-events-none"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <input
            type="text"
            value={pathDraft}
            onChange={(e) => setPathDraft(e.target.value)}
            placeholder="输入文件夹路径回车直达..."
            data-testid="compare-explorer-path-input"
            className="flex-1 min-w-0 h-7 px-2 rounded-control vk-input text-ui-xs font-mono text-fg-primary"
          />
          <button
            type="submit"
            title="直达该路径"
            className="h-7 w-7 shrink-0 flex items-center justify-center rounded-control vk-btn-ghost"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </form>

        <div className="flex items-center gap-1 min-w-0">
          <div className="w-24 shrink-0">
            <Select
              value={filterGroup}
              onValueChange={(v) => onChangeFilterGroup(v as CompareFilterGroupId)}
              options={COMPARE_FILTER_GROUPS.map((g) => ({ value: g.id, label: g.label }))}
              triggerClassName="h-7 px-2 text-ui-xs"
              ariaLabel="文档格式筛选"
              testId="compare-explorer-filter-select"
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
          {currentDir && (
            <button
              type="button"
              onClick={() => onTogglePinDir(currentDir)}
              title={isCurrentPinned ? '取消固定常用目录' : '固定为常用目录'}
              className={`h-7 w-7 shrink-0 flex items-center justify-center rounded-control transition-colors ${
                isCurrentPinned ? 'vk-seg-active text-brand-sky' : 'vk-btn-ghost text-fg-muted'
              }`}
            >
              {isCurrentPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>

        {currentDir && (
          <div className="flex items-center justify-between gap-1 pt-0.5">
            <div className="flex items-center gap-1 min-w-0 flex-1 overflow-x-auto">
              <span className="text-ui-2xs text-fg-muted shrink-0">绑至</span>
              {Array.from({ length: visiblePaneCount }, (_, idx) => (
                <button
                  key={idx}
                  type="button"
                  data-testid={`compare-bind-pane-${idx + 1}-btn`}
                  aria-current={idx === activePaneIndex ? 'true' : undefined}
                  onClick={() => onBindFolderToPane(currentDir, idx)}
                  className={`h-6 px-2 rounded-control text-ui-2xs transition-colors shrink-0 ${
                    idx === activePaneIndex
                      ? 'vk-seg-active text-fg-primary font-medium'
                      : 'vk-btn-ghost text-fg-secondary hover:text-fg-primary'
                  }`}
                  title={`将目录「${currentDir}」绑定到第 ${idx + 1} 栏并左右切换查看`}
                >
                  栏 {idx + 1}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => onNavigateDir(currentDir)}
              title="刷新目录"
              className="h-7 w-7 shrink-0 flex items-center justify-center rounded-control vk-btn-ghost"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        )}
      </div>

      {/* 常用/最近目录快速跳转 */}
      {(pinnedDirs.length > 0 || recentDirs.length > 0) && (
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
                    className="truncate max-w-pill-max text-fg-secondary hover:text-fg-primary"
                  >
                    📌 {pin.label}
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
                const seg = dir.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || dir;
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
        {error && (
          <div className="p-2 rounded-control border border-intent-danger/30 bg-intent-danger/10 text-ui-xs text-intent-danger-fg break-all">
            {error}
          </div>
        )}

        {!currentDir && !error && entries.length === 0 && (
          <div className="p-3 text-center space-y-2 text-ui-xs text-fg-muted">
            <div>粘贴路径、选择文件夹，或直接拖入文档到右侧任意比对栏</div>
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
              title={`进入目录 ${folder.path}`}
            >
              <Folder className="w-3.5 h-3.5 text-intent-warning shrink-0" />
              <span className="truncate">{folder.name}</span>
            </button>
            <button
              type="button"
              onClick={() => onBindFolderToPane(folder.path, activePaneIndex)}
              title={`将此目录绑定到第 ${activePaneIndex + 1} 栏`}
              className="opacity-0 group-hover:opacity-100 px-1.5 h-5 rounded-control vk-btn-ghost text-ui-2xs text-brand-sky shrink-0 transition-opacity"
            >
              绑栏{activePaneIndex + 1}
            </button>
          </div>
        ))}

        {visibleFiles.map((file) => {
          const spec = resolveFormatSpec(file.ext || file.name);
          return (
            <div
              key={file.id}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('application/x-selfwork-compare-file', JSON.stringify(file));
                e.dataTransfer.effectAllowed = 'copy';
              }}
              className="group flex items-center justify-between gap-1 px-1.5 py-1 rounded-item hover:bg-mist-hover text-ui-xs text-fg-secondary transition-colors"
            >
              <button
                type="button"
                onClick={() => onOpenFileInPane(file)}
                className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
                title={`${file.name} (${formatBytesShort(file.sizeBytes)}) · 点击打开或拖拽至指定栏`}
              >
                <span className="px-1 py-0.5 rounded bg-mist-active text-ui-2xs font-mono text-brand-sky shrink-0">
                  {spec.badgeText}
                </span>
                <span className="truncate text-fg-primary">{file.name}</span>
              </button>

              <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                {Array.from({ length: visiblePaneCount }, (_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onOpenFileInPane(file, idx)}
                    title={`打开到第 ${idx + 1} 栏`}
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

        {currentDir && !loading && !error && dirFolders.length === 0 && visibleFiles.length === 0 && (
          <div className="p-3 text-center space-y-1.5 text-ui-xs text-fg-muted">
            <div>当前筛选下无匹配文档</div>
            {filterGroup !== 'all' && (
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
    </aside>
  );
};
