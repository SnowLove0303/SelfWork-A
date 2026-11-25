import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Trash2,
  ImagePlus,
  Sigma,
  Copy,
  ClipboardPaste,
  RotateCcw,
  Sparkles,
  Layers,
  Users,
  Plus,
  ChevronDown,
} from 'lucide-react';
import {
  MindMapBoundary,
  MindMapBoundaryLineStyle,
  MindMapBoundaryShape,
  MindMapBranchStyle,
  MindMapCallout,
  MindMapCalloutShape,
  MindMapCanvasBg,
  MindMapColorThemePreset,
  MindMapFontFamily,
  MindMapNode,
  MindMapNodeImage,
  MindMapNodeLineStyle,
  MindMapNodeStyle,
  MindMapRelationship,
  MindMapSummary,
  MindMapSummaryShape,
  MindMapTask,
  MindMapZone,
  MINDMAP_COLOR_THEMES,
  MINDMAP_MARKER_PRESETS,
} from '../../types/mindmap.ts';
import {
  FONT_FAMILY_OPTIONS,
  MindMapNodeRole,
  QUICK_STYLE_PRESETS,
  resolveEffectiveNodeStyle,
  XMIND_NODE_SHAPES,
} from './styleEngine.ts';

const FILL_COLORS: string[] = [
  '#4F87FF',
  '#FF6B6B',
  '#FFD93D',
  '#6BCB77',
  '#C77DFF',
  '#FF9A3C',
  '#FFFFFF',
  'transparent',
];

const TEXT_COLORS: string[] = [
  'transparent',
  '#F8FAFC',
  '#38BDF8',
  '#6BCB77',
  '#FFD93D',
  '#FF9A3C',
  '#FF6B6B',
  '#C77DFF',
];

const BOUNDARY_PRESETS: Array<{
  id: string;
  label: string;
  patch: Partial<MindMapBoundary>;
}> = [
  {
    id: 'classic',
    label: '经典虚线',
    patch: {
      shape: 'rounded',
      lineStyle: 'dashed',
      dashed: true,
      lineWidth: 2,
      borderColor: '#38BDF8',
      background: 'rgba(56,189,248,0.08)',
    },
  },
  {
    id: 'cloud',
    label: '云朵高亮',
    patch: {
      shape: 'cloud',
      lineStyle: 'solid',
      dashed: false,
      lineWidth: 2,
      borderColor: '#C77DFF',
      background: 'rgba(199,125,255,0.10)',
    },
  },
  {
    id: 'card',
    label: '实线卡片',
    patch: {
      shape: 'rect',
      lineStyle: 'solid',
      dashed: false,
      lineWidth: 2,
      borderColor: '#10B981',
      background: 'rgba(16,185,129,0.09)',
    },
  },
  {
    id: 'alert',
    label: '警示红框',
    patch: {
      shape: 'pill',
      lineStyle: 'dotted',
      dashed: true,
      lineWidth: 3,
      borderColor: '#F43F5E',
      background: 'rgba(244,63,94,0.10)',
    },
  },
];

const BOUNDARY_BORDER_COLORS = [
  '#38BDF8',
  '#F59E0B',
  '#F43F5E',
  '#10B981',
  '#C77DFF',
  '#F8FAFC',
];

const BOUNDARY_FILL_COLORS = [
  'transparent',
  'rgba(56,189,248,0.10)',
  'rgba(245,158,11,0.12)',
  'rgba(244,63,94,0.12)',
  'rgba(16,185,129,0.12)',
  'rgba(199,125,255,0.12)',
];

const CANVAS_BG_SWATCHES = ['#0B111E', '#0F172A', '#131620', '#18181B', '#0B1E1A'];

const ROLE_BADGE_MAP: Record<MindMapNodeRole, { label: string; cls: string }> = {
  central: { label: '中心主题', cls: 'bg-sky-500/20 text-sky-300 border-sky-400/40' },
  main: { label: '主分支', cls: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/40' },
  sub: { label: '子主题', cls: 'bg-white/10 text-slate-300 border-white/15' },
  floating: { label: '自由主题', cls: 'bg-violet-500/20 text-violet-200 border-violet-400/40' },
  summary: { label: '概要主题', cls: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40' },
};

export interface SelectedNodeInspectorMeta {
  role: MindMapNodeRole;
  siblingIds: string[];
  sameDepthIds: string[];
  relatedSummary?: { hostNodeId: string; summary: MindMapSummary } | null;
}

interface MindMapStylePanelProps {
  selectedNode: MindMapNode | null;
  selectedNodes?: MindMapNode[];
  selectedNodeMeta?: SelectedNodeInspectorMeta | null;
  selectedSummary?: { hostNodeId: string; summary: MindMapSummary } | null;
  selectedRelationship?: MindMapRelationship | null;
  selectedBoundary?: { hostNodeId: string; boundary: MindMapBoundary } | null;
  selectedZone?: MindMapZone | null;
  selectedCallout?: { hostNodeId: string; callout: MindMapCallout } | null;
  canGroupSelectionAsOverlay?: boolean;
  copiedStyle?: MindMapNodeStyle | null;
  layoutDirection: 'right' | 'both';
  branchStyle: MindMapBranchStyle;
  canvasBg: MindMapCanvasBg;
  canvasBgColor?: string;
  compactLayout?: boolean;
  taperedBranch?: boolean;
  globalFontFamily?: MindMapFontFamily;
  rainbowBranch: boolean;
  branchColor: string;
  customThemes?: MindMapColorThemePreset[];
  onUpdateNodeStyle: (nodeId: string, style: Partial<MindMapNodeStyle>) => void;
  onBatchUpdateNodeStyle?: (
    nodeIds: string[],
    style: Partial<MindMapNodeStyle>,
    replaceAll?: boolean
  ) => void;
  onCopyStyle?: () => void;
  onPasteStyle?: () => void;
  onSyncStyleToSiblings?: () => void;
  onSyncStyleToSameDepth?: () => void;
  onResetBatchStyles?: (nodeIds: string[]) => void;
  onInsertBoundaryFromSelection?: () => void;
  onInsertSummaryFromSelection?: () => void;
  onToggleMarker: (nodeId: string, markerId: string) => void;
  onUpdateLabels?: (nodeId: string, labels: string[]) => void;
  onUpdateNodeLink: (nodeId: string, link: string) => void;
  onToggleTodo?: (nodeId: string) => void;
  onUpdateTask?: (nodeId: string, task?: MindMapTask) => void;
  onUpdateImage?: (nodeId: string, image?: MindMapNodeImage) => void;
  onOpenPopover?: (
    kind: 'note' | 'label' | 'topicLink' | 'equation' | 'task' | 'attachment',
    nodeId: string
  ) => void;
  onUpdateSummary?: (
    hostNodeId: string,
    summaryId: string,
    patch: Partial<MindMapSummary>
  ) => void;
  onDeleteSummary?: (hostNodeId: string, summaryId: string) => void;
  onSelectSummaryTopic?: (topicId: string) => void;
  onUpdateRelationship?: (id: string, patch: Partial<MindMapRelationship>) => void;
  onDeleteRelationship?: (id: string) => void;
  onUpdateBoundary?: (
    hostNodeId: string,
    boundaryId: string,
    patch: Partial<MindMapBoundary>
  ) => void;
  onDeleteBoundary?: (hostNodeId: string, boundaryId: string) => void;
  onAddSummaryForBoundary?: (hostNodeId: string, boundary: MindMapBoundary) => void;
  onUpdateZone?: (id: string, patch: Partial<MindMapZone>) => void;
  onDeleteZone?: (id: string) => void;
  onUpdateCallout?: (
    hostNodeId: string,
    calloutId: string,
    patch: Partial<MindMapCallout>
  ) => void;
  onDeleteCallout?: (hostNodeId: string, calloutId: string) => void;
  onLayoutDirectionChange: (dir: 'right' | 'both') => void;
  onBranchStyleChange: (style: MindMapBranchStyle) => void;
  onCanvasBgChange: (bg: MindMapCanvasBg) => void;
  onCanvasBgColorChange?: (color?: string) => void;
  onCompactLayoutChange?: (val: boolean) => void;
  onTaperedBranchChange?: (val: boolean) => void;
  onGlobalFontFamilyChange?: (font: MindMapFontFamily) => void;
  onRainbowBranchChange: (val: boolean) => void;
  onBranchColorChange: (color: string) => void;
  onApplyColorTheme?: (theme: MindMapColorThemePreset) => void;
  onSaveCustomTheme?: (label: string) => void;
  onDeleteCustomTheme?: (themeId: string) => void;
  focusLinkSignal?: number;
  onResetNodeStyle: (nodeId: string) => void;
}

const Toggle: React.FC<{ checked: boolean; onChange: (v: boolean) => void }> = ({
  checked,
  onChange,
}) => (
  <div
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="relative cursor-pointer shrink-0"
    style={{ width: 32, height: 18 }}
  >
    <div
      className={`absolute inset-0 rounded-full transition-colors duration-150 ${
        checked ? 'bg-sky-500' : 'bg-white/15'
      }`}
    />
    <div
      className="absolute top-0.5 rounded-full bg-white shadow transition-transform duration-150"
      style={{
        width: 14,
        height: 14,
        transform: checked ? 'translateX(16px)' : 'translateX(2px)',
      }}
    />
  </div>
);

const Section: React.FC<{ label: string; rightHint?: string; children: React.ReactNode }> = ({
  label,
  rightHint,
  children,
}) => (
  <div className="px-3 py-2.5 border-t border-white/5">
    <div className="flex items-center justify-between mb-2">
      <p className="text-[10px] text-slate-500 tracking-wider">{label}</p>
      {rightHint && <span className="text-[9px] text-slate-500">{rightHint}</span>}
    </div>
    {children}
  </div>
);

const ColorSwatch: React.FC<{
  color: string;
  isActive: boolean;
  emptyTitle?: string;
  onClick: () => void;
}> = ({ color, isActive, emptyTitle = '默认', onClick }) => {
  const isTransparent = color === 'transparent';
  return (
    <button
      type="button"
      onClick={onClick}
      title={isTransparent ? emptyTitle : color}
      className={`w-5 h-5 rounded border transition-all shrink-0 ${
        isActive
          ? 'ring-2 ring-sky-400 ring-offset-1 ring-offset-slate-900'
          : 'border-white/15 hover:border-white/40'
      }`}
      style={{
        background: isTransparent
          ? 'repeating-linear-gradient(45deg,#555 0,#555 2px,transparent 0,transparent 50%) 0/8px 8px'
          : color,
      }}
    />
  );
};

interface TopicVisualSectionsProps {
  representativeNode: MindMapNode;
  role: MindMapNodeRole;
  globalFontFamily: MindMapFontFamily;
  branchColor: string;
  onPatchStyle: (patch: Partial<MindMapNodeStyle>) => void;
}

const TopicVisualSections: React.FC<TopicVisualSectionsProps> = ({
  representativeNode,
  role,
  globalFontFamily,
  branchColor,
  onPatchStyle,
}) => {
  const style = representativeNode.style ?? {};
  const resolved = resolveEffectiveNodeStyle(representativeNode, {
    depth: role === 'central' ? 0 : role === 'main' ? 1 : 2,
    isRoot: role === 'central',
    isFloatingRoot: role === 'floating',
    isSummaryTopic: role === 'summary',
    globalFontFamily,
    branchColor,
  });

  return (
    <>
      <Section label="快速样式" rightHint="一键重点">
        <div className="grid grid-cols-3 gap-1">
          {QUICK_STYLE_PRESETS.map((qp) => {
            const active = style.quickStyleId === qp.id;
            return (
              <button
                key={qp.id}
                type="button"
                onClick={() => onPatchStyle(qp.style)}
                className={`px-1.5 py-1 rounded text-[10px] font-medium border truncate transition-all ${
                  active ? 'ring-1 ring-white/60' : 'opacity-85 hover:opacity-100'
                }`}
                style={{
                  backgroundColor: qp.swatchBg,
                  borderColor: qp.swatchBorder,
                  color: qp.swatchText,
                }}
              >
                {qp.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() =>
              onPatchStyle({
                quickStyleId: undefined,
                strikethrough: undefined,
                shadow: undefined,
              })
            }
            className="px-1.5 py-1 rounded text-[10px] border border-white/10 bg-white/[0.03] text-slate-400 hover:text-slate-200"
          >
            默认
          </button>
        </div>
      </Section>

      <Section label="形状与边框">
        <div className="grid grid-cols-4 gap-1 mb-2.5">
          {XMIND_NODE_SHAPES.map(({ v, label, symbol }) => (
            <button
              key={v}
              type="button"
              title={label}
              onClick={() => onPatchStyle({ shape: v })}
              className={`py-1 rounded text-[10px] border transition-colors flex flex-col items-center leading-tight ${
                resolved.shape === v
                  ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                  : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/25'
              }`}
            >
              <span className="font-mono text-[11px]">{symbol}</span>
              <span className="text-[9px] opacity-80">{label}</span>
            </button>
          ))}
        </div>

        <div className="flex gap-1 mb-2">
          {(
            [
              { v: 'solid', label: '实线' },
              { v: 'dashed', label: '虚线' },
              { v: 'dotted', label: '点线' },
            ] as const
          ).map(({ v, label }) => (
            <button
              key={v}
              type="button"
              onClick={() => onPatchStyle({ lineStyle: v })}
              className={`flex-1 py-1 rounded text-[10px] border ${
                resolved.lineStyle === v
                  ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                  : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/25'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          {([1, 2, 3] as const).map((bw) => (
            <button
              key={bw}
              type="button"
              onClick={() => onPatchStyle({ borderWidth: bw })}
              className={`flex-1 py-1 rounded text-[10px] font-mono border ${
                resolved.borderWidth === bw
                  ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                  : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/25'
              }`}
            >
              {bw}px
            </button>
          ))}
          <button
            type="button"
            onClick={() => onPatchStyle({ shadow: !resolved.shadow })}
            className={`px-2 py-1 rounded text-[10px] border ${
              resolved.shadow
                ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/25'
            }`}
          >
            投影
          </button>
        </div>
      </Section>

      <Section label="填充与边框色">
        <div className="mb-2">
          <div className="text-[9px] text-slate-500 mb-1">填充</div>
          <div className="flex flex-wrap gap-1.5 items-center">
            {FILL_COLORS.map((c) => (
              <ColorSwatch
                key={`bg-${c}`}
                color={c}
                emptyTitle="无填充"
                isActive={(style.background ?? 'transparent') === c}
                onClick={() => onPatchStyle({ background: c })}
              />
            ))}
            <label
              title="自定义填充色"
              className="w-5 h-5 rounded border border-white/15 hover:border-white/40 cursor-pointer overflow-hidden"
            >
              <input
                type="color"
                className="w-6 h-6 opacity-0 cursor-pointer -ml-0.5 -mt-0.5"
                value={
                  style.background && style.background.startsWith('#')
                    ? style.background.slice(0, 7)
                    : '#4F87FF'
                }
                onChange={(e) => onPatchStyle({ background: e.target.value })}
              />
            </label>
          </div>
        </div>

        <div>
          <div className="text-[9px] text-slate-500 mb-1">边框色</div>
          <div className="flex flex-wrap gap-1.5 items-center">
            {FILL_COLORS.map((c) => (
              <ColorSwatch
                key={`bd-${c}`}
                color={c}
                emptyTitle="默认边框"
                isActive={(style.borderColor ?? 'transparent') === c}
                onClick={() => onPatchStyle({ borderColor: c })}
              />
            ))}
            <label
              title="自定义边框色"
              className="w-5 h-5 rounded border border-white/15 hover:border-white/40 cursor-pointer overflow-hidden"
            >
              <input
                type="color"
                className="w-6 h-6 opacity-0 cursor-pointer -ml-0.5 -mt-0.5"
                value={
                  style.borderColor && style.borderColor.startsWith('#')
                    ? style.borderColor.slice(0, 7)
                    : '#4F87FF'
                }
                onChange={(e) => onPatchStyle({ borderColor: e.target.value })}
              />
            </label>
          </div>
        </div>
      </Section>

      <Section label="文本排印">
        <div className="flex flex-wrap gap-1 mb-2">
          {FONT_FAMILY_OPTIONS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => onPatchStyle({ fontFamily: f.id })}
              className={`px-1.5 py-0.5 rounded text-[10px] border ${
                resolved.fontFamily === f.id
                  ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                  : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/25'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5 items-center mb-2">
          {TEXT_COLORS.map((c) => (
            <ColorSwatch
              key={c}
              color={c}
              emptyTitle="默认文字色"
              isActive={(style.color || 'transparent') === c}
              onClick={() => onPatchStyle({ color: c === 'transparent' ? undefined : c })}
            />
          ))}
          <label
            title="自定义文字色"
            className="w-5 h-5 rounded border border-white/15 hover:border-white/40 cursor-pointer overflow-hidden"
          >
            <input
              type="color"
              className="w-6 h-6 opacity-0 cursor-pointer -ml-0.5 -mt-0.5"
              value={style.color && style.color.startsWith('#') ? style.color : '#F8FAFC'}
              onChange={(e) => onPatchStyle({ color: e.target.value })}
            />
          </label>
        </div>

        <div className="flex items-center gap-2 mb-2">
          <span className="text-[10px] text-slate-500 w-7 shrink-0">字号</span>
          <input
            type="range"
            min={11}
            max={34}
            step={1}
            value={resolved.fontSize}
            onChange={(e) => onPatchStyle({ fontSize: Number(e.target.value) })}
            className="flex-1 accent-sky-500"
          />
          <span className="text-[10px] text-slate-300 w-5 text-right shrink-0 font-mono">
            {resolved.fontSize}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-1 mb-1.5">
          <button
            type="button"
            title="加粗"
            onClick={() => onPatchStyle({ bold: !resolved.bold })}
            className={`py-1 rounded text-xs font-bold border ${
              resolved.bold
                ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/25'
            }`}
          >
            B
          </button>
          <button
            type="button"
            title="斜体"
            onClick={() => onPatchStyle({ italic: !resolved.italic })}
            className={`py-1 rounded text-xs italic border ${
              resolved.italic
                ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/25'
            }`}
          >
            I
          </button>
          <button
            type="button"
            title="删除线"
            onClick={() => onPatchStyle({ strikethrough: !resolved.strikethrough })}
            className={`py-1 rounded text-xs line-through border ${
              resolved.strikethrough
                ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/25'
            }`}
          >
            S
          </button>
          <button
            type="button"
            title="下划线"
            onClick={() => onPatchStyle({ underline: !resolved.underline })}
            className={`py-1 rounded text-xs underline border ${
              resolved.underline
                ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/25'
            }`}
          >
            U
          </button>
        </div>

        <div className="flex gap-1">
          {(
            [
              { v: 'left', label: '左' },
              { v: 'center', label: '中' },
              { v: 'right', label: '右' },
            ] as const
          ).map(({ v, label }) => (
            <button
              key={v}
              type="button"
              onClick={() => onPatchStyle({ textAlign: v })}
              className={`flex-1 py-0.5 rounded text-[10px] border ${
                resolved.textAlign === v
                  ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                  : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/25'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </Section>
    </>
  );
};

type PanelTab = 'style' | 'task' | 'canvas';

export const MindMapStylePanel: React.FC<MindMapStylePanelProps> = ({
  selectedNode,
  selectedNodes = [],
  selectedNodeMeta,
  selectedSummary,
  selectedRelationship,
  selectedBoundary,
  selectedZone,
  selectedCallout,
  canGroupSelectionAsOverlay = false,
  copiedStyle,
  layoutDirection,
  branchStyle,
  canvasBg,
  canvasBgColor,
  compactLayout = false,
  taperedBranch = false,
  globalFontFamily = 'system',
  rainbowBranch,
  branchColor,
  customThemes = [],
  onUpdateNodeStyle,
  onBatchUpdateNodeStyle,
  onCopyStyle,
  onPasteStyle,
  onSyncStyleToSiblings,
  onSyncStyleToSameDepth,
  onResetBatchStyles,
  onInsertBoundaryFromSelection,
  onInsertSummaryFromSelection,
  onToggleMarker,
  onUpdateLabels,
  onUpdateNodeLink,
  onToggleTodo,
  onUpdateTask,
  onUpdateImage,
  onOpenPopover,
  onUpdateSummary,
  onDeleteSummary,
  onSelectSummaryTopic,
  onUpdateRelationship,
  onDeleteRelationship,
  onUpdateBoundary,
  onDeleteBoundary,
  onAddSummaryForBoundary,
  onUpdateZone,
  onDeleteZone,
  onUpdateCallout,
  onDeleteCallout,
  onLayoutDirectionChange,
  onBranchStyleChange,
  onCanvasBgChange,
  onCanvasBgColorChange,
  onCompactLayoutChange,
  onTaperedBranchChange,
  onGlobalFontFamilyChange,
  onRainbowBranchChange,
  onBranchColorChange,
  onApplyColorTheme,
  onSaveCustomTheme,
  onDeleteCustomTheme,
  focusLinkSignal = 0,
  onResetNodeStyle,
}) => {
  const [activeTab, setActiveTab] = useState<PanelTab>('style');
  const [isAddingTheme, setIsAddingTheme] = useState(false);
  const [themeDraftName, setThemeDraftName] = useState('');
  const imgInputRef = useRef<HTMLInputElement>(null);
  const linkInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusLinkSignal > 0 && selectedNode) {
      setActiveTab('style');
      requestAnimationFrame(() => {
        linkInputRef.current?.focus();
        linkInputRef.current?.select();
      });
    }
  }, [focusLinkSignal, selectedNode]);

  const panelWrapCls =
    'flex flex-col h-full bg-slate-900/95 backdrop-blur-xl border-l border-white/10 select-none overflow-y-auto';

  // ==================== 1. 概要括号条件检查器 ====================
  if (selectedSummary && !selectedNode) {
    const { hostNodeId, summary } = selectedSummary;
    const curShape: MindMapSummaryShape = summary.bracketShape ?? 'brace';
    const curWidth = summary.lineWidth ?? 2;
    const curColor = summary.borderColor || '#38BDF8';
    return (
      <div className={panelWrapCls} style={{ width: 236, minWidth: 236 }}>
        <div className="px-3 py-2.5 border-b border-white/10 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-200">概要</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-400/30">
            #{summary.rangeStart + 1}-#{summary.rangeEnd + 1}
          </span>
        </div>

        <Section label="括号造型">
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { v: 'brace', label: '{ 花括号' },
                { v: 'square', label: '[ 方括号' },
                { v: 'straight', label: '< 折线' },
              ] as const
            ).map(({ v, label }) => (
              <button
                key={v}
                type="button"
                onClick={() => onUpdateSummary?.(hostNodeId, summary.id, { bracketShape: v })}
                className={`py-1 rounded text-[10px] border ${
                  curShape === v
                    ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                    : 'bg-white/5 border-white/10 text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </Section>

        <Section label="线宽">
          <div className="flex gap-1">
            {(
              [
                { v: 1.5, label: '细' },
                { v: 2, label: '中' },
                { v: 3, label: '粗' },
              ] as const
            ).map(({ v, label }) => (
              <button
                key={v}
                type="button"
                onClick={() => onUpdateSummary?.(hostNodeId, summary.id, { lineWidth: v })}
                className={`flex-1 py-1 rounded text-[11px] border ${
                  curWidth === v
                    ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                    : 'bg-white/5 border-white/10 text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </Section>

        <Section label="颜色">
          <div className="flex flex-wrap items-center gap-1.5">
            {BOUNDARY_BORDER_COLORS.map((c) => (
              <ColorSwatch
                key={c}
                color={c}
                isActive={curColor.toLowerCase() === c.toLowerCase()}
                onClick={() => onUpdateSummary?.(hostNodeId, summary.id, { borderColor: c })}
              />
            ))}
            <input
              type="color"
              value={/^#[0-9a-f]{6}$/i.test(curColor) ? curColor : '#38BDF8'}
              onChange={(e) =>
                onUpdateSummary?.(hostNodeId, summary.id, { borderColor: e.target.value })
              }
              className="w-5 h-5 rounded cursor-pointer bg-transparent border border-white/15"
            />
          </div>
        </Section>

        <div className="mt-auto px-3 py-3 border-t border-white/5 space-y-2">
          {onSelectSummaryTopic && (
            <button
              type="button"
              onClick={() => onSelectSummaryTopic(summary.topic.id)}
              className="w-full py-1.5 rounded text-[11px] text-sky-300 border border-sky-500/30 hover:bg-sky-500/15"
            >
              选中概要主题卡片
            </button>
          )}
          <button
            type="button"
            onClick={() => onDeleteSummary?.(hostNodeId, summary.id)}
            className="w-full py-1.5 rounded text-[11px] text-rose-300 border border-rose-500/30 hover:bg-rose-500/15 flex items-center justify-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>删除概要</span>
          </button>
        </div>
      </div>
    );
  }

  // ==================== 2. 关联线条件检查器 ====================
  if (selectedRelationship && !selectedNode) {
    const relLineStyle: MindMapNodeLineStyle =
      selectedRelationship.lineStyle ??
      (selectedRelationship.dashed === false ? 'solid' : 'dashed');
    const relWidth = selectedRelationship.lineWidth ?? 1.8;
    return (
      <div className={panelWrapCls} style={{ width: 236, minWidth: 236 }}>
        <div className="px-3 py-2.5 border-b border-white/10 text-xs font-semibold text-slate-200">
          关联线
        </div>
        <Section label="线型与虚实">
          <div className="flex gap-1.5 mb-2">
            {(
              [
                { v: 'curve', label: '曲线' },
                { v: 'straight', label: '直线' },
              ] as const
            ).map(({ v, label }) => (
              <button
                key={v}
                type="button"
                onClick={() =>
                  onUpdateRelationship?.(selectedRelationship.id, { style: v })
                }
                className={`flex-1 py-1 rounded text-[11px] border ${
                  (selectedRelationship.style ?? 'curve') === v
                    ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                    : 'bg-white/5 border-white/10 text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex gap-1 mb-2">
            {(
              [
                { v: 'dashed', label: '虚线' },
                { v: 'dotted', label: '点线' },
                { v: 'solid', label: '实线' },
              ] as const
            ).map(({ v, label }) => (
              <button
                key={v}
                type="button"
                onClick={() =>
                  onUpdateRelationship?.(selectedRelationship.id, {
                    lineStyle: v,
                    dashed: v !== 'solid',
                  })
                }
                className={`flex-1 py-1 rounded text-[10px] border ${
                  relLineStyle === v
                    ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                    : 'bg-white/5 border-white/10 text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex gap-1">
            {([1.5, 2, 3] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() =>
                  onUpdateRelationship?.(selectedRelationship.id, { lineWidth: w })
                }
                className={`flex-1 py-1 rounded text-[10px] font-mono border ${
                  relWidth === w
                    ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                    : 'bg-white/5 border-white/10 text-slate-400'
                }`}
              >
                {w}px
              </button>
            ))}
          </div>
        </Section>
        <Section label="箭头">
          <div className="flex gap-1">
            {(
              [
                {
                  id: 'end',
                  label: '单向 →',
                  arrowStart: 'none' as const,
                  arrowEnd: 'arrow' as const,
                },
                {
                  id: 'both',
                  label: '双向 ↔',
                  arrowStart: 'arrow' as const,
                  arrowEnd: 'arrow' as const,
                },
                {
                  id: 'none',
                  label: '无 —',
                  arrowStart: 'none' as const,
                  arrowEnd: 'none' as const,
                },
              ] as const
            ).map((opt) => {
              const curStart = selectedRelationship.arrowStart ?? 'none';
              const curEnd = selectedRelationship.arrowEnd ?? 'arrow';
              const active = curStart === opt.arrowStart && curEnd === opt.arrowEnd;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    onUpdateRelationship?.(selectedRelationship.id, {
                      arrowStart: opt.arrowStart,
                      arrowEnd: opt.arrowEnd,
                    })
                  }
                  className={`flex-1 py-1 rounded text-[10px] border ${
                    active
                      ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                      : 'bg-white/5 border-white/10 text-slate-400'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </Section>
        <Section label="说明文字">
          <input
            type="text"
            value={selectedRelationship.label ?? ''}
            onChange={(e) =>
              onUpdateRelationship?.(selectedRelationship.id, {
                label: e.target.value || undefined,
              })
            }
            placeholder="关联说明"
            className="w-full px-2 py-1 rounded bg-black/40 border border-white/10 text-[11px] text-slate-200 select-text"
          />
          {selectedRelationship.label && (
            <div className="flex gap-1 mt-2">
              {([10, 12, 14] as const).map((fs) => (
                <button
                  key={fs}
                  type="button"
                  onClick={() =>
                    onUpdateRelationship?.(selectedRelationship.id, { fontSize: fs })
                  }
                  className={`flex-1 py-0.5 rounded text-[10px] font-mono border ${
                    (selectedRelationship.fontSize ?? 10) === fs
                      ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                      : 'bg-white/5 border-white/10 text-slate-400'
                  }`}
                >
                  {fs}px
                </button>
              ))}
            </div>
          )}
        </Section>
        <Section label="颜色">
          <div className="flex flex-wrap items-center gap-1.5">
            {['#F59E0B', '#38BDF8', '#F43F5E', '#10B981', '#C77DFF', '#F8FAFC'].map((c) => (
              <ColorSwatch
                key={c}
                color={c}
                isActive={(selectedRelationship.color || '#F59E0B') === c}
                onClick={() => onUpdateRelationship?.(selectedRelationship.id, { color: c })}
              />
            ))}
            <input
              type="color"
              value={
                /^#[0-9a-f]{6}$/i.test(selectedRelationship.color || '')
                  ? selectedRelationship.color
                  : '#F59E0B'
              }
              onChange={(e) =>
                onUpdateRelationship?.(selectedRelationship.id, { color: e.target.value })
              }
              className="w-5 h-5 rounded cursor-pointer bg-transparent border border-white/15"
            />
          </div>
        </Section>
        <div className="mt-auto px-3 py-3 border-t border-white/5 flex flex-col gap-2">
          <button
            type="button"
            onClick={() =>
              onUpdateRelationship?.(selectedRelationship.id, {
                controlOffset: undefined,
                control2Offset: undefined,
                sourceAnchor: 'auto',
                targetAnchor: 'auto',
              })
            }
            className="w-full py-1.5 rounded text-[11px] text-slate-300 border border-white/10 hover:bg-white/5"
          >
            复位默认曲线
          </button>
          <button
            type="button"
            onClick={() => onDeleteRelationship?.(selectedRelationship.id)}
            className="w-full py-1.5 rounded text-[11px] text-rose-300 border border-rose-500/30 hover:bg-rose-500/15 flex items-center justify-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>删除联系线</span>
          </button>
        </div>
      </div>
    );
  }

  // ==================== 3. 外框条件检查器 ====================
  if (selectedBoundary && !selectedNode) {
    const { hostNodeId, boundary } = selectedBoundary;
    const curShape: MindMapBoundaryShape = boundary.shape ?? 'rounded';
    const curLineStyle: MindMapBoundaryLineStyle =
      boundary.lineStyle ?? (boundary.dashed === false ? 'solid' : 'dashed');
    const curLineWidth = boundary.lineWidth ?? 2;
    const curBorderColor = boundary.borderColor || '#38BDF8';
    const curFill =
      boundary.background !== undefined ? boundary.background : `${curBorderColor}14`;

    return (
      <div className={panelWrapCls} style={{ width: 236, minWidth: 236 }}>
        <div className="px-3 py-2.5 border-b border-white/10 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-200">外框</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-slate-400">
            {boundary.rangeType === 'parent'
              ? '整枝'
              : `#${boundary.rangeStart + 1}-#${boundary.rangeEnd + 1}`}
          </span>
        </div>

        <Section label="快速风格">
          <div className="grid grid-cols-2 gap-1.5">
            {BOUNDARY_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onUpdateBoundary?.(hostNodeId, boundary.id, preset.patch)}
                className="px-2 py-1 rounded text-[11px] border border-white/10 bg-white/5 hover:bg-white/10 text-slate-200 flex items-center gap-1.5 text-left"
              >
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0 border"
                  style={{
                    borderColor: preset.patch.borderColor,
                    backgroundColor: preset.patch.background,
                  }}
                />
                <span className="truncate">{preset.label}</span>
              </button>
            ))}
          </div>
        </Section>

        <Section label="标题" rightHint={boundary.title ? '样式已解锁' : undefined}>
          <input
            type="text"
            value={boundary.title ?? ''}
            onChange={(e) =>
              onUpdateBoundary?.(hostNodeId, boundary.id, {
                title: e.target.value || undefined,
              })
            }
            placeholder="外框标题 (Enter/Space 编辑)"
            className="w-full px-2 py-1 rounded bg-black/40 border border-white/10 text-[11px] text-slate-200 select-text"
          />
          {boundary.title && (
            <div className="mt-2 space-y-1.5">
              <div className="flex gap-1">
                {([10, 12, 14] as const).map((fs) => (
                  <button
                    key={fs}
                    type="button"
                    onClick={() =>
                      onUpdateBoundary?.(hostNodeId, boundary.id, { titleFontSize: fs })
                    }
                    className={`flex-1 py-0.5 rounded text-[10px] font-mono border ${
                      (boundary.titleFontSize ?? 10) === fs
                        ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                        : 'bg-white/5 border-white/10 text-slate-400'
                    }`}
                  >
                    {fs}px
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {BOUNDARY_BORDER_COLORS.map((c) => (
                  <ColorSwatch
                    key={`tc-${c}`}
                    color={c}
                    isActive={(boundary.titleColor || curBorderColor) === c}
                    onClick={() =>
                      onUpdateBoundary?.(hostNodeId, boundary.id, { titleColor: c })
                    }
                  />
                ))}
              </div>
            </div>
          )}
        </Section>

        <Section label="造型">
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                { v: 'rounded', label: '圆角' },
                { v: 'rect', label: '直角' },
                { v: 'pill', label: '胶囊' },
                { v: 'cloud', label: '云朵' },
              ] as const
            ).map(({ v, label }) => (
              <button
                key={v}
                type="button"
                onClick={() => onUpdateBoundary?.(hostNodeId, boundary.id, { shape: v })}
                className={`py-1 rounded text-[11px] border ${
                  curShape === v
                    ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                    : 'bg-white/5 border-white/10 text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </Section>

        <Section label="线条与粗细">
          <div className="flex gap-1 mb-2">
            {(
              [
                { v: 'dashed', label: '虚线' },
                { v: 'dotted', label: '点线' },
                { v: 'solid', label: '实线' },
              ] as const
            ).map(({ v, label }) => (
              <button
                key={v}
                type="button"
                onClick={() =>
                  onUpdateBoundary?.(hostNodeId, boundary.id, {
                    lineStyle: v,
                    dashed: v !== 'solid',
                  })
                }
                className={`flex-1 py-1 rounded text-[11px] border ${
                  curLineStyle === v
                    ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                    : 'bg-white/5 border-white/10 text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex gap-1">
            {(
              [
                { v: 1.5, label: '细' },
                { v: 2, label: '中' },
                { v: 3, label: '粗' },
              ] as const
            ).map(({ v, label }) => (
              <button
                key={v}
                type="button"
                onClick={() => onUpdateBoundary?.(hostNodeId, boundary.id, { lineWidth: v })}
                className={`flex-1 py-1 rounded text-[11px] border ${
                  curLineWidth === v
                    ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                    : 'bg-white/5 border-white/10 text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </Section>

        <Section label="边框色">
          <div className="flex flex-wrap items-center gap-1.5">
            {BOUNDARY_BORDER_COLORS.map((c) => (
              <ColorSwatch
                key={c}
                color={c}
                isActive={curBorderColor.toLowerCase() === c.toLowerCase()}
                onClick={() => onUpdateBoundary?.(hostNodeId, boundary.id, { borderColor: c })}
              />
            ))}
            <input
              type="color"
              title="自定义边框色"
              value={/^#[0-9a-f]{6}$/i.test(curBorderColor) ? curBorderColor : '#38BDF8'}
              onChange={(e) =>
                onUpdateBoundary?.(hostNodeId, boundary.id, { borderColor: e.target.value })
              }
              className="w-5 h-5 rounded cursor-pointer bg-transparent border border-white/15"
            />
          </div>
        </Section>

        <Section label="填充背景">
          <div className="flex flex-wrap items-center gap-1.5">
            {BOUNDARY_FILL_COLORS.map((c) => (
              <ColorSwatch
                key={c}
                color={c}
                emptyTitle="无填充"
                isActive={curFill === c}
                onClick={() => onUpdateBoundary?.(hostNodeId, boundary.id, { background: c })}
              />
            ))}
            <input
              type="color"
              title="自定义填充色"
              value={/^#[0-9a-f]{6}/i.test(curFill) ? curFill.slice(0, 7) : '#38BDF8'}
              onChange={(e) =>
                onUpdateBoundary?.(hostNodeId, boundary.id, {
                  background: `${e.target.value}1F`,
                })
              }
              className="w-5 h-5 rounded cursor-pointer bg-transparent border border-white/15"
            />
          </div>
        </Section>

        <div className="mt-auto px-3 py-3 border-t border-white/5 space-y-2">
          {boundary.rangeType === 'children' && onAddSummaryForBoundary && (
            <button
              type="button"
              onClick={() => onAddSummaryForBoundary(hostNodeId, boundary)}
              className="w-full py-1.5 rounded text-[11px] text-sky-300 border border-sky-500/30 hover:bg-sky-500/15"
            >
              为此范围添加概要
            </button>
          )}
          <button
            type="button"
            onClick={() => onDeleteBoundary?.(hostNodeId, boundary.id)}
            className="w-full py-1.5 rounded text-[11px] text-rose-300 border border-rose-500/30 hover:bg-rose-500/15 flex items-center justify-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>删除外框</span>
          </button>
        </div>
      </div>
    );
  }

  // ==================== 4. 分区框条件检查器 ====================
  if (selectedZone && !selectedNode) {
    return (
      <div className={panelWrapCls} style={{ width: 236, minWidth: 236 }}>
        <div className="px-3 py-2.5 border-b border-white/10 text-xs font-semibold text-slate-200">
          分区框
        </div>
        <Section label="标题">
          <input
            type="text"
            value={selectedZone.title ?? ''}
            onChange={(e) =>
              onUpdateZone?.(selectedZone.id, { title: e.target.value })
            }
            placeholder="分区名称"
            className="w-full px-2 py-1 rounded bg-black/40 border border-white/10 text-[11px] text-slate-200 select-text"
          />
        </Section>
        <Section label="颜色">
          <div className="flex flex-wrap gap-1.5">
            {['#38BDF8', '#A855F7', '#10B981', '#F59E0B', '#F43F5E', '#94A3B8'].map((c) => (
              <ColorSwatch
                key={c}
                color={c}
                isActive={(selectedZone.color || '#38BDF8') === c}
                onClick={() => onUpdateZone?.(selectedZone.id, { color: c })}
              />
            ))}
          </div>
        </Section>
        <Section label="边框与填充透明度">
          <div className="flex gap-1 mb-2">
            {(
              [
                { dashed: false, label: '实线' },
                { dashed: true, label: '虚线' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => onUpdateZone?.(selectedZone.id, { dashed: opt.dashed })}
                className={`flex-1 py-1 rounded text-[10px] border ${
                  Boolean(selectedZone.dashed) === opt.dashed
                    ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                    : 'bg-white/5 border-white/10 text-slate-400'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="flex gap-1">
            {(
              [
                { v: 0.08, label: '浅 8%' },
                { v: 0.16, label: '中 16%' },
                { v: 0.28, label: '浓 28%' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => onUpdateZone?.(selectedZone.id, { fillOpacity: opt.v })}
                className={`flex-1 py-1 rounded text-[10px] border ${
                  (selectedZone.fillOpacity ?? 0.08) === opt.v
                    ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                    : 'bg-white/5 border-white/10 text-slate-400'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </Section>
        <Section label="位置与尺寸">
          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
            <label className="flex items-center gap-1 bg-black/40 border border-white/10 rounded px-1.5 py-1">
              <span className="text-slate-500">W</span>
              <input
                type="number"
                min={120}
                max={2400}
                value={Math.round(selectedZone.width)}
                onChange={(e) => {
                  const val = Math.max(120, Number(e.target.value) || 120);
                  onUpdateZone?.(selectedZone.id, { width: val });
                }}
                className="w-full bg-transparent text-slate-200 font-mono outline-none select-text"
              />
            </label>
            <label className="flex items-center gap-1 bg-black/40 border border-white/10 rounded px-1.5 py-1">
              <span className="text-slate-500">H</span>
              <input
                type="number"
                min={80}
                max={2400}
                value={Math.round(selectedZone.height)}
                onChange={(e) => {
                  const val = Math.max(80, Number(e.target.value) || 80);
                  onUpdateZone?.(selectedZone.id, { height: val });
                }}
                className="w-full bg-transparent text-slate-200 font-mono outline-none select-text"
              />
            </label>
          </div>
        </Section>
        <div className="mt-auto px-3 py-3 border-t border-white/5">
          <button
            type="button"
            onClick={() => onDeleteZone?.(selectedZone.id)}
            className="w-full py-1.5 rounded text-[11px] text-rose-300 border border-rose-500/30 hover:bg-rose-500/15 flex items-center justify-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>删除分区框</span>
          </button>
        </div>
      </div>
    );
  }

  // ==================== 5. 标注气泡条件检查器 ====================
  if (selectedCallout && !selectedNode) {
    const { hostNodeId, callout } = selectedCallout;
    const calShape: MindMapCalloutShape = callout.shape ?? 'pill';
    return (
      <div className={panelWrapCls} style={{ width: 236, minWidth: 236 }}>
        <div className="px-3 py-2.5 border-b border-white/10 text-xs font-semibold text-slate-200">
          标注气泡
        </div>
        <Section label="文字与排印">
          <input
            type="text"
            value={callout.title}
            onChange={(e) =>
              onUpdateCallout?.(hostNodeId, callout.id, { title: e.target.value })
            }
            placeholder="标注内容"
            className="w-full px-2 py-1 rounded bg-black/40 border border-white/10 text-[11px] text-slate-200 select-text mb-2"
          />
          <div className="flex gap-1">
            {([10, 11, 13] as const).map((fs) => (
              <button
                key={fs}
                type="button"
                onClick={() => onUpdateCallout?.(hostNodeId, callout.id, { fontSize: fs })}
                className={`flex-1 py-0.5 rounded text-[10px] font-mono border ${
                  (callout.fontSize ?? 11) === fs
                    ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                    : 'bg-white/5 border-white/10 text-slate-400'
                }`}
              >
                {fs}px
              </button>
            ))}
            <button
              type="button"
              onClick={() =>
                onUpdateCallout?.(hostNodeId, callout.id, { bold: !callout.bold })
              }
              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                callout.bold
                  ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                  : 'bg-white/5 border-white/10 text-slate-400'
              }`}
            >
              B
            </button>
          </div>
        </Section>
        <Section label="造型与边框">
          <div className="flex gap-1 mb-2">
            {(
              [
                { v: 'pill', label: '胶囊' },
                { v: 'rounded', label: '圆角' },
                { v: 'rect', label: '直角' },
              ] as const
            ).map(({ v, label }) => (
              <button
                key={v}
                type="button"
                onClick={() => onUpdateCallout?.(hostNodeId, callout.id, { shape: v })}
                className={`flex-1 py-1 rounded text-[10px] border ${
                  calShape === v
                    ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                    : 'bg-white/5 border-white/10 text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => onUpdateCallout?.(hostNodeId, callout.id, { dashed: false })}
              className={`flex-1 py-0.5 rounded text-[10px] border ${
                !callout.dashed
                  ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                  : 'bg-white/5 border-white/10 text-slate-400'
              }`}
            >
              实线
            </button>
            <button
              type="button"
              onClick={() => onUpdateCallout?.(hostNodeId, callout.id, { dashed: true })}
              className={`flex-1 py-0.5 rounded text-[10px] border ${
                callout.dashed
                  ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                  : 'bg-white/5 border-white/10 text-slate-400'
              }`}
            >
              虚线
            </button>
            {([1, 2] as const).map((lw) => (
              <button
                key={lw}
                type="button"
                onClick={() => onUpdateCallout?.(hostNodeId, callout.id, { lineWidth: lw })}
                className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                  (callout.lineWidth ?? 1) === lw
                    ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                    : 'bg-white/5 border-white/10 text-slate-400'
                }`}
              >
                {lw}px
              </button>
            ))}
          </div>
        </Section>
        <Section label="配色">
          <div className="flex flex-wrap gap-1.5">
            {['#F59E0B', '#38BDF8', '#10B981', '#F43F5E', '#A855F7', '#F8FAFC'].map((c) => (
              <ColorSwatch
                key={c}
                color={c}
                isActive={(callout.borderColor || '#F59E0B') === c}
                onClick={() =>
                  onUpdateCallout?.(hostNodeId, callout.id, {
                    borderColor: c,
                    background: `${c}33`,
                    color: c === '#F8FAFC' ? '#F8FAFC' : undefined,
                  })
                }
              />
            ))}
          </div>
        </Section>
        <div className="mt-auto px-3 py-3 border-t border-white/5 flex flex-col gap-2">
          <button
            type="button"
            onClick={() =>
              onUpdateCallout?.(hostNodeId, callout.id, { offsetX: 0, offsetY: 0 })
            }
            className="w-full py-1.5 rounded text-[11px] text-slate-300 border border-white/10 hover:bg-white/5"
          >
            复位默认位置
          </button>
          <button
            type="button"
            onClick={() => onDeleteCallout?.(hostNodeId, callout.id)}
            className="w-full py-1.5 rounded text-[11px] text-rose-300 border border-rose-500/30 hover:bg-rose-500/15 flex items-center justify-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>删除标注气泡</span>
          </button>
        </div>
      </div>
    );
  }

  // ==================== 6. 多选主题批量样式模式 ====================
  if (selectedNodes.length >= 2) {
    const targetIds = selectedNodes.map((n) => n.id);
    return (
      <div className={panelWrapCls} style={{ width: 236, minWidth: 236 }}>
        <div className="px-3 py-2.5 border-b border-white/10 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-sky-400" />
            <span>批量样式</span>
          </span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-400/30">
            已选 {selectedNodes.length} 个主题
          </span>
        </div>

        <div className="px-3 py-2 flex gap-1.5 border-b border-white/5">
          {onCopyStyle && (
            <button
              type="button"
              onClick={onCopyStyle}
              className="flex-1 py-1 rounded text-[10px] bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 flex items-center justify-center gap-1"
            >
              <Copy className="w-3 h-3" />
              <span>复制首项</span>
            </button>
          )}
          {onPasteStyle && (
            <button
              type="button"
              disabled={!copiedStyle}
              onClick={onPasteStyle}
              className={`flex-1 py-1 rounded text-[10px] border flex items-center justify-center gap-1 ${
                copiedStyle
                  ? 'bg-sky-500/15 border-sky-400/40 text-sky-200 hover:bg-sky-500/25'
                  : 'bg-white/[0.02] border-white/5 text-slate-600 cursor-not-allowed'
              }`}
            >
              <ClipboardPaste className="w-3 h-3" />
              <span>粘贴全部</span>
            </button>
          )}
        </div>

        {canGroupSelectionAsOverlay && (
          <Section label="选区组合" rightHint="同级连续分支">
            <div className="flex gap-1.5">
              {onInsertBoundaryFromSelection && (
                <button
                  type="button"
                  onClick={onInsertBoundaryFromSelection}
                  className="flex-1 py-1 rounded text-[10px] border border-sky-500/30 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20"
                >
                  + 外框
                </button>
              )}
              {onInsertSummaryFromSelection && (
                <button
                  type="button"
                  onClick={onInsertSummaryFromSelection}
                  className="flex-1 py-1 rounded text-[10px] border border-cyan-500/30 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20"
                >
                  + 概要
                </button>
              )}
            </div>
          </Section>
        )}

        <TopicVisualSections
          representativeNode={selectedNodes[0]}
          role="sub"
          globalFontFamily={globalFontFamily}
          branchColor={branchColor}
          onPatchStyle={(s) => onBatchUpdateNodeStyle?.(targetIds, s)}
        />

        <div className="mt-auto px-3 py-3 border-t border-white/5 shrink-0">
          <button
            type="button"
            onClick={() => onResetBatchStyles?.(targetIds)}
            className="w-full py-1.5 rounded text-[11px] text-slate-400 border border-white/10 hover:border-white/25 hover:text-slate-200 transition-colors"
          >
            重设全部选中样式
          </button>
        </div>
      </div>
    );
  }

  const effectiveTab: PanelTab = selectedNode ? activeTab : 'canvas';
  const style = selectedNode?.style ?? {};
  const nodeId = selectedNode?.id ?? '';
  const patch = (s: Partial<MindMapNodeStyle>) => {
    if (!nodeId) return;
    onUpdateNodeStyle(nodeId, s);
  };
  const activeMarkers = selectedNode?.markers ?? [];
  const task: MindMapTask = selectedNode?.task ?? { status: 'todo', progress: 0 };
  const role: MindMapNodeRole =
    selectedNodeMeta?.role ?? (selectedNode?.isRoot ? 'central' : 'sub');
  const siblingCount = selectedNodeMeta?.siblingIds.length ?? 0;
  const sameDepthCount = selectedNodeMeta?.sameDepthIds.length ?? 0;
  const relatedSummary = selectedNodeMeta?.relatedSummary ?? null;
  const extraContentCount =
    (selectedNode?.markers?.length ?? 0) +
    (selectedNode?.labels?.length ?? 0) +
    (selectedNode?.link ? 1 : 0) +
    (selectedNode?.image ? 1 : 0) +
    (selectedNode?.equation ? 1 : 0);

  const handlePickImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onUpdateImage || !nodeId) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const img = new Image();
      img.onload = () => {
        const ratio = Math.min(180 / Math.max(1, img.width), 116 / Math.max(1, img.height), 1);
        onUpdateImage(nodeId, {
          dataUrl,
          width: Math.max(48, Math.round(img.width * ratio)),
          height: Math.max(36, Math.round(img.height * ratio)),
          name: file.name,
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const tabs: { id: PanelTab; label: string; disabled?: boolean }[] = [
    { id: 'style', label: '样式', disabled: !selectedNode },
    { id: 'task', label: '任务', disabled: !selectedNode },
    { id: 'canvas', label: '画布' },
  ];

  const allThemes = [...MINDMAP_COLOR_THEMES, ...customThemes];

  return (
    <div className={panelWrapCls} style={{ width: 236, minWidth: 236 }}>
      <div className="flex shrink-0 border-b border-white/5">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            disabled={t.disabled}
            onClick={() => setActiveTab(t.id)}
            className={`flex-1 py-2 text-[11px] font-medium transition-colors ${
              t.disabled
                ? 'text-slate-600 cursor-not-allowed'
                : effectiveTab === t.id
                  ? 'text-sky-400 border-b-2 border-sky-400 cursor-pointer'
                  : 'text-slate-400 hover:text-slate-200 cursor-pointer'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ==================== 7. 单节点上下文条件样式面板 ==================== */}
      {effectiveTab === 'style' && selectedNode && (
        <>
          <div className="px-3 py-2 border-b border-white/5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded border ${ROLE_BADGE_MAP[role].cls}`}
              >
                {ROLE_BADGE_MAP[role].label}
              </span>
              <div className="flex items-center gap-1">
                {onCopyStyle && (
                  <button
                    type="button"
                    title="复制样式 (Ctrl+Alt+C)"
                    onClick={onCopyStyle}
                    className="p-1 rounded bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                )}
                {onPasteStyle && (
                  <button
                    type="button"
                    disabled={!copiedStyle}
                    title="粘贴样式 (Ctrl+Alt+V)"
                    onClick={onPasteStyle}
                    className={`p-1 rounded border ${
                      copiedStyle
                        ? 'bg-sky-500/15 border-sky-400/40 text-sky-200 hover:bg-sky-500/25'
                        : 'bg-white/[0.02] border-white/5 text-slate-600 cursor-not-allowed'
                    }`}
                  >
                    <ClipboardPaste className="w-3 h-3" />
                  </button>
                )}
                <button
                  type="button"
                  title="重设主题样式"
                  onClick={() => onResetNodeStyle(nodeId)}
                  className="p-1 rounded bg-white/5 hover:bg-white/10 border border-white/10 text-slate-400 hover:text-slate-200"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              </div>
            </div>

            {(siblingCount >= 2 || sameDepthCount >= 2) && (
              <div className="flex gap-1">
                {siblingCount >= 2 && onSyncStyleToSiblings && (
                  <button
                    type="button"
                    onClick={onSyncStyleToSiblings}
                    className="flex-1 py-1 rounded text-[10px] bg-white/[0.04] hover:bg-sky-500/15 border border-white/10 hover:border-sky-400/40 text-slate-300 flex items-center justify-center gap-1"
                  >
                    <Users className="w-3 h-3 text-sky-400" />
                    <span>同步同级({siblingCount})</span>
                  </button>
                )}
                {sameDepthCount >= 2 && onSyncStyleToSameDepth && (
                  <button
                    type="button"
                    onClick={onSyncStyleToSameDepth}
                    className="flex-1 py-1 rounded text-[10px] bg-white/[0.04] hover:bg-indigo-500/15 border border-white/10 hover:border-indigo-400/40 text-slate-300 flex items-center justify-center gap-1"
                  >
                    <Sparkles className="w-3 h-3 text-indigo-300" />
                    <span>同层级({sameDepthCount})</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <TopicVisualSections
            representativeNode={selectedNode}
            role={role}
            globalFontFamily={globalFontFamily}
            branchColor={branchColor}
            onPatchStyle={patch}
          />

          {/* 条件区: 中心主题 -> 方向快捷结构 */}
          {role === 'central' && (
            <Section label="中心结构" rightHint="仅中心主题">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => onLayoutDirectionChange('right')}
                  className={`flex-1 py-1 rounded text-[10px] border ${
                    layoutDirection === 'right'
                      ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                      : 'bg-white/5 border-white/10 text-slate-400'
                  }`}
                >
                  → 向右导图
                </button>
                <button
                  type="button"
                  onClick={() => onLayoutDirectionChange('both')}
                  className={`flex-1 py-1 rounded text-[10px] border ${
                    layoutDirection === 'both'
                      ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                      : 'bg-white/5 border-white/10 text-slate-400'
                  }`}
                >
                  ↔ 双向平衡
                </button>
              </div>
            </Section>
          )}

          {/* 条件区: 主分支/子分支 -> 连入分支线条覆写 */}
          {(role === 'main' || role === 'sub') && (
            <Section label="连入分支线条" rightHint="仅非根分支">
              <div className="flex gap-1 mb-2">
                {(
                  [
                    { v: undefined, label: '跟随' },
                    { v: 'curve' as const, label: '曲线' },
                    { v: 'elbow' as const, label: '折线' },
                    { v: 'straight' as const, label: '直线' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => patch({ branchLineStyle: opt.v })}
                    className={`flex-1 py-1 rounded text-[10px] border ${
                      style.branchLineStyle === opt.v
                        ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                        : 'bg-white/5 border-white/10 text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <div className="flex gap-1 flex-1">
                  {([1.5, 2, 3] as const).map((bw) => (
                    <button
                      key={bw}
                      type="button"
                      onClick={() => patch({ branchLineWidth: bw })}
                      className={`flex-1 py-0.5 rounded text-[10px] font-mono border ${
                        style.branchLineWidth === bw
                          ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                          : 'bg-white/5 border-white/10 text-slate-400'
                      }`}
                    >
                      {bw}
                    </button>
                  ))}
                </div>
                <input
                  type="color"
                  title="分支颜色覆写"
                  value={
                    style.branchColor && style.branchColor.startsWith('#')
                      ? style.branchColor
                      : branchColor || '#4F87FF'
                  }
                  onChange={(e) => patch({ branchColor: e.target.value })}
                  className="w-5 h-5 rounded cursor-pointer bg-transparent border border-white/15 shrink-0"
                />
                {(style.branchColor || style.branchLineStyle || style.branchLineWidth) && (
                  <button
                    type="button"
                    title="还原继承"
                    onClick={() =>
                      patch({
                        branchColor: undefined,
                        branchLineStyle: undefined,
                        branchLineWidth: undefined,
                      })
                    }
                    className="p-0.5 text-[10px] text-slate-400 hover:text-slate-200"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                )}
              </div>
            </Section>
          )}

          {/* 条件区: 概要主题 -> 关联概要括号快捷调节 */}
          {role === 'summary' && relatedSummary && onUpdateSummary && (
            <Section label="关联概要括号" rightHint="随概要主题出现">
              <div className="flex gap-1 mb-1.5">
                {(
                  [
                    { v: 'brace', label: '{' },
                    { v: 'square', label: '[' },
                    { v: 'straight', label: '<' },
                  ] as const
                ).map(({ v, label }) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() =>
                      onUpdateSummary(relatedSummary.hostNodeId, relatedSummary.summary.id, {
                        bracketShape: v,
                      })
                    }
                    className={`flex-1 py-0.5 rounded text-[11px] font-mono border ${
                      (relatedSummary.summary.bracketShape ?? 'brace') === v
                        ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                        : 'bg-white/5 border-white/10 text-slate-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
                <input
                  type="color"
                  value={relatedSummary.summary.borderColor || '#38BDF8'}
                  onChange={(e) =>
                    onUpdateSummary(relatedSummary.hostNodeId, relatedSummary.summary.id, {
                      borderColor: e.target.value,
                    })
                  }
                  className="w-5 h-5 rounded cursor-pointer bg-transparent border border-white/15"
                />
              </div>
            </Section>
          )}

          {/* 条件区: 节点已插入图片 -> 图片尺寸精确调节 */}
          {selectedNode.image && (
            <Section label="图片尺寸" rightHint="有图时解锁">
              <div className="grid grid-cols-2 gap-1.5 mb-2 text-[10px]">
                <label className="flex items-center gap-1 bg-black/40 border border-white/10 rounded px-1.5 py-1">
                  <span className="text-slate-500">W</span>
                  <input
                    type="number"
                    min={48}
                    max={360}
                    value={Math.round(selectedNode.image.width)}
                    onChange={(e) => {
                      const nw = Math.max(48, Math.min(360, Number(e.target.value) || 48));
                      onUpdateImage?.(nodeId, { ...selectedNode.image!, width: nw });
                    }}
                    className="w-full bg-transparent text-slate-200 font-mono outline-none select-text"
                  />
                </label>
                <label className="flex items-center gap-1 bg-black/40 border border-white/10 rounded px-1.5 py-1">
                  <span className="text-slate-500">H</span>
                  <input
                    type="number"
                    min={36}
                    max={280}
                    value={Math.round(selectedNode.image.height)}
                    onChange={(e) => {
                      const nh = Math.max(36, Math.min(280, Number(e.target.value) || 36));
                      onUpdateImage?.(nodeId, { ...selectedNode.image!, height: nh });
                    }}
                    className="w-full bg-transparent text-slate-200 font-mono outline-none select-text"
                  />
                </label>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => imgInputRef.current?.click()}
                  className="flex-1 py-1 rounded text-[10px] bg-white/5 border border-white/10 text-slate-300 hover:border-white/25"
                >
                  更换图片
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateImage?.(nodeId, undefined)}
                  className="px-2 py-1 rounded text-[10px] text-rose-300 border border-rose-500/30 hover:bg-rose-500/15"
                >
                  移除图片
                </button>
              </div>
            </Section>
          )}

          {/* 隐藏的图片拾取 Input，保留单节点快捷换图/插图 */}
          <input
            ref={imgInputRef}
            type="file"
            accept="image/*"
            onChange={handlePickImageFile}
            className="hidden"
          />

          {/* 内容附加能力折叠收口：聚焦样式主线同时 100% 保留标记/标签/链接/图片/公式入口 */}
          <details className="border-t border-white/5 group">
            <summary className="px-3 py-2 text-[10px] text-slate-400 hover:text-slate-200 cursor-pointer flex items-center justify-between list-none">
              <span>
                内容附加（标记·标签·链接·媒体）
                {extraContentCount > 0 ? ` · ${extraContentCount}` : ''}
              </span>
              <ChevronDown className="w-3 h-3 transition-transform group-open:rotate-180" />
            </summary>
            <div className="px-3 pb-3 space-y-2.5">
              <div>
                <div className="text-[9px] text-slate-500 mb-1">标记</div>
                <div className="flex flex-wrap gap-1">
                  {MINDMAP_MARKER_PRESETS.map((m) => {
                    const active = activeMarkers.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onToggleMarker(nodeId, m.id)}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                          active
                            ? 'ring-1 ring-white/40'
                            : 'bg-white/[0.03] border-white/10 opacity-70 hover:opacity-100'
                        }`}
                        style={
                          active
                            ? {
                                color: m.color,
                                borderColor: `${m.color}88`,
                                backgroundColor: `${m.color}24`,
                              }
                            : { color: m.color }
                        }
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-[9px] text-slate-500 mb-1">标签</div>
                <div className="flex flex-wrap gap-1 items-center">
                  {(selectedNode.labels ?? []).map((lbl) => (
                    <span
                      key={lbl}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] bg-sky-500/15 text-sky-200 border border-sky-500/35"
                    >
                      <span>{lbl}</span>
                      <button
                        type="button"
                        title="移除标签"
                        onClick={() =>
                          onUpdateLabels?.(
                            nodeId,
                            (selectedNode.labels ?? []).filter((x) => x !== lbl)
                          )
                        }
                        className="hover:text-rose-300 cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </span>
                  ))}
                  <button
                    type="button"
                    onClick={() => onOpenPopover?.('label', nodeId)}
                    className="px-2 py-0.5 rounded-full text-[10px] bg-white/5 border border-white/15 text-slate-300 hover:border-white/35"
                  >
                    + 标签
                  </button>
                </div>
              </div>

              <div>
                <div className="text-[9px] text-slate-500 mb-1">链接 / 媒体</div>
                <div className="flex items-center gap-1 mb-1.5">
                  <input
                    ref={linkInputRef}
                    type="text"
                    value={selectedNode.link ?? ''}
                    onChange={(e) => onUpdateNodeLink(nodeId, e.target.value)}
                    placeholder="https:// 或本地路径"
                    className="flex-1 min-w-0 px-2 py-1 rounded bg-black/40 border border-white/10 text-[10px] font-mono text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/60 select-text"
                  />
                  {selectedNode.link && (
                    <button
                      type="button"
                      title="清除链接"
                      onClick={() => onUpdateNodeLink(nodeId, '')}
                      className="p-1 rounded text-slate-500 hover:text-rose-300 hover:bg-white/10 shrink-0"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => imgInputRef.current?.click()}
                    className="flex-1 py-1 rounded text-[10px] bg-white/5 border border-white/10 text-slate-300 hover:border-white/25 flex items-center justify-center gap-1"
                  >
                    <ImagePlus className="w-3 h-3" />
                    <span>{selectedNode.image ? '换图' : '图片'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPopover?.('equation', nodeId)}
                    className="flex-1 py-1 rounded text-[10px] bg-white/5 border border-white/10 text-slate-300 hover:border-white/25 flex items-center justify-center gap-1"
                  >
                    <Sigma className="w-3 h-3" />
                    <span>公式</span>
                  </button>
                </div>
              </div>
            </div>
          </details>

          <div className="mt-auto px-3 py-3 border-t border-white/5 shrink-0">
            <button
              type="button"
              onClick={() => onResetNodeStyle(nodeId)}
              className="w-full py-1.5 rounded text-[11px] text-slate-400 border border-white/10 hover:border-white/25 hover:text-slate-200 transition-colors"
            >
              重设主题样式
            </button>
          </div>
        </>
      )}

      {/* ==================== 任务页 ==================== */}
      {effectiveTab === 'task' && selectedNode && (
        <>
          <Section label="待办复选">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-300">启用待办框</span>
              <Toggle checked={Boolean(selectedNode.todo)} onChange={() => onToggleTodo?.(nodeId)} />
            </div>
          </Section>

          <Section label="状态与优先级">
            <div className="grid grid-cols-3 gap-1.5 mb-2.5">
              {(
                [
                  { id: 'todo', label: '待办' },
                  { id: 'doing', label: '进行' },
                  { id: 'done', label: '完成' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() =>
                    onUpdateTask?.(nodeId, {
                      ...task,
                      status: st.id,
                      progress: st.id === 'done' ? 100 : task.progress ?? 0,
                    })
                  }
                  className={`py-1 rounded text-[10px] border ${
                    selectedNode.task?.status === st.id
                      ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                      : 'bg-white/5 border-white/10 text-slate-400'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 mb-2.5">
              {([1, 2, 3, 4, 5, 6, 7] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() =>
                    onUpdateTask?.(nodeId, {
                      ...task,
                      priority: selectedNode.task?.priority === p ? undefined : p,
                    })
                  }
                  className={`py-1 rounded text-[10px] font-mono border ${
                    selectedNode.task?.priority === p
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                      : 'bg-white/5 border-white/10 text-slate-400'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[10px] text-slate-500 w-7 shrink-0">进度</span>
              <input
                type="range"
                min={0}
                max={100}
                step={10}
                value={selectedNode.task?.progress ?? 0}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  onUpdateTask?.(nodeId, {
                    ...task,
                    progress: val,
                    status: val === 100 ? 'done' : val > 0 ? 'doing' : 'todo',
                  });
                }}
                className="flex-1 accent-sky-500"
              />
              <span className="text-[10px] font-mono text-slate-300 w-7 text-right">
                {selectedNode.task?.progress ?? 0}%
              </span>
            </div>
          </Section>

          <Section label="排期与负责人">
            <div className="flex flex-col gap-2">
              <input
                type="date"
                value={selectedNode.task?.startDate ?? ''}
                onChange={(e) =>
                  onUpdateTask?.(nodeId, {
                    ...task,
                    startDate: e.target.value || undefined,
                  })
                }
                className="px-2 py-1 rounded bg-black/40 border border-white/10 text-[11px] text-slate-200"
              />
              <input
                type="date"
                value={selectedNode.task?.endDate ?? ''}
                onChange={(e) =>
                  onUpdateTask?.(nodeId, {
                    ...task,
                    endDate: e.target.value || undefined,
                  })
                }
                className="px-2 py-1 rounded bg-black/40 border border-white/10 text-[11px] text-slate-200"
              />
              <input
                type="text"
                value={selectedNode.task?.assignee ?? ''}
                onChange={(e) =>
                  onUpdateTask?.(nodeId, {
                    ...task,
                    assignee: e.target.value || undefined,
                  })
                }
                placeholder="负责人"
                className="px-2 py-1 rounded bg-black/40 border border-white/10 text-[11px] text-slate-200 placeholder:text-slate-600 select-text"
              />
            </div>
          </Section>

          {selectedNode.task && (
            <div className="mt-auto px-3 py-3 border-t border-white/5 shrink-0">
              <button
                type="button"
                onClick={() => onUpdateTask?.(nodeId, undefined)}
                className="w-full py-1.5 rounded text-[11px] text-rose-300 border border-rose-500/30 hover:bg-rose-500/15"
              >
                清除任务属性
              </button>
            </div>
          )}
        </>
      )}

      {/* ==================== 8. 无选区 / 画布与全局导图风格 ==================== */}
      {effectiveTab === 'canvas' && (
        <>
          <Section label="结构与高级布局">
            <div className="flex gap-2 mb-2.5">
              <button
                type="button"
                onClick={() => onLayoutDirectionChange('right')}
                className={`flex-1 py-1.5 rounded text-[11px] border transition-colors flex items-center justify-center gap-1 ${
                  layoutDirection === 'right'
                    ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                    : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/25'
                }`}
              >
                <span>→</span>
                <span>向右</span>
              </button>
              <button
                type="button"
                onClick={() => onLayoutDirectionChange('both')}
                className={`flex-1 py-1.5 rounded text-[11px] border transition-colors flex items-center justify-center gap-1 ${
                  layoutDirection === 'both'
                    ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                    : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/25'
                }`}
              >
                <span>↔</span>
                <span>双向</span>
              </button>
            </div>
            <div className="space-y-2">
              {onCompactLayoutChange && (
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-slate-300">紧凑导图</span>
                  <Toggle checked={compactLayout} onChange={onCompactLayoutChange} />
                </div>
              )}
              {onTaperedBranchChange && (
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-slate-300">分支渐细</span>
                  <Toggle checked={taperedBranch} onChange={onTaperedBranchChange} />
                </div>
              )}
            </div>
          </Section>

          <Section label="全局字体">
            <div className="flex flex-wrap gap-1">
              {FONT_FAMILY_OPTIONS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onGlobalFontFamilyChange?.(f.id)}
                  className={`px-2 py-1 rounded text-[10px] border ${
                    globalFontFamily === f.id
                      ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                      : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/25'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </Section>

          <Section label="分支">
            <div className="flex gap-1.5 mb-3">
              {(
                [
                  { v: 'curve', label: '曲线' },
                  { v: 'elbow', label: '折线' },
                  { v: 'straight', label: '直线' },
                ] as const
              ).map(({ v, label }) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => onBranchStyleChange(v)}
                  className={`flex-1 py-1 rounded text-[10px] border transition-colors ${
                    branchStyle === v
                      ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                      : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/25'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] text-slate-300">彩虹分支</span>
              <Toggle checked={rainbowBranch} onChange={onRainbowBranchChange} />
            </div>

            {!rainbowBranch && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-400">主色</span>
                <label className="flex-1 h-6 rounded border border-white/15 hover:border-white/40 cursor-pointer overflow-hidden">
                  <div
                    className="w-full h-full"
                    style={{ background: branchColor || '#4F87FF' }}
                  />
                  <input
                    type="color"
                    className="sr-only"
                    value={branchColor || '#4F87FF'}
                    onChange={(e) => onBranchColorChange(e.target.value)}
                  />
                </label>
              </div>
            )}
          </Section>

          <Section label="背景与底色">
            <div className="flex gap-1.5 mb-2.5">
              {(
                [
                  { v: 'dots', label: '点阵' },
                  { v: 'grid', label: '网格' },
                  { v: 'plain', label: '纯净' },
                ] as const
              ).map(({ v, label }) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => onCanvasBgChange(v)}
                  className={`flex-1 py-1 rounded text-[10px] border transition-colors ${
                    canvasBg === v
                      ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                      : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/25'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {onCanvasBgColorChange && (
              <div className="flex flex-wrap items-center gap-1.5">
                <ColorSwatch
                  color="transparent"
                  emptyTitle="默认画布背景"
                  isActive={!canvasBgColor}
                  onClick={() => onCanvasBgColorChange(undefined)}
                />
                {CANVAS_BG_SWATCHES.map((c) => (
                  <ColorSwatch
                    key={`cbg-${c}`}
                    color={c}
                    isActive={canvasBgColor?.toLowerCase() === c.toLowerCase()}
                    onClick={() => onCanvasBgColorChange(c)}
                  />
                ))}
                <input
                  type="color"
                  title="自定义画布底色"
                  value={canvasBgColor || '#0B111E'}
                  onChange={(e) => onCanvasBgColorChange(e.target.value)}
                  className="w-5 h-5 rounded cursor-pointer bg-transparent border border-white/15"
                />
              </div>
            )}
          </Section>

          <Section label="导图颜色主题">
            <div className="grid grid-cols-2 gap-1.5 mb-2">
              {allThemes.map((theme) => {
                const isCustom = theme.id.startsWith('custom-');
                const isActive =
                  rainbowBranch === theme.rainbowBranch &&
                  canvasBg === theme.canvasBg &&
                  (theme.rainbowBranch ||
                    branchColor.toLowerCase() === theme.branchColor.toLowerCase());
                return (
                  <div
                    key={theme.id}
                    className={`relative group flex flex-col gap-1.5 p-2 rounded-md border text-left transition-colors ${
                      isActive
                        ? 'bg-sky-500/15 border-sky-400/70 text-sky-200'
                        : 'bg-white/[0.03] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (onApplyColorTheme) {
                          onApplyColorTheme(theme);
                        } else {
                          onRainbowBranchChange(theme.rainbowBranch);
                          if (!theme.rainbowBranch) onBranchColorChange(theme.branchColor);
                          onCanvasBgChange(theme.canvasBg);
                        }
                      }}
                      className="text-left w-full"
                    >
                      <div className="flex items-center gap-1 mb-1">
                        {theme.swatches.slice(0, 4).map((sw, idx) => (
                          <span
                            key={`${theme.id}-${idx}`}
                            className="w-3 h-3 rounded-sm border border-white/15 shrink-0"
                            style={{ backgroundColor: sw }}
                          />
                        ))}
                      </div>
                      <div className="text-[10px] font-medium truncate">{theme.label}</div>
                    </button>
                    {isCustom && onDeleteCustomTheme && (
                      <button
                        type="button"
                        title="删除自定义主题"
                        onClick={() => onDeleteCustomTheme(theme.id)}
                        className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 p-0.5 rounded text-slate-400 hover:text-rose-300"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {onSaveCustomTheme &&
              (isAddingTheme ? (
                <div className="flex gap-1">
                  <input
                    autoFocus
                    type="text"
                    value={themeDraftName}
                    onChange={(e) => setThemeDraftName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && themeDraftName.trim()) {
                        onSaveCustomTheme(themeDraftName.trim());
                        setThemeDraftName('');
                        setIsAddingTheme(false);
                      } else if (e.key === 'Escape') {
                        setIsAddingTheme(false);
                      }
                    }}
                    placeholder="主题名称"
                    className="flex-1 min-w-0 px-2 py-1 rounded bg-black/40 border border-sky-400/60 text-[10px] text-slate-100 outline-none select-text"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (themeDraftName.trim()) {
                        onSaveCustomTheme(themeDraftName.trim());
                        setThemeDraftName('');
                      }
                      setIsAddingTheme(false);
                    }}
                    className="px-2 py-1 rounded text-[10px] bg-sky-500/20 border border-sky-400/50 text-sky-200"
                  >
                    保存
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsAddingTheme(true)}
                  className="w-full py-1 rounded text-[10px] border border-dashed border-white/15 hover:border-sky-400/50 text-slate-400 hover:text-sky-200 flex items-center justify-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>存为自定义主题</span>
                </button>
              ))}
          </Section>
        </>
      )}
    </div>
  );
};
