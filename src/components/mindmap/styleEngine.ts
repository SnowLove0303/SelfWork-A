import type {
  MindMapBranchStyle,
  MindMapFillPattern,
  MindMapFontFamily,
  MindMapHistorySnapshot,
  MindMapNode,
  MindMapNodeLineStyle,
  MindMapNodeShape,
  MindMapNodeStyle,
  MindMapQuickStyleId,
  MindMapTextAlign,
} from '../../types/mindmap.ts';
import { EXPANDED_NODE_SHAPES } from './catalogs.ts';
import { cloneValue, findNodeInSnapshot } from './treeOps.ts';

export type MindMapNodeRole = 'central' | 'main' | 'sub' | 'floating' | 'summary';

export interface StyleResolutionContext {
  depth: number;
  isRoot?: boolean;
  isFloatingRoot?: boolean;
  isSummaryTopic?: boolean;
  globalFontFamily?: MindMapFontFamily;
  branchColor?: string;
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
  color: string;
  branchColor?: string;
  branchLineStyle?: MindMapBranchStyle;
  branchLineWidth?: number;
  quickStyleId?: MindMapQuickStyleId;
  handDrawn?: boolean;
  fillPattern?: MindMapFillPattern;
  hasLocalOverride: boolean;
}

export const FONT_FAMILY_OPTIONS: Array<{
  id: MindMapFontFamily;
  label: string;
  css: string;
}> = [
  { id: 'system', label: '默认', css: 'inherit' },
  {
    id: 'sans',
    label: '无衬线',
    css: '"DengXian", "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif',
  },
  {
    id: 'serif',
    label: '衬线体',
    css: '"SimSun", "STSong", "Noto Serif SC", "Songti SC", Georgia, serif',
  },
  {
    id: 'mono',
    label: '等宽体',
    css: '"JetBrains Mono", "Cascadia Mono", Consolas, "FangSong", "STFangsong", monospace',
  },
  {
    id: 'hand',
    label: '手写风',
    css: '"KaiTi", "STKaiti", "Kaiti SC", "Comic Sans MS", cursive',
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
    label: '重要',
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
    id: 'cross-out',
    label: '划掉',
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
  {
    id: 'done-muted',
    label: '已弱化',
    swatchBg: 'rgba(16,185,129,0.14)',
    swatchBorder: '#10B981',
    swatchText: '#A7F3D0',
    style: {
      quickStyleId: 'done-muted',
      background: 'rgba(16,185,129,0.14)',
      borderColor: '#10B981',
      color: '#A7F3D0',
      strikethrough: false,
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

export function getRoleBaselineStyle(
  role: MindMapNodeRole,
  branchColor = '#38BDF8',
  globalFontFamily: MindMapFontFamily = 'system'
): Omit<ResolvedNodeStyle, 'role' | 'quickStyleId' | 'hasLocalOverride'> {
  if (role === 'central') {
    return {
      shape: 'rounded',
      background: 'rgba(56,189,248,0.16)',
      borderColor: branchColor,
      lineStyle: 'solid',
      borderWidth: 2,
      shadow: true,
      fontFamily: globalFontFamily,
      fontSize: 15,
      bold: true,
      italic: false,
      strikethrough: false,
      underline: false,
      textAlign: 'center',
      color: '#E0F2FE',
    };
  }
  if (role === 'main') {
    return {
      shape: 'rounded',
      background: 'rgba(255,255,255,0.07)',
      borderColor: 'rgba(255,255,255,0.18)',
      lineStyle: 'solid',
      borderWidth: 1,
      shadow: false,
      fontFamily: globalFontFamily,
      fontSize: 13,
      bold: true,
      italic: false,
      strikethrough: false,
      underline: false,
      textAlign: 'center',
      color: '#F1F5F9',
    };
  }
  if (role === 'floating') {
    return {
      shape: 'rounded',
      background: 'rgba(139,92,246,0.16)',
      borderColor: 'rgba(167,139,250,0.7)',
      lineStyle: 'solid',
      borderWidth: 1,
      shadow: true,
      fontFamily: globalFontFamily,
      fontSize: 12,
      bold: true,
      italic: false,
      strikethrough: false,
      underline: false,
      textAlign: 'center',
      color: '#EDE9FE',
    };
  }
  if (role === 'summary') {
    return {
      shape: 'rounded',
      background: 'rgba(6,182,212,0.14)',
      borderColor: 'rgba(34,211,238,0.65)',
      lineStyle: 'solid',
      borderWidth: 1,
      shadow: false,
      fontFamily: globalFontFamily,
      fontSize: 12,
      bold: true,
      italic: false,
      strikethrough: false,
      underline: false,
      textAlign: 'center',
      color: '#CFFAFE',
    };
  }
  return {
    shape: 'rounded',
    background: 'rgba(0,0,0,0.40)',
    borderColor: 'rgba(255,255,255,0.12)',
    lineStyle: 'solid',
    borderWidth: 1,
    shadow: false,
    fontFamily: globalFontFamily,
    fontSize: 12,
    bold: false,
    italic: false,
    strikethrough: false,
    underline: false,
    textAlign: 'center',
    color: '#CBD5E1',
  };
}

/**
 * Xmind 四级样式层叠解析器：
 * 1. 全局文档配置 (globalFontFamily / branchColor)
 * 2. 节点角色基线 (central / main / sub / floating / summary)
 * 3. 快速样式预设 (quickStyleId)
 * 4. 节点自身显式局部覆写 (node.style)
 */
export function resolveEffectiveNodeStyle(
  node: MindMapNode,
  ctx: StyleResolutionContext
): ResolvedNodeStyle {
  const role = getNodeRole(ctx);
  const base = getRoleBaselineStyle(
    role,
    ctx.branchColor || '#38BDF8',
    ctx.globalFontFamily ?? 'system'
  );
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
    borderWidth: pick('borderWidth', base.borderWidth),
    shadow: pick('shadow', base.shadow),
    fontFamily: pick('fontFamily', base.fontFamily),
    fontSize: pick('fontSize', base.fontSize),
    bold: pick('bold', base.bold),
    italic: pick('italic', base.italic),
    strikethrough: pick('strikethrough', base.strikethrough),
    underline: pick('underline', base.underline),
    textAlign: pick('textAlign', base.textAlign),
    color: pick('color', base.color),
    branchColor: local.branchColor,
    branchLineStyle: local.branchLineStyle,
    branchLineWidth: local.branchLineWidth,
    quickStyleId: local.quickStyleId,
    handDrawn: local.handDrawn ?? false,
    fillPattern: local.fillPattern ?? 'solid',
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
    'shape',
    'branchColor',
    'branchLineStyle',
    'branchLineWidth',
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
    color: summarizeField(resolvedList.map((r) => r.color)),
    localBackground: summarizeField(nodes.map((n) => n.style?.background)),
    localBorderColor: summarizeField(nodes.map((n) => n.style?.borderColor)),
    localColor: summarizeField(nodes.map((n) => n.style?.color)),
  };
}
