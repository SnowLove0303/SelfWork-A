import React from 'react';
import {
  ChevronDown,
  ChevronUp,
  GitCompareArrows,
  Link2,
  PanelLeftOpen,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  CompareDiffMode,
  CompareLayoutMode,
  ComparePaneState,
  CompareWorkspaceSnapshot,
} from '../../types/compare.ts';
import { COMPARE_LAYOUT_MODES } from './formatRegistry.ts';
import { Select } from '../ui/Select.tsx';
import { CompareSessionPopover } from './CompareSessionPopover.tsx';

interface CompareToolbarProps {
  compactMode: boolean;
  explorerCollapsed: boolean;
  onExpandExplorer: () => void;
  layoutMode: CompareLayoutMode;
  onChangeLayoutMode: (mode: CompareLayoutMode) => void;
  syncScroll: boolean;
  onToggleSyncScroll: () => void;
  diffMode: CompareDiffMode;
  onChangeDiffMode: (mode: CompareDiffMode) => void;
  autoReDiffOnStep: boolean;
  onToggleAutoReDiff: () => void;
  diffLeftPaneId: string;
  diffRightPaneId: string;
  panes: ComparePaneState[];
  visiblePaneCount: number;
  onChangeDiffPair: (leftId: string, rightId: string) => void;
  diffChangeCount: number;
  activeDiffCursor: number;
  onStepDiffAnchor: (delta: number) => void;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  searchError: string | null;
  totalSearchHits: number;
  savedSessions: CompareWorkspaceSnapshot[];
  onSaveSession: (name: string) => void;
  onLoadSession: (snap: CompareWorkspaceSnapshot) => void;
  onDeleteSession: (id: string) => void;
}

const DIFF_MODE_OPTIONS = [
  { value: 'off', label: '阅览模式' },
  { value: 'text', label: '文本找差' },
  { value: 'tabular', label: '表格找差' },
];

export const CompareToolbar: React.FC<CompareToolbarProps> = ({
  compactMode,
  explorerCollapsed,
  onExpandExplorer,
  layoutMode,
  onChangeLayoutMode,
  syncScroll,
  onToggleSyncScroll,
  diffMode,
  onChangeDiffMode,
  autoReDiffOnStep,
  onToggleAutoReDiff,
  diffLeftPaneId,
  diffRightPaneId,
  panes,
  visiblePaneCount,
  onChangeDiffPair,
  diffChangeCount,
  activeDiffCursor,
  onStepDiffAnchor,
  searchQuery,
  onChangeSearchQuery,
  searchError,
  totalSearchHits,
  savedSessions,
  onSaveSession,
  onLoadSession,
  onDeleteSession,
}) => {
  const paneOptions = panes.slice(0, visiblePaneCount).map((p, idx) => ({
    value: p.id,
    label: `栏${idx + 1}${p.activeFile ? ` · ${p.activeFile.name}` : ''}`,
  }));

  return (
    <div className="h-header border-b border-border-subtle vk-stage-gutter-x vk-header-bar flex items-center justify-between gap-2 shrink-0 min-w-0 select-none">
      {/* 左侧控制组 */}
      <div className="flex items-center gap-1.5 min-w-0 overflow-hidden">
        {explorerCollapsed && (
          <button
            type="button"
            onClick={onExpandExplorer}
            title="展开目录资源管理器"
            className="h-7 w-7 shrink-0 flex items-center justify-center rounded-control vk-btn-ghost"
          >
            <PanelLeftOpen className="w-3.5 h-3.5" />
          </button>
        )}

        <div className="flex items-center gap-0.5 rounded-control p-0.5 vk-seg-track shrink-0">
          {COMPARE_LAYOUT_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              data-testid={`compare-layout-${m.id}`}
              onClick={() => onChangeLayoutMode(m.id)}
              className={`h-6 px-2 rounded text-ui-xs transition-colors whitespace-nowrap ${
                layoutMode === m.id
                  ? 'vk-seg-active text-fg-primary font-medium'
                  : 'text-fg-muted hover:text-fg-primary'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          data-testid="compare-sync-scroll-btn"
          aria-pressed={syncScroll}
          onClick={onToggleSyncScroll}
          title="开启或关闭多栏按比例同步滚动"
          className={`h-7 px-2 rounded-control text-ui-xs flex items-center gap-1 shrink-0 whitespace-nowrap transition-colors ${
            syncScroll ? 'vk-seg-active text-brand-sky' : 'vk-btn-ghost text-fg-secondary'
          }`}
        >
          <Link2 className="w-3.5 h-3.5 shrink-0" />
          {!compactMode && <span>同步滚动</span>}
        </button>

        <div className="w-24 shrink-0">
          <Select
            value={diffMode}
            onValueChange={(v) => onChangeDiffMode(v as CompareDiffMode)}
            options={DIFF_MODE_OPTIONS}
            triggerClassName="h-7 px-2 text-ui-xs"
            ariaLabel="对比模式"
            testId="compare-diff-mode-select"
          />
        </div>

        {diffMode !== 'off' && (
          <div className="flex items-center gap-1 min-w-0 shrink-0">
            <div className="w-24 shrink-0 hidden lg:block">
              <Select
                value={diffLeftPaneId}
                onValueChange={(v) => onChangeDiffPair(v, diffRightPaneId)}
                options={paneOptions}
                triggerClassName="h-7 px-2 text-ui-2xs"
                ariaLabel="左对照栏"
              />
            </div>
            <GitCompareArrows className="w-3 h-3 text-fg-muted shrink-0 hidden lg:block" />
            <div className="w-24 shrink-0 hidden lg:block">
              <Select
                value={diffRightPaneId}
                onValueChange={(v) => onChangeDiffPair(diffLeftPaneId, v)}
                options={paneOptions}
                triggerClassName="h-7 px-2 text-ui-2xs"
                ariaLabel="右对照栏"
              />
            </div>

            {diffMode === 'text' && (
              <div className="flex items-center gap-0.5 rounded-control vk-seg-track px-1 h-7 shrink-0">
                <span className="text-ui-2xs font-mono text-fg-secondary tabular-nums px-1">
                  {diffChangeCount > 0 ? `${activeDiffCursor + 1}/${diffChangeCount}` : '0 差异'}
                </span>
                <button
                  type="button"
                  disabled={diffChangeCount === 0}
                  onClick={() => onStepDiffAnchor(-1)}
                  title="上一处差异"
                  className="h-5 w-5 flex items-center justify-center rounded hover:bg-mist-hover disabled:opacity-35"
                >
                  <ChevronUp className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={diffChangeCount === 0}
                  onClick={() => onStepDiffAnchor(1)}
                  title="下一处差异"
                  className="h-5 w-5 flex items-center justify-center rounded hover:bg-mist-hover disabled:opacity-35"
                >
                  <ChevronDown className="w-3 h-3" />
                </button>
              </div>
            )}

            <button
              type="button"
              aria-pressed={autoReDiffOnStep}
              onClick={onToggleAutoReDiff}
              title="切换文件夹文档时自动重算对比"
              className={`h-7 px-2 rounded-control text-ui-xs flex items-center gap-1 shrink-0 ${
                autoReDiffOnStep ? 'vk-seg-active text-brand-sky' : 'vk-btn-ghost text-fg-muted'
              }`}
            >
              <Sparkles className="w-3 h-3 shrink-0" />
              {!compactMode && <span>自动重算</span>}
            </button>
          </div>
        )}
      </div>

      {/* 右侧联合查找与工作集（遵循 vk-stage-gutter-x 呼吸空间与弹性宽度） */}
      <div className="flex items-center gap-1.5 shrink-0 min-w-0">
        <div className="relative flex items-center min-w-0 w-44">
          <Search className="w-3.5 h-3.5 text-fg-muted absolute left-2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onChangeSearchQuery(e.target.value)}
            placeholder="全栏联合查找..."
            data-testid="compare-global-search-input"
            title={searchError || '跨所有栏与跨格式文档同步检索'}
            className={`w-full h-7 pl-7 pr-12 rounded-control vk-input text-ui-xs ${
              searchError ? 'border-intent-danger' : ''
            }`}
          />
          {searchQuery && (
            <div className="absolute right-1.5 flex items-center gap-1">
              <span className="text-ui-2xs font-mono text-brand-sky tabular-nums">
                {totalSearchHits}
              </span>
              <button
                type="button"
                onClick={() => onChangeSearchQuery('')}
                aria-label="清空查找"
                className="text-fg-muted hover:text-fg-primary"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>

        <CompareSessionPopover
          savedSessions={savedSessions}
          onSaveSession={onSaveSession}
          onLoadSession={onLoadSession}
          onDeleteSession={onDeleteSession}
        />
      </div>
    </div>
  );
};
