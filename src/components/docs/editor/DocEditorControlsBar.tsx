/**
 * L4 Presentation: Compact header toggles (page width & editor mode) and bottom-right floating zoom pill.
 * Follows Radical Text Economy and preserves verify:geometry right-gutter contracts across 960px..1600px viewports.
 */
import React from 'react';
import {
  Maximize2,
  Minimize2,
  FileCode2,
  LayoutList,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { DocEditorMode, DocWidthMode } from './docEditorPolicies.ts';

export interface DocHeaderViewportControlsProps {
  compact: boolean;
  widthMode: DocWidthMode;
  onToggleWidth: () => void;
  effectiveMode: DocEditorMode;
  forcedModeReason: 'custom_blocks' | null;
  unsupportedCustomTypes: readonly string[];
  onToggleEditorMode: () => void;
}

export const DocHeaderViewportControls: React.FC<DocHeaderViewportControlsProps> = ({
  compact,
  widthMode,
  onToggleWidth,
  effectiveMode,
  forcedModeReason,
  unsupportedCustomTypes,
  onToggleEditorMode,
}) => {
  const modeDisabled = forcedModeReason === 'custom_blocks';
  const modeTitle = modeDisabled
    ? `含专有块 (${unsupportedCustomTypes.join(', ')})，已自动保持块级视图`
    : effectiveMode === 'markdown'
      ? '当前：Markdown 编辑器（点击切换块级视图）'
      : '当前：块级视图（点击切换 Markdown 编辑器）';

  return (
    <>
      {!compact && (
        <button
          type="button"
          data-testid="doc-width-toggle"
          data-width-mode={widthMode}
          onClick={onToggleWidth}
          aria-label={widthMode === 'full' ? '切换标准居中页宽' : '切换宽屏铺满'}
          title={widthMode === 'full' ? '当前：宽屏铺满（点击切居中阅读）' : '当前：标准居中（点击切宽屏铺满）'}
          className={`p-1 hover:bg-white/10 rounded transition-colors cursor-pointer ${
            widthMode === 'full' ? 'text-sky-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {widthMode === 'full' ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
        </button>
      )}

      {!compact && (
        <button
          type="button"
          data-testid="doc-mode-toggle"
          data-editor-mode={effectiveMode}
          disabled={modeDisabled}
          onClick={onToggleEditorMode}
          aria-label={modeTitle}
          title={modeTitle}
          className={`p-1 rounded transition-colors ${
            modeDisabled
              ? 'text-slate-600 cursor-not-allowed opacity-50'
              : effectiveMode === 'markdown'
                ? 'hover:bg-white/10 text-sky-400 cursor-pointer'
                : 'hover:bg-white/10 text-slate-400 hover:text-slate-200 cursor-pointer'
          }`}
        >
          {effectiveMode === 'markdown' ? <FileCode2 size={13} /> : <LayoutList size={13} />}
        </button>
      )}
    </>
  );
};

export interface DocZoomPillProps {
  zoomLabel: string;
  zoom: number;
  canZoomIn: boolean;
  canZoomOut: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
}

export const DocZoomPill: React.FC<DocZoomPillProps> = ({
  zoomLabel,
  zoom,
  canZoomIn,
  canZoomOut,
  onZoomIn,
  onZoomOut,
  onResetZoom,
}) => {
  return (
    <div
      data-testid="doc-zoom-controls"
      className="vk-surface-popover rounded-full px-1.5 py-1 shadow-vk-3 flex items-center gap-0.5 text-xs text-fg-secondary select-none"
    >
      <button
        type="button"
        data-testid="doc-zoom-out"
        disabled={!canZoomOut}
        onClick={onZoomOut}
        aria-label="缩小文档 (Ctrl+-)"
        title="缩小 (Ctrl+-)"
        className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-white/10 hover:text-fg-primary transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <ZoomOut size={12} />
      </button>
      <button
        type="button"
        data-testid="doc-zoom-reset"
        data-zoom-value={String(Math.round(zoom * 100))}
        onClick={onResetZoom}
        aria-label="重置缩放为 100% (Ctrl+0)"
        title="点击重置为 100% (Ctrl+0)"
        className="px-1.5 h-6 rounded-full font-mono text-ui-xs tabular-nums text-fg-primary hover:bg-white/10 transition-colors cursor-pointer min-w-[44px] text-center"
      >
        {zoomLabel}
      </button>
      <button
        type="button"
        data-testid="doc-zoom-in"
        disabled={!canZoomIn}
        onClick={onZoomIn}
        aria-label="放大文档 (Ctrl+=)"
        title="放大 (Ctrl+=)"
        className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-white/10 hover:text-fg-primary transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <ZoomIn size={12} />
      </button>
    </div>
  );
};
