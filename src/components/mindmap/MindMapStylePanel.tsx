import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Trash2,
  ImagePlus,
  Copy,
  ClipboardPaste,
  Layers,
  Plus,
  Check,
  RotateCcw,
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
  MindMapZone,
  MINDMAP_COLOR_THEMES,
  MINDMAP_MARKER_PRESETS,
} from '../../types/mindmap.ts';
import {
  FONT_FAMILY_OPTIONS,
  MindMapNodeRole,
  resolveEffectiveNodeStyle,
  resolveMultiSelectionStyleSummary,
  XMIND_NODE_SHAPES,
} from './styleEngine.ts';
import {
  ColorWell,
  CompactTriggerPopover,
  DividerLine,
  PanelField,
  QuickStylePopover,
  SectionCollapse,
  ShapeGroupPopover,
  ShapeOptionItem,
  StylePopoverRoot,
  UpdateStylePopover,
} from './MindMapStylePrimitives.tsx';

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

const ROLE_BADGE_MAP: Record<MindMapNodeRole, { label: string; cls: string }> = {
  central: { label: '中心主题', cls: 'bg-sky-500/20 text-sky-300 border-sky-400/40' },
  main: { label: '主分支', cls: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/40' },
  sub: { label: '子主题', cls: 'bg-white/10 text-slate-300 border-white/15' },
  floating: { label: '自由主题', cls: 'bg-violet-500/20 text-violet-200 border-violet-400/40' },
  summary: { label: '概要主题', cls: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40' },
};

const TOPIC_SHAPE_OPTIONS: Array<ShapeOptionItem<NonNullable<MindMapNodeStyle['shape']>>> =
  XMIND_NODE_SHAPES.map((s) => ({ value: s.v, label: s.label, symbol: s.symbol }));

const SUMMARY_BRACKET_OPTIONS: Array<ShapeOptionItem<MindMapSummaryShape>> = [
  { value: 'brace', label: '花括号', symbol: '{' },
  { value: 'square', label: '方括号', symbol: '[' },
  { value: 'straight', label: '折线', symbol: '<' },
];

const BOUNDARY_SHAPE_OPTIONS: Array<ShapeOptionItem<MindMapBoundaryShape>> = [
  { value: 'rounded', label: '圆角', symbol: '⌐' },
  { value: 'rect', label: '直角', symbol: '□' },
  { value: 'pill', label: '胶囊', symbol: '( )' },
  { value: 'cloud', label: '云朵', symbol: '☁' },
];

const CALLOUT_SHAPE_OPTIONS: Array<ShapeOptionItem<MindMapCalloutShape>> = [
  { value: 'pill', label: '胶囊', symbol: '( )' },
  { value: 'rounded', label: '圆角', symbol: '⌐' },
  { value: 'rect', label: '直角', symbol: '□' },
];

const REL_STYLE_OPTIONS: Array<ShapeOptionItem<'curve' | 'straight'>> = [
  { value: 'curve', label: '曲线', symbol: '∿' },
  { value: 'straight', label: '直线', symbol: '╱' },
];

const PANEL_WRAP_CLS =
  'flex flex-col h-full bg-slate-900/95 backdrop-blur-xl border-l border-white/10 select-none overflow-y-auto';

export interface SelectedNodeInspectorMeta {
  role: MindMapNodeRole;
  siblingIds: string[];
  sameDepthIds: string[];
  relatedSummary?: { hostNodeId: string; summary: MindMapSummary } | null;
}

interface MindMapStylePanelProps {
  panelMode?: 'format' | 'marker';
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
  onResetNodeStyle: (nodeId: string) => void;
}

const Toggle: React.FC<{ checked: boolean; onChange: (v: boolean) => void }> = ({
  checked,
  onChange,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="relative cursor-pointer shrink-0 rounded-full transition-colors"
    style={{ width: 30, height: 17 }}
  >
    <div
      className={`absolute inset-0 rounded-full transition-colors duration-150 ${
        checked ? 'bg-sky-500' : 'bg-white/15'
      }`}
    />
    <div
      className="absolute top-[2px] rounded-full bg-white shadow transition-transform duration-150"
      style={{
        width: 13,
        height: 13,
        transform: checked ? 'translateX(15px)' : 'translateX(2px)',
      }}
    />
  </button>
);

interface MixedState {
  quickStyle?: boolean;
  shape?: boolean;
  background?: boolean;
  borderColor?: boolean;
  lineStyle?: boolean;
  borderWidth?: boolean;
  shadow?: boolean;
  fontFamily?: boolean;
  fontSize?: boolean;
  bold?: boolean;
  italic?: boolean;
  strikethrough?: boolean;
  underline?: boolean;
  textAlign?: boolean;
  color?: boolean;
}

const TopicVisualSections: React.FC<{
  representativeNode: MindMapNode;
  role: MindMapNodeRole;
  globalFontFamily: MindMapFontFamily;
  branchColor: string;
  showQuickStyle?: boolean;
  mixed?: MixedState;
  onPatchStyle: (patch: Partial<MindMapNodeStyle>) => void;
}> = ({
  representativeNode,
  role,
  globalFontFamily,
  branchColor,
  showQuickStyle = true,
  mixed = {},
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
  const activeFontLabel = mixed.fontFamily
    ? '多选混合'
    : FONT_FAMILY_OPTIONS.find((f) => f.id === resolved.fontFamily)?.label ?? '默认';

  return (
    <>
      {showQuickStyle && (
        <>
          <QuickStylePopover
            id="topic-quick-style"
            activeQuickStyleId={style.quickStyleId}
            mixed={mixed.quickStyle}
            onSelect={onPatchStyle}
          />
          <DividerLine />
        </>
      )}

      <SectionCollapse
        title="形状与外观"
        rightSlot={
          <ShapeGroupPopover
            id="topic-shape"
            title="主题形状"
            value={resolved.shape}
            mixed={mixed.shape}
            options={TOPIC_SHAPE_OPTIONS}
            columns={4}
            popoverWidth={232}
            onChange={(shape) => onPatchStyle({ shape })}
          />
        }
      >
        <PanelField label="填充" inline>
          <ColorWell
            id="topic-fill-color"
            title="填充色"
            emptyLabel="默认填充"
            value={style.background ?? resolved.background}
            mixed={mixed.background}
            onChange={(val) => onPatchStyle({ background: val ?? 'transparent' })}
          />
        </PanelField>

        <PanelField label="边框" inline>
          <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-md border border-white/10">
            {(
              [
                { v: 'solid', label: '实' },
                { v: 'dashed', label: '虚' },
                { v: 'dotted', label: '点' },
              ] as const
            ).map(({ v, label }) => {
              const active = !mixed.lineStyle && resolved.lineStyle === v;
              return (
                <button
                  key={v}
                  type="button"
                  onClick={() => onPatchStyle({ lineStyle: v })}
                  className={`px-1.5 py-0.5 rounded text-[10px] transition-colors cursor-pointer ${
                    active ? 'bg-sky-500/25 text-sky-300' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <ColorWell
            id="topic-border-color"
            title="边框色"
            emptyLabel="默认边框"
            value={style.borderColor ?? resolved.borderColor}
            mixed={mixed.borderColor}
            onChange={(val) => onPatchStyle({ borderColor: val ?? 'transparent' })}
          />
        </PanelField>

        <PanelField label="粗细与投影" inline>
          <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-md border border-white/10">
            {([1, 2, 3] as const).map((bw) => {
              const active = !mixed.borderWidth && resolved.borderWidth === bw;
              return (
                <button
                  key={bw}
                  type="button"
                  onClick={() => onPatchStyle({ borderWidth: bw })}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums cursor-pointer ${
                    active ? 'bg-sky-500/25 text-sky-300' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {bw}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => onPatchStyle({ shadow: !resolved.shadow })}
            className={`h-6 px-2 rounded-md text-[10px] border transition-colors cursor-pointer ${
              !mixed.shadow && resolved.shadow
                ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-slate-200'
            }`}
          >
            投影
          </button>
        </PanelField>
      </SectionCollapse>

      <DividerLine />

      <SectionCollapse title="文本">
        <div className="flex items-center gap-1.5">
          <CompactTriggerPopover
            id="topic-font-family"
            label={activeFontLabel}
            title="字体"
            className="flex-1 min-w-0"
            popoverWidth={186}
          >
            {(close) => (
              <div className="p-1.5 space-y-0.5">
                {FONT_FAMILY_OPTIONS.map((f) => {
                  const active = !mixed.fontFamily && resolved.fontFamily === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        onPatchStyle({ fontFamily: f.id });
                        close();
                      }}
                      className={`w-full px-2.5 py-1.5 rounded-md text-left text-[11px] flex items-center justify-between cursor-pointer ${
                        active
                          ? 'bg-sky-500/20 text-sky-200'
                          : 'text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <span>{f.label}</span>
                      {active && <Check className="w-3 h-3 text-sky-300" />}
                    </button>
                  );
                })}
              </div>
            )}
          </CompactTriggerPopover>

          <div className="flex items-center h-6 rounded-md border border-white/15 bg-white/[0.04] shrink-0">
            <button
              type="button"
              title="减小字号"
              onClick={() => onPatchStyle({ fontSize: Math.max(11, resolved.fontSize - 1) })}
              className="w-5 h-full text-[11px] text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              -
            </button>
            <span className="w-7 text-center text-[10px] font-mono tabular-nums text-slate-200">
              {mixed.fontSize ? '—' : resolved.fontSize}
            </span>
            <button
              type="button"
              title="增大字号"
              onClick={() => onPatchStyle({ fontSize: Math.min(34, resolved.fontSize + 1) })}
              className="w-5 h-full text-[11px] text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              +
            </button>
          </div>
        </div>

        <PanelField label="样式" inline>
          <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-md border border-white/10">
            <button
              type="button"
              title="加粗"
              onClick={() => onPatchStyle({ bold: !resolved.bold })}
              className={`w-6 h-5 rounded text-[11px] font-bold cursor-pointer ${
                !mixed.bold && resolved.bold
                  ? 'bg-sky-500/25 text-sky-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              B
            </button>
            <button
              type="button"
              title="斜体"
              onClick={() => onPatchStyle({ italic: !resolved.italic })}
              className={`w-6 h-5 rounded text-[11px] italic cursor-pointer ${
                !mixed.italic && resolved.italic
                  ? 'bg-sky-500/25 text-sky-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              I
            </button>
            <button
              type="button"
              title="删除线"
              onClick={() => onPatchStyle({ strikethrough: !resolved.strikethrough })}
              className={`w-6 h-5 rounded text-[11px] line-through cursor-pointer ${
                !mixed.strikethrough && resolved.strikethrough
                  ? 'bg-sky-500/25 text-sky-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              S
            </button>
            <button
              type="button"
              title="下划线"
              onClick={() => onPatchStyle({ underline: !resolved.underline })}
              className={`w-6 h-5 rounded text-[11px] underline cursor-pointer ${
                !mixed.underline && resolved.underline
                  ? 'bg-sky-500/25 text-sky-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              U
            </button>
          </div>
          <ColorWell
            id="topic-text-color"
            title="文字颜色"
            emptyLabel="默认字色"
            value={style.color ?? resolved.color}
            mixed={mixed.color}
            onChange={(val) => onPatchStyle({ color: val })}
          />
        </PanelField>

        <PanelField label="对齐" inline>
          <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-md border border-white/10">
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
                className={`px-2 py-0.5 rounded text-[10px] cursor-pointer ${
                  !mixed.textAlign && resolved.textAlign === v
                    ? 'bg-sky-500/25 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </PanelField>
      </SectionCollapse>
    </>
  );
};

export const MindMapStylePanel: React.FC<MindMapStylePanelProps> = ({
  panelMode = 'format',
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
  onResetNodeStyle,
}) => {
  const [formatView, setFormatView] = useState<'object' | 'map'>('object');
  const [isAddingTheme, setIsAddingTheme] = useState(false);
  const [themeDraftName, setThemeDraftName] = useState('');
  const imgInputRef = useRef<HTMLInputElement>(null);

  const selectionSignature =
    selectedNodes.map((n) => n.id).join(',') ||
    selectedSummary?.summary.id ||
    selectedRelationship?.id ||
    selectedBoundary?.boundary.id ||
    selectedZone?.id ||
    selectedCallout?.callout.id ||
    '';

  useEffect(() => {
    if (selectionSignature) {
      setFormatView('object');
    }
  }, [selectionSignature]);

  const panelSizeStyle: React.CSSProperties = { width: 268, minWidth: 268 };

  // ==================== A. 独立右栏「标记 Marker」视图（对齐 Xmind IMAGE 抽屉） ====================
  if (panelMode === 'marker') {
    const activeMarkers = selectedNode?.markers ?? [];
    return (
      <div className={PANEL_WRAP_CLS} style={panelSizeStyle}>
        <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between shrink-0">
          <span className="text-xs font-semibold text-slate-100">标记</span>
          {selectedNode && (
            <span className="text-[10px] text-slate-400 truncate max-w-[140px]">
              {selectedNode.title || '未命名'}
            </span>
          )}
        </div>

        {selectedNode ? (
          <>
            <SectionCollapse title="预设标记">
              <div className="flex flex-wrap gap-1.5">
                {MINDMAP_MARKER_PRESETS.map((m) => {
                  const active = activeMarkers.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onToggleMarker(selectedNode.id, m.id)}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-all cursor-pointer ${
                        active
                          ? 'ring-1 ring-white/50'
                          : 'bg-white/[0.03] border-white/10 opacity-75 hover:opacity-100'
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
            </SectionCollapse>

            <DividerLine />

            <SectionCollapse title="标签">
              <div className="flex flex-wrap gap-1.5 items-center">
                {(selectedNode.labels ?? []).map((lbl) => (
                  <span
                    key={lbl}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] bg-sky-500/15 text-sky-200 border border-sky-500/35"
                  >
                    <span>{lbl}</span>
                    <button
                      type="button"
                      title="移除标签"
                      onClick={() =>
                        onUpdateLabels?.(
                          selectedNode.id,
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
                  onClick={() => onOpenPopover?.('label', selectedNode.id)}
                  className="px-2 py-0.5 rounded-full text-[10px] bg-white/5 border border-white/15 text-slate-300 hover:border-white/35 cursor-pointer"
                >
                  + 标签
                </button>
              </div>
            </SectionCollapse>
          </>
        ) : (
          <div className="px-4 py-10 text-center text-[11px] text-slate-500">
            请在画布中选中节点后添加标记
          </div>
        )}
      </div>
    );
  }

  // ==================== B. 纯净右栏「格式 Format / 画布 Theme」视图 ====================
  const hasSelectedObject = Boolean(
    selectedSummary ||
      selectedRelationship ||
      selectedBoundary ||
      selectedZone ||
      selectedCallout ||
      selectedNodes.length >= 2 ||
      selectedNode
  );
  const showMapPanel = !hasSelectedObject || formatView === 'map';

  const renderCanvasMapPanel = () => {
    const allThemes = [...MINDMAP_COLOR_THEMES, ...customThemes];
    const activeTheme =
      allThemes.find(
        (theme) =>
          rainbowBranch === theme.rainbowBranch &&
          canvasBg === theme.canvasBg &&
          (theme.rainbowBranch ||
            branchColor.toLowerCase() === theme.branchColor.toLowerCase())
      ) ?? allThemes[0];
    const activeGlobalFontLabel =
      FONT_FAMILY_OPTIONS.find((f) => f.id === globalFontFamily)?.label ?? '默认';

    return (
      <>
        <SectionCollapse title="结构与分支">
          <PanelField label="导图方向" inline>
            <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-md border border-white/10">
              <button
                type="button"
                onClick={() => onLayoutDirectionChange('right')}
                className={`px-2 py-0.5 rounded text-[10px] cursor-pointer ${
                  layoutDirection === 'right'
                    ? 'bg-sky-500/25 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                → 向右
              </button>
              <button
                type="button"
                onClick={() => onLayoutDirectionChange('both')}
                className={`px-2 py-0.5 rounded text-[10px] cursor-pointer ${
                  layoutDirection === 'both'
                    ? 'bg-sky-500/25 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                ↔ 双向
              </button>
            </div>
          </PanelField>

          <PanelField label="分支线条" inline>
            <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-md border border-white/10">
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
                  className={`px-2 py-0.5 rounded text-[10px] cursor-pointer ${
                    branchStyle === v
                      ? 'bg-sky-500/25 text-sky-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </PanelField>

          <PanelField label="彩虹分支" inline>
            <Toggle checked={rainbowBranch} onChange={onRainbowBranchChange} />
          </PanelField>

          {!rainbowBranch && (
            <PanelField label="分支主色" inline>
              <ColorWell
                id="map-branch-color"
                title="分支主色"
                allowClear={false}
                value={branchColor || '#4F87FF'}
                onChange={(val) => val && onBranchColorChange(val)}
              />
            </PanelField>
          )}

          {onCompactLayoutChange && (
            <PanelField label="紧凑导图" inline>
              <Toggle checked={compactLayout} onChange={onCompactLayoutChange} />
            </PanelField>
          )}
          {onTaperedBranchChange && (
            <PanelField label="分支渐细" inline>
              <Toggle checked={taperedBranch} onChange={onTaperedBranchChange} />
            </PanelField>
          )}
        </SectionCollapse>

        <DividerLine />

        <SectionCollapse title="全局与背景">
          <PanelField label="全局字体" inline>
            <CompactTriggerPopover
              id="map-global-font"
              label={activeGlobalFontLabel}
              popoverWidth={184}
              className="min-w-[96px]"
            >
              {(close) => (
                <div className="p-1.5 space-y-0.5">
                  {FONT_FAMILY_OPTIONS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        onGlobalFontFamilyChange?.(f.id);
                        close();
                      }}
                      className={`w-full px-2.5 py-1.5 rounded-md text-left text-[11px] flex items-center justify-between cursor-pointer ${
                        globalFontFamily === f.id
                          ? 'bg-sky-500/20 text-sky-200'
                          : 'text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <span>{f.label}</span>
                      {globalFontFamily === f.id && <Check className="w-3 h-3 text-sky-300" />}
                    </button>
                  ))}
                </div>
              )}
            </CompactTriggerPopover>
          </PanelField>

          <PanelField label="背景" inline>
            <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-md border border-white/10">
              {(
                [
                  { v: 'dots', label: '点阵' },
                  { v: 'grid', label: '网格' },
                  { v: 'plain', label: '纯色' },
                ] as const
              ).map(({ v, label }) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => onCanvasBgChange(v)}
                  className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer ${
                    canvasBg === v
                      ? 'bg-sky-500/25 text-sky-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {onCanvasBgColorChange && (
              <ColorWell
                id="map-canvas-bg-color"
                title="画布底色"
                emptyLabel="默认深空"
                value={canvasBgColor}
                swatches={[
                  '#0B111E',
                  '#0F172A',
                  '#131620',
                  '#18181B',
                  '#0B1E1A',
                  '#111827',
                  '#1E1B4B',
                  '#172554',
                  '#09090B',
                ]}
                onChange={(val) => onCanvasBgColorChange(val)}
              />
            )}
          </PanelField>
        </SectionCollapse>

        <DividerLine />

        <SectionCollapse title="颜色主题">
          <CompactTriggerPopover
            id="map-color-theme-popover"
            popoverWidth={240}
            maxHeight={340}
            className="w-full h-9 px-2.5"
            label={
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-0.5">
                  {activeTheme.swatches.slice(0, 4).map((sw, idx) => (
                    <span
                      key={idx}
                      className="w-2.5 h-2.5 rounded-[2px] border border-white/15"
                      style={{ backgroundColor: sw }}
                    />
                  ))}
                </div>
                <span className="text-[11px] truncate">{activeTheme.label}</span>
              </div>
            }
          >
            {(close) => (
              <div className="p-2.5 space-y-2">
                <div className="text-[10px] text-slate-400 px-0.5">导图配色主题</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {allThemes.map((theme) => {
                    const isCustom = theme.id.startsWith('custom-');
                    const isActive = theme.id === activeTheme.id;
                    return (
                      <div
                        key={theme.id}
                        className={`relative group rounded-lg border p-2 transition-colors ${
                          isActive
                            ? 'bg-sky-500/15 border-sky-400/70 text-sky-200'
                            : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/10'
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
                            close();
                          }}
                          className="w-full text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-1 mb-1">
                            {theme.swatches.slice(0, 4).map((sw, idx) => (
                              <span
                                key={`${theme.id}-${idx}`}
                                className="w-2.5 h-2.5 rounded-[2px] border border-white/15 shrink-0"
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
                            className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 p-0.5 rounded text-slate-400 hover:text-rose-300 cursor-pointer"
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </CompactTriggerPopover>

          {onSaveCustomTheme &&
            (isAddingTheme ? (
              <div className="flex gap-1 pt-1">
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
                  className="px-2 py-1 rounded text-[10px] bg-sky-500/20 border border-sky-400/50 text-sky-200 cursor-pointer"
                >
                  保存
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsAddingTheme(true)}
                className="w-full h-7 rounded-md text-[10px] border border-dashed border-white/15 hover:border-sky-400/50 text-slate-400 hover:text-sky-200 flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>存为自定义主题</span>
              </button>
            ))}
        </SectionCollapse>
      </>
    );
  };

  const renderPanelHeader = (objectLabel: string) => {
    if (!hasSelectedObject) {
      return (
        <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between shrink-0">
          <span className="text-xs font-semibold text-slate-100">画布与主题</span>
        </div>
      );
    }
    return (
      <div className="flex shrink-0 border-b border-white/[0.08]">
        <button
          type="button"
          onClick={() => setFormatView('object')}
          className={`flex-1 py-2.5 text-[11px] font-medium transition-colors cursor-pointer ${
            formatView === 'object'
              ? 'text-sky-400 border-b-2 border-sky-400'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {objectLabel}
        </button>
        <button
          type="button"
          onClick={() => setFormatView('map')}
          className={`flex-1 py-2.5 text-[11px] font-medium transition-colors cursor-pointer ${
            formatView === 'map'
              ? 'text-sky-400 border-b-2 border-sky-400'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          画布
        </button>
      </div>
    );
  };

  const renderObjectPanel = () => {
    // 1. 概要括号
    if (selectedSummary && !selectedNode) {
      const { hostNodeId, summary } = selectedSummary;
      const curShape: MindMapSummaryShape = summary.bracketShape ?? 'brace';
      const curWidth = summary.lineWidth ?? 2;
      const curColor = summary.borderColor || '#38BDF8';
      return (
        <>
          <SectionCollapse
            title="概要括号"
            rightSlot={
              <ShapeGroupPopover
                id="summary-bracket-shape"
                title="括号造型"
                value={curShape}
                options={SUMMARY_BRACKET_OPTIONS}
                columns={3}
                popoverWidth={198}
                onChange={(bracketShape) =>
                  onUpdateSummary?.(hostNodeId, summary.id, { bracketShape })
                }
              />
            }
          >
            <PanelField label="线宽" inline>
              <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-md border border-white/10">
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
                    className={`px-2 py-0.5 rounded text-[10px] cursor-pointer ${
                      curWidth === v
                        ? 'bg-sky-500/25 text-sky-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <ColorWell
                id="summary-color"
                title="括号颜色"
                allowClear={false}
                value={curColor}
                onChange={(val) => val && onUpdateSummary?.(hostNodeId, summary.id, { borderColor: val })}
              />
            </PanelField>
          </SectionCollapse>

          <div className="mt-auto px-4 py-3 border-t border-white/[0.08] space-y-2 shrink-0">
            {onSelectSummaryTopic && (
              <button
                type="button"
                onClick={() => onSelectSummaryTopic(summary.topic.id)}
                className="w-full h-7 rounded-md text-[11px] text-sky-300 border border-sky-500/30 hover:bg-sky-500/15 cursor-pointer"
              >
                选中概要主题卡片
              </button>
            )}
            <button
              type="button"
              onClick={() => onDeleteSummary?.(hostNodeId, summary.id)}
              className="w-full h-7 rounded-md text-[11px] text-rose-300 border border-rose-500/30 hover:bg-rose-500/15 flex items-center justify-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>删除概要</span>
            </button>
          </div>
        </>
      );
    }

    // 2. 联系线
    if (selectedRelationship && !selectedNode) {
      const relLineStyle: MindMapNodeLineStyle =
        selectedRelationship.lineStyle ??
        (selectedRelationship.dashed === false ? 'solid' : 'dashed');
      const relWidth = selectedRelationship.lineWidth ?? 1.8;
      return (
        <>
          <SectionCollapse
            title="线条"
            rightSlot={
              <ShapeGroupPopover
                id="rel-shape"
                title="连线路径"
                value={selectedRelationship.style ?? 'curve'}
                options={REL_STYLE_OPTIONS}
                columns={2}
                popoverWidth={160}
                onChange={(style) => onUpdateRelationship?.(selectedRelationship.id, { style })}
              />
            }
          >
            <PanelField label="样式与颜色" inline>
              <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-md border border-white/10">
                {(
                  [
                    { v: 'dashed', label: '虚' },
                    { v: 'dotted', label: '点' },
                    { v: 'solid', label: '实' },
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
                    className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer ${
                      relLineStyle === v
                        ? 'bg-sky-500/25 text-sky-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <ColorWell
                id="rel-color"
                title="联系线颜色"
                allowClear={false}
                value={selectedRelationship.color || '#F59E0B'}
                onChange={(val) =>
                  val && onUpdateRelationship?.(selectedRelationship.id, { color: val })
                }
              />
            </PanelField>

            <PanelField label="粗细" inline>
              <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-md border border-white/10">
                {([1.5, 2, 3] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() =>
                      onUpdateRelationship?.(selectedRelationship.id, { lineWidth: w })
                    }
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums cursor-pointer ${
                      relWidth === w
                        ? 'bg-sky-500/25 text-sky-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>
            </PanelField>

            <PanelField label="箭头" inline>
              <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-md border border-white/10">
                {(
                  [
                    { id: 'end', label: '→', arrowStart: 'none' as const, arrowEnd: 'arrow' as const },
                    { id: 'both', label: '↔', arrowStart: 'arrow' as const, arrowEnd: 'arrow' as const },
                    { id: 'none', label: '—', arrowStart: 'none' as const, arrowEnd: 'none' as const },
                  ] as const
                ).map((opt) => {
                  const active =
                    (selectedRelationship.arrowStart ?? 'none') === opt.arrowStart &&
                    (selectedRelationship.arrowEnd ?? 'arrow') === opt.arrowEnd;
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
                      className={`px-2 py-0.5 rounded text-[10px] cursor-pointer ${
                        active
                          ? 'bg-sky-500/25 text-sky-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </PanelField>
          </SectionCollapse>

          <DividerLine />

          <SectionCollapse title="说明文字">
            <input
              type="text"
              value={selectedRelationship.label ?? ''}
              onChange={(e) =>
                onUpdateRelationship?.(selectedRelationship.id, {
                  label: e.target.value || undefined,
                })
              }
              placeholder="关联说明"
              className="w-full px-2.5 py-1 rounded-md bg-black/40 border border-white/10 text-[11px] text-slate-200 outline-none focus:border-sky-400/60 select-text"
            />
            {selectedRelationship.label && (
              <PanelField label="字号" inline>
                <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-md border border-white/10">
                  {([10, 12, 14] as const).map((fs) => (
                    <button
                      key={fs}
                      type="button"
                      onClick={() =>
                        onUpdateRelationship?.(selectedRelationship.id, { fontSize: fs })
                      }
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums cursor-pointer ${
                        (selectedRelationship.fontSize ?? 10) === fs
                          ? 'bg-sky-500/25 text-sky-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {fs}
                    </button>
                  ))}
                </div>
              </PanelField>
            )}
          </SectionCollapse>

          <div className="mt-auto px-4 py-3 border-t border-white/[0.08] space-y-2 shrink-0">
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
              className="w-full h-7 rounded-md text-[11px] text-slate-300 border border-white/10 hover:bg-white/5 cursor-pointer"
            >
              复位默认曲线
            </button>
            <button
              type="button"
              onClick={() => onDeleteRelationship?.(selectedRelationship.id)}
              className="w-full h-7 rounded-md text-[11px] text-rose-300 border border-rose-500/30 hover:bg-rose-500/15 flex items-center justify-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>删除联系线</span>
            </button>
          </div>
        </>
      );
    }

    // 3. 外框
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
        <>
          <div className="px-4 pt-3 pb-1">
            <CompactTriggerPopover
              id="boundary-quick-preset"
              label="快速风格预设"
              className="w-full h-8 px-2.5"
              popoverWidth={208}
            >
              {(close) => (
                <div className="p-1.5 space-y-1">
                  {BOUNDARY_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        onUpdateBoundary?.(hostNodeId, boundary.id, preset.patch);
                        close();
                      }}
                      className="w-full px-2.5 py-1.5 rounded-md border border-white/10 bg-white/[0.03] hover:bg-white/10 text-[11px] text-slate-200 flex items-center gap-2 cursor-pointer"
                    >
                      <span
                        className="w-3 h-3 rounded-sm border shrink-0"
                        style={{
                          borderColor: preset.patch.borderColor,
                          backgroundColor: preset.patch.background,
                        }}
                      />
                      <span>{preset.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </CompactTriggerPopover>
          </div>

          <DividerLine />

          <SectionCollapse
            title="造型与外观"
            rightSlot={
              <ShapeGroupPopover
                id="boundary-shape"
                title="外框造型"
                value={curShape}
                options={BOUNDARY_SHAPE_OPTIONS}
                columns={4}
                popoverWidth={220}
                onChange={(shape) => onUpdateBoundary?.(hostNodeId, boundary.id, { shape })}
              />
            }
          >
            <PanelField label="填充" inline>
              <ColorWell
                id="boundary-fill-color"
                title="外框填充"
                emptyLabel="透明无填充"
                value={curFill}
                onChange={(val) =>
                  onUpdateBoundary?.(hostNodeId, boundary.id, {
                    background: val ? `${val.slice(0, 7)}1F` : 'transparent',
                  })
                }
              />
            </PanelField>

            <PanelField label="边框" inline>
              <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-md border border-white/10">
                {(
                  [
                    { v: 'solid', label: '实' },
                    { v: 'dashed', label: '虚' },
                    { v: 'dotted', label: '点' },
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
                    className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer ${
                      curLineStyle === v
                        ? 'bg-sky-500/25 text-sky-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <ColorWell
                id="boundary-border-color"
                title="外框边框色"
                allowClear={false}
                value={curBorderColor}
                onChange={(val) =>
                  val && onUpdateBoundary?.(hostNodeId, boundary.id, { borderColor: val })
                }
              />
            </PanelField>

            <PanelField label="粗细" inline>
              <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-md border border-white/10">
                {([1, 2, 3] as const).map((lw) => (
                  <button
                    key={lw}
                    type="button"
                    onClick={() =>
                      onUpdateBoundary?.(hostNodeId, boundary.id, { lineWidth: lw })
                    }
                    className={`px-2 py-0.5 rounded text-[10px] font-mono tabular-nums cursor-pointer ${
                      curLineWidth === lw
                        ? 'bg-sky-500/25 text-sky-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {lw}
                  </button>
                ))}
              </div>
            </PanelField>
          </SectionCollapse>

          <DividerLine />

          <SectionCollapse title="外框标题">
            <input
              type="text"
              value={boundary.title ?? ''}
              onChange={(e) =>
                onUpdateBoundary?.(hostNodeId, boundary.id, {
                  title: e.target.value || undefined,
                })
              }
              placeholder="外框标题 (Enter/Space)"
              className="w-full px-2.5 py-1 rounded-md bg-black/40 border border-white/10 text-[11px] text-slate-200 outline-none focus:border-sky-400/60 select-text"
            />
            {boundary.title && (
              <PanelField label="字号与字色" inline>
                <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-md border border-white/10">
                  {([10, 12, 14] as const).map((fs) => (
                    <button
                      key={fs}
                      type="button"
                      onClick={() =>
                        onUpdateBoundary?.(hostNodeId, boundary.id, { titleFontSize: fs })
                      }
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums cursor-pointer ${
                        (boundary.titleFontSize ?? 10) === fs
                          ? 'bg-sky-500/25 text-sky-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {fs}
                    </button>
                  ))}
                </div>
                <ColorWell
                  id="boundary-title-color"
                  title="标题文字色"
                  value={boundary.titleColor || curBorderColor}
                  onChange={(val) =>
                    onUpdateBoundary?.(hostNodeId, boundary.id, { titleColor: val })
                  }
                />
              </PanelField>
            )}
          </SectionCollapse>

          <div className="mt-auto px-4 py-3 border-t border-white/[0.08] space-y-2 shrink-0">
            {boundary.rangeType === 'children' && onAddSummaryForBoundary && (
              <button
                type="button"
                onClick={() => onAddSummaryForBoundary(hostNodeId, boundary)}
                className="w-full h-7 rounded-md text-[11px] text-sky-300 border border-sky-500/30 hover:bg-sky-500/15 cursor-pointer"
              >
                为此范围添加概要
              </button>
            )}
            <button
              type="button"
              onClick={() => onDeleteBoundary?.(hostNodeId, boundary.id)}
              className="w-full h-7 rounded-md text-[11px] text-rose-300 border border-rose-500/30 hover:bg-rose-500/15 flex items-center justify-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>删除外框</span>
            </button>
          </div>
        </>
      );
    }

    // 4. 分区框
    if (selectedZone && !selectedNode) {
      return (
        <>
          <SectionCollapse
            title="分区外观"
            rightSlot={
              <ColorWell
                id="zone-color"
                title="分区色调"
                allowClear={false}
                value={selectedZone.color || '#38BDF8'}
                onChange={(val) => val && onUpdateZone?.(selectedZone.id, { color: val })}
              />
            }
          >
            <input
              type="text"
              value={selectedZone.title ?? ''}
              onChange={(e) => onUpdateZone?.(selectedZone.id, { title: e.target.value })}
              placeholder="分区名称"
              className="w-full px-2.5 py-1 rounded-md bg-black/40 border border-white/10 text-[11px] text-slate-200 outline-none focus:border-sky-400/60 select-text"
            />
            <PanelField label="边框" inline>
              <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-md border border-white/10">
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
                    className={`px-2 py-0.5 rounded text-[10px] cursor-pointer ${
                      Boolean(selectedZone.dashed) === opt.dashed
                        ? 'bg-sky-500/25 text-sky-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </PanelField>
            <PanelField label="填充浓度" inline>
              <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-md border border-white/10">
                {(
                  [
                    { v: 0.08, label: '8%' },
                    { v: 0.16, label: '16%' },
                    { v: 0.28, label: '28%' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => onUpdateZone?.(selectedZone.id, { fillOpacity: opt.v })}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums cursor-pointer ${
                      (selectedZone.fillOpacity ?? 0.08) === opt.v
                        ? 'bg-sky-500/25 text-sky-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </PanelField>
          </SectionCollapse>

          <DividerLine />

          <SectionCollapse title="尺寸">
            <div className="grid grid-cols-2 gap-2 text-[10px]">
              <label className="flex items-center gap-1.5 bg-black/40 border border-white/10 rounded-md px-2 py-1">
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
                  className="w-full bg-transparent text-slate-200 font-mono tabular-nums outline-none select-text"
                />
              </label>
              <label className="flex items-center gap-1.5 bg-black/40 border border-white/10 rounded-md px-2 py-1">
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
                  className="w-full bg-transparent text-slate-200 font-mono tabular-nums outline-none select-text"
                />
              </label>
            </div>
          </SectionCollapse>

          <div className="mt-auto px-4 py-3 border-t border-white/[0.08] shrink-0">
            <button
              type="button"
              onClick={() => onDeleteZone?.(selectedZone.id)}
              className="w-full h-7 rounded-md text-[11px] text-rose-300 border border-rose-500/30 hover:bg-rose-500/15 flex items-center justify-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>删除分区框</span>
            </button>
          </div>
        </>
      );
    }

    // 5. 标注气泡
    if (selectedCallout && !selectedNode) {
      const { hostNodeId, callout } = selectedCallout;
      const calShape: MindMapCalloutShape = callout.shape ?? 'pill';
      return (
        <>
          <SectionCollapse
            title="气泡外观"
            rightSlot={
              <ShapeGroupPopover
                id="callout-shape"
                title="气泡造型"
                value={calShape}
                options={CALLOUT_SHAPE_OPTIONS}
                columns={3}
                popoverWidth={184}
                onChange={(shape) => onUpdateCallout?.(hostNodeId, callout.id, { shape })}
              />
            }
          >
            <PanelField label="配色" inline>
              <ColorWell
                id="callout-color"
                title="标注配色"
                allowClear={false}
                value={callout.borderColor || '#F59E0B'}
                onChange={(val) =>
                  val &&
                  onUpdateCallout?.(hostNodeId, callout.id, {
                    borderColor: val,
                    background: `${val.slice(0, 7)}33`,
                    color: val.toUpperCase() === '#FFFFFF' ? '#F8FAFC' : undefined,
                  })
                }
              />
            </PanelField>
            <PanelField label="边框" inline>
              <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-md border border-white/10">
                <button
                  type="button"
                  onClick={() => onUpdateCallout?.(hostNodeId, callout.id, { dashed: false })}
                  className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer ${
                    !callout.dashed
                      ? 'bg-sky-500/25 text-sky-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  实
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateCallout?.(hostNodeId, callout.id, { dashed: true })}
                  className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer ${
                    callout.dashed
                      ? 'bg-sky-500/25 text-sky-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  虚
                </button>
              </div>
              <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-md border border-white/10">
                {([1, 2] as const).map((lw) => (
                  <button
                    key={lw}
                    type="button"
                    onClick={() => onUpdateCallout?.(hostNodeId, callout.id, { lineWidth: lw })}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono cursor-pointer ${
                      (callout.lineWidth ?? 1) === lw
                        ? 'bg-sky-500/25 text-sky-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {lw}
                  </button>
                ))}
              </div>
            </PanelField>
          </SectionCollapse>

          <DividerLine />

          <SectionCollapse title="文本">
            <input
              type="text"
              value={callout.title}
              onChange={(e) =>
                onUpdateCallout?.(hostNodeId, callout.id, { title: e.target.value })
              }
              placeholder="标注内容"
              className="w-full px-2.5 py-1 rounded-md bg-black/40 border border-white/10 text-[11px] text-slate-200 outline-none focus:border-sky-400/60 select-text"
            />
            <PanelField label="字号与粗体" inline>
              <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-md border border-white/10">
                {([10, 11, 13] as const).map((fs) => (
                  <button
                    key={fs}
                    type="button"
                    onClick={() => onUpdateCallout?.(hostNodeId, callout.id, { fontSize: fs })}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums cursor-pointer ${
                      (callout.fontSize ?? 11) === fs
                        ? 'bg-sky-500/25 text-sky-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {fs}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => onUpdateCallout?.(hostNodeId, callout.id, { bold: !callout.bold })}
                className={`w-6 h-6 rounded-md text-[11px] font-bold border cursor-pointer ${
                  callout.bold
                    ? 'bg-sky-500/25 border-sky-400/60 text-sky-300'
                    : 'bg-white/[0.04] border-white/10 text-slate-400'
                }`}
              >
                B
              </button>
            </PanelField>
          </SectionCollapse>

          <div className="mt-auto px-4 py-3 border-t border-white/[0.08] space-y-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                onUpdateCallout?.(hostNodeId, callout.id, { offsetX: 0, offsetY: 0 })
              }
              className="w-full h-7 rounded-md text-[11px] text-slate-300 border border-white/10 hover:bg-white/5 cursor-pointer"
            >
              复位默认位置
            </button>
            <button
              type="button"
              onClick={() => onDeleteCallout?.(hostNodeId, callout.id)}
              className="w-full h-7 rounded-md text-[11px] text-rose-300 border border-rose-500/30 hover:bg-rose-500/15 flex items-center justify-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>删除标注气泡</span>
            </button>
          </div>
        </>
      );
    }

    // 6. 多选主题批量样式模式（含 mixed 混合态检出）
    if (selectedNodes.length >= 2) {
      const targetIds = selectedNodes.map((n) => n.id);
      const summary = resolveMultiSelectionStyleSummary(selectedNodes, {
        depth: 2,
        globalFontFamily,
        branchColor,
      });
      const mixedState: MixedState = summary
        ? {
            quickStyle: summary.quickStyleId.mixed,
            shape: summary.shape.mixed,
            background: summary.localBackground.mixed || summary.background.mixed,
            borderColor: summary.localBorderColor.mixed || summary.borderColor.mixed,
            lineStyle: summary.lineStyle.mixed,
            borderWidth: summary.borderWidth.mixed,
            shadow: summary.shadow.mixed,
            fontFamily: summary.fontFamily.mixed,
            fontSize: summary.fontSize.mixed,
            bold: summary.bold.mixed,
            italic: summary.italic.mixed,
            strikethrough: summary.strikethrough.mixed,
            underline: summary.underline.mixed,
            textAlign: summary.textAlign.mixed,
            color: summary.localColor.mixed || summary.color.mixed,
          }
        : {};

      return (
        <>
          <div className="px-4 py-2 border-b border-white/[0.06] flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[10px] px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-400/30 tabular-nums">
              <Layers className="w-3 h-3" />
              <span>已选 {selectedNodes.length} 主题</span>
            </span>
            <div className="flex items-center gap-1">
              {onCopyStyle && (
                <button
                  type="button"
                  title="复制首项样式 (Ctrl+Alt+C)"
                  onClick={onCopyStyle}
                  className="p-1 rounded bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                </button>
              )}
              {onPasteStyle && (
                <button
                  type="button"
                  disabled={!copiedStyle}
                  title="粘贴到全部选中 (Ctrl+Alt+V)"
                  onClick={onPasteStyle}
                  className={`p-1 rounded border ${
                    copiedStyle
                      ? 'bg-sky-500/15 border-sky-400/40 text-sky-200 hover:bg-sky-500/25 cursor-pointer'
                      : 'bg-white/[0.02] border-white/5 text-slate-600 cursor-not-allowed'
                  }`}
                >
                  <ClipboardPaste className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <TopicVisualSections
            representativeNode={selectedNodes[0]}
            role="sub"
            globalFontFamily={globalFontFamily}
            branchColor={branchColor}
            mixed={mixedState}
            onPatchStyle={(s) => onBatchUpdateNodeStyle?.(targetIds, s)}
          />

          {canGroupSelectionAsOverlay && (
            <>
              <DividerLine />
              <SectionCollapse title="选区组合">
                <div className="flex gap-1.5">
                  {onInsertBoundaryFromSelection && (
                    <button
                      type="button"
                      onClick={onInsertBoundaryFromSelection}
                      className="flex-1 h-7 rounded-md text-[10px] border border-sky-500/30 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20 cursor-pointer"
                    >
                      + 外框
                    </button>
                  )}
                  {onInsertSummaryFromSelection && (
                    <button
                      type="button"
                      onClick={onInsertSummaryFromSelection}
                      className="flex-1 h-7 rounded-md text-[10px] border border-cyan-500/30 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20 cursor-pointer"
                    >
                      + 概要
                    </button>
                  )}
                </div>
              </SectionCollapse>
            </>
          )}

          <div className="mt-auto shrink-0 pb-3">
            <DividerLine />
            <div className="px-4 pt-1">
              <button
                type="button"
                onClick={() => onResetBatchStyles?.(targetIds)}
                className="w-full h-7 rounded-md text-[11px] text-slate-400 border border-white/10 hover:border-white/25 hover:text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>重设全部样式</span>
              </button>
            </div>
          </div>
        </>
      );
    }

    // 7. 单节点上下文条件样式面板
    if (selectedNode) {
      const style = selectedNode.style ?? {};
      const nodeId = selectedNode.id;
      const patch = (s: Partial<MindMapNodeStyle>) => onUpdateNodeStyle(nodeId, s);
      const role: MindMapNodeRole =
        selectedNodeMeta?.role ?? (selectedNode.isRoot ? 'central' : 'sub');
      const siblingCount = selectedNodeMeta?.siblingIds.length ?? 0;
      const sameDepthCount = selectedNodeMeta?.sameDepthIds.length ?? 0;
      const relatedSummary = selectedNodeMeta?.relatedSummary ?? null;

      return (
        <>
          <div className="px-4 py-2 border-b border-white/[0.06] flex items-center justify-between">
            <span className={`text-[10px] px-1.5 py-0.5 rounded border ${ROLE_BADGE_MAP[role].cls}`}>
              {ROLE_BADGE_MAP[role].label}
            </span>
            <div className="flex items-center gap-1">
              {onCopyStyle && (
                <button
                  type="button"
                  title="复制样式 (Ctrl+Alt+C)"
                  onClick={onCopyStyle}
                  className="p-1 rounded bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 cursor-pointer"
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
                      ? 'bg-sky-500/15 border-sky-400/40 text-sky-200 hover:bg-sky-500/25 cursor-pointer'
                      : 'bg-white/[0.02] border-white/5 text-slate-600 cursor-not-allowed'
                  }`}
                >
                  <ClipboardPaste className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <TopicVisualSections
            representativeNode={selectedNode}
            role={role}
            globalFontFamily={globalFontFamily}
            branchColor={branchColor}
            showQuickStyle={role !== 'central'}
            onPatchStyle={patch}
          />

          {role === 'central' && (
            <>
              <DividerLine />
              <SectionCollapse title="中心结构">
                <PanelField label="分布方向" inline>
                  <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-md border border-white/10">
                    <button
                      type="button"
                      onClick={() => onLayoutDirectionChange('right')}
                      className={`px-2 py-0.5 rounded text-[10px] cursor-pointer ${
                        layoutDirection === 'right'
                          ? 'bg-sky-500/25 text-sky-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      → 向右
                    </button>
                    <button
                      type="button"
                      onClick={() => onLayoutDirectionChange('both')}
                      className={`px-2 py-0.5 rounded text-[10px] cursor-pointer ${
                        layoutDirection === 'both'
                          ? 'bg-sky-500/25 text-sky-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      ↔ 双向
                    </button>
                  </div>
                </PanelField>
              </SectionCollapse>
            </>
          )}

          {(role === 'main' || role === 'sub') && (
            <>
              <DividerLine />
              <SectionCollapse
                title="分支"
                rightSlot={
                  <ColorWell
                    id="topic-branch-color"
                    title="分支颜色覆写"
                    emptyLabel="继承主题色"
                    value={style.branchColor ?? branchColor}
                    onChange={(val) => patch({ branchColor: val })}
                  />
                }
              >
                <PanelField label="线型" inline>
                  <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-md border border-white/10">
                    {(
                      [
                        { v: undefined, label: '跟随' },
                        { v: 'curve' as const, label: '曲' },
                        { v: 'elbow' as const, label: '折' },
                        { v: 'straight' as const, label: '直' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => patch({ branchLineStyle: opt.v })}
                        className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer ${
                          style.branchLineStyle === opt.v
                            ? 'bg-sky-500/25 text-sky-300'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </PanelField>
                <PanelField label="粗细" inline>
                  <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-md border border-white/10">
                    {([1.5, 2, 3] as const).map((bw) => (
                      <button
                        key={bw}
                        type="button"
                        onClick={() => patch({ branchLineWidth: bw })}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums cursor-pointer ${
                          style.branchLineWidth === bw
                            ? 'bg-sky-500/25 text-sky-300'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {bw}
                      </button>
                    ))}
                  </div>
                </PanelField>
              </SectionCollapse>
            </>
          )}

          {role === 'summary' && relatedSummary && onUpdateSummary && (
            <>
              <DividerLine />
              <SectionCollapse
                title="关联括号"
                rightSlot={
                  <ShapeGroupPopover
                    id="topic-rel-summary-bracket"
                    title="概要括号"
                    value={relatedSummary.summary.bracketShape ?? 'brace'}
                    options={SUMMARY_BRACKET_OPTIONS}
                    columns={3}
                    popoverWidth={198}
                    onChange={(bracketShape) =>
                      onUpdateSummary(relatedSummary.hostNodeId, relatedSummary.summary.id, {
                        bracketShape,
                      })
                    }
                  />
                }
              >
                <PanelField label="括号色" inline>
                  <ColorWell
                    id="topic-rel-summary-color"
                    title="括号颜色"
                    allowClear={false}
                    value={relatedSummary.summary.borderColor || '#38BDF8'}
                    onChange={(val) =>
                      val &&
                      onUpdateSummary(relatedSummary.hostNodeId, relatedSummary.summary.id, {
                        borderColor: val,
                      })
                    }
                  />
                </PanelField>
              </SectionCollapse>
            </>
          )}

          {selectedNode.image && (
            <>
              <DividerLine />
              <SectionCollapse title="图片尺寸">
                <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                  <label className="flex items-center gap-1 bg-black/40 border border-white/10 rounded-md px-2 py-1">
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
                      className="w-full bg-transparent text-slate-200 font-mono tabular-nums outline-none select-text"
                    />
                  </label>
                  <label className="flex items-center gap-1 bg-black/40 border border-white/10 rounded-md px-2 py-1">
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
                      className="w-full bg-transparent text-slate-200 font-mono tabular-nums outline-none select-text"
                    />
                  </label>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => imgInputRef.current?.click()}
                    className="flex-1 h-6 rounded-md text-[10px] bg-white/5 border border-white/10 text-slate-300 hover:border-white/25 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <ImagePlus className="w-3 h-3" />
                    <span>换图</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateImage?.(nodeId, undefined)}
                    className="px-2 h-6 rounded-md text-[10px] text-rose-300 border border-rose-500/30 hover:bg-rose-500/15 cursor-pointer"
                  >
                    移除
                  </button>
                </div>
              </SectionCollapse>
            </>
          )}

          <input
            ref={imgInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file || !onUpdateImage) return;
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
            }}
          />

          <UpdateStylePopover
            id="topic-update-style"
            siblingCount={siblingCount}
            sameDepthCount={sameDepthCount}
            onSyncSiblings={onSyncStyleToSiblings}
            onSyncSameDepth={onSyncStyleToSameDepth}
            onReset={() => onResetNodeStyle(nodeId)}
          />
        </>
      );
    }

    return null;
  };

  const objectTabTitle = selectedSummary
    ? '概要'
    : selectedRelationship
      ? '联系线'
      : selectedBoundary
        ? '外框'
        : selectedZone
          ? '分区'
          : selectedCallout
            ? '标注'
            : selectedNodes.length >= 2
              ? '批量样式'
              : '样式';

  return (
    <StylePopoverRoot>
      <div className={PANEL_WRAP_CLS} style={panelSizeStyle}>
        {renderPanelHeader(objectTabTitle)}
        {showMapPanel ? renderCanvasMapPanel() : renderObjectPanel()}
      </div>
    </StylePopoverRoot>
  );
};
