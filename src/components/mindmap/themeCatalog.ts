/**
 * L1 Pluggable Style, Line/Arrow, Rainbow Palette, Skeleton & Surface Polarity Catalog.
 * Pure declarative data tables — zero runtime side effects or business-instance hardcoding.
 */

import type {
  MindMapArrowShape,
  MindMapBoundaryShape,
  MindMapCalloutShape,
  MindMapNodeLineStyle,
  MindMapNodeShape,
  MindMapSkeletonPreset,
  MindMapSurfaceMode,
} from '../../types/mindmap.ts';

export interface LinePatternSpec {
  readonly id: MindMapNodeLineStyle;
  readonly label: string;
  readonly xmindName: string;
  /** Preview dash string rendered in 24px dropdown icons */
  readonly previewDash?: string;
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
  { id: 'spearhead', label: '锐角矛头', symbol: '➤', xmindClass: 'org.xmind.arrowShape.spearhead' },
  { id: 'dot', label: '圆点', symbol: '●', xmindClass: 'org.xmind.arrowShape.dot' },
  { id: 'diamond', label: '菱形', symbol: '◆', xmindClass: 'org.xmind.arrowShape.diamond' },
  { id: 'square', label: '方形', symbol: '■', xmindClass: 'org.xmind.arrowShape.square' },
];

export const BORDER_WIDTH_VALUES: readonly number[] = [0, 1, 2, 3, 4, 5, 6];
export const LINE_WIDTH_VALUES: readonly number[] = [1, 2, 3, 4, 5, 6];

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
    description: '均衡圆角卡片 + 柔和曲线',
    branchStyle: 'curve',
    roles: {
      central: { shape: 'rounded', borderWidth: 2, shadow: true, fontSize: 15, bold: true },
      main: { shape: 'rounded', borderWidth: 1, shadow: false, fontSize: 13, bold: true },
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
      background: 'rgba(56,189,248,0.16)',
      borderColor: '#38BDF8',
      lineStyle: 'solid',
      borderWidth: 2,
      shadow: true,
      fontSize: 15,
      bold: true,
      color: '#E0F2FE',
    },
    main: {
      shape: 'rounded',
      background: 'rgba(255,255,255,0.07)',
      borderColor: 'rgba(255,255,255,0.18)',
      lineStyle: 'solid',
      borderWidth: 1,
      shadow: false,
      fontSize: 13,
      bold: true,
      color: '#F1F5F9',
    },
    sub: {
      shape: 'rounded',
      background: 'rgba(0,0,0,0.40)',
      borderColor: 'rgba(255,255,255,0.12)',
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
      fontSize: 15,
      bold: true,
      color: '#FFFFFF',
    },
    main: {
      shape: 'rounded',
      background: '#FFFFFF',
      borderColor: '#CBD5E1',
      lineStyle: 'solid',
      borderWidth: 1,
      shadow: false,
      fontSize: 13,
      bold: true,
      color: '#0F172A',
    },
    sub: {
      shape: 'rounded',
      background: 'rgba(255,255,255,0.85)',
      borderColor: '#CBD5E1',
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
