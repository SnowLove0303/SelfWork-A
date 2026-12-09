import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Trash2,
  Copy,
  ClipboardPaste,
  Layers,
  Plus,
  RotateCcw,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Palette,
  Pencil,
  Check,
} from 'lucide-react';
import {
  MindMapArrowShape,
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
  MindMapNumberingConfig,
  MindMapRelationship,
  MindMapStructureType,
  MindMapSummary,
  MindMapSummaryShape,
  MindMapTextTransform,
  MindMapZone,
  MINDMAP_COLOR_THEMES,
} from '../../types/mindmap.ts';
import {
  clampTopicFixedWidth,
  EffectiveThemeProfile,
  FONT_FAMILY_OPTIONS,
  MindMapNodeRole,
  resolveArrowMarkerGeometry,
  resolveEffectiveNodeStyle,
  resolveEffectiveThemeProfile,
  XMIND_NODE_SHAPES,
} from './styleEngine.ts';
import {
  BatchImageUpdate,
  BatchLabelOp,
  BatchNumberingUpdate,
  resolveMultiSelectionInspectorSummary,
  summarizeNodeNumbering,
} from './multiSelectEngine.ts';
import {
  ARROW_SHAPE_SPECS,
  BORDER_WIDTH_VALUES,
  BRANCH_STYLE_SPECS,
  DEFAULT_NUMBERING_GAP,
  FILL_PATTERN_SPECS,
  LINE_PATTERN_SPECS,
  LINE_WIDTH_VALUES,
  MAX_STROKE_WIDTH,
  MINDMAP_SKELETON_PRESETS,
  RAINBOW_PALETTE_PRESETS,
  resolveRainbowPalette,
} from './themeCatalog.ts';
import { clampNumberingGap } from './focusAndFilter.ts';
import { MINDMAP_STRUCTURE_SPECS } from './catalogs.ts';
import type { CanvasAlignment } from './canvasTools.ts';
import {
  ColorWell,
  CompactTriggerPopover,
  DividerLine,
  FontSizeCombo,
  PanelField,
  PanelToggle,
  QuickStylePopover,
  SectionCollapse,
  SegmentBar,
  SelectDropdown,
  SelectDropdownOption,
  ShapeGroupPopover,
  ShapeOptionItem,
  StylePopoverRoot,
  UpdateStylePopover,
  XmindFieldRow,
} from './MindMapStylePrimitives.tsx';
import { MixedShapeGlyph, TopicShapeGlyph } from './nodeShapeSvg.tsx';
import {
  BoundaryShapeGlyph,
  BranchStyleGlyph,
  CalloutShapeGlyph,
  FillPatternGlyph,
  RelationshipStyleGlyph,
  SkeletonThumbnailSvg,
  StructureThumbGlyph,
  SummaryBracketGlyph,
  ThemeThumbnailSvg,
} from './MindMapVisualGalleries.tsx';
import {
  MarkerBatchPanel,
  NumberingTargetScope,
  TopicBranchSection,
  TopicImageSection,
  TopicNumberingSection,
} from './MindMapInspectorSections.tsx';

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
  {
    id: 'double-note',
    label: '双框批注',
    patch: {
      shape: 'double',
      lineStyle: 'double',
      dashed: false,
      lineWidth: 2,
      borderColor: '#F59E0B',
      background: 'rgba(245,158,11,0.08)',
    },
  },
  {
    id: 'wave-highlight',
    label: '波浪强调',
    patch: {
      shape: 'wave',
      lineStyle: 'solid',
      dashed: false,
      lineWidth: 2,
      borderColor: '#06B6D4',
      background: 'rgba(6,182,212,0.08)',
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

const LineStrokeSvg: React.FC<{ dash?: string; width?: number; isDouble?: boolean }> = ({
  dash,
  width = 1.5,
  isDouble = false,
}) => (
  <svg width="24" height="10" viewBox="0 0 24 10" className="text-current shrink-0">
    {width <= 0 ? (
      <line
        x1="4"
        y1="8"
        x2="20"
        y2="2"
        stroke="currentColor"
        strokeWidth={1.2}
        strokeOpacity={0.5}
      />
    ) : isDouble ? (
      <>
        <line x1="1" y1="3.2" x2="23" y2="3.2" stroke="currentColor" strokeWidth={1.25} strokeLinecap="round" />
        <line x1="1" y1="6.8" x2="23" y2="6.8" stroke="currentColor" strokeWidth={1.25} strokeLinecap="round" />
      </>
    ) : (
      <line
        x1="1"
        y1="5"
        x2="23"
        y2="5"
        stroke="currentColor"
        strokeWidth={Math.min(5.5, width > 4 ? 1.5 + width * 0.5 : width)}
        strokeDasharray={dash}
        strokeLinecap={dash ? 'butt' : 'round'}
      />
    )}
  </svg>
);

const ArrowPreviewSvg: React.FC<{ shape: MindMapArrowShape }> = ({ shape }) => {
  const g = resolveArrowMarkerGeometry(shape);
  const hollow = Boolean(g?.hollow);
  return (
    <svg width="22" height="12" viewBox="0 0 22 12" className="text-current shrink-0">
      <line
        x1="1"
        y1="6"
        x2={g ? (shape === 'bar' ? '18' : '14') : '21'}
        y2="6"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
      />
      {g && (
        <g transform="translate(11, 1)">
          {g.kind === 'circle' ? (
            <circle
              cx={g.cx}
              cy={g.cy}
              r={g.r}
              fill={hollow ? 'none' : 'currentColor'}
              stroke={hollow ? 'currentColor' : 'none'}
              strokeWidth={hollow ? 1.35 : 0}
            />
          ) : g.kind === 'rect' ? (
            <rect
              x={g.x}
              y={g.y}
              width={g.w}
              height={g.h}
              rx={0.8}
              fill={hollow ? 'none' : 'currentColor'}
              stroke={hollow ? 'currentColor' : 'none'}
              strokeWidth={hollow ? 1.35 : 0}
            />
          ) : (
            <path
              d={g.d}
              fill={hollow ? 'none' : 'currentColor'}
              stroke={hollow ? 'currentColor' : 'none'}
              strokeWidth={hollow ? 1.35 : 0}
              strokeLinejoin="round"
            />
          )}
        </g>
      )}
    </svg>
  );
};

const RainbowRingSwatch: React.FC<{ colors: readonly string[]; size?: number }> = ({ colors, size = 16 }) => {
  const stops = colors
    .map((c, i) => `${c} ${Math.round((i / colors.length) * 360)}deg ${Math.round(((i + 1) / colors.length) * 360)}deg`)
    .join(', ');
  return (
    <span
      className="inline-block rounded-full shrink-0 border border-white/20"
      style={{
        width: size,
        height: size,
        background: `conic-gradient(${stops})`,
      }}
    />
  );
};

const LINE_PATTERN_OPTIONS: Array<SelectDropdownOption<MindMapNodeLineStyle>> =
  LINE_PATTERN_SPECS.map((p) => ({
    value: p.id,
    label: p.label,
    icon: <LineStrokeSvg dash={p.previewDash} isDouble={p.isDouble} />,
  }));

const BORDER_WIDTH_OPTIONS: Array<SelectDropdownOption<number>> = BORDER_WIDTH_VALUES.map((w) => ({
  value: w,
  label: w === 0 ? '无边框 (0px)' : `${w}px`,
  icon: <LineStrokeSvg width={w} />,
}));

const LINE_WIDTH_OPTIONS: Array<SelectDropdownOption<number>> = LINE_WIDTH_VALUES.map((w) => ({
  value: w,
  label: `${w}px`,
  icon: <LineStrokeSvg width={w} />,
}));

const ARROW_SHAPE_OPTIONS: Array<SelectDropdownOption<MindMapArrowShape>> = ARROW_SHAPE_SPECS.map(
  (a) => ({
    value: a.id,
    label: a.label,
    icon: <ArrowPreviewSvg shape={a.id} />,
  })
);

const STRUCTURE_OPTIONS: Array<SelectDropdownOption<MindMapStructureType>> =
  MINDMAP_STRUCTURE_SPECS.map((s) => ({
    value: s.id,
    label: s.label,
    icon: <StructureThumbGlyph structure={s.id} />,
  }));

const BRANCH_STYLE_OPTIONS: Array<SelectDropdownOption<MindMapBranchStyle>> =
  BRANCH_STYLE_SPECS.map((b) => ({
    value: b.id,
    label: b.label,
    icon: <BranchStyleGlyph style={b.id} />,
  }));

const FILL_PATTERN_OPTIONS: Array<
  SelectDropdownOption<NonNullable<MindMapNodeStyle['fillPattern']>>
> = FILL_PATTERN_SPECS.map((fp) => ({
  value: fp.id,
  label: fp.label,
  icon: <FillPatternGlyph pattern={fp.id} />,
}));

const FONT_SELECT_OPTIONS: Array<SelectDropdownOption<MindMapFontFamily>> =
  FONT_FAMILY_OPTIONS.map((f) => ({
    value: f.id,
    label: f.label,
    optionStyle: f.css !== 'inherit' ? { fontFamily: f.css } : undefined,
  }));

const CJK_FONT_SELECT_OPTIONS: Array<SelectDropdownOption<MindMapFontFamily>> = [
  { value: 'system', label: '跟随全局' },
  ...FONT_FAMILY_OPTIONS.filter((f) => f.id !== 'system').map((f) => ({
    value: f.id,
    label: f.label,
    optionStyle: { fontFamily: f.css },
  })),
];

const CANVAS_BG_RECOMMENDED: string[] = Array.from(
  new Set(
    MINDMAP_COLOR_THEMES.map((t) => t.canvasBgColor).filter((c): c is string => Boolean(c))
  )
).slice(0, 9);

const TEXT_TRANSFORM_OPTIONS: Array<SelectDropdownOption<MindMapTextTransform>> = [
  { value: 'none', label: '保持原文' },
  { value: 'uppercase', label: '全部大写 (ABC)' },
  { value: 'lowercase', label: '全部小写 (abc)' },
  { value: 'capitalize', label: '首字母大写 (Abc)' },
];

const SHADOW_OPTIONS: Array<SelectDropdownOption<'off' | 'on'>> = [
  { value: 'off', label: '无投影' },
  { value: 'on', label: '投影' },
];

const BRANCH_LINE_CLASS_OPTIONS: Array<
  SelectDropdownOption<'inherited' | MindMapBranchStyle>
> = [{ value: 'inherited', label: '跟随' }, ...BRANCH_STYLE_OPTIONS];

const BRANCH_LINE_WIDTH_OPTIONS: Array<SelectDropdownOption<string>> = [
  { value: 'inherited', label: '跟随默认' },
  ...LINE_WIDTH_VALUES.map((w) => ({
    value: String(w),
    label: `${w}px`,
    icon: <LineStrokeSvg width={w} />,
  })),
];

const BRANCH_LINE_PATTERN_OPTIONS: Array<
  SelectDropdownOption<'inherited' | MindMapNodeLineStyle>
> = [
  { value: 'inherited', label: '跟随默认' },
  ...LINE_PATTERN_OPTIONS,
];

const GLOBAL_BRANCH_WIDTH_FUSION_OPTIONS: Array<SelectDropdownOption<string>> = [
  { value: 'default', label: '默认层级' },
  ...LINE_WIDTH_VALUES.map((w) => ({
    value: `uniform-${w}`,
    label: `${w}px 等宽`,
    icon: <LineStrokeSvg width={w} />,
  })),
  ...LINE_WIDTH_VALUES.map((w) => ({
    value: `tapered-${w}`,
    label: `${w}px 渐细`,
    icon: <LineStrokeSvg width={Math.min(MAX_STROKE_WIDTH, w + 0.5)} />,
  })),
];

const TOPIC_SHAPE_OPTIONS: Array<ShapeOptionItem<NonNullable<MindMapNodeStyle['shape']>>> =
  XMIND_NODE_SHAPES.map((s) => ({
    value: s.v,
    label: s.label,
    symbol: <TopicShapeGlyph shape={s.v} className="w-5 h-3 shrink-0" />,
  }));

const SUMMARY_BRACKET_OPTIONS: Array<ShapeOptionItem<MindMapSummaryShape>> = [
  { value: 'brace', label: '花括号', symbol: <SummaryBracketGlyph shape="brace" /> },
  { value: 'square', label: '方括号', symbol: <SummaryBracketGlyph shape="square" /> },
  { value: 'straight', label: '折线', symbol: <SummaryBracketGlyph shape="straight" /> },
];

const BOUNDARY_SHAPE_OPTIONS: Array<ShapeOptionItem<MindMapBoundaryShape>> = [
  { value: 'rounded', label: '圆角', symbol: <BoundaryShapeGlyph shape="rounded" /> },
  { value: 'rect', label: '直角', symbol: <BoundaryShapeGlyph shape="rect" /> },
  { value: 'pill', label: '胶囊', symbol: <BoundaryShapeGlyph shape="pill" /> },
  { value: 'cloud', label: '云朵', symbol: <BoundaryShapeGlyph shape="cloud" /> },
  { value: 'chamfer', label: '切角', symbol: <BoundaryShapeGlyph shape="chamfer" /> },
  { value: 'double', label: '双框', symbol: <BoundaryShapeGlyph shape="double" /> },
  { value: 'bracket', label: '括号', symbol: <BoundaryShapeGlyph shape="bracket" /> },
  { value: 'wave', label: '波浪', symbol: <BoundaryShapeGlyph shape="wave" /> },
];

const CALLOUT_SHAPE_OPTIONS: Array<ShapeOptionItem<MindMapCalloutShape>> = [
  { value: 'pill', label: '胶囊', symbol: <CalloutShapeGlyph shape="pill" /> },
  { value: 'rounded', label: '圆角', symbol: <CalloutShapeGlyph shape="rounded" /> },
  { value: 'rect', label: '直角', symbol: <CalloutShapeGlyph shape="rect" /> },
  { value: 'cloud', label: '云朵', symbol: <CalloutShapeGlyph shape="cloud" /> },
  { value: 'chamfer', label: '切角', symbol: <CalloutShapeGlyph shape="chamfer" /> },
  { value: 'flag', label: '旗帜', symbol: <CalloutShapeGlyph shape="flag" /> },
];

const REL_STYLE_OPTIONS: Array<ShapeOptionItem<'curve' | 'straight' | 'angled'>> = [
  { value: 'curve', label: '曲线', symbol: <RelationshipStyleGlyph style="curve" /> },
  { value: 'straight', label: '直线', symbol: <RelationshipStyleGlyph style="straight" /> },
  { value: 'angled', label: '折线', symbol: <RelationshipStyleGlyph style="angled" /> },
];

const PANEL_WRAP_CLS =
  'flex flex-col h-full bg-canvas-sidebar border-l border-border-default select-none overflow-y-auto';

export interface SelectedNodeInspectorMeta {
  role: MindMapNodeRole;
  siblingIds: string[];
  sameDepthIds: string[];
  relatedSummary?: { hostNodeId: string; summary: MindMapSummary } | null;
  parentId?: string | null;
  parentTitle?: string;
  parentNumbering?: MindMapNumberingConfig;
  childCount?: number;
  activeNumberingOwnerId?: string | null;
  activeNumberingOwnerConfig?: MindMapNumberingConfig;
}

export interface MultiSelectionNumberingMeta {
  parentNodes: MindMapNode[];
  allHaveParent: boolean;
  inheritedOwnerNodes: MindMapNode[];
}

interface MindMapStylePanelProps {
  panelMode?: 'format' | 'marker';
  selectedNode: MindMapNode | null;
  selectedNodes?: MindMapNode[];
  selectedNodeMeta?: SelectedNodeInspectorMeta | null;
  selectedMultiNumberingMeta?: MultiSelectionNumberingMeta | null;
  selectedNodeRoleMap?: ReadonlyMap<string, MindMapNodeRole>;
  selectedSummary?: { hostNodeId: string; summary: MindMapSummary } | null;
  selectedRelationship?: MindMapRelationship | null;
  selectedBoundary?: { hostNodeId: string; boundary: MindMapBoundary } | null;
  selectedZone?: MindMapZone | null;
  selectedCallout?: { hostNodeId: string; callout: MindMapCallout } | null;
  canGroupSelectionAsOverlay?: boolean;
  copiedStyle?: MindMapNodeStyle | null;
  layoutDirection: MindMapStructureType;
  branchStyle: MindMapBranchStyle;
  canvasBg: MindMapCanvasBg;
  canvasBgColor?: string;
  compactLayout?: boolean;
  taperedBranch?: boolean;
  globalBranchLineWidth?: number;
  globalFontFamily?: MindMapFontFamily;
  cjkFontFamily?: MindMapFontFamily;
  rainbowBranch: boolean;
  rainbowPaletteId?: string;
  branchColor: string;
  themeId?: string;
  skeletonId?: string;
  justifyAlignment?: boolean;
  autoColorFloating?: boolean;
  autoColorRelationships?: boolean;
  customThemes?: MindMapColorThemePreset[];
  onUpdateNodeStyle: (nodeId: string, style: Partial<MindMapNodeStyle>) => void;
  onUpdateNodeStructure?: (nodeId: string, structure?: MindMapStructureType) => void;
  onUpdateNodeNumbering?: (
    nodeId: string,
    numbering?: MindMapNumberingConfig,
    recordUndo?: boolean
  ) => void;
  onApplyNumberingToSiblings?: (nodeId: string) => void;
  showTopicCount?: boolean;
  showMarkerLegend?: boolean;
  expandAllNotes?: boolean;
  dataMasking?: boolean;
  onShowTopicCountChange?: (val: boolean) => void;
  onShowMarkerLegendChange?: (val: boolean) => void;
  onSetSticker?: (nodeIds: string[], stickerId: string | undefined) => void;
  onExpandAllNotesChange?: (val: boolean) => void;
  onDataMaskingChange?: (val: boolean) => void;
  onBatchUpdateNodeStyle?: (
    nodeIds: string[],
    style: Partial<MindMapNodeStyle>,
    replaceAll?: boolean
  ) => void;
  onBatchUpdateNodeStructure?: (nodeIds: string[], structure?: MindMapStructureType) => void;
  onBatchUpdateNodeNumbering?: (
    nodeIds: string[],
    update: BatchNumberingUpdate,
    recordUndo?: boolean
  ) => void;
  onBatchUpdateImage?: (nodeIds: string[], update: BatchImageUpdate) => void;
  onBatchToggleMarker?: (nodeIds: string[], markerId: string) => void;
  onBatchMutateLabels?: (nodeIds: string[], op: BatchLabelOp) => void;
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
  onFitZoneToContent?: (id: string) => void;
  onZoneZOrder?: (id: string, dir: 'front' | 'back') => void;
  onDuplicateZone?: (id: string) => void;
  onClearZoneContent?: (id: string) => void;
  onAlignFloatingTopics?: (alignment: CanvasAlignment) => void;
  onDistributeFloatingTopics?: (axis: 'horizontal' | 'vertical') => void;
  onPreviewImage?: (nodeId: string) => void;
  onUpdateCallout?: (
    hostNodeId: string,
    calloutId: string,
    patch: Partial<MindMapCallout>
  ) => void;
  onDeleteCallout?: (hostNodeId: string, calloutId: string) => void;
  onLayoutDirectionChange: (dir: MindMapStructureType) => void;
  onBranchStyleChange: (style: MindMapBranchStyle) => void;
  onCanvasBgChange: (bg: MindMapCanvasBg) => void;
  onCanvasBgColorChange?: (color?: string) => void;
  onCompactLayoutChange?: (val: boolean) => void;
  onTaperedBranchChange?: (val: boolean) => void;
  onGlobalBranchLineWidthChange?: (width?: number) => void;
  onGlobalFontFamilyChange?: (font: MindMapFontFamily) => void;
  onCjkFontFamilyChange?: (font?: MindMapFontFamily) => void;
  onRainbowBranchChange: (val: boolean) => void;
  onRainbowPaletteChange?: (paletteId: string) => void;
  onBranchColorChange: (color: string) => void;
  onSkeletonChange?: (skeletonId: string) => void;
  onJustifyAlignmentChange?: (val: boolean) => void;
  onAutoColorFloatingChange?: (val: boolean) => void;
  onAutoColorRelationshipsChange?: (val: boolean) => void;
  onApplyColorTheme?: (theme: MindMapColorThemePreset) => void;
  onSaveCustomTheme?: (label: string) => void;
  onOpenThemeEditor?: (theme?: MindMapColorThemePreset | null) => void;
  onRenameCustomTheme?: (themeId: string, label: string) => void;
  onDuplicateCustomTheme?: (themeId: string) => void;
  onDeleteCustomTheme?: (themeId: string) => void;
  onResetNodeStyle: (nodeId: string) => void;
}

const Toggle = PanelToggle;

interface MixedState {
  quickStyle?: boolean;
  shape?: boolean;
  background?: boolean;
  borderColor?: boolean;
  lineStyle?: boolean;
  borderWidth?: boolean;
  shadow?: boolean;
  fillPattern?: boolean;
  handDrawn?: boolean;
  fixedWidth?: boolean;
  fontFamily?: boolean;
  fontSize?: boolean;
  bold?: boolean;
  italic?: boolean;
  strikethrough?: boolean;
  underline?: boolean;
  textAlign?: boolean;
  textTransform?: boolean;
  color?: boolean;
}

const TopicVisualSections: React.FC<{
  representativeNode: MindMapNode;
  role: MindMapNodeRole;
  globalFontFamily: MindMapFontFamily;
  cjkFontFamily?: MindMapFontFamily;
  branchColor: string;
  themeProfile: EffectiveThemeProfile;
  recommendedColors?: readonly string[];
  showQuickStyle?: boolean;
  showFixedWidth?: boolean;
  mixed?: MixedState;
  onPatchStyle: (patch: Partial<MindMapNodeStyle>) => void;
}> = ({
  representativeNode,
  role,
  globalFontFamily,
  cjkFontFamily,
  branchColor,
  themeProfile,
  recommendedColors,
  showQuickStyle = true,
  showFixedWidth = true,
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
    cjkFontFamily,
    branchColor,
    themeProfile,
  });
  const [fixedWidthDraft, setFixedWidthDraft] = useState<string>(
    !mixed.fixedWidth && resolved.fixedWidth !== undefined ? String(resolved.fixedWidth) : ''
  );

  useEffect(() => {
    setFixedWidthDraft(
      !mixed.fixedWidth && resolved.fixedWidth !== undefined ? String(resolved.fixedWidth) : ''
    );
  }, [representativeNode.id, resolved.fixedWidth, mixed.fixedWidth]);

  const commitFixedWidth = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      if (mixed.fixedWidth) return;
      onPatchStyle({ fixedWidth: undefined });
      return;
    }
    const parsed = Number(trimmed);
    const clamped = clampTopicFixedWidth(parsed);
    onPatchStyle({ fixedWidth: clamped });
    setFixedWidthDraft(clamped !== undefined ? String(clamped) : '');
  };

  const fontWeightPreset: 'regular' | 'bold' | 'italic' | 'bold-italic' =
    resolved.bold && resolved.italic
      ? 'bold-italic'
      : resolved.bold
        ? 'bold'
        : resolved.italic
          ? 'italic'
          : 'regular';

  const applyFontWeightPreset = (p: 'regular' | 'bold' | 'italic' | 'bold-italic') => {
    onPatchStyle({
      bold: p === 'bold' || p === 'bold-italic',
      italic: p === 'italic' || p === 'bold-italic',
    });
  };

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

      <SectionCollapse title="形状">
        <XmindFieldRow label="造型">
          <ShapeGroupPopover
            id="topic-shape"
            title="主题造型"
            value={resolved.shape}
            mixed={mixed.shape}
            mixedLabel="多种形状"
            mixedIcon={<MixedShapeGlyph className="w-5 h-3 shrink-0" />}
            showLabel
            options={TOPIC_SHAPE_OPTIONS}
            columns={4}
            popoverWidth={256}
            popoverMaxHeight={380}
            widthClass="w-[144px]"
            onChange={(shape) => onPatchStyle({ shape })}
          />
        </XmindFieldRow>

        <XmindFieldRow label="填充">
          <ColorWell
            id="topic-fill-color"
            title="填充色"
            emptyLabel="无填充"
            value={style.background ?? resolved.background}
            mixed={mixed.background}
            recommendedColors={recommendedColors}
            onChange={(val) => onPatchStyle({ background: val ?? 'transparent' })}
          />
        </XmindFieldRow>

        <XmindFieldRow label="边框">
          <SelectDropdown
            id="topic-border-pattern"
            title="边框线型"
            value={resolved.lineStyle}
            mixed={mixed.lineStyle}
            options={LINE_PATTERN_OPTIONS}
            widthClass="w-[108px]"
            popoverWidth={164}
            onChange={(lineStyle) => onPatchStyle({ lineStyle })}
          />
          <ColorWell
            id="topic-border-color"
            title="边框色"
            emptyLabel="默认边框"
            value={style.borderColor ?? resolved.borderColor}
            mixed={mixed.borderColor}
            recommendedColors={recommendedColors}
            onChange={(val) => onPatchStyle({ borderColor: val })}
          />
        </XmindFieldRow>

        <div className="flex items-center gap-2">
          <SelectDropdown
            id="topic-border-width"
            title="边框线宽"
            value={resolved.borderWidth}
            mixed={mixed.borderWidth}
            options={BORDER_WIDTH_OPTIONS}
            widthClass="flex-1 min-w-0"
            popoverWidth={160}
            popoverMaxHeight={340}
            onChange={(borderWidth) => onPatchStyle({ borderWidth })}
          />
          <SelectDropdown
            id="topic-shadow"
            title="投影"
            value={resolved.shadow ? 'on' : 'off'}
            mixed={mixed.shadow}
            options={SHADOW_OPTIONS}
            widthClass="w-[72px]"
            popoverWidth={136}
            onChange={(val) => onPatchStyle({ shadow: val === 'on' })}
          />
        </div>

        <div className="flex items-center gap-2">
          <SelectDropdown
            id="topic-fill-pattern"
            title="填充纹理"
            value={resolved.fillPattern ?? 'solid'}
            mixed={mixed.fillPattern}
            options={FILL_PATTERN_OPTIONS}
            widthClass="flex-1 min-w-0"
            popoverWidth={168}
            onChange={(fillPattern) => onPatchStyle({ fillPattern })}
          />
          <button
            type="button"
            data-testid="toggle-handdrawn-btn"
            aria-pressed={mixed.handDrawn ? 'mixed' : Boolean(resolved.handDrawn)}
            onClick={() => onPatchStyle({ handDrawn: mixed.handDrawn ? true : !resolved.handDrawn })}
            title={mixed.handDrawn ? '手绘风边框（多选混合，点击统一开启）' : '手绘风边框'}
            className={`h-7 px-2 rounded-md text-[11px] border transition-colors shrink-0 cursor-pointer ${
              mixed.handDrawn
                ? 'bg-sky-500/10 border-sky-400/40 border-dashed text-sky-200'
                : resolved.handDrawn
                  ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                  : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/10'
            }`}
          >
            手绘
          </button>
        </div>

        {showFixedWidth && (
          <XmindFieldRow label="固定宽度">
            <div className="flex items-center gap-1">
              <input
                type="number"
                data-testid="topic-fixed-width-input"
                min={80}
                max={600}
                placeholder={mixed.fixedWidth ? '多值' : '自动'}
                value={fixedWidthDraft}
                onChange={(e) => setFixedWidthDraft(e.target.value)}
                onBlur={() => commitFixedWidth(fixedWidthDraft)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    commitFixedWidth(fixedWidthDraft);
                    (e.currentTarget as HTMLInputElement).blur();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    setFixedWidthDraft(
                      !mixed.fixedWidth && resolved.fixedWidth !== undefined
                        ? String(resolved.fixedWidth)
                        : ''
                    );
                    (e.currentTarget as HTMLInputElement).blur();
                  }
                }}
                className="w-[74px] h-7 px-2 rounded-md bg-black/40 border border-white/10 focus:border-sky-400/60 text-[11px] text-slate-200 font-mono tabular-nums outline-none select-text"
              />
              <button
                type="button"
                data-testid="topic-fixed-width-reset"
                title="恢复自动宽度"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setFixedWidthDraft('');
                  onPatchStyle({ fixedWidth: undefined });
                }}
                className="h-7 px-2 rounded-md text-[10px] border border-white/10 bg-white/[0.04] hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                自动
              </button>
            </div>
          </XmindFieldRow>
        )}
      </SectionCollapse>

      <DividerLine />

      {/* 对齐 Xmind text-section 4 行无冗余文字净排版 */}
      <SectionCollapse title="文本">
        <div className="flex items-center gap-2">
          <SelectDropdown
            id="topic-font-family"
            title="字体"
            value={resolved.fontFamily}
            mixed={mixed.fontFamily}
            options={FONT_SELECT_OPTIONS}
            widthClass="flex-1 min-w-0"
            popoverWidth={180}
            popoverMaxHeight={340}
            onChange={(fontFamily) => onPatchStyle({ fontFamily })}
          />
          <FontSizeCombo
            id="topic-font-size"
            value={resolved.fontSize}
            mixed={mixed.fontSize}
            onChange={(fontSize) => onPatchStyle({ fontSize })}
          />
        </div>

        <div className="flex items-center gap-2">
          <SelectDropdown
            id="topic-font-style"
            title="字重与斜体"
            value={fontWeightPreset}
            mixed={Boolean(mixed.bold || mixed.italic)}
            options={[
              { value: 'regular', label: '常规' },
              { value: 'bold', label: '粗体' },
              { value: 'italic', label: '斜体' },
              { value: 'bold-italic', label: '粗斜体' },
            ]}
            widthClass="flex-1 min-w-0"
            popoverWidth={152}
            onChange={applyFontWeightPreset}
          />
          <ColorWell
            id="topic-text-color"
            title="文字颜色"
            emptyLabel="默认字色"
            value={style.color ?? resolved.color}
            mixed={mixed.color}
            recommendedColors={recommendedColors}
            onChange={(val) => onPatchStyle({ color: val })}
          />
        </div>

        <SegmentBar
          items={[
            {
              key: 'bold',
              title: '加粗',
              label: <span className="font-bold">B</span>,
              active: !mixed.bold && resolved.bold,
              onClick: () => onPatchStyle({ bold: mixed.bold ? true : !resolved.bold }),
            },
            {
              key: 'italic',
              title: '斜体',
              label: <span className="italic font-serif">I</span>,
              active: !mixed.italic && resolved.italic,
              onClick: () => onPatchStyle({ italic: mixed.italic ? true : !resolved.italic }),
            },
            {
              key: 'strike',
              title: '删除线',
              label: <span className="line-through">S</span>,
              active: !mixed.strikethrough && resolved.strikethrough,
              onClick: () =>
                onPatchStyle({
                  strikethrough: mixed.strikethrough ? true : !resolved.strikethrough,
                }),
            },
            {
              key: 'underline',
              title: '下划线',
              label: <span className="underline">U</span>,
              active: !mixed.underline && resolved.underline,
              onClick: () =>
                onPatchStyle({ underline: mixed.underline ? true : !resolved.underline }),
            },
          ]}
        />

        <SegmentBar
          items={[
            {
              key: 'left',
              title: '左对齐',
              label: <AlignLeft className="w-3.5 h-3.5" />,
              active: !mixed.textAlign && resolved.textAlign === 'left',
              onClick: () => onPatchStyle({ textAlign: 'left' }),
            },
            {
              key: 'center',
              title: '居中对齐',
              label: <AlignCenter className="w-3.5 h-3.5" />,
              active: !mixed.textAlign && resolved.textAlign === 'center',
              onClick: () => onPatchStyle({ textAlign: 'center' }),
            },
            {
              key: 'right',
              title: '右对齐',
              label: <AlignRight className="w-3.5 h-3.5" />,
              active: !mixed.textAlign && resolved.textAlign === 'right',
              onClick: () => onPatchStyle({ textAlign: 'right' }),
            },
          ]}
        />

        <XmindFieldRow label="大小写">
          <SelectDropdown
            id="topic-text-transform"
            title="英文大小写变换"
            value={resolved.textTransform}
            mixed={mixed.textTransform}
            options={TEXT_TRANSFORM_OPTIONS}
            widthClass="w-[126px]"
            popoverWidth={160}
            onChange={(textTransform) => onPatchStyle({ textTransform })}
          />
        </XmindFieldRow>
      </SectionCollapse>
    </>
  );
};

export const MindMapStylePanel: React.FC<MindMapStylePanelProps> = ({
  panelMode = 'format',
  selectedNode,
  selectedNodes = [],
  selectedNodeMeta,
  selectedMultiNumberingMeta,
  selectedNodeRoleMap,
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
  globalBranchLineWidth,
  globalFontFamily = 'system',
  cjkFontFamily,
  rainbowBranch,
  rainbowPaletteId = 'vivid',
  branchColor,
  themeId,
  skeletonId = 'classic',
  justifyAlignment = false,
  autoColorFloating = false,
  autoColorRelationships = false,
  customThemes = [],
  onUpdateNodeStyle,
  onUpdateNodeStructure,
  onUpdateNodeNumbering,
  onApplyNumberingToSiblings,
  showTopicCount = false,
  showMarkerLegend = false,
  expandAllNotes = false,
  dataMasking = false,
  onShowTopicCountChange,
  onShowMarkerLegendChange,
  onSetSticker,
  onExpandAllNotesChange,
  onDataMaskingChange,
  onBatchUpdateNodeStyle,
  onBatchUpdateNodeStructure,
  onBatchUpdateNodeNumbering,
  onBatchUpdateImage,
  onBatchToggleMarker,
  onBatchMutateLabels,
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
  onFitZoneToContent,
  onZoneZOrder,
  onDuplicateZone,
  onClearZoneContent,
  onAlignFloatingTopics,
  onDistributeFloatingTopics,
  onPreviewImage,
  onUpdateCallout,
  onDeleteCallout,
  onLayoutDirectionChange,
  onBranchStyleChange,
  onCanvasBgChange,
  onCanvasBgColorChange,
  onCompactLayoutChange,
  onTaperedBranchChange,
  onGlobalBranchLineWidthChange,
  onGlobalFontFamilyChange,
  onCjkFontFamilyChange,
  onRainbowBranchChange,
  onRainbowPaletteChange,
  onBranchColorChange,
  onSkeletonChange,
  onJustifyAlignmentChange,
  onAutoColorFloatingChange,
  onAutoColorRelationshipsChange,
  onApplyColorTheme,
  onSaveCustomTheme,
  onOpenThemeEditor,
  onRenameCustomTheme,
  onDuplicateCustomTheme,
  onDeleteCustomTheme,
  onResetNodeStyle,
}) => {
  const selectedSingleChildCount =
    selectedNodeMeta?.childCount ?? (selectedNode?.children?.length ?? 0);
  const selectionNodeKey =
    selectedNodes.length >= 2
      ? selectedNodes.map((n) => n.id).join(',')
      : selectedNode?.id ?? '';
  const canDefaultNumberingToSiblings =
    selectedNodes.length >= 2
      ? Boolean(
          selectedMultiNumberingMeta?.allHaveParent &&
            selectedMultiNumberingMeta.parentNodes.length > 0
        )
      : Boolean(selectedNodeMeta?.parentId);

  const [formatView, setFormatView] = useState<'object' | 'map'>('object');
  const [numberingScope, setNumberingScope] = useState<NumberingTargetScope>(() =>
    canDefaultNumberingToSiblings ? 'siblings' : 'children'
  );
  const [isAddingTheme, setIsAddingTheme] = useState(false);
  const [themeDraftName, setThemeDraftName] = useState('');
  const [renamingThemeId, setRenamingThemeId] = useState<string | null>(null);
  const [renameThemeDraft, setRenameThemeDraft] = useState('');
  const imgInputRef = useRef<HTMLInputElement>(null);

  const themeProfile = resolveEffectiveThemeProfile({
    skeletonId,
    themeId,
    customThemes,
    branchColor,
    canvasBgColor,
  });

  const allThemesForRec = [...MINDMAP_COLOR_THEMES, ...customThemes];
  const resolvedActiveTheme =
    (themeId ? allThemesForRec.find((t) => t.id === themeId) : undefined) ??
    allThemesForRec.find(
      (theme) =>
        rainbowBranch === theme.rainbowBranch &&
        canvasBg === theme.canvasBg &&
        (theme.rainbowBranch ||
          branchColor.toLowerCase() === theme.branchColor.toLowerCase()) &&
        (!theme.canvasBgColor ||
          !canvasBgColor ||
          canvasBgColor.toLowerCase() === theme.canvasBgColor.toLowerCase())
    ) ??
    allThemesForRec[0];

  const themeRecommendedColors = Array.from(
    new Set([
      ...(resolvedActiveTheme?.swatches ?? []),
      branchColor,
      ...resolveRainbowPalette(rainbowPaletteId),
    ])
  ).slice(0, 9);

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

  useEffect(() => {
    if (!selectionNodeKey) return;
    // Unify single-select & multi-select defaults: any selection composed purely of non-root
    // nodes defaults to numbering its own level ("当前同级"); selections containing roots default
    // to numbering their children ("下级子主题").
    setNumberingScope(canDefaultNumberingToSiblings ? 'siblings' : 'children');
  }, [selectionNodeKey, canDefaultNumberingToSiblings]);

  const panelSizeStyle: React.CSSProperties = { width: 268, minWidth: 268 };

  // ==================== A. 独立右栏「标记 Marker」视图（单选/多选统一三态批处理） ====================
  if (panelMode === 'marker') {
    const markerTargets =
      selectedNodes.length > 0 ? selectedNodes : selectedNode ? [selectedNode] : [];
    const targetIds = markerTargets.map((n) => n.id);
    const firstId = markerTargets[0]?.id;
    return (
      <MarkerBatchPanel
        selectedNodes={markerTargets}
        panelWrapCls={PANEL_WRAP_CLS}
        panelSizeStyle={panelSizeStyle}
        onToggleMarker={(markerId) => {
          if (targetIds.length >= 2 && onBatchToggleMarker) {
            onBatchToggleMarker(targetIds, markerId);
          } else if (firstId) {
            onToggleMarker(firstId, markerId);
          }
        }}
        onToggleLabel={(label) => {
          if (targetIds.length >= 2 && onBatchMutateLabels) {
            onBatchMutateLabels(targetIds, { kind: 'toggle', label });
          } else if (markerTargets[0]) {
            const cur = markerTargets[0].labels ?? [];
            onUpdateLabels?.(
              markerTargets[0].id,
              cur.includes(label) ? cur.filter((x) => x !== label) : [...cur, label]
            );
          }
        }}
        onRemoveLabel={(label) => {
          if (targetIds.length >= 2 && onBatchMutateLabels) {
            onBatchMutateLabels(targetIds, { kind: 'remove', label });
          } else if (markerTargets[0]) {
            onUpdateLabels?.(
              markerTargets[0].id,
              (markerTargets[0].labels ?? []).filter((x) => x !== label)
            );
          }
        }}
        onOpenLabelPopover={
          firstId && onOpenPopover ? () => onOpenPopover('label', firstId) : undefined
        }
        onSetSticker={
          onSetSticker && targetIds.length > 0
            ? (stickerId) => onSetSticker(targetIds, stickerId)
            : undefined
        }
      />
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
    const darkBuiltInThemes = MINDMAP_COLOR_THEMES.filter((t) => (t.surfaceMode ?? 'dark') === 'dark');
    const lightBuiltInThemes = MINDMAP_COLOR_THEMES.filter((t) => t.surfaceMode === 'light');
    const activeTheme = resolvedActiveTheme;
    const activeSkeleton =
      MINDMAP_SKELETON_PRESETS.find((s) => s.id === skeletonId) ?? MINDMAP_SKELETON_PRESETS[0];
    const activeRainbowPalette =
      RAINBOW_PALETTE_PRESETS.find((p) => p.id === rainbowPaletteId) ?? RAINBOW_PALETTE_PRESETS[0];
    const fusionWidthKey =
      !globalBranchLineWidth && !taperedBranch
        ? 'default'
        : taperedBranch
        ? `tapered-${Math.max(1, Math.min(MAX_STROKE_WIDTH, Math.round(globalBranchLineWidth ?? 3)))}`
        : `uniform-${Math.max(1, Math.min(MAX_STROKE_WIDTH, Math.round(globalBranchLineWidth ?? 2)))}`;

    const customThemeIdSet = new Set(customThemes.map((t) => t.id));
    const renderThemeCard = (theme: MindMapColorThemePreset, close: () => void) => {
      const isCustom = customThemeIdSet.has(theme.id);
      const isActive = theme.id === activeTheme.id;
      const isRenaming = renamingThemeId === theme.id;
      return (
        <div
          key={theme.id}
          data-theme-card={theme.id}
          className={`relative group rounded-lg border p-1.5 transition-colors ${
            isActive
              ? 'bg-sky-500/15 border-sky-400/70 text-sky-200'
              : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/10'
          }`}
        >
          {isRenaming ? (
            <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
              <input
                autoFocus
                type="text"
                value={renameThemeDraft}
                onChange={(e) => setRenameThemeDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && renameThemeDraft.trim()) {
                    onRenameCustomTheme?.(theme.id, renameThemeDraft.trim());
                    setRenamingThemeId(null);
                  } else if (e.key === 'Escape') {
                    setRenamingThemeId(null);
                  }
                }}
                className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-black/50 border border-sky-400/60 text-[10px] text-slate-100 outline-none select-text"
              />
              <button
                type="button"
                onClick={() => {
                  if (renameThemeDraft.trim()) {
                    onRenameCustomTheme?.(theme.id, renameThemeDraft.trim());
                  }
                  setRenamingThemeId(null);
                }}
                className="p-0.5 rounded text-sky-300 hover:bg-white/10 cursor-pointer"
              >
                <Check className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              data-apply-theme={theme.id}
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
              <ThemeThumbnailSvg
                theme={theme}
                skeletonId={skeletonId}
                className="w-full h-[54px] block"
              />
              <div className="text-[11px] font-medium truncate mt-1 text-center">
                {theme.label}
              </div>
            </button>
          )}
          {isCustom && !isRenaming && (
            <div className="mt-1 pt-1 border-t border-white/10 flex items-center justify-end gap-1">
              {onOpenThemeEditor && (
                <button
                  type="button"
                  title="在主题编辑器中编辑"
                  data-edit-theme={theme.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    close();
                    onOpenThemeEditor(theme);
                  }}
                  className="p-0.5 rounded text-slate-400 hover:text-sky-300 cursor-pointer"
                >
                  <Palette className="w-2.5 h-2.5" />
                </button>
              )}
              {onRenameCustomTheme && (
                <button
                  type="button"
                  title="重命名主题"
                  data-rename-theme={theme.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    setRenamingThemeId(theme.id);
                    setRenameThemeDraft(theme.label);
                  }}
                  className="p-0.5 rounded text-slate-400 hover:text-amber-300 cursor-pointer"
                >
                  <Pencil className="w-2.5 h-2.5" />
                </button>
              )}
              {onDuplicateCustomTheme && (
                <button
                  type="button"
                  title="复制主题"
                  data-duplicate-theme={theme.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDuplicateCustomTheme(theme.id);
                  }}
                  className="p-0.5 rounded text-slate-400 hover:text-emerald-300 cursor-pointer"
                >
                  <Copy className="w-2.5 h-2.5" />
                </button>
              )}
              {onDeleteCustomTheme && (
                <button
                  type="button"
                  title="删除自定义主题"
                  data-delete-theme={theme.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteCustomTheme(theme.id);
                  }}
                  className="p-0.5 rounded text-slate-400 hover:text-rose-300 cursor-pointer"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              )}
            </div>
          )}
        </div>
      );
    };

    return (
      <>
        <SectionCollapse title="骨架与主题">
          {onSkeletonChange && (
            <CompactTriggerPopover
              id="map-skeleton-popover"
              title="选择导图骨架"
              popoverWidth={276}
              maxHeight={420}
              className="w-full h-auto py-1.5 px-2"
              label={
                <div className="flex items-center gap-2 min-w-0">
                  <SkeletonThumbnailSvg
                    skeleton={activeSkeleton}
                    className="w-[82px] h-[34px] shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] text-slate-400 leading-tight">骨架</div>
                    <div className="text-[11px] font-medium truncate mt-0.5">
                      {activeSkeleton.label}
                    </div>
                  </div>
                </div>
              }
            >
              {(close) => (
                <div className="p-2.5 grid grid-cols-2 gap-2">
                  {MINDMAP_SKELETON_PRESETS.map((sk) => {
                    const active = sk.id === activeSkeleton.id;
                    return (
                      <button
                        key={sk.id}
                        type="button"
                        data-skeleton-option={sk.id}
                        onClick={() => {
                          onSkeletonChange(sk.id);
                          close();
                        }}
                        className={`rounded-lg border p-1.5 text-center transition-colors cursor-pointer ${
                          active
                            ? 'bg-sky-500/15 border-sky-400/70 text-sky-200'
                            : 'bg-white/[0.03] border-white/10 text-slate-200 hover:bg-white/10'
                        }`}
                      >
                        <SkeletonThumbnailSvg
                          skeleton={sk}
                          className="w-full h-[46px] block"
                        />
                        <div className="text-[11px] font-medium truncate mt-1">{sk.label}</div>
                      </button>
                    );
                  })}
                </div>
              )}
            </CompactTriggerPopover>
          )}

          <CompactTriggerPopover
            id="map-color-theme-popover"
            title="选择配色主题"
            popoverWidth={296}
            maxHeight={480}
            className="w-full h-auto py-1.5 px-2"
            label={
              <div className="flex items-center gap-2 min-w-0">
                <ThemeThumbnailSvg
                  theme={activeTheme}
                  skeletonId={skeletonId}
                  className="w-[82px] h-[38px] shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] text-slate-400 leading-tight">主题</div>
                  <div className="text-[11px] font-medium truncate mt-0.5">
                    {activeTheme.label}
                  </div>
                </div>
              </div>
            }
          >
            {(close) => (
              <div className="p-2.5 space-y-3">
                <div className="space-y-1.5">
                  <div className="text-[10px] text-slate-400 px-0.5">深色</div>
                  <div className="grid grid-cols-2 gap-2">
                    {darkBuiltInThemes.map((t) => renderThemeCard(t, close))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="text-[10px] text-slate-400 px-0.5">浅色</div>
                  <div className="grid grid-cols-2 gap-2">
                    {lightBuiltInThemes.map((t) => renderThemeCard(t, close))}
                  </div>
                </div>
                {customThemes.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] text-slate-400 px-0.5">我的主题</div>
                    <div className="grid grid-cols-2 gap-2">
                      {customThemes.map((t) => renderThemeCard(t, close))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </CompactTriggerPopover>

          <div className="flex items-center gap-1.5">
            {onOpenThemeEditor && (
              <button
                type="button"
                data-testid="open-theme-editor-btn"
                onClick={() => onOpenThemeEditor(null)}
                className="flex-1 h-7 rounded-md text-[10px] bg-sky-500/15 border border-sky-400/40 hover:bg-sky-500/25 text-sky-200 flex items-center justify-center gap-1 cursor-pointer"
              >
                <Palette className="w-3 h-3" />
                <span>主题编辑器</span>
              </button>
            )}
            {onSaveCustomTheme && !isAddingTheme && (
              <button
                type="button"
                onClick={() => setIsAddingTheme(true)}
                className="h-7 px-2.5 rounded-md text-[10px] border border-dashed border-white/15 hover:border-sky-400/50 text-slate-300 hover:text-sky-200 flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>速存</span>
              </button>
            )}
          </div>

          {onSaveCustomTheme && isAddingTheme && (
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
                className="px-2 py-1 rounded text-[10px] bg-sky-500/20 border border-sky-400/50 text-sky-200 cursor-pointer"
              >
                保存
              </button>
            </div>
          )}
        </SectionCollapse>

        <DividerLine />

        <SectionCollapse title="结构与分支">
          <XmindFieldRow label="结构">
            <SelectDropdown
              id="map-layout-direction"
              value={layoutDirection}
              options={STRUCTURE_OPTIONS}
              columns={2}
              widthClass="w-[138px]"
              popoverWidth={268}
              popoverMaxHeight={360}
              onChange={onLayoutDirectionChange}
            />
          </XmindFieldRow>

          <XmindFieldRow label="分支线条">
            <SelectDropdown
              id="map-branch-style"
              value={branchStyle}
              options={BRANCH_STYLE_OPTIONS}
              widthClass="w-[138px]"
              popoverWidth={172}
              onChange={onBranchStyleChange}
            />
          </XmindFieldRow>

          {onGlobalBranchLineWidthChange && (
            <XmindFieldRow label="全局线宽">
              <SelectDropdown
                id="map-global-branch-width"
                title="全局分支线宽与渐细融合控制"
                value={fusionWidthKey}
                options={GLOBAL_BRANCH_WIDTH_FUSION_OPTIONS}
                widthClass="w-[138px]"
                popoverWidth={172}
                popoverMaxHeight={340}
                onChange={(key) => {
                  if (key === 'default') {
                    onGlobalBranchLineWidthChange(undefined);
                    onTaperedBranchChange?.(false);
                  } else if (key.startsWith('tapered-')) {
                    const n = Number(key.slice('tapered-'.length));
                    onGlobalBranchLineWidthChange(n);
                    onTaperedBranchChange?.(true);
                  } else if (key.startsWith('uniform-')) {
                    const n = Number(key.slice('uniform-'.length));
                    onGlobalBranchLineWidthChange(n);
                    onTaperedBranchChange?.(false);
                  }
                }}
              />
            </XmindFieldRow>
          )}

          <PanelField label="彩虹分支" inline>
            <Toggle checked={rainbowBranch} onChange={onRainbowBranchChange} />
          </PanelField>

          {rainbowBranch ? (
            onRainbowPaletteChange && (
              <XmindFieldRow label="彩虹色盘">
                <CompactTriggerPopover
                  id="map-rainbow-palette-popover"
                  popoverWidth={268}
                  maxHeight={340}
                  className="w-[138px] h-7 px-2"
                  label={
                    <div className="flex items-center gap-1.5 min-w-0">
                      <RainbowRingSwatch colors={activeRainbowPalette.colors} size={14} />
                      <span className="text-[11px] truncate">{activeRainbowPalette.label}</span>
                    </div>
                  }
                >
                  {(close) => (
                    <div className="p-2 grid grid-cols-2 gap-1.5">
                      {RAINBOW_PALETTE_PRESETS.map((pal) => {
                        const active = pal.id === activeRainbowPalette.id;
                        return (
                          <button
                            key={pal.id}
                            type="button"
                            data-rainbow-palette={pal.id}
                            onClick={() => {
                              onRainbowPaletteChange(pal.id);
                              close();
                            }}
                            className={`w-full px-2 py-1.5 rounded-md border flex items-center gap-1.5 cursor-pointer ${
                              active
                                ? 'bg-sky-500/15 border-sky-400/70 text-sky-200'
                                : 'bg-white/[0.03] border-white/10 text-slate-200 hover:bg-white/10'
                            }`}
                          >
                            <RainbowRingSwatch colors={pal.colors} size={14} />
                            <span className="text-[11px] truncate flex-1 text-left">
                              {pal.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </CompactTriggerPopover>
              </XmindFieldRow>
            )
          ) : (
            <XmindFieldRow label="分支主色">
              <ColorWell
                id="map-branch-color"
                title="分支主色"
                allowClear={false}
                value={branchColor || '#4F87FF'}
                recommendedColors={themeRecommendedColors}
                onChange={(val) => val && onBranchColorChange(val)}
              />
            </XmindFieldRow>
          )}

          {onTaperedBranchChange && (
            <PanelField label="分支渐细" inline>
              <Toggle checked={taperedBranch} onChange={onTaperedBranchChange} />
            </PanelField>
          )}
          {onCompactLayoutChange && (
            <PanelField label="紧凑导图" inline>
              <Toggle checked={compactLayout} onChange={onCompactLayoutChange} />
            </PanelField>
          )}
          {onJustifyAlignmentChange && (
            <PanelField label="按层级齐行" inline>
              <Toggle checked={justifyAlignment} onChange={onJustifyAlignmentChange} />
            </PanelField>
          )}
          {onAutoColorFloatingChange && (
            <PanelField label="自由主题自动配色" inline>
              <Toggle checked={autoColorFloating} onChange={onAutoColorFloatingChange} />
            </PanelField>
          )}
          {onAutoColorRelationshipsChange && (
            <PanelField label="联系线自动配色" inline>
              <Toggle checked={autoColorRelationships} onChange={onAutoColorRelationshipsChange} />
            </PanelField>
          )}
          {onShowTopicCountChange && (
            <PanelField label="主题计数" inline>
              <Toggle checked={showTopicCount} onChange={onShowTopicCountChange} />
            </PanelField>
          )}
          {onShowMarkerLegendChange && (
            <PanelField label="标记图例" inline>
              <Toggle checked={showMarkerLegend} onChange={onShowMarkerLegendChange} />
            </PanelField>
          )}
          {onExpandAllNotesChange && (
            <PanelField label="展开备注" inline>
              <Toggle checked={expandAllNotes} onChange={onExpandAllNotesChange} />
            </PanelField>
          )}
          {onDataMaskingChange && (
            <PanelField label="隐私打码" inline>
              <Toggle checked={dataMasking} onChange={onDataMaskingChange} />
            </PanelField>
          )}
        </SectionCollapse>

        <DividerLine />

        <SectionCollapse title="字体与画布">
          <XmindFieldRow label="全局字体">
            <SelectDropdown
              id="map-global-font"
              value={globalFontFamily}
              options={FONT_SELECT_OPTIONS}
              widthClass="w-[138px]"
              popoverWidth={176}
              popoverMaxHeight={340}
              onChange={(f) => onGlobalFontFamilyChange?.(f)}
            />
          </XmindFieldRow>

          {onCjkFontFamilyChange && (
            <XmindFieldRow label="中文字体">
              <SelectDropdown
                id="map-cjk-font"
                title="中文字体独立搭配"
                value={cjkFontFamily ?? 'system'}
                options={CJK_FONT_SELECT_OPTIONS}
                widthClass="w-[138px]"
                popoverWidth={176}
                popoverMaxHeight={340}
                onChange={(f) => onCjkFontFamilyChange(f === 'system' ? undefined : f)}
              />
            </XmindFieldRow>
          )}

          <XmindFieldRow label="背景">
            <SelectDropdown
              id="map-canvas-bg-pattern"
              value={canvasBg}
              options={[
                { value: 'dots', label: '点阵' },
                { value: 'grid', label: '网格' },
                { value: 'plain', label: '纯色' },
              ]}
              widthClass="w-[72px]"
              popoverWidth={128}
              onChange={onCanvasBgChange}
            />
            {onCanvasBgColorChange && (
              <ColorWell
                id="map-canvas-bg-color"
                title="画布底色"
                emptyLabel="默认深空"
                value={canvasBgColor}
                recommendedColors={CANVAS_BG_RECOMMENDED}
                onChange={(val) => onCanvasBgColorChange(val)}
              />
            )}
          </XmindFieldRow>
        </SectionCollapse>
      </>
    );
  };

  const renderPanelHeader = (objectLabel: string) => {
    if (!hasSelectedObject) {
      return (
        <div className="px-5 py-3 border-b border-white/[0.08] flex items-center justify-between shrink-0">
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
            title="概要线条"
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
            <div className="flex items-center gap-2">
              <SelectDropdown
                id="summary-line-pattern"
                title="括号线型"
                value={summary.lineStyle ?? 'solid'}
                options={LINE_PATTERN_OPTIONS}
                widthClass="flex-1 min-w-0"
                popoverWidth={152}
                onChange={(lineStyle) => onUpdateSummary?.(hostNodeId, summary.id, { lineStyle })}
              />
              <ColorWell
                id="summary-color"
                title="括号颜色"
                allowClear={false}
                value={curColor}
                recommendedColors={themeRecommendedColors}
                onChange={(val) =>
                  val && onUpdateSummary?.(hostNodeId, summary.id, { borderColor: val })
                }
              />
            </div>
            <SelectDropdown
              id="summary-line-width"
              title="括号线宽"
              value={Math.max(1, Math.min(MAX_STROKE_WIDTH, Math.round(curWidth)))}
              options={LINE_WIDTH_OPTIONS}
              widthClass="w-full"
              popoverWidth={160}
              onChange={(lineWidth) => onUpdateSummary?.(hostNodeId, summary.id, { lineWidth })}
            />
          </SectionCollapse>

          <div className="mt-auto px-5 py-3 border-t border-white/[0.08] space-y-2 shrink-0">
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
        (selectedRelationship.dashed === false
          ? 'solid'
          : selectedRelationship.dashed === true
          ? 'dashed'
          : themeProfile.roles.relationship.lineStyle);
      const relWidth = Math.max(
        1,
        Math.min(
          MAX_STROKE_WIDTH,
          Math.round(selectedRelationship.lineWidth ?? themeProfile.roles.relationship.lineWidth)
        )
      );
      const arrowStartShape: MindMapArrowShape =
        selectedRelationship.arrowStart ?? themeProfile.roles.relationship.arrowStart;
      const arrowEndShape: MindMapArrowShape =
        selectedRelationship.arrowEnd ?? themeProfile.roles.relationship.arrowEnd;

      return (
        <>
          <SectionCollapse
            title="形状"
            rightSlot={
              <ShapeGroupPopover
                id="rel-shape"
                title="连线路径"
                value={selectedRelationship.style ?? themeProfile.roles.relationship.style}
                options={REL_STYLE_OPTIONS}
                columns={3}
                popoverWidth={198}
                onChange={(style) => onUpdateRelationship?.(selectedRelationship.id, { style })}
              />
            }
          >
            <div className="flex items-center gap-2">
              <SelectDropdown
                id="rel-line-pattern"
                title="线型"
                value={relLineStyle}
                options={LINE_PATTERN_OPTIONS}
                widthClass="flex-1 min-w-0"
                popoverWidth={152}
                onChange={(lineStyle) =>
                  onUpdateRelationship?.(selectedRelationship.id, {
                    lineStyle,
                    dashed: lineStyle !== 'solid',
                  })
                }
              />
              <ColorWell
                id="rel-color"
                title="联系线颜色"
                allowClear={false}
                value={selectedRelationship.color || themeProfile.roles.relationship.color}
                recommendedColors={themeRecommendedColors}
                onChange={(val) =>
                  val && onUpdateRelationship?.(selectedRelationship.id, { color: val })
                }
              />
            </div>

            <SelectDropdown
              id="rel-line-width"
              title="线宽"
              value={relWidth}
              options={LINE_WIDTH_OPTIONS}
              widthClass="w-full"
              popoverWidth={156}
              onChange={(lineWidth) =>
                onUpdateRelationship?.(selectedRelationship.id, { lineWidth })
              }
            />

            <XmindFieldRow label="起点箭头">
              <SelectDropdown
                id="rel-arrow-start"
                title="起点箭头样式"
                value={arrowStartShape}
                options={ARROW_SHAPE_OPTIONS}
                widthClass="w-[126px]"
                popoverWidth={164}
                onChange={(arrowStart) =>
                  onUpdateRelationship?.(selectedRelationship.id, { arrowStart })
                }
              />
            </XmindFieldRow>

            <XmindFieldRow label="终点箭头">
              <SelectDropdown
                id="rel-arrow-end"
                title="终点箭头样式"
                value={arrowEndShape}
                options={ARROW_SHAPE_OPTIONS}
                widthClass="w-[126px]"
                popoverWidth={164}
                onChange={(arrowEnd) =>
                  onUpdateRelationship?.(selectedRelationship.id, { arrowEnd })
                }
              />
            </XmindFieldRow>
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
              <XmindFieldRow label="字号">
                <SelectDropdown
                  id="rel-font-size"
                  value={selectedRelationship.fontSize ?? 10}
                  options={[
                    { value: 10, label: '10px' },
                    { value: 12, label: '12px' },
                    { value: 14, label: '14px' },
                  ]}
                  widthClass="w-[72px]"
                  popoverWidth={112}
                  onChange={(fontSize) =>
                    onUpdateRelationship?.(selectedRelationship.id, { fontSize })
                  }
                />
              </XmindFieldRow>
            )}
          </SectionCollapse>

          <div className="mt-auto px-5 py-3 border-t border-white/[0.08] space-y-2 shrink-0">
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
      const bRole = themeProfile.roles.boundary;
      const curShape: MindMapBoundaryShape = boundary.shape ?? bRole.shape;
      const curLineStyle: MindMapBoundaryLineStyle =
        boundary.lineStyle ??
        (boundary.dashed === false
          ? 'solid'
          : boundary.dashed === true
          ? 'dashed'
          : bRole.lineStyle);
      const curLineWidth = boundary.lineWidth ?? bRole.lineWidth;
      const curBorderColor = boundary.borderColor || bRole.borderColor;
      const curFill =
        boundary.background !== undefined ? boundary.background : bRole.background;

      return (
        <>
          <div className="px-5 pt-3 pb-1">
            <CompactTriggerPopover
              id="boundary-quick-preset"
              label="快速风格预设"
              className="w-full h-9 px-2.5"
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
            title="形状"
            rightSlot={
              <ShapeGroupPopover
                id="boundary-shape"
                title="外框造型"
                value={curShape}
                options={BOUNDARY_SHAPE_OPTIONS}
                columns={4}
                popoverWidth={248}
                onChange={(shape) => onUpdateBoundary?.(hostNodeId, boundary.id, { shape })}
              />
            }
          >
            <XmindFieldRow label="填充">
              <ColorWell
                id="boundary-fill-color"
                title="外框填充"
                emptyLabel="透明无填充"
                value={curFill}
                recommendedColors={themeRecommendedColors}
                onChange={(val) =>
                  onUpdateBoundary?.(hostNodeId, boundary.id, {
                    background: val ? `${val.slice(0, 7)}1F` : 'transparent',
                  })
                }
              />
            </XmindFieldRow>

            <XmindFieldRow label="边框">
              <SelectDropdown
                id="boundary-border-pattern"
                title="边框线型"
                value={curLineStyle}
                options={LINE_PATTERN_OPTIONS}
                widthClass="w-[108px]"
                popoverWidth={164}
                onChange={(lineStyle) =>
                  onUpdateBoundary?.(hostNodeId, boundary.id, {
                    lineStyle,
                    dashed: lineStyle !== 'solid',
                  })
                }
              />
              <ColorWell
                id="boundary-border-color"
                title="外框边框色"
                allowClear={false}
                value={curBorderColor}
                recommendedColors={themeRecommendedColors}
                onChange={(val) =>
                  val && onUpdateBoundary?.(hostNodeId, boundary.id, { borderColor: val })
                }
              />
            </XmindFieldRow>

            <SelectDropdown
              id="boundary-border-width"
              title="外框线宽"
              value={curLineWidth}
              options={BORDER_WIDTH_OPTIONS}
              widthClass="w-full"
              popoverWidth={160}
              onChange={(lineWidth) =>
                onUpdateBoundary?.(hostNodeId, boundary.id, { lineWidth })
              }
            />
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
              <XmindFieldRow label="字号与字色">
                <SelectDropdown
                  id="boundary-title-fontsize"
                  value={boundary.titleFontSize ?? 10}
                  options={[
                    { value: 10, label: '10px' },
                    { value: 12, label: '12px' },
                    { value: 14, label: '14px' },
                  ]}
                  widthClass="w-[72px]"
                  popoverWidth={112}
                  onChange={(titleFontSize) =>
                    onUpdateBoundary?.(hostNodeId, boundary.id, { titleFontSize })
                  }
                />
                <ColorWell
                  id="boundary-title-color"
                  title="标题文字色"
                  value={boundary.titleColor || curBorderColor}
                  recommendedColors={themeRecommendedColors}
                  onChange={(val) =>
                    onUpdateBoundary?.(hostNodeId, boundary.id, { titleColor: val })
                  }
                />
              </XmindFieldRow>
            )}
          </SectionCollapse>

          <div className="mt-auto px-5 py-3 border-t border-white/[0.08] space-y-2 shrink-0">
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
                recommendedColors={themeRecommendedColors}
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
            <div className="flex items-center gap-2">
              <SelectDropdown
                id="zone-border-pattern"
                title="边框线型"
                value={selectedZone.lineStyle ?? (selectedZone.dashed ? 'dashed' : 'solid')}
                options={LINE_PATTERN_OPTIONS}
                widthClass="flex-1 min-w-0"
                popoverWidth={152}
                onChange={(lineStyle) =>
                  onUpdateZone?.(selectedZone.id, {
                    lineStyle,
                    dashed: lineStyle !== 'solid',
                  })
                }
              />
              <SelectDropdown
                id="zone-fill-opacity"
                title="背景浓度"
                value={selectedZone.fillOpacity ?? 0.08}
                options={[
                  { value: 0.08, label: '浅 8%' },
                  { value: 0.16, label: '中 16%' },
                  { value: 0.28, label: '浓 28%' },
                ]}
                widthClass="w-[82px]"
                popoverWidth={128}
                onChange={(fillOpacity) => onUpdateZone?.(selectedZone.id, { fillOpacity })}
              />
            </div>
            <SelectDropdown
              id="zone-border-width"
              title="边框线宽"
              value={selectedZone.lineWidth ?? 2}
              options={BORDER_WIDTH_OPTIONS}
              widthClass="w-full"
              popoverWidth={160}
              onChange={(lineWidth) => onUpdateZone?.(selectedZone.id, { lineWidth })}
            />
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

          <div className="mt-auto px-5 py-3 border-t border-white/[0.08] space-y-1.5 shrink-0">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="zone-fold-btn"
                onClick={() => onUpdateZone?.(selectedZone.id, { folded: !selectedZone.folded })}
                className="h-7 rounded-md text-[11px] text-slate-200 border border-white/10 hover:bg-white/10 cursor-pointer"
              >
                {selectedZone.folded ? '展开分区' : '折叠分区'}
              </button>
              {onFitZoneToContent && (
                <button
                  type="button"
                  data-testid="zone-fit-btn"
                  onClick={() => onFitZoneToContent(selectedZone.id)}
                  className="h-7 rounded-md text-[11px] text-sky-300 border border-sky-500/30 hover:bg-sky-500/15 cursor-pointer"
                >
                  贴合内容
                </button>
              )}
              {onZoneZOrder && (
                <>
                  <button
                    type="button"
                    onClick={() => onZoneZOrder(selectedZone.id, 'front')}
                    className="h-7 rounded-md text-[11px] text-slate-300 border border-white/10 hover:bg-white/10 cursor-pointer"
                  >
                    置顶图层
                  </button>
                  <button
                    type="button"
                    onClick={() => onZoneZOrder(selectedZone.id, 'back')}
                    className="h-7 rounded-md text-[11px] text-slate-300 border border-white/10 hover:bg-white/10 cursor-pointer"
                  >
                    置底图层
                  </button>
                </>
              )}
              {onDuplicateZone && (
                <button
                  type="button"
                  onClick={() => onDuplicateZone(selectedZone.id)}
                  className="h-7 rounded-md text-[11px] text-slate-300 border border-white/10 hover:bg-white/10 cursor-pointer"
                >
                  复制分区
                </button>
              )}
              {onClearZoneContent && (
                <button
                  type="button"
                  onClick={() => onClearZoneContent(selectedZone.id)}
                  className="h-7 rounded-md text-[11px] text-amber-300 border border-amber-500/30 hover:bg-amber-500/15 cursor-pointer"
                >
                  清空内容
                </button>
              )}
            </div>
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
      const calShape: MindMapCalloutShape = callout.shape ?? themeProfile.roles.callout.shape;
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
                popoverWidth={210}
                onChange={(shape) => onUpdateCallout?.(hostNodeId, callout.id, { shape })}
              />
            }
          >
            <XmindFieldRow label="边框">
              <SelectDropdown
                id="callout-border-pattern"
                title="边框线型"
                value={
                  callout.lineStyle ??
                  (callout.dashed ? 'dashed' : themeProfile.roles.callout.lineStyle)
                }
                options={LINE_PATTERN_OPTIONS}
                widthClass="w-[108px]"
                popoverWidth={164}
                onChange={(lineStyle) =>
                  onUpdateCallout?.(hostNodeId, callout.id, {
                    lineStyle,
                    dashed: lineStyle !== 'solid',
                  })
                }
              />
              <ColorWell
                id="callout-color"
                title="标注配色"
                allowClear={false}
                value={callout.borderColor || themeProfile.roles.callout.borderColor}
                recommendedColors={themeRecommendedColors}
                onChange={(val) =>
                  val &&
                  onUpdateCallout?.(hostNodeId, callout.id, {
                    borderColor: val,
                    background: `${val.slice(0, 7)}33`,
                    color: val.toUpperCase() === '#FFFFFF' ? '#F8FAFC' : undefined,
                  })
                }
              />
            </XmindFieldRow>

            <SelectDropdown
              id="callout-line-width"
              title="边框粗细"
              value={callout.lineWidth ?? themeProfile.roles.callout.lineWidth}
              options={BORDER_WIDTH_OPTIONS}
              widthClass="w-full"
              popoverWidth={160}
              onChange={(lineWidth) =>
                onUpdateCallout?.(hostNodeId, callout.id, { lineWidth })
              }
            />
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
            <div className="flex items-center gap-2">
              <SelectDropdown
                id="callout-font-size"
                value={callout.fontSize ?? 11}
                options={[
                  { value: 10, label: '10px' },
                  { value: 11, label: '11px' },
                  { value: 13, label: '13px' },
                ]}
                widthClass="flex-1 min-w-0"
                popoverWidth={120}
                onChange={(fontSize) =>
                  onUpdateCallout?.(hostNodeId, callout.id, { fontSize })
                }
              />
              <SelectDropdown
                id="callout-bold"
                value={callout.bold ? 'bold' : 'regular'}
                options={[
                  { value: 'regular', label: '常规' },
                  { value: 'bold', label: '粗体' },
                ]}
                widthClass="w-[72px]"
                popoverWidth={112}
                onChange={(v) =>
                  onUpdateCallout?.(hostNodeId, callout.id, { bold: v === 'bold' })
                }
              />
            </div>
          </SectionCollapse>

          <div className="mt-auto px-5 py-3 border-t border-white/[0.08] space-y-2 shrink-0">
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

    // 6. 多选主题批量样式模式（完整对齐单选：形状/固定宽度/纹理/手绘/分支/编号/图片 + mixed 混合态检出）
    if (selectedNodes.length >= 2) {
      const targetIds = selectedNodes.map((n) => n.id);
      const resolveMultiNodeRole = (node: MindMapNode): MindMapNodeRole =>
        selectedNodeRoleMap?.get(node.id) ?? (node.isRoot ? 'central' : 'sub');
      const inspector = resolveMultiSelectionInspectorSummary(
        selectedNodes,
        resolveMultiNodeRole,
        (_node, nodeRole) => ({
          depth: nodeRole === 'central' ? 0 : nodeRole === 'main' ? 1 : 2,
          isRoot: nodeRole === 'central',
          isFloatingRoot: nodeRole === 'floating',
          isSummaryTopic: nodeRole === 'summary',
          globalFontFamily,
          cjkFontFamily,
          branchColor,
          themeProfile,
        })
      );
      const summary = inspector?.base ?? null;
      const mixedState: MixedState = summary
        ? {
            quickStyle: summary.quickStyleId.mixed,
            shape: summary.shape.mixed,
            background: summary.localBackground.mixed || summary.background.mixed,
            borderColor: summary.localBorderColor.mixed || summary.borderColor.mixed,
            lineStyle: summary.lineStyle.mixed,
            borderWidth: summary.borderWidth.mixed,
            shadow: summary.shadow.mixed,
            fillPattern: inspector?.fillPattern.mixed,
            handDrawn: inspector?.handDrawn.mixed,
            fixedWidth: inspector?.fixedWidth.mixed,
            fontFamily: summary.fontFamily.mixed,
            fontSize: summary.fontSize.mixed,
            bold: summary.bold.mixed,
            italic: summary.italic.mixed,
            strikethrough: summary.strikethrough.mixed,
            underline: summary.underline.mixed,
            textAlign: summary.textAlign.mixed,
            textTransform: summary.textTransform.mixed,
            color: summary.localColor.mixed || summary.color.mixed,
          }
        : {};
      const roleTooltip = inspector
        ? (
            [
              ['central', '中心主题'],
              ['main', '主分支'],
              ['sub', '子主题'],
              ['floating', '自由主题'],
              ['summary', '概要主题'],
            ] as const
          )
            .filter(([k]) => inspector.roleCounts[k] > 0)
            .map(([k, label]) => `${label}×${inspector.roleCounts[k]}`)
            .join(' · ')
        : undefined;
      const branchSummary = inspector?.branch ?? null;
      const imageSummary = inspector?.image ?? null;

      return (
        <>
          <div className="px-5 py-2 border-b border-white/[0.06] flex items-center justify-between">
            <span
              title={roleTooltip}
              className="inline-flex items-center gap-1.5 text-[10px] px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-400/30 tabular-nums"
            >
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
            role={resolveMultiNodeRole(selectedNodes[0])}
            globalFontFamily={globalFontFamily}
            cjkFontFamily={cjkFontFamily}
            branchColor={branchColor}
            themeProfile={themeProfile}
            recommendedColors={themeRecommendedColors}
            showFixedWidth
            mixed={mixedState}
            onPatchStyle={(s) => onBatchUpdateNodeStyle?.(targetIds, s)}
          />

          {branchSummary && (
            <TopicBranchSection
              lineStyle={branchSummary.lineStyle.value}
              lineWidth={branchSummary.lineWidth.value}
              color={branchSummary.color.value}
              fallbackBranchColor={branchColor}
              linePattern={branchSummary.linePattern.value}
              arrowEnd={branchSummary.arrowEnd.value}
              structure={branchSummary.structure.value}
              multiBranchColors={branchSummary.multiBranchColors.value}
              mixed={{
                lineStyle: branchSummary.lineStyle.mixed,
                lineWidth: branchSummary.lineWidth.mixed,
                color: branchSummary.color.mixed,
                linePattern: branchSummary.linePattern.mixed,
                arrowEnd: branchSummary.arrowEnd.mixed,
                structure: branchSummary.structure.mixed,
                multiBranchColors: branchSummary.multiBranchColors.mixed,
              }}
              subsetCountLabel={
                branchSummary.eligibleIds.length < selectedNodes.length
                  ? `${branchSummary.eligibleIds.length} 分支`
                  : undefined
              }
              lineClassOptions={BRANCH_LINE_CLASS_OPTIONS}
              lineWidthOptions={BRANCH_LINE_WIDTH_OPTIONS}
              linePatternOptions={BRANCH_LINE_PATTERN_OPTIONS}
              arrowOptions={ARROW_SHAPE_OPTIONS}
              recommendedColors={themeRecommendedColors}
              onPatchBranchStyle={(patch) =>
                onBatchUpdateNodeStyle?.(branchSummary.eligibleIds, patch)
              }
              onChangeStructure={
                onBatchUpdateNodeStructure
                  ? (structure) =>
                      onBatchUpdateNodeStructure(branchSummary.eligibleIds, structure)
                  : undefined
              }
            />
          )}

          {imageSummary && onBatchUpdateImage && (
            <TopicImageSection
              width={imageSummary.width.value}
              height={imageSummary.height.value}
              borderStyle={imageSummary.borderStyle.value}
              borderColor={imageSummary.borderColor.value}
              borderWidth={imageSummary.borderWidth.value}
              shadow={imageSummary.shadow.value}
              opacityPct={imageSummary.opacity.value}
              mixed={{
                width: imageSummary.width.mixed,
                height: imageSummary.height.mixed,
                borderStyle: imageSummary.borderStyle.mixed,
                borderColor: imageSummary.borderColor.mixed,
                borderWidth: imageSummary.borderWidth.mixed,
                shadow: imageSummary.shadow.mixed,
                opacity: imageSummary.opacity.mixed,
              }}
              subsetCountLabel={
                imageSummary.eligibleIds.length < selectedNodes.length
                  ? `${imageSummary.eligibleIds.length} 图`
                  : undefined
              }
              linePatternOptions={LINE_PATTERN_OPTIONS}
              borderWidthOptions={BORDER_WIDTH_OPTIONS}
              recommendedColors={themeRecommendedColors}
              onPatchImage={(patch) => onBatchUpdateImage(imageSummary.eligibleIds, patch)}
              onRotate90={() => onBatchUpdateImage(imageSummary.eligibleIds, 'rotate-90')}
              onRemoveImage={() => onBatchUpdateImage(imageSummary.eligibleIds, undefined)}
            />
          )}

          {inspector && onBatchUpdateNodeNumbering && (() => {
            const parentNodes = selectedMultiNumberingMeta?.parentNodes ?? [];
            const parentIds = parentNodes.map((n) => n.id);
            const inheritedOwnerNodes = selectedMultiNumberingMeta?.inheritedOwnerNodes ?? [];
            const inheritedOwnerIds = inheritedOwnerNodes.map((n) => n.id);
            const canTargetSiblings = parentIds.length > 0;
            const effectiveScope: NumberingTargetScope =
              canTargetSiblings && numberingScope === 'siblings' ? 'siblings' : 'children';
            const parentSummary =
              parentNodes.length > 0 ? summarizeNodeNumbering(parentNodes) : null;
            const inheritedSummary =
              inheritedOwnerNodes.length > 0
                ? summarizeNodeNumbering(inheritedOwnerNodes)
                : null;
            const activeSummary =
              effectiveScope === 'siblings' && parentSummary
                ? parentSummary
                : inspector.numbering;
            const inheritedGapActive = Boolean(
              effectiveScope === 'siblings' &&
                !activeSummary.anyActive &&
                inheritedSummary &&
                inheritedOwnerIds.length > 0
            );
            const scopeTargetIds =
              effectiveScope === 'siblings' && parentIds.length > 0 ? parentIds : targetIds;
            const siblingsScopeActive = Boolean(
              parentSummary?.anyActive || inheritedSummary?.anyActive
            );
            const childrenScopeActive = inspector.numbering.anyActive;
            return (
              <TopicNumberingSection
                pattern={activeSummary.pattern.value}
                tiered={activeSummary.tiered.value}
                startsHere={activeSummary.startsHere.value}
                gap={inheritedGapActive ? inheritedSummary!.gap.value : activeSummary.gap.value}
                anyActive={activeSummary.anyActive}
                showGapControl={activeSummary.anyActive || inheritedGapActive}
                mixed={{
                  pattern: activeSummary.pattern.mixed,
                  tiered: activeSummary.tiered.mixed,
                  startsHere: activeSummary.startsHere.mixed,
                  gap: inheritedGapActive ? inheritedSummary!.gap.mixed : activeSummary.gap.mixed,
                }}
                scopeMode={effectiveScope}
                canTargetSiblings={canTargetSiblings}
                siblingsScopeActive={siblingsScopeActive}
                childrenScopeActive={childrenScopeActive}
                inheritedFromAncestor={inheritedGapActive}
                onScopeModeChange={setNumberingScope}
                onUpdateNumbering={(update, options) => {
                  const recordUndo = options?.recordUndo ?? true;
                  if (update === undefined || update.pattern === 'none') {
                    onBatchUpdateNodeNumbering(scopeTargetIds, update, recordUndo);
                    return;
                  }
                  const isGapOnly =
                    update.gap !== undefined &&
                    update.pattern === undefined &&
                    update.tiered === undefined &&
                    update.startsHere === undefined;
                  if (isGapOnly && inheritedGapActive && inheritedOwnerIds.length > 0) {
                    onBatchUpdateNodeNumbering(inheritedOwnerIds, update, recordUndo);
                    return;
                  }
                  if (inheritedGapActive && update.pattern && inheritedSummary) {
                    onBatchUpdateNodeNumbering(
                      scopeTargetIds,
                      {
                        ...update,
                        startsHere:
                          update.startsHere ??
                          (inheritedSummary.pattern.mixed ||
                          update.pattern !== inheritedSummary.pattern.value
                            ? true
                            : undefined),
                        gap: update.gap ?? inheritedSummary.gap.value,
                      },
                      recordUndo
                    );
                    return;
                  }
                  onBatchUpdateNodeNumbering(scopeTargetIds, update, recordUndo);
                }}
              />
            );
          })()}

          {onAlignFloatingTopics && (
            <div data-testid="floating-align-section">
              <DividerLine />
              <SectionCollapse title="自由主题对齐">
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'left', label: '左对齐' },
                      { id: 'center', label: '水平中' },
                      { id: 'right', label: '右对齐' },
                      { id: 'top', label: '顶对齐' },
                      { id: 'middle', label: '垂直中' },
                      { id: 'bottom', label: '底对齐' },
                    ] as const
                  ).map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => onAlignFloatingTopics(a.id)}
                      className="h-6 rounded text-[10px] bg-white/5 border border-white/10 text-slate-300 hover:bg-white/10 cursor-pointer"
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
                {onDistributeFloatingTopics && selectedNodes.length >= 3 && (
                  <div className="grid grid-cols-2 gap-1.5 mt-1">
                    <button
                      type="button"
                      onClick={() => onDistributeFloatingTopics('horizontal')}
                      className="h-6 rounded text-[10px] bg-white/5 border border-white/10 text-slate-300 hover:bg-white/10 cursor-pointer"
                    >
                      水平等距
                    </button>
                    <button
                      type="button"
                      onClick={() => onDistributeFloatingTopics('vertical')}
                      className="h-6 rounded text-[10px] bg-white/5 border border-white/10 text-slate-300 hover:bg-white/10 cursor-pointer"
                    >
                      垂直等距
                    </button>
                  </div>
                )}
              </SectionCollapse>
            </div>
          )}

          {canGroupSelectionAsOverlay && (
            <>
              <DividerLine />
              <SectionCollapse title="选区组合">
                <div className="flex gap-2">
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
            <div className="px-5 pt-1">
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

      const branchWidthVal =
        typeof style.branchLineWidth === 'number' && style.branchLineWidth > 0
          ? String(Math.max(1, Math.min(MAX_STROKE_WIDTH, Math.round(style.branchLineWidth))))
          : 'inherited';

      return (
        <>
          <div className="px-5 py-2 border-b border-white/[0.06] flex items-center justify-between">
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
            cjkFontFamily={cjkFontFamily}
            branchColor={branchColor}
            themeProfile={themeProfile}
            recommendedColors={themeRecommendedColors}
            showQuickStyle={role !== 'central'}
            onPatchStyle={patch}
          />

          {role === 'central' && (
            <>
              <DividerLine />
              <SectionCollapse title="结构">
                <SelectDropdown
                  id="central-layout-dir"
                  value={layoutDirection}
                  options={STRUCTURE_OPTIONS}
                  columns={2}
                  widthClass="w-full"
                  popoverWidth={268}
                  popoverMaxHeight={360}
                  onChange={onLayoutDirectionChange}
                />
              </SectionCollapse>
            </>
          )}

          {(role === 'main' || role === 'sub') && (
            <TopicBranchSection
              lineStyle={style.branchLineStyle ?? 'inherited'}
              lineWidth={branchWidthVal}
              color={style.branchColor}
              fallbackBranchColor={branchColor}
              linePattern={style.branchLinePattern ?? 'inherited'}
              arrowEnd={style.branchArrowEnd ?? 'none'}
              structure={(selectedNode.structure ?? 'inherit') as 'inherit' | MindMapStructureType}
              multiBranchColors={Boolean(style.multiBranchColors)}
              lineClassOptions={BRANCH_LINE_CLASS_OPTIONS}
              lineWidthOptions={BRANCH_LINE_WIDTH_OPTIONS}
              linePatternOptions={BRANCH_LINE_PATTERN_OPTIONS}
              arrowOptions={ARROW_SHAPE_OPTIONS}
              recommendedColors={themeRecommendedColors}
              onPatchBranchStyle={patch}
              onChangeStructure={
                onUpdateNodeStructure
                  ? (structure) => onUpdateNodeStructure(nodeId, structure)
                  : undefined
              }
            />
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
                <XmindFieldRow label="括号色">
                  <ColorWell
                    id="topic-rel-summary-color"
                    title="括号颜色"
                    allowClear={false}
                    value={relatedSummary.summary.borderColor || '#38BDF8'}
                    recommendedColors={themeRecommendedColors}
                    onChange={(val) =>
                      val &&
                      onUpdateSummary(relatedSummary.hostNodeId, relatedSummary.summary.id, {
                        borderColor: val,
                      })
                    }
                  />
                </XmindFieldRow>
              </SectionCollapse>
            </>
          )}

          {selectedNode.image && (
            <TopicImageSection
              width={selectedNode.image.width}
              height={selectedNode.image.height}
              borderStyle={selectedNode.image.borderStyle ?? 'solid'}
              borderColor={selectedNode.image.borderColor}
              borderWidth={selectedNode.image.borderWidth ?? 0}
              shadow={Boolean(selectedNode.image.shadow)}
              opacityPct={Math.round((selectedNode.image.opacity ?? 1) * 100)}
              linePatternOptions={LINE_PATTERN_OPTIONS}
              borderWidthOptions={BORDER_WIDTH_OPTIONS}
              recommendedColors={themeRecommendedColors}
              onPatchImage={(imgPatch) =>
                onUpdateImage?.(nodeId, { ...selectedNode.image!, ...imgPatch })
              }
              onRotate90={() =>
                onUpdateImage?.(nodeId, {
                  ...selectedNode.image!,
                  rotation: ((selectedNode.image!.rotation ?? 0) + 90) % 360,
                })
              }
              onRemoveImage={() => onUpdateImage?.(nodeId, undefined)}
              onPreviewImage={onPreviewImage ? () => onPreviewImage(nodeId) : undefined}
              onPickReplacementImage={() => imgInputRef.current?.click()}
            />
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

          {onUpdateNodeNumbering && (() => {
            const canTargetSiblings = Boolean(selectedNodeMeta?.parentId);
            const effectiveScope: NumberingTargetScope =
              canTargetSiblings && numberingScope === 'siblings' ? 'siblings' : 'children';
            const targetNodeId =
              effectiveScope === 'siblings' && selectedNodeMeta?.parentId
                ? selectedNodeMeta.parentId
                : nodeId;
            const targetCfg =
              effectiveScope === 'siblings'
                ? selectedNodeMeta?.parentNumbering
                : selectedNode.numbering;
            const activeOwnerId = selectedNodeMeta?.activeNumberingOwnerId ?? null;
            const activeOwnerCfg = selectedNodeMeta?.activeNumberingOwnerConfig;
            const inheritedFromAncestor =
              effectiveScope === 'siblings' &&
              Boolean(activeOwnerId) &&
              activeOwnerId !== selectedNodeMeta?.parentId;
            const hasLocalActive = Boolean(targetCfg && targetCfg.pattern !== 'none');
            const inheritedGapOwnerActive = Boolean(
              inheritedFromAncestor && !hasLocalActive && activeOwnerId && activeOwnerCfg
            );
            const displayGap = inheritedGapOwnerActive
              ? clampNumberingGap(activeOwnerCfg?.gap)
              : clampNumberingGap(targetCfg?.gap);
            const siblingsScopeActive = Boolean(
              (selectedNodeMeta?.parentNumbering &&
                selectedNodeMeta.parentNumbering.pattern !== 'none') ||
                activeOwnerId
            );
            const childrenScopeActive = Boolean(
              selectedNode.numbering && selectedNode.numbering.pattern !== 'none'
            );
            return (
              <TopicNumberingSection
                pattern={targetCfg?.pattern ?? 'none'}
                tiered={Boolean(targetCfg?.tiered)}
                startsHere={Boolean(targetCfg?.startsHere)}
                gap={displayGap}
                anyActive={hasLocalActive}
                showGapControl={hasLocalActive || inheritedGapOwnerActive}
                scopeMode={effectiveScope}
                canTargetSiblings={canTargetSiblings}
                siblingsScopeActive={siblingsScopeActive}
                childrenScopeActive={childrenScopeActive}
                childCount={selectedSingleChildCount}
                inheritedFromAncestor={inheritedFromAncestor}
                siblingCount={siblingCount}
                onScopeModeChange={setNumberingScope}
                onUpdateNumbering={(update, options) => {
                  const recordUndo = options?.recordUndo ?? true;
                  if (update === undefined || update.pattern === 'none') {
                    onUpdateNodeNumbering(targetNodeId, undefined, recordUndo);
                    return;
                  }
                  const isGapOnlyUpdate =
                    update.gap !== undefined &&
                    update.pattern === undefined &&
                    update.tiered === undefined &&
                    update.startsHere === undefined;
                  if (isGapOnlyUpdate && inheritedGapOwnerActive && activeOwnerId && activeOwnerCfg) {
                    onUpdateNodeNumbering(
                      activeOwnerId,
                      { ...activeOwnerCfg, gap: clampNumberingGap(update.gap) },
                      recordUndo
                    );
                    return;
                  }
                  const nextPattern = update.pattern ?? targetCfg?.pattern;
                  if (!nextPattern || nextPattern === 'none') return;
                  const defaultStartsHere =
                    inheritedGapOwnerActive && activeOwnerCfg
                      ? nextPattern !== activeOwnerCfg.pattern
                        ? true
                        : undefined
                      : targetCfg?.startsHere;
                  onUpdateNodeNumbering(
                    targetNodeId,
                    {
                      ...(targetCfg ?? {}),
                      pattern: nextPattern,
                      tiered: update.tiered ?? targetCfg?.tiered ?? true,
                      startsHere: update.startsHere ?? defaultStartsHere,
                      gap: clampNumberingGap(
                        update.gap ??
                          targetCfg?.gap ??
                          (inheritedGapOwnerActive ? activeOwnerCfg?.gap : undefined) ??
                          DEFAULT_NUMBERING_GAP
                      ),
                    },
                    recordUndo
                  );
                }}
                onApplyToSiblings={
                  effectiveScope !== 'siblings' && onApplyNumberingToSiblings
                    ? () => onApplyNumberingToSiblings(nodeId)
                    : undefined
                }
              />
            );
          })()}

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
