/**
 * L4 Presentation: Compact header toggles (page width & editor mode) and bottom-right floating zoom pill.
 * Follows Radical Text Economy and preserves verify:geometry right-gutter contracts across 960px..1600px viewports.
 */
import React from 'react';
import {
  Bold,
  CheckSquare,
  Code,
  Code2,
  FileCode2,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  LayoutList,
  List,
  ListOrdered,
  Maximize2,
  Minimize2,
  Minus,
  Pilcrow,
  Quote,
  Sparkles,
  Strikethrough,
  Table as TableIcon,
  Type,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { DocEditorCommandId, DocEditorMode, DocWidthMode } from './docEditorPolicies.ts';

export interface DocHeaderViewportControlsProps {
  compact: boolean;
  widthMode: DocWidthMode;
  onToggleWidth: () => void;
  effectiveMode: DocEditorMode;
  forcedModeReason: 'custom_blocks' | null;
  unsupportedCustomTypes: readonly string[];
  onToggleEditorMode: () => void;
  formatToolbarOpen?: boolean;
  onToggleFormatToolbar?: () => void;
}

export const DocHeaderViewportControls: React.FC<DocHeaderViewportControlsProps> = ({
  compact,
  widthMode,
  onToggleWidth,
  effectiveMode,
  forcedModeReason,
  unsupportedCustomTypes,
  onToggleEditorMode,
  formatToolbarOpen = false,
  onToggleFormatToolbar,
}) => {
  const modeDisabled = forcedModeReason === 'custom_blocks';
  const modeTitle = modeDisabled
    ? `含专有块 (${unsupportedCustomTypes.join(', ')})，已自动保持块级视图`
    : effectiveMode === 'markdown'
      ? '当前：Markdown 编辑器（点击切换块级视图）'
      : '当前：块级视图（点击切换 Markdown 编辑器）';

  return (
    <>
      {onToggleFormatToolbar && (
        <button
          type="button"
          data-testid="doc-format-toolbar-toggle"
          aria-pressed={formatToolbarOpen}
          onClick={onToggleFormatToolbar}
          aria-label={formatToolbarOpen ? '收起排版工具栏' : '展开排版工具栏'}
          title={formatToolbarOpen ? '收起排版工具栏' : '展开排版工具栏'}
          className={`flex items-center gap-1 px-1.5 py-1 rounded text-ui-xs whitespace-nowrap transition-colors cursor-pointer ${
            formatToolbarOpen
              ? 'bg-sky-500/15 text-sky-400'
              : 'hover:bg-white/10 text-slate-400 hover:text-slate-200'
          }`}
        >
          <Type size={13} className="shrink-0" />
          {!compact && <span>工具栏</span>}
        </button>
      )}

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

export interface DocFormatToolbarProps {
  readOnly: boolean;
  effectiveMode: DocEditorMode;
  onExecCommand: (cmd: DocEditorCommandId) => void;
  onAskAi?: () => void;
}

export const DocFormatToolbar: React.FC<DocFormatToolbarProps> = ({
  readOnly,
  effectiveMode,
  onExecCommand,
  onAskAi,
}) => {
  const isMarkdown = effectiveMode === 'markdown';
  const btnCls =
    'h-7 px-2 rounded-control flex items-center justify-center gap-1 text-ui-xs text-fg-secondary hover:text-fg-primary hover:bg-mist-hover active:scale-95 transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed';

  return (
    <div
      data-testid="doc-format-toolbar"
      role="toolbar"
      aria-label="文档排版工具栏"
      onMouseDown={(e) => e.preventDefault()}
      className="px-3 py-1.5 border-b border-border-subtle bg-canvas-sidebar/70 backdrop-blur-sm flex items-center flex-wrap gap-0.5 shrink-0 select-none"
    >
      <button type="button" disabled={readOnly || !isMarkdown} onClick={() => onExecCommand('paragraph')} title="正文段落" className={btnCls}>
        <Pilcrow size={13} />
      </button>
      <button type="button" data-testid="doc-fmt-h1" disabled={readOnly} onClick={() => onExecCommand('h1')} title="一级标题" className={btnCls}>
        <Heading1 size={13} />
      </button>
      <button type="button" data-testid="doc-fmt-h2" disabled={readOnly} onClick={() => onExecCommand('h2')} title="二级标题" className={btnCls}>
        <Heading2 size={13} />
      </button>
      <button type="button" data-testid="doc-fmt-h3" disabled={readOnly} onClick={() => onExecCommand('h3')} title="三级标题" className={btnCls}>
        <Heading3 size={13} />
      </button>

      <div className="w-px h-4 bg-border-subtle mx-1" />

      <button type="button" data-testid="doc-fmt-bold" disabled={readOnly || !isMarkdown} onClick={() => onExecCommand('bold')} title="加粗 (Ctrl+B)" className={btnCls}>
        <Bold size={13} />
      </button>
      <button type="button" data-testid="doc-fmt-italic" disabled={readOnly || !isMarkdown} onClick={() => onExecCommand('italic')} title="斜体 (Ctrl+I)" className={btnCls}>
        <Italic size={13} />
      </button>
      <button type="button" data-testid="doc-fmt-strike" disabled={readOnly || !isMarkdown} onClick={() => onExecCommand('strike')} title="删除线" className={btnCls}>
        <Strikethrough size={13} />
      </button>
      <button type="button" data-testid="doc-fmt-code" disabled={readOnly || !isMarkdown} onClick={() => onExecCommand('code')} title="行内代码" className={btnCls}>
        <Code size={13} />
      </button>

      <div className="w-px h-4 bg-border-subtle mx-1" />

      <button type="button" data-testid="doc-fmt-bullet" disabled={readOnly} onClick={() => onExecCommand('bullet')} title="无序列表" className={btnCls}>
        <List size={13} />
      </button>
      <button type="button" data-testid="doc-fmt-numbered" disabled={readOnly} onClick={() => onExecCommand('numbered')} title="有序列表" className={btnCls}>
        <ListOrdered size={13} />
      </button>
      <button type="button" data-testid="doc-fmt-todo" disabled={readOnly} onClick={() => onExecCommand('todo')} title="待办清单" className={btnCls}>
        <CheckSquare size={13} />
      </button>
      <button type="button" data-testid="doc-fmt-quote" disabled={readOnly} onClick={() => onExecCommand('quote')} title="引用块" className={btnCls}>
        <Quote size={13} />
      </button>
      <button type="button" data-testid="doc-fmt-codeblock" disabled={readOnly} onClick={() => onExecCommand('codeBlock')} title="代码块" className={btnCls}>
        <Code2 size={13} />
      </button>
      <button type="button" data-testid="doc-fmt-table" disabled={readOnly} onClick={() => onExecCommand('table')} title="插入表格" className={btnCls}>
        <TableIcon size={13} />
      </button>
      <button type="button" data-testid="doc-fmt-divider" disabled={readOnly} onClick={() => onExecCommand('divider')} title="分割线" className={btnCls}>
        <Minus size={13} />
      </button>

      {onAskAi && (
        <>
          <div className="w-px h-4 bg-border-subtle mx-1" />
          <button
            type="button"
            data-testid="doc-fmt-ai"
            disabled={readOnly}
            onClick={onAskAi}
            title="AI 写作"
            className="h-7 px-2 rounded-control flex items-center gap-1 text-ui-xs text-sky-400 hover:bg-sky-500/15 hover:text-sky-300 active:scale-95 transition-all cursor-pointer disabled:opacity-35"
          >
            <Sparkles size={12} />
            <span>AI 写作</span>
          </button>
        </>
      )}
    </div>
  );
};
