import React from 'react';
import { ArrowUp, ChevronRight, Folder } from 'lucide-react';
import type { DirectoryEntryItem } from '../../types/compare.ts';
import {
  parseDirectoryBreadcrumbs,
  resolveParentDirectoryPath,
} from '../../utils/folderQueueEngine.ts';

export interface CompareDirectoryBreadcrumbsProps {
  dirPath: string;
  parentDir?: string | null;
  subFolders?: readonly DirectoryEntryItem[];
  onNavigateDir: (targetDirPath: string) => void;
  showUpButton?: boolean;
  hideSubFolders?: boolean;
  testIdPrefix?: string;
}

export const CompareDirectoryBreadcrumbs: React.FC<CompareDirectoryBreadcrumbsProps> = ({
  dirPath,
  parentDir,
  subFolders = [],
  onNavigateDir,
  showUpButton = true,
  hideSubFolders = false,
  testIdPrefix,
}) => {
  const crumbs = React.useMemo(() => parseDirectoryBreadcrumbs(dirPath), [dirPath]);
  const resolvedParent =
    parentDir !== undefined ? parentDir : resolveParentDirectoryPath(dirPath);

  if (!dirPath && crumbs.length === 0 && (hideSubFolders || subFolders.length === 0)) {
    return null;
  }

  return (
    <div className="space-y-1.5">
      {crumbs.length > 0 && (
        <div className="flex items-center gap-1 min-w-0">
          {showUpButton && (
            <button
              type="button"
              data-testid={testIdPrefix ? `${testIdPrefix}-up` : undefined}
              disabled={!resolvedParent}
              onClick={() => resolvedParent && onNavigateDir(resolvedParent)}
              title={resolvedParent ? `返回上级：${resolvedParent}` : '已到根目录'}
              aria-label="返回上级目录"
              className="h-6 w-6 shrink-0 flex items-center justify-center rounded-control vk-btn-ghost text-fg-secondary hover:text-brand-sky disabled:opacity-35 disabled:pointer-events-none"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
          )}
          <div
            data-testid={testIdPrefix ? `${testIdPrefix}-crumbs` : undefined}
            className="flex-1 min-w-0 flex items-center gap-0.5 overflow-x-auto vk-compare-scroll pb-0.5"
          >
            {crumbs.map((crumb, idx) => {
              const isLast = idx === crumbs.length - 1;
              return (
                <React.Fragment key={crumb.path}>
                  {idx > 0 && (
                    <ChevronRight className="w-2.5 h-2.5 text-fg-subtle shrink-0" />
                  )}
                  <button
                    type="button"
                    data-testid={testIdPrefix ? `${testIdPrefix}-crumb-${idx}` : undefined}
                    disabled={isLast}
                    onClick={() => !isLast && onNavigateDir(crumb.path)}
                    title={crumb.path}
                    className={`px-1 h-5 rounded text-ui-2xs font-mono whitespace-nowrap shrink-0 transition-colors ${
                      isLast
                        ? 'text-fg-primary font-medium cursor-default'
                        : 'text-fg-muted hover:text-brand-sky hover:bg-mist-hover cursor-pointer'
                    }`}
                  >
                    {crumb.label}
                  </button>
                </React.Fragment>
              );
            })}
          </div>
        </div>
      )}

      {!hideSubFolders && subFolders.length > 0 && (
        <div className="space-y-1 pt-1 border-t border-border-subtle">
          <div className="px-1 text-ui-2xs text-fg-muted flex items-center justify-between">
            <span>下级目录</span>
            <span className="font-mono tabular-nums">{subFolders.length}</span>
          </div>
          <div className="max-h-32 overflow-y-auto vk-compare-scroll space-y-0.5">
            {subFolders.map((sub, idx) => (
              <button
                key={sub.path}
                type="button"
                data-testid={testIdPrefix ? `${testIdPrefix}-sub-${idx}` : undefined}
                onClick={() => onNavigateDir(sub.path)}
                title={sub.path}
                className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded-control text-left text-ui-xs hover:bg-mist-hover text-fg-primary transition-colors"
              >
                <span className="flex items-center gap-1.5 min-w-0 flex-1">
                  <Folder className="w-3.5 h-3.5 text-intent-amber shrink-0" />
                  <span className="truncate">{sub.name}</span>
                </span>
                <ChevronRight className="w-3 h-3 text-fg-muted shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
