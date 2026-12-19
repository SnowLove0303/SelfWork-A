export type MindMapBranchStyle =
  | 'curve'
  | 'elbow'
  | 'rounded-elbow'
  | 'straight'
  | 'step-chamfer'
  | 'organic-wave'
  | 'arc';
export type MindMapCanvasBg = 'dots' | 'grid' | 'plain';

export type MindMapStructureType =
  | 'right'
  | 'left'
  | 'both'
  | 'org-down'
  | 'org-up'
  | 'tree-right'
  | 'tree-left'
  | 'brace-right'
  | 'brace-left'
  | 'timeline-h'
  | 'timeline-v'
  | 'fishbone-l'
  | 'fishbone-r'
  | 'matrix'
  | 'treetable';

export type MindMapNodeShape =
  | 'rounded'
  | 'rect'
  | 'pill'
  | 'underline'
  | 'none'
  | 'parallelogram'
  | 'diamond'
  | 'hexagon'
  | 'ellipse'
  | 'cloud'
  | 'card'
  | 'database'
  | 'bracket'
  | 'flag'
  | 'arrow-right'
  | 'trapezoid'
  | 'double-rect'
  | 'octagon'
  | 'bookmark'
  | 'speech'
  | 'folded-note'
  | 'accent-left'
  | 'top-bracket'
  | 'circle-badge'
  | 'star'
  | 'heart'
  | 'shield'
  | 'document'
  | 'multi-doc'
  | 'waterdrop'
  | 'quote'
  | 'curly-box';

export type MindMapNodeLineStyle =
  | 'solid'
  | 'dashed'
  | 'dotted'
  | 'dash-dot'
  | 'dash-dot-dot'
  | 'double';
export type MindMapArrowShape =
  | 'none'
  | 'arrow'
  | 'open-arrow'
  | 'spearhead'
  | 'dot'
  | 'open-dot'
  | 'diamond'
  | 'open-diamond'
  | 'square'
  | 'bar';
export type MindMapTextTransform = 'none' | 'uppercase' | 'lowercase' | 'capitalize';
export type MindMapSurfaceMode = 'dark' | 'light';
export type MindMapFontFamily =
  | 'system'
  | 'sans'
  | 'heiti'
  | 'serif'
  | 'kaiti'
  | 'fangsong'
  | 'rounded'
  | 'mono'
  | 'hand';
export type MindMapTextAlign = 'left' | 'center' | 'right';
export type MindMapFillPattern =
  | 'solid'
  | 'diagonal'
  | 'hand-drawn'
  | 'cross-grid'
  | 'dots'
  | 'gradient'
  | 'horizontal';
export type MindMapQuickStyleId =
  | 'focus-core'
  | 'very-important'
  | 'important'
  | 'in-progress'
  | 'done-muted'
  | 'question'
  | 'idea'
  | 'risk-alert'
  | 'quote-note'
  | 'high-contrast'
  | 'soft-note'
  | 'cross-out';
export type MindMapSummaryShape = 'brace' | 'square' | 'straight';
export type MindMapCalloutShape = 'rounded' | 'rect' | 'pill' | 'cloud' | 'chamfer' | 'flag';

export type MindMapNumberingPattern =
  | 'none'
  | 'arabic'
  | 'upper-alpha'
  | 'lower-alpha'
  | 'roman'
  | 'chinese'
  | 'paren-arabic'
  | 'circled';

export interface MindMapNumberingConfig {
  pattern: MindMapNumberingPattern;
  tiered?: boolean;
  startsHere?: boolean;
  prefix?: string;
  suffix?: string;
  gap?: number;
}

export type MindMapViewMode = 'map' | 'split' | 'doc' | 'outliner' | 'gantt' | 'pitch';

export interface MindMapFilterCriteria {
  markers?: string[];
  labels?: string[];
  taskStatus?: Array<'todo' | 'doing' | 'done' | 'overdue'>;
  priorities?: number[];
  hasNote?: boolean;
  hasLink?: boolean;
  hasTodo?: 'any' | 'checked' | 'unchecked';
  hasMedia?: boolean;
}

export interface MindMapMarkerPreset {
  id: string;
  label: string;
  color: string;
  category?: string;
  symbol?: string;
  progress?: number;
  xmindId?: string;
}

export const MINDMAP_MARKER_PRESETS: MindMapMarkerPreset[] = [
  { id: 'p0', label: 'P0', color: '#F43F5E', category: 'priority', xmindId: 'priority-1' },
  { id: 'p1', label: 'P1', color: '#F59E0B', category: 'priority', xmindId: 'priority-2' },
  { id: 'p2', label: 'P2', color: '#38BDF8', category: 'priority', xmindId: 'priority-3' },
  { id: 'doing', label: '进行', color: '#A855F7', category: 'progress', progress: 50, xmindId: 'task-half' },
  { id: 'done', label: '完成', color: '#10B981', category: 'progress', progress: 100, xmindId: 'task-done' },
  { id: 'star', label: '★', color: '#FACC15', category: 'star', symbol: '★', xmindId: 'star-yellow' },
];

export interface MindMapRoleStyleOverride {
  shape?: MindMapNodeShape;
  background?: string;
  borderColor?: string;
  lineStyle?: MindMapNodeLineStyle;
  borderWidth?: number;
  shadow?: boolean;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  color?: string;
  handDrawn?: boolean;
  fillPattern?: MindMapFillPattern;
  branchLineStyle?: MindMapBranchStyle;
  branchLineWidth?: number;
  branchLinePattern?: MindMapNodeLineStyle;
  branchArrowEnd?: MindMapArrowShape;
}

export interface MindMapBoundaryThemeOverride {
  shape?: MindMapBoundaryShape;
  lineStyle?: MindMapNodeLineStyle;
  lineWidth?: number;
  borderColor?: string;
  background?: string;
  titleColor?: string;
}

export interface MindMapRelationshipThemeOverride {
  style?: 'curve' | 'straight' | 'angled';
  lineStyle?: MindMapNodeLineStyle;
  lineWidth?: number;
  color?: string;
  arrowStart?: MindMapArrowShape;
  arrowEnd?: MindMapArrowShape;
}

export interface MindMapSummaryThemeOverride {
  bracketShape?: MindMapSummaryShape;
  lineStyle?: MindMapNodeLineStyle;
  lineWidth?: number;
  borderColor?: string;
}

export interface MindMapCalloutThemeOverride {
  shape?: MindMapCalloutShape;
  lineStyle?: MindMapNodeLineStyle;
  lineWidth?: number;
  borderColor?: string;
  background?: string;
  color?: string;
}

export interface MindMapThemeRoleOverrides {
  central?: MindMapRoleStyleOverride;
  main?: MindMapRoleStyleOverride;
  sub?: MindMapRoleStyleOverride;
  floating?: MindMapRoleStyleOverride;
  summary?: MindMapRoleStyleOverride;
  boundary?: MindMapBoundaryThemeOverride;
  relationship?: MindMapRelationshipThemeOverride;
  callout?: MindMapCalloutThemeOverride;
}

export interface MindMapSkeletonPreset {
  id: string;
  label: string;
  description: string;
  branchStyle?: MindMapBranchStyle;
  globalBranchLineWidth?: number;
  taperedBranch?: boolean;
  roles: MindMapThemeRoleOverrides;
}

export interface MindMapColorThemePreset {
  id: string;
  label: string;
  surfaceMode?: MindMapSurfaceMode;
  rainbowBranch: boolean;
  rainbowPaletteId?: string;
  branchColor: string;
  canvasBg: MindMapCanvasBg;
  canvasBgColor?: string;
  skeletonId?: string;
  branchStyle?: MindMapBranchStyle;
  globalBranchLineWidth?: number;
  taperedBranch?: boolean;
  globalFontFamily?: MindMapFontFamily;
  cjkFontFamily?: MindMapFontFamily;
  roleOverrides?: MindMapThemeRoleOverrides;
  swatches: string[];
}

export const MINDMAP_COLOR_THEMES: MindMapColorThemePreset[] = [
  {
    id: 'midnight',
    label: '极夜蓝',
    surfaceMode: 'dark',
    rainbowBranch: false,
    branchColor: '#4F87FF',
    canvasBg: 'dots',
    canvasBgColor: '#0B111E',
    swatches: ['#0B111E', '#38BDF8', '#4F87FF'],
  },
  {
    id: 'vivid',
    label: '活力彩',
    surfaceMode: 'dark',
    rainbowBranch: true,
    rainbowPaletteId: 'vivid',
    branchColor: '#4F87FF',
    canvasBg: 'dots',
    canvasBgColor: '#111622',
    swatches: ['#FF6B6B', '#FFD93D', '#6BCB77', '#4F87FF'],
  },
  {
    id: 'cyber',
    label: '网格紫',
    surfaceMode: 'dark',
    rainbowBranch: true,
    rainbowPaletteId: 'neon',
    branchColor: '#C77DFF',
    canvasBg: 'grid',
    canvasBgColor: '#121024',
    swatches: ['#0F172A', '#C77DFF', '#38BDF8'],
  },
  {
    id: 'emerald',
    label: '翡翠净',
    surfaceMode: 'dark',
    rainbowBranch: false,
    branchColor: '#10B981',
    canvasBg: 'plain',
    canvasBgColor: '#071E18',
    swatches: ['#064E3B', '#10B981', '#34D399'],
  },
  {
    id: 'amber',
    label: '琥珀暖',
    surfaceMode: 'dark',
    rainbowBranch: false,
    branchColor: '#F59E0B',
    canvasBg: 'dots',
    canvasBgColor: '#1C1712',
    swatches: ['#1E1B18', '#F59E0B', '#FBBF24'],
  },
  {
    id: 'obsidian-gold',
    label: '黑金商务',
    surfaceMode: 'dark',
    rainbowBranch: false,
    branchColor: '#D4A853',
    canvasBg: 'grid',
    canvasBgColor: '#101014',
    roleOverrides: {
      central: {
        background: 'rgba(212,168,83,0.18)',
        borderColor: '#D4A853',
        color: '#FEF3C7',
      },
      main: {
        background: 'rgba(255,255,255,0.06)',
        borderColor: 'rgba(212,168,83,0.45)',
        color: '#F8FAFC',
      },
    },
    swatches: ['#101014', '#D4A853', '#F5D08A', '#F8FAFC'],
  },
  {
    id: 'deep-ocean',
    label: '深海青蓝',
    surfaceMode: 'dark',
    rainbowBranch: true,
    rainbowPaletteId: 'ocean',
    branchColor: '#0EA5E9',
    canvasBg: 'dots',
    canvasBgColor: '#071521',
    roleOverrides: {
      central: {
        background: '#0C4A6E',
        borderColor: '#38BDF8',
        color: '#F0F9FF',
      },
      main: {
        background: 'rgba(14,165,233,0.14)',
        borderColor: 'rgba(56,189,248,0.45)',
        color: '#E0F2FE',
      },
    },
    swatches: ['#071521', '#0EA5E9', '#14B8A6', '#38BDF8'],
  },
  {
    id: 'crimson-lava',
    label: '绯红熔岩',
    surfaceMode: 'dark',
    rainbowBranch: true,
    rainbowPaletteId: 'sunset',
    branchColor: '#F43F5E',
    canvasBg: 'plain',
    canvasBgColor: '#190C11',
    roleOverrides: {
      central: {
        background: '#881337',
        borderColor: '#FB7185',
        color: '#FFF1F2',
      },
      main: {
        background: 'rgba(244,63,94,0.15)',
        borderColor: 'rgba(251,113,133,0.45)',
        color: '#FFE4E6',
      },
    },
    swatches: ['#190C11', '#F43F5E', '#F97316', '#FBBF24'],
  },
  {
    id: 'cyber-teal',
    label: '极光青霓',
    surfaceMode: 'dark',
    rainbowBranch: true,
    rainbowPaletteId: 'cyberpunk',
    branchColor: '#22D3EE',
    canvasBg: 'grid',
    canvasBgColor: '#09121B',
    roleOverrides: {
      central: {
        background: 'rgba(34,211,238,0.18)',
        borderColor: '#22D3EE',
        color: '#ECFEFF',
      },
      main: {
        background: 'rgba(15,23,42,0.75)',
        borderColor: 'rgba(34,211,238,0.45)',
        color: '#CFFAFE',
      },
    },
    swatches: ['#09121B', '#22D3EE', '#A855F7', '#F472B6'],
  },
  {
    id: 'midnight-rose',
    label: '午夜玫瑰',
    surfaceMode: 'dark',
    rainbowBranch: false,
    branchColor: '#EC4899',
    canvasBg: 'dots',
    canvasBgColor: '#170E1A',
    roleOverrides: {
      central: {
        background: '#500724',
        borderColor: '#F472B6',
        color: '#FCE7F3',
      },
      main: {
        background: 'rgba(236,72,153,0.14)',
        borderColor: 'rgba(244,114,182,0.45)',
        color: '#FDF2F8',
      },
    },
    swatches: ['#170E1A', '#EC4899', '#F472B6', '#C084FC'],
  },
  {
    id: 'paper-ivory',
    label: '象牙纸感',
    surfaceMode: 'light',
    rainbowBranch: true,
    rainbowPaletteId: 'morandi',
    branchColor: '#3B6E8C',
    canvasBg: 'dots',
    canvasBgColor: '#F8F5EE',
    roleOverrides: {
      central: {
        background: '#1E3A5F',
        borderColor: '#1E3A5F',
        color: '#FFFFFF',
      },
      main: {
        background: '#FFFFFF',
        borderColor: '#CBD5E1',
        color: '#1E293B',
      },
      sub: {
        background: 'rgba(255,255,255,0.82)',
        borderColor: '#D6D3CD',
        color: '#334155',
      },
      floating: {
        background: '#F3EEFF',
        borderColor: '#8B5CF6',
        color: '#4C1D95',
      },
      summary: {
        background: '#ECFEFF',
        borderColor: '#0891B2',
        color: '#164E63',
      },
    },
    swatches: ['#F8F5EE', '#1E3A5F', '#6B9080', '#C97B63'],
  },
  {
    id: 'snow-minimal',
    label: '极简雪白',
    surfaceMode: 'light',
    rainbowBranch: false,
    branchColor: '#2563EB',
    canvasBg: 'plain',
    canvasBgColor: '#F8FAFC',
    roleOverrides: {
      central: {
        background: '#0F172A',
        borderColor: '#0F172A',
        color: '#F8FAFC',
      },
      main: {
        background: '#EFF6FF',
        borderColor: '#93C5FD',
        color: '#1E3A8A',
      },
      sub: {
        background: '#FFFFFF',
        borderColor: '#CBD5E1',
        color: '#1E293B',
      },
    },
    swatches: ['#F8FAFC', '#0F172A', '#2563EB', '#93C5FD'],
  },
  {
    id: 'sage-paper',
    label: '雾绿纸笺',
    surfaceMode: 'light',
    rainbowBranch: false,
    branchColor: '#2F6F5E',
    canvasBg: 'grid',
    canvasBgColor: '#F1F6F3',
    roleOverrides: {
      central: {
        background: '#1F4E43',
        borderColor: '#1F4E43',
        color: '#F0FDF4',
      },
      main: {
        background: '#FFFFFF',
        borderColor: '#86B8A8',
        color: '#14382F',
      },
      sub: {
        background: 'rgba(255,255,255,0.86)',
        borderColor: '#C5DCD4',
        color: '#1E3A34',
      },
    },
    swatches: ['#F1F6F3', '#1F4E43', '#2F6F5E', '#86B8A8'],
  },
  {
    id: 'morandi-sand',
    label: '莫兰迪暖砂',
    surfaceMode: 'light',
    rainbowBranch: true,
    rainbowPaletteId: 'morandi',
    branchColor: '#B08968',
    canvasBg: 'dots',
    canvasBgColor: '#F6F1E9',
    roleOverrides: {
      central: {
        background: '#5E4B3C',
        borderColor: '#5E4B3C',
        color: '#FDF8F2',
      },
      main: {
        background: '#FFFDF9',
        borderColor: '#D5C3B0',
        color: '#3F3127',
      },
      sub: {
        background: 'rgba(255,253,249,0.85)',
        borderColor: '#E2D4C5',
        color: '#5C4B3E',
      },
    },
    swatches: ['#F6F1E9', '#5E4B3C', '#C97B63', '#6B9080'],
  },
  {
    id: 'morning-sky',
    label: '晨曦蓝纸',
    surfaceMode: 'light',
    rainbowBranch: true,
    rainbowPaletteId: 'ocean',
    branchColor: '#0284C7',
    canvasBg: 'dots',
    canvasBgColor: '#F0F6FC',
    roleOverrides: {
      central: {
        background: '#0369A1',
        borderColor: '#0369A1',
        color: '#FFFFFF',
      },
      main: {
        background: '#FFFFFF',
        borderColor: '#BAE6FD',
        color: '#0C4A6E',
      },
      sub: {
        background: 'rgba(255,255,255,0.88)',
        borderColor: '#CBD5E1',
        color: '#334155',
      },
    },
    swatches: ['#F0F6FC', '#0369A1', '#0EA5E9', '#14B8A6'],
  },
  {
    id: 'sakura-journal',
    label: '樱粉手账',
    surfaceMode: 'light',
    rainbowBranch: true,
    rainbowPaletteId: 'pastel',
    branchColor: '#DB2777',
    canvasBg: 'dots',
    canvasBgColor: '#FDF4F7',
    roleOverrides: {
      central: {
        background: '#BE185D',
        borderColor: '#BE185D',
        color: '#FFFFFF',
      },
      main: {
        background: '#FFFFFF',
        borderColor: '#FBCFE8',
        color: '#831843',
      },
      sub: {
        background: 'rgba(255,255,255,0.88)',
        borderColor: '#F5D0FE',
        color: '#4A1D36',
      },
    },
    swatches: ['#FDF4F7', '#BE185D', '#F472B6', '#C084FC'],
  },
  {
    id: 'kraft-vintage',
    label: '牛皮复古',
    surfaceMode: 'light',
    rainbowBranch: true,
    rainbowPaletteId: 'terracotta',
    branchColor: '#9A3412',
    canvasBg: 'grid',
    canvasBgColor: '#EFE6D5',
    roleOverrides: {
      central: {
        background: '#7C2D12',
        borderColor: '#7C2D12',
        color: '#FFF7ED',
      },
      main: {
        background: '#FBF7EE',
        borderColor: '#D6B892',
        color: '#431407',
      },
      sub: {
        background: 'rgba(251,247,238,0.85)',
        borderColor: '#DFC7A7',
        color: '#5C3A21',
      },
    },
    swatches: ['#EFE6D5', '#7C2D12', '#C2410C', '#B45309'],
  },
  {
    id: 'lavender-mist',
    label: '薰衣草雾',
    surfaceMode: 'light',
    rainbowBranch: false,
    branchColor: '#7C3AED',
    canvasBg: 'dots',
    canvasBgColor: '#F5F3FF',
    roleOverrides: {
      central: {
        background: '#5B21B6',
        borderColor: '#5B21B6',
        color: '#FFFFFF',
      },
      main: {
        background: '#FFFFFF',
        borderColor: '#DDD6FE',
        color: '#4C1D95',
      },
      sub: {
        background: 'rgba(255,255,255,0.88)',
        borderColor: '#E9D5FF',
        color: '#3B0764',
      },
    },
    swatches: ['#F5F3FF', '#5B21B6', '#8B5CF6', '#C4B5FD'],
  },
  {
    id: 'mint-tea',
    label: '薄荷清茶',
    surfaceMode: 'light',
    rainbowBranch: true,
    rainbowPaletteId: 'botanical',
    branchColor: '#0D9488',
    canvasBg: 'plain',
    canvasBgColor: '#EFFAF7',
    roleOverrides: {
      central: {
        background: '#115E59',
        borderColor: '#115E59',
        color: '#F0FDFA',
      },
      main: {
        background: '#FFFFFF',
        borderColor: '#99F6E4',
        color: '#134E4A',
      },
      sub: {
        background: 'rgba(255,255,255,0.9)',
        borderColor: '#CCFBF1',
        color: '#1E3A3A',
      },
    },
    swatches: ['#EFFAF7', '#115E59', '#14B8A6', '#10B981'],
  },
  {
    id: 'classic-ink',
    label: '经典墨白',
    surfaceMode: 'light',
    rainbowBranch: false,
    branchColor: '#334155',
    canvasBg: 'grid',
    canvasBgColor: '#FFFFFF',
    roleOverrides: {
      central: {
        background: '#111827',
        borderColor: '#111827',
        color: '#FFFFFF',
      },
      main: {
        background: '#F8FAFC',
        borderColor: '#475569',
        color: '#0F172A',
      },
      sub: {
        background: '#FFFFFF',
        borderColor: '#94A3B8',
        color: '#1E293B',
      },
    },
    swatches: ['#FFFFFF', '#111827', '#475569', '#94A3B8'],
  },
];

export interface MindMapNodeStyle {
  color?: string;
  background?: string;
  borderColor?: string;
  lineStyle?: MindMapNodeLineStyle;
  borderWidth?: number;
  shadow?: boolean;
  fontFamily?: MindMapFontFamily;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  strikethrough?: boolean;
  underline?: boolean;
  textAlign?: MindMapTextAlign;
  textTransform?: MindMapTextTransform;
  shape?: MindMapNodeShape;
  fixedWidth?: number;
  branchColor?: string;
  branchLineStyle?: MindMapBranchStyle;
  branchLineWidth?: number;
  branchLinePattern?: MindMapNodeLineStyle;
  branchArrowEnd?: MindMapArrowShape;
  multiBranchColors?: boolean;
  quickStyleId?: MindMapQuickStyleId;
  handDrawn?: boolean;
  fillPattern?: MindMapFillPattern;
}

export interface MindMapTodo {
  checked: boolean;
}

export interface MindMapTask {
  status: 'todo' | 'doing' | 'done';
  priority?: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  progress?: number;
  startDate?: string;
  endDate?: string;
  assignee?: string;
  syncedTaskId?: string;
}

export interface MindMapNodeImage {
  dataUrl: string;
  width: number;
  height: number;
  name?: string;
  rotation?: number;
  borderStyle?: MindMapNodeLineStyle;
  borderWidth?: number;
  borderColor?: string;
  shadow?: boolean;
  opacity?: number;
}

export interface MindMapAttachment {
  id: string;
  name: string;
  pathOrUrl: string;
  size?: number;
}

export interface MindMapCallout {
  id: string;
  title: string;
  shape?: MindMapCalloutShape;
  background?: string;
  borderColor?: string;
  color?: string;
  dashed?: boolean;
  lineStyle?: MindMapNodeLineStyle;
  lineWidth?: number;
  fontSize?: number;
  bold?: boolean;
  offsetX?: number;
  offsetY?: number;
}

export interface MindMapSummary {
  id: string;
  rangeStart: number;
  rangeEnd: number;
  topic: MindMapNode;
  borderColor?: string;
  bracketShape?: MindMapSummaryShape;
  lineStyle?: MindMapNodeLineStyle;
  lineWidth?: number;
}

export type MindMapBoundaryShape =
  | 'rounded'
  | 'rect'
  | 'pill'
  | 'cloud'
  | 'chamfer'
  | 'double'
  | 'bracket'
  | 'wave';
export type MindMapBoundaryLineStyle = MindMapNodeLineStyle;

export interface MindMapBoundary {
  id: string;
  rangeStart: number;
  rangeEnd: number;
  rangeType: 'children' | 'parent';
  title?: string;
  titleColor?: string;
  titleFontSize?: number;
  shape?: MindMapBoundaryShape;
  lineStyle?: MindMapBoundaryLineStyle;
  lineWidth?: number;
  background?: string;
  borderColor?: string;
  dashed?: boolean;
}

export type MindMapRelAnchorSide = 'auto' | 'top' | 'right' | 'bottom' | 'left';

export interface MindMapRelationship {
  id: string;
  sourceId: string;
  targetId: string;
  label?: string;
  style?: 'curve' | 'straight' | 'angled';
  dashed?: boolean;
  lineStyle?: MindMapNodeLineStyle;
  lineWidth?: number;
  fontSize?: number;
  arrowStart?: MindMapArrowShape;
  arrowEnd?: MindMapArrowShape;
  color?: string;
  controlOffset?: { dx: number; dy: number };
  control2Offset?: { dx: number; dy: number };
  sourceAnchor?: MindMapRelAnchorSide;
  targetAnchor?: MindMapRelAnchorSide;
}

export interface MindMapFloatingNode {
  id: string;
  x: number;
  y: number;
  node: MindMapNode;
}

export interface MindMapZone {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  title?: string;
  color?: string;
  dashed?: boolean;
  lineStyle?: MindMapNodeLineStyle;
  lineWidth?: number;
  fillOpacity?: number;
  folded?: boolean;
  zIndex?: number;
}

export interface MindMapHistorySnapshot {
  root: MindMapNode;
  relationships: MindMapRelationship[];
  floatingTopics: MindMapFloatingNode[];
  zones: MindMapZone[];
  rootOffset?: { x: number; y: number };
}

export interface MindMapNode {
  id: string;
  title: string;
  children?: MindMapNode[];
  isRoot?: boolean;
  collapsed?: boolean;
  structure?: MindMapStructureType;
  numbering?: MindMapNumberingConfig;
  masked?: boolean;
  style?: MindMapNodeStyle;
  markers?: string[];
  link?: string;
  localPath?: string;
  topicLinkId?: string;
  crossSheetLink?: { docId?: string; sheetId: string; nodeId: string };
  note?: string;
  sticker?: string;
  labels?: string[];
  todo?: MindMapTodo;
  task?: MindMapTask;
  image?: MindMapNodeImage;
  equation?: string;
  attachments?: MindMapAttachment[];
  callouts?: MindMapCallout[];
  summaries?: MindMapSummary[];
  boundaries?: MindMapBoundary[];
}

export interface NodeLayout {
  node: MindMapNode;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  parentId?: string;
  isCollapsed?: boolean;
  isSummaryTopic?: boolean;
  isFloatingRoot?: boolean;
  floatingId?: string;
  side?: 'left' | 'right' | 'top' | 'bottom';
  effectiveStructure?: MindMapStructureType;
  cellBorder?: boolean;
}

export interface MindMapSheet {
  id: string;
  title: string;
  root: MindMapNode;
  relationships?: MindMapRelationship[];
  floatingTopics?: MindMapFloatingNode[];
  zones?: MindMapZone[];
  layout?: MindMapStructureType;
  branchStyle?: MindMapBranchStyle;
  globalBranchLineWidth?: number;
  rainbowBranch?: boolean;
  rainbowPaletteId?: string;
  branchColor?: string;
  canvasBg?: MindMapCanvasBg;
  canvasBgColor?: string;
  compactLayout?: boolean;
  taperedBranch?: boolean;
  justifyAlignment?: boolean;
  autoColorFloating?: boolean;
  autoColorRelationships?: boolean;
  globalFontFamily?: MindMapFontFamily;
  cjkFontFamily?: MindMapFontFamily;
  /** Canvas-only display scale for node title font size (absent = 1). Stored per sheet; never rewrites node styles. */
  globalFontScale?: number;
  skeletonId?: string;
  themeId?: string;
  rootOffset?: { x: number; y: number };
  showTopicCount?: boolean;
  showMarkerLegend?: boolean;
  expandAllNotes?: boolean;
  dataMasking?: boolean;
}

export interface MindMapPartition {
  id: string;
  name: string;
  createdAt: number;
  isDefault?: boolean;
}

export interface MindMapDocument {
  id: string;
  partitionId: string;
  title: string;
  root: MindMapNode;
  relationships?: MindMapRelationship[];
  floatingTopics?: MindMapFloatingNode[];
  zones?: MindMapZone[];
  sheets?: MindMapSheet[];
  activeSheetId?: string;
  createdAt: number;
  updatedAt: number;
  revision?: number;
  isDeleted?: boolean;
  deletedAt?: number;
  layout?: MindMapStructureType;
  branchStyle?: MindMapBranchStyle;
  globalBranchLineWidth?: number;
  rainbowBranch?: boolean;
  rainbowPaletteId?: string;
  branchColor?: string;
  canvasBg?: MindMapCanvasBg;
  canvasBgColor?: string;
  compactLayout?: boolean;
  taperedBranch?: boolean;
  justifyAlignment?: boolean;
  autoColorFloating?: boolean;
  autoColorRelationships?: boolean;
  globalFontFamily?: MindMapFontFamily;
  cjkFontFamily?: MindMapFontFamily;
  /** Canvas-only display scale for node title font size (absent = 1). Stored per document; never rewrites node styles. */
  globalFontScale?: number;
  skeletonId?: string;
  themeId?: string;
  rootOffset?: { x: number; y: number };
  showTopicCount?: boolean;
  showMarkerLegend?: boolean;
  expandAllNotes?: boolean;
  dataMasking?: boolean;
}

export interface MindMapStorageData {
  partitions: MindMapPartition[];
  documents: MindMapDocument[];
  customThemes?: MindMapColorThemePreset[];
  activePartitionId: string;
  activeDocumentId: string | null;
}

export const DEFAULT_PARTITION_ID = 'default-partition-all';
export const RECYCLE_BIN_PARTITION_ID = '__recycle_bin__';

export const INITIAL_MINDMAP: MindMapNode = {
  id: 'root-mindmap-topic',
  title: '中心主题',
  isRoot: true,
  children: [
    {
      id: 'branch-topic-1',
      title: '分支主题 1',
      children: [
        { id: 'sub-topic-1-1', title: '子分支 1.1' },
        { id: 'sub-topic-1-2', title: '子分支 1.2' },
      ],
    },
    {
      id: 'branch-topic-2',
      title: '分支主题 2',
      children: [
        { id: 'sub-topic-2-1', title: '子分支 2.1' },
      ],
    },
    {
      id: 'branch-topic-3',
      title: '分支主题 3',
    },
  ],
};
