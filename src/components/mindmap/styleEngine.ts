import type {
  MindMapArrowShape,
  MindMapBoundaryThemeOverride,
  MindMapBranchStyle,
  MindMapCalloutThemeOverride,
  MindMapColorThemePreset,
  MindMapFillPattern,
  MindMapFontFamily,
  MindMapHistorySnapshot,
  MindMapNode,
  MindMapNodeLineStyle,
  MindMapNodeShape,
  MindMapNodeStyle,
  MindMapQuickStyleId,
  MindMapRelationshipThemeOverride,
  MindMapRoleStyleOverride,
  MindMapSkeletonPreset,
  MindMapSurfaceMode,
  MindMapTextAlign,
  MindMapTextTransform,
} from '../../types/mindmap.ts';
import { MINDMAP_COLOR_THEMES } from '../../types/mindmap.ts';
import { EXPANDED_NODE_SHAPES } from './catalogs.ts';
import {
  MAX_STROKE_WIDTH,
  MINDMAP_SKELETON_PRESETS,
  SURFACE_ROLE_DEFAULTS,
} from './themeCatalog.ts';
import { cloneValue, findNodeInSnapshot } from './treeOps.ts';

export type MindMapNodeRole = 'central' | 'main' | 'sub' | 'floating' | 'summary';

export interface EffectiveThemeProfile {
  surfaceMode: MindMapSurfaceMode;
  skeletonId: string;
  themeId: string;
  defaults: {
    branchStyle?: MindMapBranchStyle;
    globalBranchLineWidth?: number;
    taperedBranch?: boolean;
  };
  roles: {
    central: Required<Pick<MindMapRoleStyleOverride, 'shape' | 'background' | 'borderColor' | 'lineStyle' | 'borderWidth' | 'shadow' | 'fontSize' | 'bold' | 'color'>> & Partial<MindMapRoleStyleOverride>;
    main: Required<Pick<MindMapRoleStyleOverride, 'shape' | 'background' | 'borderColor' | 'lineStyle' | 'borderWidth' | 'shadow' | 'fontSize' | 'bold' | 'color'>> & Partial<MindMapRoleStyleOverride>;
    sub: Required<Pick<MindMapRoleStyleOverride, 'shape' | 'background' | 'borderColor' | 'lineStyle' | 'borderWidth' | 'shadow' | 'fontSize' | 'bold' | 'color'>> & Partial<MindMapRoleStyleOverride>;
    floating: Required<Pick<MindMapRoleStyleOverride, 'shape' | 'background' | 'borderColor' | 'lineStyle' | 'borderWidth' | 'shadow' | 'fontSize' | 'bold' | 'color'>> & Partial<MindMapRoleStyleOverride>;
    summary: Required<Pick<MindMapRoleStyleOverride, 'shape' | 'background' | 'borderColor' | 'lineStyle' | 'borderWidth' | 'shadow' | 'fontSize' | 'bold' | 'color'>> & Partial<MindMapRoleStyleOverride>;
    boundary: Required<Pick<MindMapBoundaryThemeOverride, 'shape' | 'lineStyle' | 'lineWidth' | 'borderColor' | 'background'>> & Partial<MindMapBoundaryThemeOverride>;
    relationship: Required<Pick<MindMapRelationshipThemeOverride, 'style' | 'lineStyle' | 'lineWidth' | 'color' | 'arrowStart' | 'arrowEnd'>>;
    callout: Required<Pick<MindMapCalloutThemeOverride, 'shape' | 'lineStyle' | 'lineWidth' | 'borderColor' | 'background' | 'color'>>;
  };
}

export interface StyleResolutionContext {
  depth: number;
  isRoot?: boolean;
  isFloatingRoot?: boolean;
  isSummaryTopic?: boolean;
  globalFontFamily?: MindMapFontFamily;
  cjkFontFamily?: MindMapFontFamily;
  branchColor?: string;
  themeProfile?: EffectiveThemeProfile;
}

export interface ResolvedNodeStyle {
  role: MindMapNodeRole;
  shape: MindMapNodeShape;
  background: string;
  borderColor: string;
  lineStyle: MindMapNodeLineStyle;
  borderWidth: number;
  shadow: boolean;
  fontFamily: MindMapFontFamily;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  strikethrough: boolean;
  underline: boolean;
  textAlign: MindMapTextAlign;
  textTransform: MindMapTextTransform;
  fixedWidth?: number;
  color: string;
  branchColor?: string;
  branchLineStyle?: MindMapBranchStyle;
  branchLineWidth?: number;
  branchLinePattern?: MindMapNodeLineStyle;
  branchArrowEnd?: MindMapArrowShape;
  multiBranchColors?: boolean;
  quickStyleId?: MindMapQuickStyleId;
  handDrawn?: boolean;
  fillPattern?: MindMapFillPattern;
  hasLocalOverride: boolean;
}

export const FONT_FAMILY_OPTIONS: Array<{
  id: MindMapFontFamily;
  label: string;
  css: string;
  latinPrefix: string;
}> = [
  {
    id: 'system',
    label: '系统默认',
    css: 'inherit',
    latinPrefix: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI"',
  },
  {
    id: 'sans',
    label: '现代无衬线',
    css: '"DengXian", "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif',
    latinPrefix: '"Inter", "Segoe UI", "Helvetica Neue", Arial',
  },
  {
    id: 'heiti',
    label: '雅致黑体',
    css: '"Microsoft YaHei", "HarmonyOS Sans SC", "PingFang SC", "SimHei", sans-serif',
    latinPrefix: '"HarmonyOS Sans", "Segoe UI", Arial',
  },
  {
    id: 'serif',
    label: '明朝宋体',
    css: '"SimSun", "STSong", "Noto Serif SC", "Songti SC", Georgia, serif',
    latinPrefix: 'Georgia, "Times New Roman", Cambria',
  },
  {
    id: 'kaiti',
    label: '文艺楷体',
    css: '"KaiTi", "STKaiti", "Kaiti SC", Georgia, serif',
    latinPrefix: 'Palatino, "Book Antiqua", Georgia',
  },
  {
    id: 'fangsong',
    label: '仿宋书卷',
    css: '"FangSong", "STFangsong", "SimSun", Georgia, serif',
    latinPrefix: 'Cambria, "Times New Roman", serif',
  },
  {
    id: 'rounded',
    label: '柔和圆体',
    css: '"YouYuan", "STYuanti", "Microsoft YaHei UI", "Nunito", sans-serif',
    latinPrefix: '"Segoe UI Rounded", "Trebuchet MS", sans-serif',
  },
  {
    id: 'mono',
    label: '代码等宽',
    css: '"JetBrains Mono", "Cascadia Mono", Consolas, "FangSong", "STFangsong", monospace',
    latinPrefix: '"JetBrains Mono", "Cascadia Mono", Consolas',
  },
  {
    id: 'hand',
    label: '手写随笔',
    css: '"KaiTi", "STKaiti", "Kaiti SC", "Comic Sans MS", cursive',
    latinPrefix: '"Comic Sans MS", "Bradley Hand", cursive',
  },
];

export const XMIND_NODE_SHAPES: Array<{
  v: MindMapNodeShape;
  label: string;
  symbol: string;
}> = [...EXPANDED_NODE_SHAPES];

export interface QuickStylePreset {
  id: MindMapQuickStyleId;
  label: string;
  swatchBg: string;
  swatchBorder: string;
  swatchText: string;
  style: Partial<MindMapNodeStyle>;
}

export const QUICK_STYLE_PRESETS: QuickStylePreset[] = [
  {
    id: 'focus-core',
    label: '核心焦点',
    swatchBg: 'rgba(14,165,233,0.28)',
    swatchBorder: '#38BDF8',
    swatchText: '#E0F2FE',
    style: {
      quickStyleId: 'focus-core',
      background: 'rgba(14,165,233,0.28)',
      borderColor: '#38BDF8',
      color: '#E0F2FE',
      bold: true,
      shadow: true,
      lineStyle: 'solid',
      strikethrough: false,
    },
  },
  {
    id: 'very-important',
    label: '非常重要',
    swatchBg: 'rgba(244,63,94,0.28)',
    swatchBorder: '#F43F5E',
    swatchText: '#FFE4E6',
    style: {
      quickStyleId: 'very-important',
      background: 'rgba(244,63,94,0.28)',
      borderColor: '#F43F5E',
      color: '#FFE4E6',
      bold: true,
      shadow: true,
      strikethrough: false,
    },
  },
  {
    id: 'important',
    label: '重要提醒',
    swatchBg: 'rgba(245,158,11,0.26)',
    swatchBorder: '#F59E0B',
    swatchText: '#FEF3C7',
    style: {
      quickStyleId: 'important',
      background: 'rgba(245,158,11,0.26)',
      borderColor: '#F59E0B',
      color: '#FEF3C7',
      bold: true,
      strikethrough: false,
    },
  },
  {
    id: 'in-progress',
    label: '进行中',
    swatchBg: 'rgba(99,102,241,0.24)',
    swatchBorder: '#818CF8',
    swatchText: '#E0E7FF',
    style: {
      quickStyleId: 'in-progress',
      background: 'rgba(99,102,241,0.24)',
      borderColor: '#818CF8',
      color: '#E0E7FF',
      bold: true,
      lineStyle: 'solid',
      strikethrough: false,
    },
  },
  {
    id: 'done-muted',
    label: '已完成',
    swatchBg: 'rgba(16,185,129,0.18)',
    swatchBorder: '#10B981',
    swatchText: '#A7F3D0',
    style: {
      quickStyleId: 'done-muted',
      background: 'rgba(16,185,129,0.18)',
      borderColor: '#10B981',
      color: '#A7F3D0',
      strikethrough: false,
    },
  },
  {
    id: 'question',
    label: '待核查',
    swatchBg: 'rgba(168,85,247,0.22)',
    swatchBorder: '#A855F7',
    swatchText: '#F3E8FF',
    style: {
      quickStyleId: 'question',
      background: 'rgba(168,85,247,0.22)',
      borderColor: '#A855F7',
      color: '#F3E8FF',
      lineStyle: 'dashed',
      strikethrough: false,
    },
  },
  {
    id: 'idea',
    label: '创意灵感',
    swatchBg: 'rgba(20,184,166,0.22)',
    swatchBorder: '#2DD4BF',
    swatchText: '#CCFBF1',
    style: {
      quickStyleId: 'idea',
      background: 'rgba(20,184,166,0.22)',
      borderColor: '#2DD4BF',
      color: '#CCFBF1',
      bold: true,
      strikethrough: false,
    },
  },
  {
    id: 'risk-alert',
    label: '风险警告',
    swatchBg: 'rgba(234,88,12,0.26)',
    swatchBorder: '#FB923C',
    swatchText: '#FFEDD5',
    style: {
      quickStyleId: 'risk-alert',
      background: 'rgba(234,88,12,0.26)',
      borderColor: '#FB923C',
      color: '#FFEDD5',
      bold: true,
      lineStyle: 'dash-dot',
      strikethrough: false,
    },
  },
  {
    id: 'quote-note',
    label: '引用卡片',
    swatchBg: 'rgba(148,163,184,0.16)',
    swatchBorder: '#94A3B8',
    swatchText: '#E2E8F0',
    style: {
      quickStyleId: 'quote-note',
      background: 'rgba(148,163,184,0.16)',
      borderColor: '#94A3B8',
      color: '#E2E8F0',
      lineStyle: 'dotted',
      strikethrough: false,
    },
  },
  {
    id: 'high-contrast',
    label: '黑金高亮',
    swatchBg: '#18181B',
    swatchBorder: '#D4A853',
    swatchText: '#FEF3C7',
    style: {
      quickStyleId: 'high-contrast',
      background: '#18181B',
      borderColor: '#D4A853',
      color: '#FEF3C7',
      bold: true,
      shadow: true,
      lineStyle: 'double',
      strikethrough: false,
    },
  },
  {
    id: 'soft-note',
    label: '柔雾备注',
    swatchBg: 'rgba(236,72,153,0.16)',
    swatchBorder: '#F472B6',
    swatchText: '#FCE7F3',
    style: {
      quickStyleId: 'soft-note',
      background: 'rgba(236,72,153,0.16)',
      borderColor: '#F472B6',
      color: '#FCE7F3',
      bold: false,
      strikethrough: false,
    },
  },
  {
    id: 'cross-out',
    label: '划掉废弃',
    swatchBg: 'rgba(15,23,42,0.45)',
    swatchBorder: '#475569',
    swatchText: '#94A3B8',
    style: {
      quickStyleId: 'cross-out',
      background: 'rgba(15,23,42,0.45)',
      borderColor: '#475569',
      color: '#94A3B8',
      strikethrough: true,
      bold: false,
    },
  },
];

export const QUICK_STYLE_MANAGED_KEYS: ReadonlyArray<keyof MindMapNodeStyle> = [
  'quickStyleId',
  'background',
  'borderColor',
  'color',
  'bold',
  'shadow',
  'lineStyle',
  'strikethrough',
];

export function buildQuickStylePatch(
  presetId?: MindMapQuickStyleId
): Partial<MindMapNodeStyle> {
  const patch: Partial<MindMapNodeStyle> = {};
  for (const key of QUICK_STYLE_MANAGED_KEYS) {
    patch[key] = undefined;
  }
  if (!presetId) {
    return patch;
  }
  const preset = QUICK_STYLE_PRESETS.find((q) => q.id === presetId);
  if (!preset) {
    return patch;
  }
  return {
    ...patch,
    ...preset.style,
  };
}

export function mergeNodeStylePatch(
  existing: MindMapNodeStyle | undefined,
  patch: Partial<MindMapNodeStyle>
): MindMapNodeStyle {
  const merged: MindMapNodeStyle = { ...(existing ?? {}) };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) {
      delete merged[k as keyof MindMapNodeStyle];
    } else {
      (merged as Record<string, unknown>)[k] = v;
    }
  }
  return merged;
}

export function getNodeRole(ctx: StyleResolutionContext): MindMapNodeRole {
  if (ctx.isFloatingRoot) return 'floating';
  if (ctx.isSummaryTopic) return 'summary';
  if (ctx.isRoot || ctx.depth === 0) return 'central';
  if (ctx.depth === 1) return 'main';
  return 'sub';
}

export function getFontCss(family?: MindMapFontFamily): string {
  return FONT_FAMILY_OPTIONS.find((f) => f.id === family)?.css ?? 'inherit';
}

/**
 * Pure L2 CSS font stack composer separating Latin/global font and CJK font family.
 */
export function composeFontStack(
  globalFontFamily?: MindMapFontFamily,
  cjkFontFamily?: MindMapFontFamily
): string {
  const primary = getFontCss(globalFontFamily);
  if (!cjkFontFamily || cjkFontFamily === 'system' || cjkFontFamily === globalFontFamily) {
    return primary;
  }
  const cjkCss = getFontCss(cjkFontFamily);
  const latinPrefix =
    FONT_FAMILY_OPTIONS.find((f) => f.id === (globalFontFamily ?? 'system'))?.latinPrefix ??
    FONT_FAMILY_OPTIONS[0].latinPrefix;
  return `${latinPrefix}, ${cjkCss}`;
}

/**
 * Pure L2 SSOT branch stroke width resolver shared by Canvas & SVG export.
 * Distinguishes local/inherited branch override from global canvas width so tapered mode scales cleanly across depths.
 */
export function resolveBranchStrokeWidth(opts: {
  localWidth?: number;
  globalWidth?: number;
  tapered?: boolean;
  depth: number;
  isDepthOne?: boolean;
}): number {
  if (typeof opts.localWidth === 'number' && Number.isFinite(opts.localWidth) && opts.localWidth > 0) {
    return Math.max(1, Math.min(MAX_STROKE_WIDTH, Number(opts.localWidth.toFixed(1))));
  }
  const isD1 = opts.isDepthOne ?? opts.depth === 1;
  const g =
    typeof opts.globalWidth === 'number' && Number.isFinite(opts.globalWidth) && opts.globalWidth > 0
      ? Math.max(1, Math.min(MAX_STROKE_WIDTH, opts.globalWidth))
      : undefined;
  if (opts.tapered) {
    if (g !== undefined) {
      if (isD1) return Math.max(2, Number((g * 1.45).toFixed(1)));
      if (opts.depth === 2) return Math.max(1.4, Number((g * 0.9).toFixed(1)));
      return Math.max(1, Number((g * 0.65).toFixed(1)));
    }
    return isD1 ? 3.8 : opts.depth === 2 ? 2.2 : 1.3;
  }
  if (g !== undefined) return g;
  return isD1 ? 2.4 : opts.depth === 2 ? 1.8 : 1.4;
}

/**
 * Pure L2 SSOT stroke-dasharray resolver for all 6 line patterns.
 * Scales cleanly with strokeWidth so dotted / dash-dot / dash-dot-dot remain crisp at 1–8px.
 */
export function resolveStrokeDashArray(
  pattern?: MindMapNodeLineStyle,
  strokeWidth = 2
): string | undefined {
  if (!pattern || pattern === 'solid' || pattern === 'double') return undefined;
  const sw = Math.max(1, Number.isFinite(strokeWidth) ? strokeWidth : 2);
  if (pattern === 'dotted') {
    return `${sw} ${Math.max(3.5, Number((sw * 2.1).toFixed(1)))}`;
  }
  if (pattern === 'dash-dot') {
    const dash = Math.max(7, Number((sw * 3.5).toFixed(1)));
    const gap = Math.max(3, Number((sw * 1.6).toFixed(1)));
    return `${dash} ${gap} ${sw} ${gap}`;
  }
  if (pattern === 'dash-dot-dot') {
    const dash = Math.max(7, Number((sw * 3.5).toFixed(1)));
    const gap = Math.max(2.5, Number((sw * 1.4).toFixed(1)));
    return `${dash} ${gap} ${sw} ${gap} ${sw} ${gap}`;
  }
  const dash = Math.max(5, Number((sw * 2.8).toFixed(1)));
  const gap = Math.max(3, Number((sw * 1.8).toFixed(1)));
  return `${dash} ${gap}`;
}

export interface ArrowMarkerGeometry {
  shape: Exclude<MindMapArrowShape, 'none'>;
  viewBox: string;
  refX: number;
  refY: number;
  markerWidth: number;
  markerHeight: number;
  kind: 'path' | 'circle' | 'rect';
  hollow?: boolean;
  d?: string;
  cx?: number;
  cy?: number;
  r?: number;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
}

/**
 * Pure L2 SSOT SVG marker geometry descriptor shared across branch endpoints, relationship endpoints, and SVG export.
 * Supports all 10 solid, hollow, and bar endcap marker shapes.
 */
export function resolveArrowMarkerGeometry(
  shape?: MindMapArrowShape
): ArrowMarkerGeometry | null {
  if (!shape || shape === 'none') return null;
  switch (shape) {
    case 'dot':
      return {
        shape: 'dot',
        viewBox: '0 0 10 10',
        refX: 5,
        refY: 5,
        markerWidth: 6.5,
        markerHeight: 6.5,
        kind: 'circle',
        cx: 5,
        cy: 5,
        r: 3.4,
      };
    case 'open-dot':
      return {
        shape: 'open-dot',
        viewBox: '0 0 10 10',
        refX: 5,
        refY: 5,
        markerWidth: 7,
        markerHeight: 7,
        kind: 'circle',
        hollow: true,
        cx: 5,
        cy: 5,
        r: 3.1,
      };
    case 'diamond':
      return {
        shape: 'diamond',
        viewBox: '0 0 10 10',
        refX: 8.5,
        refY: 5,
        markerWidth: 8,
        markerHeight: 8,
        kind: 'path',
        d: 'M 1 5 L 5 1.5 L 9 5 L 5 8.5 Z',
      };
    case 'open-diamond':
      return {
        shape: 'open-diamond',
        viewBox: '0 0 10 10',
        refX: 8.5,
        refY: 5,
        markerWidth: 8.5,
        markerHeight: 8.5,
        kind: 'path',
        hollow: true,
        d: 'M 1.2 5 L 5 1.8 L 8.8 5 L 5 8.2 Z',
      };
    case 'square':
      return {
        shape: 'square',
        viewBox: '0 0 10 10',
        refX: 5,
        refY: 5,
        markerWidth: 6.5,
        markerHeight: 6.5,
        kind: 'rect',
        x: 2,
        y: 2,
        w: 6,
        h: 6,
      };
    case 'bar':
      return {
        shape: 'bar',
        viewBox: '0 0 10 10',
        refX: 8,
        refY: 5,
        markerWidth: 7,
        markerHeight: 9,
        kind: 'rect',
        x: 6.8,
        y: 1.2,
        w: 2.1,
        h: 7.6,
      };
    case 'open-arrow':
      return {
        shape: 'open-arrow',
        viewBox: '0 0 10 10',
        refX: 8.2,
        refY: 5,
        markerWidth: 8,
        markerHeight: 8,
        kind: 'path',
        hollow: true,
        d: 'M 1.2 1.6 L 8.6 5 L 1.2 8.4 Z',
      };
    case 'spearhead':
      return {
        shape: 'spearhead',
        viewBox: '0 0 10 10',
        refX: 8.5,
        refY: 5,
        markerWidth: 8.5,
        markerHeight: 8.5,
        kind: 'path',
        d: 'M 0.5 1 L 9.5 5 L 0.5 9 L 3 5 Z',
      };
    case 'arrow':
    default:
      return {
        shape: 'arrow',
        viewBox: '0 0 10 10',
        refX: 8,
        refY: 5,
        markerWidth: 7.5,
        markerHeight: 7.5,
        kind: 'path',
        d: 'M 0.5 1.2 L 9 5 L 0.5 8.8 Z',
      };
  }
}

/**
 * L1 node width policy (single bounds source for layout measurement,
 * the drag-resize handle, and the style panel). Values only: no node
 * titles, shapes, or other business literals live here.
 */
export interface NodeWidthPolicy {
  /** Minimum committed `fixedWidth` (px). */
  minFixedWidth: number;
  /** Maximum committed `fixedWidth` (px). */
  maxFixedWidth: number;
  /** Default natural (auto) node width ceiling (px) when no fixed width is set. */
  defaultMaxWidth: number;
}

export const DEFAULT_NODE_WIDTH_POLICY: NodeWidthPolicy = {
  minFixedWidth: 80,
  maxFixedWidth: 800,
  defaultMaxWidth: 800,
};

export function clampTopicFixedWidth(raw?: number, policy: NodeWidthPolicy = DEFAULT_NODE_WIDTH_POLICY): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return undefined;
  const min = Math.max(1, Math.round(policy.minFixedWidth));
  const max = Math.max(min, Math.round(policy.maxFixedWidth));
  return Math.max(min, Math.min(max, Math.round(raw)));
}

/**
 * L1 canvas font-scale policy (single bounds source for the global
 * title-font display scale). Values only: the factor multiplies every
 * node's stored title font size at render/layout time and never
 * rewrites node styles.
 */
export interface NodeFontScalePolicy {
  /** Minimum allowed global font scale factor. */
  minScale: number;
  /** Maximum allowed global font scale factor. */
  maxScale: number;
  /** Step applied by stepper controls. */
  step: number;
}

export const DEFAULT_NODE_FONT_SCALE_POLICY: NodeFontScalePolicy = {
  minScale: 0.7,
  maxScale: 1.6,
  step: 0.1,
};

/** Clamp a raw scale factor to policy bounds; absent/non-finite ≡ 1. */
export function clampFontScale(
  raw?: number,
  policy: NodeFontScalePolicy = DEFAULT_NODE_FONT_SCALE_POLICY,
): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return 1;
  const min = Math.max(0.05, policy.minScale);
  const max = Math.max(min, policy.maxScale);
  return Math.round(Math.max(min, Math.min(max, raw)) * 100) / 100;
}

function mergeDefined<T extends object>(base: T, ...overrides: Array<Partial<T> | undefined>): T {
  const out = { ...base };
  for (const ov of overrides) {
    if (!ov) continue;
    for (const [k, v] of Object.entries(ov)) {
      if (v !== undefined) {
        (out as Record<string, unknown>)[k] = v;
      }
    }
  }
  return out;
}

/**
 * Pure L2 orthogonal theme composer:
 * Layer 1: Surface Polarity Baseline (dark | light)
 * Layer 2: Skeleton Preset (structural shapes, border widths, line styles, typography emphasis)
 * Layer 3: Color Theme / Custom Theme Role Overrides (palettes, fills, borders, ink colors)
 */
export function resolveEffectiveThemeProfile(opts: {
  skeletonId?: string;
  themeId?: string;
  themePreset?: MindMapColorThemePreset;
  customThemes?: MindMapColorThemePreset[];
  skeletonCatalog?: readonly MindMapSkeletonPreset[];
  themeCatalog?: readonly MindMapColorThemePreset[];
  branchColor?: string;
  canvasBgColor?: string;
}): EffectiveThemeProfile {
  const skeletons = opts.skeletonCatalog ?? MINDMAP_SKELETON_PRESETS;
  const allThemes = [...(opts.themeCatalog ?? MINDMAP_COLOR_THEMES), ...(opts.customThemes ?? [])];
  const theme =
    opts.themePreset ??
    (opts.themeId ? allThemes.find((t) => t.id === opts.themeId) : undefined);
  const surfaceMode: MindMapSurfaceMode = theme?.surfaceMode ?? 'dark';
  const defaultSkeleton = skeletons[0];
  const requestedSkeletonId = opts.skeletonId ?? theme?.skeletonId ?? defaultSkeleton?.id ?? '';
  const skeleton: MindMapSkeletonPreset =
    skeletons.find((s) => s.id === requestedSkeletonId) ?? defaultSkeleton;

  const surface = SURFACE_ROLE_DEFAULTS[surfaceMode];
  const accent =
    opts.branchColor ||
    theme?.branchColor ||
    (surfaceMode === 'light' ? surface.boundary.borderColor : surface.central.borderColor);

  const centralBase = {
    ...surface.central,
    borderColor: surfaceMode === 'dark' ? accent : surface.central.borderColor,
  };

  return {
    surfaceMode,
    skeletonId: skeleton?.id ?? '',
    themeId: theme?.id ?? '',
    defaults: {
      branchStyle: theme?.branchStyle ?? skeleton?.branchStyle,
      globalBranchLineWidth: theme?.globalBranchLineWidth ?? skeleton?.globalBranchLineWidth,
      taperedBranch: theme?.taperedBranch ?? skeleton?.taperedBranch,
    },
    roles: {
      central: mergeDefined(centralBase, skeleton?.roles.central, theme?.roleOverrides?.central),
      main: mergeDefined(surface.main, skeleton?.roles.main, theme?.roleOverrides?.main),
      sub: mergeDefined(surface.sub, skeleton?.roles.sub, theme?.roleOverrides?.sub),
      floating: mergeDefined(surface.floating, skeleton?.roles.floating, theme?.roleOverrides?.floating),
      summary: mergeDefined(surface.summary, skeleton?.roles.summary, theme?.roleOverrides?.summary),
      boundary: mergeDefined(surface.boundary, skeleton?.roles.boundary, theme?.roleOverrides?.boundary),
      relationship: mergeDefined(
        surface.relationship,
        skeleton?.roles.relationship,
        theme?.roleOverrides?.relationship
      ),
      callout: mergeDefined(surface.callout, skeleton?.roles.callout, theme?.roleOverrides?.callout),
    },
  };
}

export function getRoleBaselineStyle(
  role: MindMapNodeRole,
  branchColor = '#38BDF8',
  globalFontFamily: MindMapFontFamily = 'system'
): Omit<ResolvedNodeStyle, 'role' | 'quickStyleId' | 'hasLocalOverride'> {
  const base = SURFACE_ROLE_DEFAULTS.dark[role];
  return {
    shape: base.shape,
    background: base.background,
    borderColor: role === 'central' ? branchColor : base.borderColor,
    lineStyle: base.lineStyle,
    borderWidth: base.borderWidth,
    shadow: base.shadow,
    fontFamily: globalFontFamily,
    fontSize: base.fontSize,
    bold: base.bold,
    italic: false,
    strikethrough: false,
    underline: false,
    textAlign: 'center',
    textTransform: 'none',
    color: base.color,
  };
}

/**
 * Xmind 五级样式层叠解析器：
 * 1. 全局文档与明暗面配置 (globalFontFamily / branchColor / surfaceMode)
 * 2. 骨架与颜色主题角色覆写 (Skeleton × ColorTheme / CustomTheme)
 * 3. 节点角色基线 (central / main / sub / floating / summary)
 * 4. 快速样式预设 (quickStyleId)
 * 5. 节点自身显式局部覆写 (node.style)
 */
export function resolveEffectiveNodeStyle(
  node: MindMapNode,
  ctx: StyleResolutionContext
): ResolvedNodeStyle {
  const role = getNodeRole(ctx);
  const rawBase = getRoleBaselineStyle(
    role,
    ctx.branchColor || '#38BDF8',
    ctx.globalFontFamily ?? 'system'
  );
  const themeRole = ctx.themeProfile?.roles[role];
  const base = themeRole ? mergeDefined(rawBase, themeRole) : rawBase;
  const local = node.style ?? {};
  const quickPreset = local.quickStyleId
    ? QUICK_STYLE_PRESETS.find((q) => q.id === local.quickStyleId)?.style
    : undefined;

  const merge = {
    ...base,
    ...(quickPreset ?? {}),
  };

  const definedKeys = Object.keys(local).filter(
    (k) => local[k as keyof MindMapNodeStyle] !== undefined
  );

  const pick = <K extends keyof MindMapNodeStyle>(
    key: K,
    fallback: NonNullable<MindMapNodeStyle[K]>
  ): NonNullable<MindMapNodeStyle[K]> =>
    (local[key] !== undefined ? local[key] : merge[key] !== undefined ? merge[key] : fallback) as NonNullable<
      MindMapNodeStyle[K]
    >;

  return {
    role,
    shape: pick('shape', base.shape),
    background: pick('background', base.background),
    borderColor: pick('borderColor', base.borderColor),
    lineStyle: pick('lineStyle', base.lineStyle),
    borderWidth: Math.max(
      0,
      Math.min(MAX_STROKE_WIDTH, Math.round(pick('borderWidth', base.borderWidth)))
    ),
    shadow: pick('shadow', base.shadow),
    fontFamily: pick('fontFamily', base.fontFamily),
    fontSize: pick('fontSize', base.fontSize),
    bold: pick('bold', base.bold),
    italic: pick('italic', base.italic),
    strikethrough: pick('strikethrough', base.strikethrough),
    underline: pick('underline', base.underline),
    textAlign: pick('textAlign', base.textAlign),
    textTransform: pick('textTransform', base.textTransform),
    fixedWidth: clampTopicFixedWidth(local.fixedWidth),
    color: pick('color', base.color),
    branchColor: local.branchColor,
    branchLineStyle: local.branchLineStyle ?? themeRole?.branchLineStyle,
    branchLineWidth: local.branchLineWidth ?? themeRole?.branchLineWidth,
    branchLinePattern: local.branchLinePattern ?? themeRole?.branchLinePattern,
    branchArrowEnd: local.branchArrowEnd ?? themeRole?.branchArrowEnd,
    multiBranchColors: local.multiBranchColors,
    quickStyleId: local.quickStyleId,
    handDrawn: local.handDrawn ?? themeRole?.handDrawn ?? false,
    fillPattern: local.fillPattern ?? themeRole?.fillPattern ?? 'solid',
    hasLocalOverride: definedKeys.length > 0,
  };
}

export function pickVisualStyle(
  node: MindMapNode,
  resolvedFallback?: ResolvedNodeStyle
): MindMapNodeStyle {
  const s = node.style ?? {};
  const keys: Array<keyof MindMapNodeStyle> = [
    'color',
    'background',
    'borderColor',
    'lineStyle',
    'borderWidth',
    'shadow',
    'fontFamily',
    'fontSize',
    'bold',
    'italic',
    'strikethrough',
    'underline',
    'textAlign',
    'textTransform',
    'shape',
    'fixedWidth',
    'branchColor',
    'branchLineStyle',
    'branchLineWidth',
    'branchLinePattern',
    'branchArrowEnd',
    'multiBranchColors',
    'quickStyleId',
    'handDrawn',
    'fillPattern',
  ];
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    if (s[k] !== undefined) {
      out[k] = s[k];
    }
  }
  if (Object.keys(out).length === 0 && resolvedFallback) {
    return {
      shape: resolvedFallback.shape,
      background: resolvedFallback.background,
      borderColor: resolvedFallback.borderColor,
      lineStyle: resolvedFallback.lineStyle,
      borderWidth: resolvedFallback.borderWidth,
      shadow: resolvedFallback.shadow,
      fontSize: resolvedFallback.fontSize,
      bold: resolvedFallback.bold,
      italic: resolvedFallback.italic,
      strikethrough: resolvedFallback.strikethrough,
      underline: resolvedFallback.underline,
      textAlign: resolvedFallback.textAlign,
      color: resolvedFallback.color,
    };
  }
  return out as MindMapNodeStyle;
}

export function findSiblingNodeIds(
  snapshot: Pick<MindMapHistorySnapshot, 'root' | 'floatingTopics'>,
  nodeId: string
): string[] {
  const hit = findNodeInSnapshot(snapshot, nodeId);
  if (!hit || hit.isTreeRoot || hit.isSummaryTopic || !hit.parent?.children) {
    return [];
  }
  if (hit.parent.children.length < 2) return [];
  return hit.parent.children.map((c) => c.id);
}

export function findSameDepthNodeIds(
  snapshot: Pick<MindMapHistorySnapshot, 'root' | 'floatingTopics'>,
  nodeId: string
): string[] {
  const targetHit = findNodeInSnapshot(snapshot, nodeId);
  if (!targetHit) return [];

  const getDepth = (rootNode: MindMapNode, id: string, d = 0): number | null => {
    if (rootNode.id === id) return d;
    for (const c of rootNode.children ?? []) {
      const sub = getDepth(c, id, d + 1);
      if (sub !== null) return sub;
    }
    for (const s of rootNode.summaries ?? []) {
      const sub = getDepth(s.topic, id, d + 1);
      if (sub !== null) return sub;
    }
    return null;
  };

  let inFloating = false;
  let targetDepth = getDepth(snapshot.root, nodeId, 0);
  if (targetDepth === null) {
    for (const ft of snapshot.floatingTopics) {
      const sub = getDepth(ft.node, nodeId, 0);
      if (sub !== null) {
        targetDepth = sub;
        inFloating = true;
        break;
      }
    }
  }
  if (targetDepth === null) return [];

  const matches: string[] = [];
  const walk = (n: MindMapNode, d: number, isSum: boolean) => {
    if (d === targetDepth && isSum === targetHit.isSummaryTopic && (d === 0) === targetHit.isTreeRoot) {
      matches.push(n.id);
    }
    for (const c of n.children ?? []) walk(c, d + 1, isSum);
    for (const s of n.summaries ?? []) walk(s.topic, d + 1, true);
  };
  if (!inFloating) {
    walk(snapshot.root, 0, false);
  } else {
    for (const ft of snapshot.floatingTopics) {
      walk(ft.node, 0, false);
    }
  }
  return matches.length >= 2 ? matches : [];
}

function mapSnapshotNodes(
  snapshot: MindMapHistorySnapshot,
  targetSet: Set<string>,
  updater: (node: MindMapNode) => void
): MindMapHistorySnapshot {
  const next = cloneValue(snapshot);
  const walk = (n: MindMapNode) => {
    if (targetSet.has(n.id)) updater(n);
    n.children?.forEach(walk);
    n.summaries?.forEach((s) => walk(s.topic));
  };
  walk(next.root);
  for (const ft of next.floatingTopics) {
    walk(ft.node);
  }
  return next;
}

export function applyBatchNodeStyle(
  snapshot: MindMapHistorySnapshot,
  targetIds: string[],
  patch: Partial<MindMapNodeStyle>,
  replaceAll = false
): MindMapHistorySnapshot {
  if (targetIds.length === 0) return snapshot;
  const targetSet = new Set(targetIds);
  return mapSnapshotNodes(snapshot, targetSet, (node) => {
    if (replaceAll) {
      node.style = cloneValue(patch);
      return;
    }
    node.style = mergeNodeStylePatch(node.style, patch);
  });
}

export function applyResetNodeStyles(
  snapshot: MindMapHistorySnapshot,
  targetIds: string[]
): MindMapHistorySnapshot {
  if (targetIds.length === 0) return snapshot;
  const targetSet = new Set(targetIds);
  return mapSnapshotNodes(snapshot, targetSet, (node) => {
    node.style = {};
  });
}

/**
 * Pure L2 sibling numbering propagation (Xmind "Apply to Siblings" parity).
 */
export function applyNumberingToSiblings(
  snapshot: MindMapHistorySnapshot,
  nodeId: string
): MindMapHistorySnapshot {
  const hit = findNodeInSnapshot(snapshot, nodeId);
  if (!hit || hit.isTreeRoot || hit.isSummaryTopic || !hit.parent?.children) {
    return snapshot;
  }
  const siblingIds = hit.parent.children.map((c) => c.id);
  if (siblingIds.length < 2) return snapshot;
  const sourceNumbering = hit.node.numbering ? cloneValue(hit.node.numbering) : undefined;
  return mapSnapshotNodes(snapshot, new Set(siblingIds), (node) => {
    node.numbering = sourceNumbering ? cloneValue(sourceNumbering) : undefined;
  });
}

export interface MultiSelectionFieldState<T> {
  mixed: boolean;
  value: T;
}

export interface MultiSelectionStyleSummary {
  count: number;
  quickStyleId: MultiSelectionFieldState<MindMapQuickStyleId | undefined>;
  shape: MultiSelectionFieldState<MindMapNodeShape>;
  background: MultiSelectionFieldState<string>;
  borderColor: MultiSelectionFieldState<string>;
  lineStyle: MultiSelectionFieldState<MindMapNodeLineStyle>;
  borderWidth: MultiSelectionFieldState<number>;
  shadow: MultiSelectionFieldState<boolean>;
  fontFamily: MultiSelectionFieldState<MindMapFontFamily>;
  fontSize: MultiSelectionFieldState<number>;
  bold: MultiSelectionFieldState<boolean>;
  italic: MultiSelectionFieldState<boolean>;
  strikethrough: MultiSelectionFieldState<boolean>;
  underline: MultiSelectionFieldState<boolean>;
  textAlign: MultiSelectionFieldState<MindMapTextAlign>;
  textTransform: MultiSelectionFieldState<MindMapTextTransform>;
  fixedWidth: MultiSelectionFieldState<number | undefined>;
  color: MultiSelectionFieldState<string>;
  localBackground: MultiSelectionFieldState<string | undefined>;
  localBorderColor: MultiSelectionFieldState<string | undefined>;
  localColor: MultiSelectionFieldState<string | undefined>;
}

function summarizeField<T>(values: T[]): MultiSelectionFieldState<T> {
  const first = values[0];
  for (let i = 1; i < values.length; i += 1) {
    if (values[i] !== first) {
      return { mixed: true, value: first };
    }
  }
  return { mixed: false, value: first };
}

/**
 * 解析多选节点集合的共同外观或混合冲突态（对应 Xmind isMultiple 机制）
 */
export function resolveMultiSelectionStyleSummary(
  nodes: MindMapNode[],
  resolveCtx: StyleResolutionContext | ((node: MindMapNode) => StyleResolutionContext)
): MultiSelectionStyleSummary | null {
  if (nodes.length === 0) return null;
  const resolvedList = nodes.map((n) =>
    resolveEffectiveNodeStyle(n, typeof resolveCtx === 'function' ? resolveCtx(n) : resolveCtx)
  );
  return {
    count: nodes.length,
    quickStyleId: summarizeField(resolvedList.map((r) => r.quickStyleId)),
    shape: summarizeField(resolvedList.map((r) => r.shape)),
    background: summarizeField(resolvedList.map((r) => r.background)),
    borderColor: summarizeField(resolvedList.map((r) => r.borderColor)),
    lineStyle: summarizeField(resolvedList.map((r) => r.lineStyle)),
    borderWidth: summarizeField(resolvedList.map((r) => r.borderWidth)),
    shadow: summarizeField(resolvedList.map((r) => r.shadow)),
    fontFamily: summarizeField(resolvedList.map((r) => r.fontFamily)),
    fontSize: summarizeField(resolvedList.map((r) => r.fontSize)),
    bold: summarizeField(resolvedList.map((r) => r.bold)),
    italic: summarizeField(resolvedList.map((r) => r.italic)),
    strikethrough: summarizeField(resolvedList.map((r) => r.strikethrough)),
    underline: summarizeField(resolvedList.map((r) => r.underline)),
    textAlign: summarizeField(resolvedList.map((r) => r.textAlign)),
    textTransform: summarizeField(resolvedList.map((r) => r.textTransform)),
    fixedWidth: summarizeField(resolvedList.map((r) => r.fixedWidth)),
    color: summarizeField(resolvedList.map((r) => r.color)),
    localBackground: summarizeField(nodes.map((n) => n.style?.background)),
    localBorderColor: summarizeField(nodes.map((n) => n.style?.borderColor)),
    localColor: summarizeField(nodes.map((n) => n.style?.color)),
  };
}
