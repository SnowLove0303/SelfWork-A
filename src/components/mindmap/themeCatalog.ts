/**
 * L1 Pluggable Style, Line/Arrow, Rainbow Palette, Skeleton & Surface Polarity Catalog.
 * Pure declarative data tables — zero runtime side effects or business-instance hardcoding.
 */

import type {
  MindMapArrowShape,
  MindMapBoundaryShape,
  MindMapBranchStyle,
  MindMapCalloutShape,
  MindMapFillPattern,
  MindMapNodeLineStyle,
  MindMapNodeShape,
  MindMapNumberingPattern,
  MindMapSkeletonPreset,
  MindMapSurfaceMode,
} from '../../types/mindmap.ts';

export interface LinePatternSpec {
  readonly id: MindMapNodeLineStyle;
  readonly label: string;
  readonly xmindName: string;
  /** Preview dash string rendered in 24px dropdown icons */
  readonly previewDash?: string;
  readonly isDouble?: boolean;
}

export const LINE_PATTERN_SPECS: readonly LinePatternSpec[] = [
  { id: 'solid', label: '实线', xmindName: 'solid' },
  { id: 'dashed', label: '虚线', xmindName: 'dash', previewDash: '4 3' },
  { id: 'dotted', label: '点线', xmindName: 'dot', previewDash: '1.5 3' },
  { id: 'dash-dot', label: '点划线', xmindName: 'dash-dot', previewDash: '5 2.5 1.5 2.5' },
  {
    id: 'dash-dot-dot',
    label: '双点划线',
    xmindName: 'dash-dot-dot',
    previewDash: '5 2 1.4 2 1.4 2',
  },
  { id: 'double', label: '双线', xmindName: 'double', isDouble: true },
];

export interface ArrowShapeSpec {
  readonly id: MindMapArrowShape;
  readonly label: string;
  readonly symbol: string;
  readonly xmindClass: string;
}

export const ARROW_SHAPE_SPECS: readonly ArrowShapeSpec[] = [
  { id: 'none', label: '无箭头', symbol: '—', xmindClass: 'org.xmind.arrowShape.none' },
  { id: 'arrow', label: '实心三角', symbol: '▸', xmindClass: 'org.xmind.arrowShape.triangle' },
  { id: 'open-arrow', label: '空心三角', symbol: '▹', xmindClass: 'org.xmind.arrowShape.openTriangle' },
  { id: 'spearhead', label: '锐角矛头', symbol: '➤', xmindClass: 'org.xmind.arrowShape.spearhead' },
  { id: 'dot', label: '实心圆点', symbol: '●', xmindClass: 'org.xmind.arrowShape.dot' },
  { id: 'open-dot', label: '空心圆点', symbol: '○', xmindClass: 'org.xmind.arrowShape.openDot' },
  { id: 'diamond', label: '实心菱形', symbol: '◆', xmindClass: 'org.xmind.arrowShape.diamond' },
  { id: 'open-diamond', label: '空心菱形', symbol: '◇', xmindClass: 'org.xmind.arrowShape.openDiamond' },
  { id: 'square', label: '方形端帽', symbol: '■', xmindClass: 'org.xmind.arrowShape.square' },
  { id: 'bar', label: '竖线端帽', symbol: '┫', xmindClass: 'org.xmind.arrowShape.bar' },
];

export interface BranchStyleSpec {
  readonly id: MindMapBranchStyle;
  readonly label: string;
}

export const BRANCH_STYLE_SPECS: readonly BranchStyleSpec[] = [
  { id: 'curve', label: '柔和曲线' },
  { id: 'rounded-elbow', label: '圆角折线' },
  { id: 'elbow', label: '直角折线' },
  { id: 'straight', label: '简洁直线' },
  { id: 'step-chamfer', label: '阶梯斜角' },
  { id: 'organic-wave', label: '有机波浪' },
  { id: 'arc', label: '舒展弧线' },
];

export interface FillPatternSpec {
  readonly id: MindMapFillPattern;
  readonly label: string;
}

export const FILL_PATTERN_SPECS: readonly FillPatternSpec[] = [
  { id: 'solid', label: '纯色填充' },
  { id: 'gradient', label: '柔光渐变' },
  { id: 'diagonal', label: '斜线纹理' },
  { id: 'hand-drawn', label: '手绘排线' },
  { id: 'cross-grid', label: '交叉网格' },
  { id: 'dots', label: '细腻波点' },
  { id: 'horizontal', label: '水平条纹' },
];

export const BOUNDARY_SHAPE_IDS = [
  'rounded',
  'rect',
  'pill',
  'cloud',
  'chamfer',
  'double',
  'bracket',
  'wave',
] as const;

export const CALLOUT_SHAPE_IDS = [
  'rounded',
  'rect',
  'pill',
  'cloud',
  'chamfer',
  'flag',
] as const;

export const SUMMARY_SHAPE_IDS = ['brace', 'square', 'straight'] as const;

export const MAX_STROKE_WIDTH = 8;
export const BORDER_WIDTH_VALUES: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 7, 8];
export const LINE_WIDTH_VALUES: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8];

export const XMIND_FONT_SIZE_PRESETS: readonly number[] = [
  9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32, 36, 42, 48, 56,
];

/**
 * Curated 63-color (7x9) structured luminance & hue matrix:
 * Row 1: Neutral grayscale | Row 2: Soft paper/pastels | Row 3: Morandi muted tones
 * Row 4: Crisp light accents | Row 5: Vivid primaries | Row 6: Deep accents | Row 7: Warm earth & darks
 */
export const XMIND_COLOR_WALL_SWATCHES: readonly string[] = [
  '#FFFFFF', '#F8FAFC', '#E2E8F0', '#CBD5E1', '#94A3B8', '#64748B', '#475569', '#1E293B', '#0F172A',
  '#FFF1F2', '#FEF3C7', '#ECFDF5', '#ECFEFF', '#EFF6FF', '#EEF2FF', '#F5F3FF', '#FDF2F8', '#FAF7F0',
  '#E29578', '#D4A373', '#A3B18A', '#6B9080', '#5B7C99', '#7A82AB', '#9D8189', '#B5838D', '#8D7B68',
  '#FDA4AF', '#FDBA74', '#FDE047', '#6EE7B7', '#67E8F9', '#7DD3FC', '#93C5FD', '#C4B5FD', '#F9A8D4',
  '#F43F5E', '#F97316', '#F59E0B', '#10B981', '#14B8A6', '#0EA5E9', '#3B82F6', '#8B5CF6', '#EC4899',
  '#BE123C', '#C2410C', '#B45309', '#047857', '#0F766E', '#0369A1', '#1D4ED8', '#6D28D9', '#BE185D',
  '#4C0519', '#431407', '#451A03', '#064E3B', '#115E59', '#0C4A6E', '#1E3A8A', '#3B0764', '#500724',
];

export const NODE_ELEVATION_SHADOW_TOKENS: Record<
  MindMapSurfaceMode,
  { readonly central: string; readonly elevated: string }
> = {
  dark: {
    central:
      'inset 0 1px 0 rgba(255,255,255,0.22), 0 12px 28px -6px rgba(2,6,23,0.68), 0 4px 10px -2px rgba(2,6,23,0.45)',
    elevated:
      'inset 0 1px 0 rgba(255,255,255,0.10), 0 4px 14px -3px rgba(2,6,23,0.46), 0 1px 3px rgba(2,6,23,0.30)',
  },
  light: {
    central:
      'inset 0 1px 0 rgba(255,255,255,0.18), 0 10px 24px -4px rgba(15,23,42,0.22), 0 2px 6px rgba(15,23,42,0.12)',
    elevated:
      'inset 0 1px 0 rgba(255,255,255,0.92), 0 4px 12px -2px rgba(15,23,42,0.08), 0 1px 3px rgba(15,23,42,0.06)',
  },
};

export const NODE_SELECTION_HALO_TOKENS: Record<
  MindMapSurfaceMode,
  {
    readonly selectedShadow: string;
    readonly editingShadow: string;
    readonly dropInsideShadow: string;
  }
> = {
  dark: {
    selectedShadow:
      '0 0 0 2px #38BDF8, 0 0 0 5px rgba(56,189,248,0.28), 0 10px 24px -4px rgba(56,189,248,0.32)',
    editingShadow:
      '0 0 0 2px #60A5FA, 0 0 0 6px rgba(59,130,246,0.32), 0 12px 28px -4px rgba(59,130,246,0.36)',
    dropInsideShadow:
      '0 0 0 2px #34D399, 0 0 0 6px rgba(52,211,153,0.28), 0 10px 24px -4px rgba(16,185,129,0.32)',
  },
  light: {
    selectedShadow:
      '0 0 0 2px #0284C7, 0 0 0 5px rgba(2,132,199,0.22), 0 8px 20px -4px rgba(2,132,199,0.24)',
    editingShadow:
      '0 0 0 2px #2563EB, 0 0 0 6px rgba(37,99,235,0.24), 0 10px 22px -4px rgba(37,99,235,0.28)',
    dropInsideShadow:
      '0 0 0 2px #059669, 0 0 0 6px rgba(5,150,105,0.22), 0 8px 20px -4px rgba(5,150,105,0.24)',
  },
};

export const SURFACE_DEFAULT_CANVAS_BG: Record<MindMapSurfaceMode, string> = {
  dark: '#0B111E',
  light: '#F8F5EE',
};

export interface RainbowPalettePreset {
  readonly id: string;
  readonly label: string;
  readonly colors: readonly string[];
}

export const RAINBOW_PALETTE_PRESETS: readonly RainbowPalettePreset[] = [
  {
    id: 'vivid',
    label: '活力彩',
    colors: ['#4F87FF', '#FF6B6B', '#FFD93D', '#6BCB77', '#C77DFF', '#FF9A3C'],
  },
  {
    id: 'morandi',
    label: '莫兰迪',
    colors: ['#5B7C99', '#C97B63', '#6B9080', '#B08968', '#8E7DBE', '#D4A373'],
  },
  {
    id: 'ocean',
    label: '海洋青',
    colors: ['#0EA5E9', '#14B8A6', '#6366F1', '#06B6D4', '#3B82F6', '#22C55E'],
  },
  {
    id: 'sunset',
    label: '暖阳金',
    colors: ['#F97316', '#F43F5E', '#EAB308', '#EC4899', '#FB7185', '#D97706'],
  },
  {
    id: 'neon',
    label: '赛博霓虹',
    colors: ['#38BDF8', '#C084FC', '#F472B6', '#34D399', '#FACC15', '#818CF8'],
  },
  {
    id: 'forest',
    label: '森系翠',
    colors: ['#10B981', '#0D9488', '#84CC16', '#059669', '#0284C7', '#65A30D'],
  },
  {
    id: 'pastel',
    label: '粉彩马卡龙',
    colors: ['#F472B6', '#A78BFA', '#60A5FA', '#34D399', '#FBBF24', '#FB7185'],
  },
  {
    id: 'nordic',
    label: '北欧冷灰',
    colors: ['#475569', '#0284C7', '#0F766E', '#6366F1', '#64748B', '#334155'],
  },
  {
    id: 'botanical',
    label: '植物园',
    colors: ['#15803D', '#0D9488', '#65A30D', '#CA8A04', '#0F766E', '#047857'],
  },
  {
    id: 'terracotta',
    label: '陶土暖棕',
    colors: ['#C2410C', '#B45309', '#9A3412', '#D97706', '#A16207', '#7C2D12'],
  },
  {
    id: 'cyberpunk',
    label: '极光赛博',
    colors: ['#22D3EE', '#A855F7', '#F472B6', '#4ADE80', '#FACC15', '#38BDF8'],
  },
  {
    id: 'monochrome',
    label: '墨韵灰阶',
    colors: ['#334155', '#475569', '#64748B', '#1E293B', '#94A3B8', '#0F172A'],
  },
];

export function resolveRainbowPalette(paletteId?: string): string[] {
  const hit = RAINBOW_PALETTE_PRESETS.find((p) => p.id === paletteId);
  return [...(hit ?? RAINBOW_PALETTE_PRESETS[0]).colors];
}

/**
 * L1 Orthogonal Skeleton Presets (Xmind Skeleton parity):
 * Controls role shapes, border widths, line patterns, branch geometry, and typographic emphasis
 * independently from Color Theme palettes.
 */
export const MINDMAP_SKELETON_PRESETS: readonly MindMapSkeletonPreset[] = [
  {
    id: 'classic',
    label: '经典圆角',
    description: '均衡圆角卡片 + 渐细有机曲线 + 立体层次',
    branchStyle: 'curve',
    globalBranchLineWidth: 3,
    taperedBranch: true,
    roles: {
      central: { shape: 'rounded', borderWidth: 2, shadow: true, fontSize: 16, bold: true },
      main: { shape: 'rounded', borderWidth: 1, shadow: true, fontSize: 14, bold: true },
      sub: { shape: 'rounded', borderWidth: 1, shadow: false, fontSize: 12, bold: false },
      floating: { shape: 'rounded', borderWidth: 1, shadow: true, fontSize: 12, bold: true },
      summary: { shape: 'rounded', borderWidth: 1, fontSize: 12, bold: true },
      boundary: { shape: 'rounded', lineStyle: 'dashed', lineWidth: 2 },
      relationship: { style: 'curve', lineStyle: 'dashed', lineWidth: 2, arrowEnd: 'arrow' },
    },
  },
  {
    id: 'logic-underline',
    label: '极简下划线',
    description: '中心圆角 + 主/子主题轻下划线 + 圆角折线',
    branchStyle: 'rounded-elbow',
    globalBranchLineWidth: 2,
    taperedBranch: false,
    roles: {
      central: { shape: 'rounded', borderWidth: 2, shadow: true, fontSize: 16, bold: true },
      main: { shape: 'underline', borderWidth: 2, shadow: false, fontSize: 13, bold: true },
      sub: { shape: 'underline', borderWidth: 1, shadow: false, fontSize: 12, bold: false },
      floating: { shape: 'rounded', borderWidth: 1, shadow: false, fontSize: 12, bold: true },
      summary: { shape: 'underline', borderWidth: 2, fontSize: 12, bold: true },
      boundary: { shape: 'rounded', lineStyle: 'dotted', lineWidth: 2 },
      relationship: { style: 'curve', lineStyle: 'dash-dot', lineWidth: 2, arrowEnd: 'spearhead' },
    },
  },
  {
    id: 'hand-drawn',
    label: '手绘草图',
    description: '手绘描边 + 排线质感 + 渐细有机曲线',
    branchStyle: 'curve',
    globalBranchLineWidth: 3,
    taperedBranch: true,
    roles: {
      central: {
        shape: 'rounded',
        borderWidth: 2,
        handDrawn: true,
        fillPattern: 'hand-drawn',
        shadow: true,
        fontSize: 16,
        bold: true,
      },
      main: {
        shape: 'rounded',
        borderWidth: 2,
        handDrawn: true,
        fillPattern: 'solid',
        fontSize: 13,
        bold: true,
      },
      sub: {
        shape: 'underline',
        borderWidth: 2,
        handDrawn: true,
        fontSize: 12,
        bold: false,
      },
      floating: {
        shape: 'cloud',
        borderWidth: 2,
        handDrawn: true,
        fontSize: 12,
        bold: true,
      },
      boundary: { shape: 'cloud', lineStyle: 'solid', lineWidth: 2 },
      relationship: { style: 'curve', lineStyle: 'dashed', lineWidth: 2, arrowStart: 'dot', arrowEnd: 'arrow' },
    },
  },
  {
    id: 'bold-outline',
    label: '粗干商务',
    description: '直角粗框 + 直角折线 + 4px 强视觉主干',
    branchStyle: 'elbow',
    globalBranchLineWidth: 4,
    taperedBranch: false,
    roles: {
      central: { shape: 'rect', borderWidth: 3, shadow: true, fontSize: 16, bold: true },
      main: { shape: 'rect', borderWidth: 2, shadow: false, fontSize: 13, bold: true },
      sub: { shape: 'rect', borderWidth: 1, shadow: false, fontSize: 12, bold: false },
      floating: { shape: 'card', borderWidth: 2, shadow: true, fontSize: 12, bold: true },
      boundary: { shape: 'rect', lineStyle: 'solid', lineWidth: 2 },
      relationship: { style: 'angled', lineStyle: 'solid', lineWidth: 2, arrowEnd: 'spearhead' },
    },
  },
  {
    id: 'editorial-pill',
    label: '胶囊轻刊',
    description: '胶囊主干 + 无框子项 + 流畅渐细分支',
    branchStyle: 'curve',
    globalBranchLineWidth: 3,
    taperedBranch: true,
    roles: {
      central: { shape: 'pill', borderWidth: 2, shadow: true, fontSize: 16, bold: true },
      main: { shape: 'pill', borderWidth: 1, shadow: false, fontSize: 13, bold: true },
      sub: { shape: 'rounded', borderWidth: 0, shadow: false, fontSize: 12, bold: false },
      floating: { shape: 'pill', borderWidth: 1, shadow: true, fontSize: 12, bold: true },
      boundary: { shape: 'pill', lineStyle: 'dash-dot', lineWidth: 2 },
      relationship: { style: 'curve', lineStyle: 'dotted', lineWidth: 2, arrowStart: 'dot', arrowEnd: 'diamond' },
    },
  },
  {
    id: 'borderless-clean',
    label: '极简无框',
    description: '中心胶囊 + 零边框纯文字分支 + 舒展弧线',
    branchStyle: 'arc',
    globalBranchLineWidth: 2,
    taperedBranch: false,
    roles: {
      central: { shape: 'pill', borderWidth: 0, shadow: true, fontSize: 16, bold: true },
      main: { shape: 'none', borderWidth: 0, shadow: false, fontSize: 14, bold: true },
      sub: { shape: 'none', borderWidth: 0, shadow: false, fontSize: 12, bold: false },
      floating: { shape: 'rounded', borderWidth: 0, shadow: true, fontSize: 12, bold: true },
      boundary: { shape: 'rounded', lineStyle: 'dashed', lineWidth: 1 },
      relationship: { style: 'curve', lineStyle: 'dashed', lineWidth: 1, arrowEnd: 'open-arrow' },
    },
  },
  {
    id: 'circuit-tech',
    label: '科技电路',
    description: '切角八边 + 阶梯斜角连线 + 圆点端帽',
    branchStyle: 'step-chamfer',
    globalBranchLineWidth: 2,
    taperedBranch: false,
    roles: {
      central: { shape: 'octagon', borderWidth: 2, shadow: true, fontSize: 15, bold: true },
      main: { shape: 'octagon', borderWidth: 1, shadow: false, fontSize: 13, bold: true, branchArrowEnd: 'open-dot' },
      sub: { shape: 'rect', borderWidth: 1, shadow: false, fontSize: 12, bold: false },
      floating: { shape: 'hexagon', borderWidth: 1, shadow: true, fontSize: 12, bold: true },
      boundary: { shape: 'chamfer', lineStyle: 'solid', lineWidth: 2 },
      relationship: { style: 'angled', lineStyle: 'solid', lineWidth: 2, arrowStart: 'open-dot', arrowEnd: 'diamond' },
    },
  },
  {
    id: 'bracket-outline',
    label: '学术括弧',
    description: '双线主核 + 括弧分支 + 严谨直线',
    branchStyle: 'straight',
    globalBranchLineWidth: 2,
    taperedBranch: false,
    roles: {
      central: { shape: 'double-rect', borderWidth: 2, shadow: false, fontSize: 15, bold: true },
      main: { shape: 'bracket', borderWidth: 2, shadow: false, fontSize: 13, bold: true },
      sub: { shape: 'underline', borderWidth: 1, shadow: false, fontSize: 12, bold: false },
      floating: { shape: 'folded-note', borderWidth: 1, shadow: false, fontSize: 12, bold: true },
      boundary: { shape: 'bracket', lineStyle: 'solid', lineWidth: 2 },
      relationship: { style: 'straight', lineStyle: 'dash-dot', lineWidth: 1, arrowEnd: 'bar' },
    },
  },
  {
    id: 'card-accent',
    label: '色条卡片',
    description: '顶条主卡 + 左色条分支 + 圆角折线',
    branchStyle: 'rounded-elbow',
    globalBranchLineWidth: 2,
    taperedBranch: false,
    roles: {
      central: { shape: 'card', borderWidth: 2, shadow: true, fontSize: 15, bold: true },
      main: { shape: 'accent-left', borderWidth: 2, shadow: false, fontSize: 13, bold: true },
      sub: { shape: 'rounded', borderWidth: 1, shadow: false, fontSize: 12, bold: false },
      floating: { shape: 'folded-note', borderWidth: 1, shadow: true, fontSize: 12, bold: true },
      boundary: { shape: 'double', lineStyle: 'solid', lineWidth: 2 },
      relationship: { style: 'curve', lineStyle: 'solid', lineWidth: 2, arrowEnd: 'open-arrow' },
    },
  },
  {
    id: 'cloud-notes',
    label: '灵感云图',
    description: '云朵主核 + 气泡分支 + 有机波浪线',
    branchStyle: 'organic-wave',
    globalBranchLineWidth: 3,
    taperedBranch: true,
    roles: {
      central: { shape: 'cloud', borderWidth: 2, shadow: true, fontSize: 16, bold: true },
      main: { shape: 'speech', borderWidth: 1, shadow: false, fontSize: 13, bold: true },
      sub: { shape: 'pill', borderWidth: 1, shadow: false, fontSize: 12, bold: false },
      floating: { shape: 'cloud', borderWidth: 1, shadow: true, fontSize: 12, bold: true },
      boundary: { shape: 'wave', lineStyle: 'dashed', lineWidth: 2 },
      relationship: { style: 'curve', lineStyle: 'dotted', lineWidth: 2, arrowEnd: 'open-diamond' },
    },
  },
];

export interface SurfaceRoleDefaultsMap {
  central: {
    shape: MindMapNodeShape;
    background: string;
    borderColor: string;
    lineStyle: MindMapNodeLineStyle;
    borderWidth: number;
    shadow: boolean;
    fontSize: number;
    bold: boolean;
    color: string;
  };
  main: {
    shape: MindMapNodeShape;
    background: string;
    borderColor: string;
    lineStyle: MindMapNodeLineStyle;
    borderWidth: number;
    shadow: boolean;
    fontSize: number;
    bold: boolean;
    color: string;
  };
  sub: {
    shape: MindMapNodeShape;
    background: string;
    borderColor: string;
    lineStyle: MindMapNodeLineStyle;
    borderWidth: number;
    shadow: boolean;
    fontSize: number;
    bold: boolean;
    color: string;
  };
  floating: {
    shape: MindMapNodeShape;
    background: string;
    borderColor: string;
    lineStyle: MindMapNodeLineStyle;
    borderWidth: number;
    shadow: boolean;
    fontSize: number;
    bold: boolean;
    color: string;
  };
  summary: {
    shape: MindMapNodeShape;
    background: string;
    borderColor: string;
    lineStyle: MindMapNodeLineStyle;
    borderWidth: number;
    shadow: boolean;
    fontSize: number;
    bold: boolean;
    color: string;
  };
  boundary: {
    shape: MindMapBoundaryShape;
    lineStyle: MindMapNodeLineStyle;
    lineWidth: number;
    borderColor: string;
    background: string;
  };
  relationship: {
    style: 'curve' | 'straight' | 'angled';
    lineStyle: MindMapNodeLineStyle;
    lineWidth: number;
    color: string;
    arrowStart: MindMapArrowShape;
    arrowEnd: MindMapArrowShape;
  };
  callout: {
    shape: MindMapCalloutShape;
    lineStyle: MindMapNodeLineStyle;
    lineWidth: number;
    borderColor: string;
    background: string;
    color: string;
  };
}

/**
 * Declarative L1 surface-polarity role defaults for Dark vs Light/Paper canvases.
 */
export const SURFACE_ROLE_DEFAULTS: Record<MindMapSurfaceMode, SurfaceRoleDefaultsMap> = {
  dark: {
    central: {
      shape: 'rounded',
      background: 'rgba(56,189,248,0.20)',
      borderColor: '#38BDF8',
      lineStyle: 'solid',
      borderWidth: 2,
      shadow: true,
      fontSize: 16,
      bold: true,
      color: '#F0F9FF',
    },
    main: {
      shape: 'rounded',
      background: 'rgba(255,255,255,0.085)',
      borderColor: 'rgba(255,255,255,0.16)',
      lineStyle: 'solid',
      borderWidth: 1,
      shadow: true,
      fontSize: 14,
      bold: true,
      color: '#F8FAFC',
    },
    sub: {
      shape: 'rounded',
      background: 'rgba(255,255,255,0.045)',
      borderColor: 'rgba(255,255,255,0.10)',
      lineStyle: 'solid',
      borderWidth: 1,
      shadow: false,
      fontSize: 12,
      bold: false,
      color: '#CBD5E1',
    },
    floating: {
      shape: 'rounded',
      background: 'rgba(139,92,246,0.16)',
      borderColor: 'rgba(167,139,250,0.7)',
      lineStyle: 'solid',
      borderWidth: 1,
      shadow: true,
      fontSize: 12,
      bold: true,
      color: '#EDE9FE',
    },
    summary: {
      shape: 'rounded',
      background: 'rgba(6,182,212,0.14)',
      borderColor: 'rgba(34,211,238,0.65)',
      lineStyle: 'solid',
      borderWidth: 1,
      shadow: false,
      fontSize: 12,
      bold: true,
      color: '#CFFAFE',
    },
    boundary: {
      shape: 'rounded',
      lineStyle: 'dashed',
      lineWidth: 2,
      borderColor: '#38BDF8',
      background: 'rgba(56,189,248,0.08)',
    },
    relationship: {
      style: 'curve',
      lineStyle: 'dashed',
      lineWidth: 2,
      color: '#F59E0B',
      arrowStart: 'none',
      arrowEnd: 'arrow',
    },
    callout: {
      shape: 'pill',
      lineStyle: 'solid',
      lineWidth: 1,
      borderColor: 'rgba(245,158,11,0.7)',
      background: 'rgba(245,158,11,0.22)',
      color: '#FDE68A',
    },
  },
  light: {
    central: {
      shape: 'rounded',
      background: '#1E293B',
      borderColor: '#1E293B',
      lineStyle: 'solid',
      borderWidth: 2,
      shadow: true,
      fontSize: 16,
      bold: true,
      color: '#FFFFFF',
    },
    main: {
      shape: 'rounded',
      background: '#FFFFFF',
      borderColor: 'rgba(15,23,42,0.12)',
      lineStyle: 'solid',
      borderWidth: 1,
      shadow: true,
      fontSize: 14,
      bold: true,
      color: '#0F172A',
    },
    sub: {
      shape: 'rounded',
      background: 'rgba(255,255,255,0.88)',
      borderColor: 'rgba(15,23,42,0.10)',
      lineStyle: 'solid',
      borderWidth: 1,
      shadow: false,
      fontSize: 12,
      bold: false,
      color: '#334155',
    },
    floating: {
      shape: 'rounded',
      background: '#F5F3FF',
      borderColor: '#8B5CF6',
      lineStyle: 'solid',
      borderWidth: 1,
      shadow: true,
      fontSize: 12,
      bold: true,
      color: '#4C1D95',
    },
    summary: {
      shape: 'rounded',
      background: '#ECFEFF',
      borderColor: '#0891B2',
      lineStyle: 'solid',
      borderWidth: 1,
      shadow: false,
      fontSize: 12,
      bold: true,
      color: '#155E75',
    },
    boundary: {
      shape: 'rounded',
      lineStyle: 'dashed',
      lineWidth: 2,
      borderColor: '#0284C7',
      background: 'rgba(2,132,199,0.08)',
    },
    relationship: {
      style: 'curve',
      lineStyle: 'dashed',
      lineWidth: 2,
      color: '#D97706',
      arrowStart: 'none',
      arrowEnd: 'arrow',
    },
    callout: {
      shape: 'pill',
      lineStyle: 'solid',
      lineWidth: 1,
      borderColor: '#D97706',
      background: '#FEF3C7',
      color: '#92400E',
    },
  },
};

export const DEFAULT_NUMBERING_GAP = 4;
export const MIN_NUMBERING_GAP = 0;
export const MAX_NUMBERING_GAP = 16;
export const NUMBERING_GAP_PRESETS = [0, 4, 8, 12, 16] as const;

export interface NumberingPatternSpec {
  readonly id: MindMapNumberingPattern;
  readonly label: string;
  readonly singleSuffix: string;
  readonly tieredWrapper?: readonly [string, string];
}

export const NUMBERING_PATTERN_SPECS: readonly NumberingPatternSpec[] = [
  { id: 'none', label: '无编号', singleSuffix: '' },
  { id: 'arabic', label: '1, 2, 3', singleSuffix: '.' },
  { id: 'upper-alpha', label: 'A, B, C', singleSuffix: '.' },
  { id: 'lower-alpha', label: 'a, b, c', singleSuffix: '.' },
  { id: 'roman', label: 'I, II, III', singleSuffix: '.' },
  { id: 'chinese', label: '一、二、三', singleSuffix: '、' },
  { id: 'paren-arabic', label: '(1) (2) (3)', singleSuffix: '', tieredWrapper: ['(', ')'] },
  { id: 'circled', label: '① ② ③', singleSuffix: '' },
];
