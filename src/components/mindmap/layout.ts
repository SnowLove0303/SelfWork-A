import type {
  MindMapArrowShape,
  MindMapBoundary,
  MindMapBoundaryShape,
  MindMapBranchStyle,
  MindMapCallout,
  MindMapCalloutShape,
  MindMapDocument,
  MindMapNode,
  MindMapNodeLineStyle,
  MindMapStructureType,
  MindMapSummary,
  MindMapSummaryShape,
  NodeLayout,
} from '../../types/mindmap.ts';
import { layoutTreeWithStructure } from './structureLayout.ts';
import {
  computeNodeNumberingEntryMap,
  resolveNumberingFontSize,
  type NodeNumberingEntry,
} from './focusAndFilter.ts';
import { DEFAULT_NUMBERING_GAP, resolveRainbowPalette } from './themeCatalog.ts';
import {
  clampFontScale,
  clampTopicFixedWidth,
  DEFAULT_NODE_WIDTH_POLICY,
  type EffectiveThemeProfile,
  type NodeWidthPolicy,
  getNodeRole,
} from './styleEngine.ts';

export interface TreeConnection {
  id: string;
  from: NodeLayout;
  to: NodeLayout;
  path: string;
  branchStyle?: MindMapBranchStyle;
  color?: string;
  lineStyle?: MindMapNodeLineStyle;
  lineWidth?: number;
  arrowEnd?: MindMapArrowShape;
  tapered?: boolean;
  isDepthOne?: boolean;
}

export interface SummaryLayout {
  id: string;
  hostNodeId: string;
  summary: MindMapSummary;
  bracketPath: string;
  bracketShape: MindMapSummaryShape;
  lineWidth: number;
  bx: number;
  minY: number;
  maxY: number;
  dir: 'left' | 'right';
  topicLayout: NodeLayout;
}

export interface BoundaryLayout {
  id: string;
  hostNodeId: string;
  boundary: MindMapBoundary;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CalloutLayout {
  id: string;
  hostNodeId: string;
  callout: MindMapCallout;
  x: number;
  y: number;
  width: number;
  height: number;
  tailPath: string;
}

export interface MindMapDimensionContext {
  numberingMap?: Map<string, string>;
  numberingEntryMap?: ReadonlyMap<string, NodeNumberingEntry>;
  showTopicCount?: boolean;
  expandAllNotes?: boolean;
  liveTextOverrides?: ReadonlyMap<string, string>;
  themeProfile?: EffectiveThemeProfile;
  /** Canvas global title font scale (absent = 1); multiplied at the font-size resolution point. */
  fontScale?: number;
  /** L1 width bounds; defaults to DEFAULT_NODE_WIDTH_POLICY when omitted. */
  widthPolicy?: NodeWidthPolicy;
}

export interface MindMapLayoutOptions {
  rainbowColors?: string[];
  rainbowBranch?: boolean;
  rainbowPaletteId?: string;
  branchStyle?: MindMapBranchStyle;
  globalBranchLineWidth?: number;
  rootOffset?: { x: number; y: number };
  compactLayout?: boolean;
  taperedBranch?: boolean;
  justifyAlignment?: boolean;
  showTopicCount?: boolean;
  expandAllNotes?: boolean;
  liveTextOverrides?: ReadonlyMap<string, string>;
  themeProfile?: EffectiveThemeProfile;
  fontScale?: number;
  widthPolicy?: NodeWidthPolicy;
}

export interface MindMapLayoutResult {
  layouts: NodeLayout[];
  connections: TreeConnection[];
  summaries: SummaryLayout[];
  boundaries: BoundaryLayout[];
  callouts: CalloutLayout[];
  bounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
  };
}

const SUMMARY_BRACKET_GAP = 18;
const SUMMARY_TOPIC_GAP = 14;
const BOUNDARY_PAD = 12;

export const RAINBOW_COLORS = resolveRainbowPalette();

function resolveLayoutOptions(
  rainbowOrOptions?: string[] | MindMapLayoutOptions
): {
  palette: string[];
  subBranchPalette: string[];
  branchStyle: MindMapBranchStyle;
  globalBranchLineWidth?: number;
  rootOffset: { x: number; y: number };
  levelGap: number;
  siblingGap: number;
  taperedBranch: boolean;
  justifyAlignment: boolean;
} {
  if (Array.isArray(rainbowOrOptions)) {
    return {
      palette: rainbowOrOptions,
      subBranchPalette: rainbowOrOptions.length > 0 ? rainbowOrOptions : RAINBOW_COLORS,
      branchStyle: 'curve',
      rootOffset: { x: 0, y: 0 },
      levelGap: 74,
      siblingGap: 20,
      taperedBranch: false,
      justifyAlignment: false,
    };
  }
  const compact = rainbowOrOptions?.compactLayout === true;
  const namedPalette = resolveRainbowPalette(rainbowOrOptions?.rainbowPaletteId);
  const palette =
    rainbowOrOptions?.rainbowColors !== undefined
      ? rainbowOrOptions.rainbowColors
      : rainbowOrOptions?.rainbowBranch === false
      ? []
      : namedPalette;
  return {
    palette,
    subBranchPalette: namedPalette,
    branchStyle: rainbowOrOptions?.branchStyle ?? 'curve',
    globalBranchLineWidth: rainbowOrOptions?.globalBranchLineWidth,
    rootOffset: rainbowOrOptions?.rootOffset ?? { x: 0, y: 0 },
    levelGap: compact ? 48 : 74,
    siblingGap: compact ? 11 : 20,
    taperedBranch: rainbowOrOptions?.taperedBranch === true,
    justifyAlignment: rainbowOrOptions?.justifyAlignment === true,
  };
}

function resolveLayoutShape(
  node: MindMapNode | undefined,
  depth: number,
  themeProfile?: EffectiveThemeProfile,
  flags?: { isFloatingRoot?: boolean; isSummaryTopic?: boolean }
) {
  if (node?.style?.shape) return node.style.shape;
  if (!themeProfile) return 'rounded';
  const role = getNodeRole({
    depth,
    isRoot: depth === 0 && !flags?.isFloatingRoot,
    isFloatingRoot: flags?.isFloatingRoot,
    isSummaryTopic: flags?.isSummaryTopic,
  });
  return themeProfile.roles[role]?.shape ?? 'rounded';
}

export function getBranchAnchorY(
  l: Pick<NodeLayout, 'y' | 'height' | 'node'> & {
    depth?: number;
    isFloatingRoot?: boolean;
    isSummaryTopic?: boolean;
  },
  themeProfile?: EffectiveThemeProfile
): number {
  const effShape = resolveLayoutShape(l.node, l.depth ?? (l.node.isRoot ? 0 : 1), themeProfile, {
    isFloatingRoot: l.isFloatingRoot,
    isSummaryTopic: l.isSummaryTopic,
  });
  if (effShape === 'underline') {
    return l.y + l.height - 1;
  }
  return l.y + l.height / 2;
}

function getBranchAnchorOffset(
  node: MindMapNode,
  height: number,
  depth = 1,
  themeProfile?: EffectiveThemeProfile,
  flags?: { isFloatingRoot?: boolean; isSummaryTopic?: boolean }
): number {
  const effShape = resolveLayoutShape(node, depth, themeProfile, flags);
  return effShape === 'underline' ? height - 1 : height / 2;
}

export function buildBranchPath(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  branchStyle: MindMapBranchStyle,
  isDepthOne = false
): string {
  const dx = endX - startX;
  const dy = endY - startY;
  if (Math.abs(dy) < 0.5 || branchStyle === 'straight') {
    return `M ${startX} ${startY} L ${endX} ${endY}`;
  }
  if (branchStyle === 'elbow') {
    const midX = startX + dx * 0.42;
    return `M ${startX} ${startY} L ${midX} ${startY} L ${midX} ${endY} L ${endX} ${endY}`;
  }
  if (branchStyle === 'rounded-elbow') {
    const dirX = dx >= 0 ? 1 : -1;
    const dirY = dy >= 0 ? 1 : -1;
    const midX = startX + dx * 0.42;
    const maxR = Math.min(14, Math.abs(dy) / 2, Math.abs(dx) * 0.32);
    if (maxR < 1.5) {
      return `M ${startX} ${startY} L ${midX} ${startY} L ${midX} ${endY} L ${endX} ${endY}`;
    }
    return [
      `M ${startX} ${startY}`,
      `L ${midX - dirX * maxR} ${startY}`,
      `Q ${midX} ${startY} ${midX} ${startY + dirY * maxR}`,
      `L ${midX} ${endY - dirY * maxR}`,
      `Q ${midX} ${endY} ${midX + dirX * maxR} ${endY}`,
      `L ${endX} ${endY}`,
    ].join(' ');
  }
  if (branchStyle === 'step-chamfer') {
    const dirX = dx >= 0 ? 1 : -1;
    const midX = startX + dx * 0.44;
    const chamf = Math.min(18, Math.abs(dx) * 0.24, Math.abs(dy) * 0.48);
    if (chamf < 1.5) {
      return `M ${startX} ${startY} L ${midX} ${startY} L ${midX} ${endY} L ${endX} ${endY}`;
    }
    const x1 = Number((midX - dirX * chamf).toFixed(1));
    const x2 = Number((midX + dirX * chamf).toFixed(1));
    return `M ${startX} ${startY} L ${x1} ${startY} L ${x2} ${endY} L ${endX} ${endY}`;
  }
  if (branchStyle === 'organic-wave') {
    const midX = startX + dx * 0.5;
    const midY = startY + dy * 0.5;
    const swell = Math.max(-16, Math.min(16, dy * 0.26));
    const c1x = Number((startX + dx * 0.24).toFixed(1));
    const c1y = Number((startY - swell * 0.45).toFixed(1));
    const c2x = Number((startX + dx * 0.36).toFixed(1));
    const c2y = Number((midY + swell * 0.35).toFixed(1));
    const c3x = Number((endX - dx * 0.26).toFixed(1));
    const c3y = Number((endY + swell * 0.35).toFixed(1));
    return `M ${startX} ${startY} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${midX.toFixed(1)} ${midY.toFixed(1)} S ${c3x} ${c3y}, ${endX} ${endY}`;
  }
  if (branchStyle === 'arc') {
    const ctrlX = Number((startX + dx * 0.2).toFixed(1));
    return `M ${startX} ${startY} Q ${ctrlX} ${endY} ${endX} ${endY}`;
  }
  const c1Factor = isDepthOne ? 0.36 : 0.48;
  const c2Factor = 0.48;
  const c1x = startX + dx * c1Factor;
  const c2x = endX - dx * c2Factor;
  return `M ${startX} ${startY} C ${c1x} ${startY}, ${c2x} ${endY}, ${endX} ${endY}`;
}

export function estimateTextWidth(title: string, fontSize: number, bold: boolean): number {
  let units = 0;
  for (let i = 0; i < title.length; i++) {
    units += title.charCodeAt(i) > 0x7f ? 1.02 : 0.62;
  }
  const weightFactor = bold ? 1.06 : 1;
  return Math.max(48, Math.ceil(units * fontSize * weightFactor));
}

function hasDescendantTodos(node?: MindMapNode): boolean {
  if (!node?.children || node.children.length === 0) return false;
  for (const ch of node.children) {
    if (ch.todo || hasDescendantTodos(ch)) return true;
  }
  return false;
}

export function getNodeDimensions(
  depth: number,
  title: string,
  node?: MindMapNode,
  dimCtx?: MindMapDimensionContext
): { width: number; height: number } {
  const effectiveTitle =
    node && dimCtx?.liveTextOverrides?.has(node.id)
      ? dimCtx.liveTextOverrides.get(node.id)!
      : title;
  const defaultFontSize = depth === 0 ? 16 : depth === 1 ? 14 : 12;
  const baseFontSize = node?.style?.fontSize ?? defaultFontSize;
  const fontScale = clampFontScale(dimCtx?.fontScale);
  const fontSize = Math.round(baseFontSize * fontScale * 100) / 100;
  const isBold = node?.style?.bold ?? depth <= 1;
  const fontFactor = node?.style?.fontFamily === 'mono' ? 1.06 : 1;
  const textW = Math.ceil(estimateTextWidth(effectiveTitle, fontSize, isBold) * fontFactor);

  const markerCount = node?.markers?.length ?? 0;
  const hasTodo = Boolean(node?.todo);
  const hasPriority = Boolean(node?.task?.priority);
  const numberingEntry = node ? dimCtx?.numberingEntryMap?.get(node.id) : undefined;
  const numberingLabel =
    numberingEntry?.label ?? (node ? dimCtx?.numberingMap?.get(node.id) : undefined);
  const numberingGap = numberingEntry?.gap ?? DEFAULT_NUMBERING_GAP;
  let numberingTextW = 0;
  if (numberingLabel) {
    const numFontSize = resolveNumberingFontSize(fontSize, numberingLabel);
    for (let i = 0; i < numberingLabel.length; i += 1) {
      numberingTextW += (numberingLabel.charCodeAt(i) > 0x7f ? 1.04 : 0.64) * numFontSize;
    }
  }
  const numberingW = numberingLabel ? Math.ceil(numberingTextW + numberingGap + 4) : 0;
  const hasNote = Boolean(node?.note && node.note.trim().length > 0);
  const hasLink = Boolean(
    (node?.link && node.link.trim().length > 0) ||
      (node?.topicLinkId && node.topicLinkId.trim().length > 0)
  );
  const hasAttachments = Boolean(node?.attachments && node.attachments.length > 0);
  const hasTaskInfo = Boolean(node?.task && (node.task.endDate || node.task.progress !== undefined));
  const hasTodoRollup = Boolean(hasDescendantTodos(node));
  const hasTopicCountPill = Boolean(
    dimCtx?.showTopicCount && node && !node.collapsed && node.children && node.children.length > 0
  );

  const hasSticker = Boolean(node?.sticker && node.sticker.trim().length > 0);
  const hasCrossSheet = Boolean(node?.crossSheetLink?.sheetId);
  const hasLocalPath = Boolean(node?.localPath && node.localPath.trim().length > 0);

  const leftExtraW =
    (hasSticker ? 24 : 0) +
    (hasTodo ? 22 : 0) +
    (hasPriority ? 26 : 0) +
    numberingW +
    (markerCount > 0 ? markerCount * 28 + 8 : 0);
  const rightExtraW =
    (hasNote ? 20 : 0) +
    (hasLink ? 20 : 0) +
    (hasCrossSheet ? 26 : 0) +
    (hasLocalPath ? 22 : 0) +
    (hasAttachments ? 20 : 0) +
    (hasTopicCountPill ? 24 : 0);
  const shape = resolveLayoutShape(node, depth, dimCtx?.themeProfile);
  const shapeExtraW =
    shape === 'diamond' || shape === 'star' || shape === 'heart'
      ? 36
      : shape === 'parallelogram' ||
          shape === 'hexagon' ||
          shape === 'arrow-right' ||
          shape === 'trapezoid' ||
          shape === 'waterdrop'
      ? 24
      : shape === 'ellipse' || shape === 'cloud' || shape === 'shield' || shape === 'curly-box'
      ? 22
      : shape === 'octagon' ||
          shape === 'folded-note' ||
          shape === 'circle-badge' ||
          shape === 'quote' ||
          shape === 'multi-doc'
      ? 18
      : shape === 'document'
      ? 10
      : 0;
  const shapeExtraH =
    shape === 'diamond' || shape === 'star' || shape === 'heart'
      ? 14
      : shape === 'database' || shape === 'cloud' || shape === 'shield' || shape === 'multi-doc'
      ? 8
      : shape === 'bookmark' || shape === 'speech' || shape === 'document'
      ? 6
      : 0;

  const minBaseW = depth === 0 ? 148 : depth === 1 ? 124 : 100;
  const padW = (depth === 0 ? 54 : depth === 1 ? 42 : 32) + shapeExtraW;
  const widthPolicy = dimCtx?.widthPolicy ?? DEFAULT_NODE_WIDTH_POLICY;
  const fixedW = clampTopicFixedWidth(node?.style?.fixedWidth, widthPolicy);
  const maxCardW = fixedW ?? widthPolicy.defaultMaxWidth;
  const caseFactor = node?.style?.textTransform === 'uppercase' ? 1.05 : 1;

  const lines = (effectiveTitle || ' ').split('\n');
  /** Estimated wrapped width of one explicit segment at this node's font. */
  const segmentWidth = (ln: string) =>
    Math.ceil(estimateTextWidth(ln, fontSize, isBold) * fontFactor * caseFactor);
  const titleSegWidths = lines.map(segmentWidth);
  const longestLineW = Math.max(...titleSegWidths);

  const imageW = node?.image ? Math.min(200, Math.max(60, node.image.width)) : 0;
  const imageH = node?.image ? Math.min(130, Math.max(36, node.image.height)) + 8 : 0;
  const eqH = node?.equation && node.equation.trim().length > 0 ? 28 : 0;
  const eqW = node?.equation && node.equation.trim().length > 0 ? 150 : 0;
  const labelCount = node?.labels?.length ?? 0;
  const labelsH = labelCount > 0 ? Math.max(1, Math.ceil(labelCount / 3)) * 19 : 0;
  const taskRowH = hasTaskInfo || hasTodoRollup ? 18 : 0;


  // The expanded note must be measured at the node's FINAL width, not at
  // the policy ceiling: a short-title node is narrow, so its note wraps to
  // far more lines than a ceiling-width estimate predicts (MM-05 overflow).
  // When unfixed, the longest note line also widens the node (capped by the
  // same policy ceiling) so expanded notes stay readable instead of
  // becoming a tall tower. Note typography: 10px, ~14px line height,
  // 12px slot padding; +12 covers slot padding/border and the flex gap.
  const expandNote = Boolean(dimCtx?.expandAllNotes && hasNote);
  const noteLineWidths = expandNote
    ? (node?.note ?? '').split('\n').map((ln) => Math.ceil(estimateTextWidth(ln, 10, false)))
    : [];
  const longestNoteW = noteLineWidths.length > 0 ? Math.max(...noteLineWidths) : 0;

  const contentW = Math.max(
    longestLineW + padW + leftExtraW + rightExtraW,
    imageW + 24,
    eqW + 24,
    expandNote ? longestNoteW + padW + 12 : 0
  );
  void textW;

  // Same-width derivation: the reported width is the width the wrapped
  // line counts (title and expanded note) were measured against, so
  // displayed height always matches the box.
  const finalWidth = fixedW ?? Math.min(maxCardW, Math.max(minBaseW, contentW));
  // Title wrapping must be re-measured at final width too: an expanded
  // note can widen the node beyond the width used for the first pass.
  const baseHeight = depth === 0 ? 44 : depth === 1 ? 38 : 32;
  const finalInnerW = Math.max(40, finalWidth - padW - leftExtraW - rightExtraW);
  let finalVisualLines = 0;
  for (const lw of titleSegWidths) {
    finalVisualLines += Math.max(1, Math.ceil(lw / finalInnerW));
  }
  const multiLineExtraH = Math.max(0, finalVisualLines - 1) * Math.round(fontSize * 1.42);
  const titleRowH = Math.max(baseHeight, Math.round(fontSize * 1.9 + 12)) + shapeExtraH + multiLineExtraH;
  let expandedNoteH = 0;
  if (expandNote) {
    const noteInnerW = Math.max(40, finalWidth - padW - 12);
    let noteVisualLines = 0;
    for (const nw of noteLineWidths) {
      noteVisualLines += Math.max(1, Math.ceil(nw / noteInnerW));
    }
    expandedNoteH = noteVisualLines * 14 + 12;
  }

  const totalH = titleRowH + imageH + eqH + labelsH + taskRowH + expandedNoteH;

  return {
    width: finalWidth,
    height: totalH,
  };
}

function measureSubtreeHeight(
  node: MindMapNode,
  depth: number,
  siblingGap: number,
  dimCtx?: MindMapDimensionContext
): number {
  const { height } = getNodeDimensions(depth, node.title, node, dimCtx);
  if (node.collapsed || !node.children || node.children.length === 0) {
    return height;
  }

  let childrenHeightSum = 0;
  for (let i = 0; i < node.children.length; i++) {
    childrenHeightSum += measureSubtreeHeight(node.children[i], depth + 1, siblingGap, dimCtx);
  }
  childrenHeightSum += (node.children.length - 1) * siblingGap;

  return Math.max(height, childrenHeightSum);
}

function collectSubtreeLayouts(
  node: MindMapNode,
  byId: Map<string, NodeLayout>,
  sideFilter?: 'left' | 'right'
): NodeLayout[] {
  const out: NodeLayout[] = [];
  const walk = (cur: MindMapNode) => {
    const l = byId.get(cur.id);
    if (!l) return;
    if (sideFilter && l.side && l.side !== sideFilter) return;
    out.push(l);
    if (!cur.collapsed && cur.children) {
      cur.children.forEach(walk);
    }
  };
  walk(node);
  return out;
}

export function buildCloudBoundaryPath(width: number, height: number): string {
  const w = Math.max(10, Number.isFinite(width) ? width : 10);
  const h = Math.max(8, Number.isFinite(height) ? height : 8);
  const minDim = Math.min(w, h);
  const pitch = minDim >= 32 ? 24 : Math.max(6, minDim * 0.85);
  const amp = minDim >= 32 ? 7 : Number(Math.max(1.2, Math.min(7, minDim * 0.2)).toFixed(2));
  const segsX = Math.max(2, Math.round(w / pitch));
  const segsY = Math.max(2, Math.round(h / pitch));
  const stepX = w / segsX;
  const stepY = h / segsY;

  const parts: string[] = ['M 0 0'];
  for (let i = 0; i < segsX; i++) {
    const x1 = i * stepX;
    const x2 = (i + 1) * stepX;
    const mx = (x1 + x2) / 2;
    parts.push(`Q ${mx.toFixed(1)} ${(-amp).toFixed(1)} ${x2.toFixed(1)} 0`);
  }
  for (let i = 0; i < segsY; i++) {
    const y1 = i * stepY;
    const y2 = (i + 1) * stepY;
    const my = (y1 + y2) / 2;
    parts.push(`Q ${(w + amp).toFixed(1)} ${my.toFixed(1)} ${w.toFixed(1)} ${y2.toFixed(1)}`);
  }
  for (let i = 0; i < segsX; i++) {
    const x1 = w - i * stepX;
    const x2 = w - (i + 1) * stepX;
    const mx = (x1 + x2) / 2;
    parts.push(`Q ${mx.toFixed(1)} ${(h + amp).toFixed(1)} ${x2.toFixed(1)} ${h.toFixed(1)}`);
  }
  for (let i = 0; i < segsY; i++) {
    const y1 = h - i * stepY;
    const y2 = h - (i + 1) * stepY;
    const my = (y1 + y2) / 2;
    parts.push(`Q ${(-amp).toFixed(1)} ${my.toFixed(1)} 0 ${y2.toFixed(1)}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

export interface BoundaryOutlineGeometry {
  outer: string;
  inner?: string;
  closed: boolean;
}

function buildRoundedRectPath(x: number, y: number, w: number, h: number, r: number): string {
  const cr = Math.max(0, Math.min(r, w / 2, h / 2));
  if (cr <= 0.1) {
    return `M ${x} ${y} H ${(x + w).toFixed(1)} V ${(y + h).toFixed(1)} H ${x} Z`;
  }
  const x2 = x + w;
  const y2 = y + h;
  return [
    `M ${(x + cr).toFixed(1)} ${y.toFixed(1)}`,
    `H ${(x2 - cr).toFixed(1)}`,
    `Q ${x2.toFixed(1)} ${y.toFixed(1)} ${x2.toFixed(1)} ${(y + cr).toFixed(1)}`,
    `V ${(y2 - cr).toFixed(1)}`,
    `Q ${x2.toFixed(1)} ${y2.toFixed(1)} ${(x2 - cr).toFixed(1)} ${y2.toFixed(1)}`,
    `H ${(x + cr).toFixed(1)}`,
    `Q ${x.toFixed(1)} ${y2.toFixed(1)} ${x.toFixed(1)} ${(y2 - cr).toFixed(1)}`,
    `V ${(y + cr).toFixed(1)}`,
    `Q ${x.toFixed(1)} ${y.toFixed(1)} ${(x + cr).toFixed(1)} ${y.toFixed(1)}`,
    'Z',
  ].join(' ');
}

/**
 * Pure L2 SSOT boundary outline path generator covering all 8 MindMapBoundaryShape variants.
 * Shared across Canvas boundary rendering, miniature glyphs, and High-Fidelity SVG export.
 */
export function buildBoundaryOutlinePath(
  shape: MindMapBoundaryShape,
  width: number,
  height: number
): BoundaryOutlineGeometry {
  const w = Math.max(16, Number.isFinite(width) ? width : 16);
  const h = Math.max(12, Number.isFinite(height) ? height : 12);

  if (shape === 'cloud') {
    return { outer: buildCloudBoundaryPath(w, h), closed: true };
  }
  if (shape === 'chamfer') {
    const c = Number(Math.min(14, w * 0.22, h * 0.22).toFixed(1));
    return {
      outer: `M ${c} 0 H ${(w - c).toFixed(1)} L ${w.toFixed(1)} ${c} V ${(h - c).toFixed(1)} L ${(w - c).toFixed(1)} ${h.toFixed(1)} H ${c} L 0 ${(h - c).toFixed(1)} V ${c} Z`,
      closed: true,
    };
  }
  if (shape === 'bracket') {
    const leg = Number(Math.min(16, w * 0.24).toFixed(1));
    return {
      outer: `M ${leg} 0 H 0 V ${h.toFixed(1)} H ${leg} M ${(w - leg).toFixed(1)} 0 H ${w.toFixed(1)} V ${h.toFixed(1)} H ${(w - leg).toFixed(1)}`,
      closed: false,
    };
  }
  if (shape === 'wave') {
    const minDim = Math.min(w, h);
    const pitch = minDim >= 28 ? 18 : Math.max(5, minDim * 0.65);
    const amp = minDim >= 28 ? 3.2 : Number(Math.max(0.9, Math.min(3.2, minDim * 0.14)).toFixed(2));
    const segsX = Math.max(2, Math.round(w / pitch));
    const segsY = Math.max(2, Math.round(h / pitch));
    const stepX = w / segsX;
    const stepY = h / segsY;
    const parts: string[] = ['M 0 0'];
    for (let i = 0; i < segsX; i++) {
      const mx = (i + 0.5) * stepX;
      const x2 = (i + 1) * stepX;
      const sign = i % 2 === 0 ? -amp : amp;
      parts.push(`Q ${mx.toFixed(1)} ${sign.toFixed(1)} ${x2.toFixed(1)} 0`);
    }
    for (let i = 0; i < segsY; i++) {
      const my = (i + 0.5) * stepY;
      const y2 = (i + 1) * stepY;
      const sign = i % 2 === 0 ? amp : -amp;
      parts.push(`Q ${(w + sign).toFixed(1)} ${my.toFixed(1)} ${w.toFixed(1)} ${y2.toFixed(1)}`);
    }
    for (let i = 0; i < segsX; i++) {
      const mx = w - (i + 0.5) * stepX;
      const x2 = w - (i + 1) * stepX;
      const sign = i % 2 === 0 ? amp : -amp;
      parts.push(`Q ${mx.toFixed(1)} ${(h + sign).toFixed(1)} ${x2.toFixed(1)} ${h.toFixed(1)}`);
    }
    for (let i = 0; i < segsY; i++) {
      const my = h - (i + 0.5) * stepY;
      const y2 = h - (i + 1) * stepY;
      const sign = i % 2 === 0 ? -amp : amp;
      parts.push(`Q ${sign.toFixed(1)} ${my.toFixed(1)} 0 ${y2.toFixed(1)}`);
    }
    parts.push('Z');
    return { outer: parts.join(' '), closed: true };
  }
  if (shape === 'double') {
    const inset = Math.min(4.5, w * 0.14, h * 0.18);
    return {
      outer: buildRoundedRectPath(0, 0, w, h, 8),
      inner:
        w > inset * 3 && h > inset * 3
          ? buildRoundedRectPath(inset, inset, w - inset * 2, h - inset * 2, Math.max(2, 8 - inset))
          : undefined,
      closed: true,
    };
  }
  if (shape === 'rect') {
    return { outer: buildRoundedRectPath(0, 0, w, h, 0), closed: true };
  }
  if (shape === 'pill') {
    return { outer: buildRoundedRectPath(0, 0, w, h, Math.min(w, h) / 2), closed: true };
  }
  return { outer: buildRoundedRectPath(0, 0, w, h, 12), closed: true };
}

/**
 * Pure L2 SSOT callout outline path generator covering all 6 MindMapCalloutShape variants.
 * Shared across Canvas callout rendering, Theme Editor preview, miniature glyphs, and High-Fidelity SVG export.
 */
export function buildCalloutOutlinePath(
  shape: MindMapCalloutShape,
  width: number,
  height: number
): string {
  const w = Math.max(12, Number.isFinite(width) ? width : 12);
  const h = Math.max(8, Number.isFinite(height) ? height : 8);

  if (shape === 'cloud') {
    return buildCloudBoundaryPath(w, h);
  }
  if (shape === 'chamfer') {
    const c = Number(Math.min(8, h * 0.34, w * 0.16).toFixed(1));
    return `M ${c} 0 H ${(w - c).toFixed(1)} L ${w.toFixed(1)} ${c} V ${(h - c).toFixed(1)} L ${(w - c).toFixed(1)} ${h.toFixed(1)} H ${c} L 0 ${(h - c).toFixed(1)} V ${c} Z`;
  }
  if (shape === 'flag') {
    const notch = Number(Math.max(4, w - Math.min(10, h * 0.38, w * 0.25)).toFixed(1));
    return `M 0 0 H ${w.toFixed(1)} L ${notch} ${(h / 2).toFixed(1)} L ${w.toFixed(1)} ${h.toFixed(1)} H 0 Z`;
  }
  if (shape === 'rect') {
    return buildRoundedRectPath(0, 0, w, h, 1.5);
  }
  if (shape === 'rounded') {
    return buildRoundedRectPath(0, 0, w, h, Math.min(8, h * 0.35));
  }
  return buildRoundedRectPath(0, 0, w, h, h / 2);
}

function buildSummaryBracketPath(
  bx: number,
  minY: number,
  maxY: number,
  dir: 'right' | 'left',
  shape: MindMapSummaryShape = 'brace'
): string {
  const topY = minY + 4;
  const botY = Math.max(topY + 12, maxY - 4);
  const midY = (topY + botY) / 2;
  const s = dir === 'right' ? 1 : -1;
  if (shape === 'square') {
    return `M ${bx - 6 * s} ${topY} L ${bx + 2 * s} ${topY} L ${bx + 2 * s} ${botY} L ${bx - 6 * s} ${botY} M ${bx + 2 * s} ${midY} L ${bx + 8 * s} ${midY}`;
  }
  if (shape === 'straight') {
    return `M ${bx - 6 * s} ${topY} L ${bx + 8 * s} ${midY} L ${bx - 6 * s} ${botY}`;
  }
  return `M ${bx - 6 * s} ${topY} C ${bx + 2 * s} ${topY}, ${bx - 2 * s} ${midY}, ${bx + 8 * s} ${midY} M ${bx - 6 * s} ${botY} C ${bx + 2 * s} ${botY}, ${bx - 2 * s} ${midY}, ${bx + 8 * s} ${midY}`;
}

interface InternalLayoutParams {
  levelGap: number;
  siblingGap: number;
  taperedBranch: boolean;
  globalBranchLineWidth?: number;
  subBranchPalette: string[];
  justifyAlignment?: boolean;
  dimCtx?: MindMapDimensionContext;
}

interface InheritedBranchStyle {
  color?: string;
  branchStyle?: MindMapBranchStyle;
  lineWidth?: number;
  lineStyle?: MindMapNodeLineStyle;
  arrowEnd?: MindMapArrowShape;
}

interface PendingEdge {
  from: NodeLayout;
  to: NodeLayout;
  dir: 'right' | 'left';
  branchStyle: MindMapBranchStyle;
  color?: string;
  lineStyle?: MindMapNodeLineStyle;
  lineWidth?: number;
  arrowEnd?: MindMapArrowShape;
  tapered: boolean;
  isDepthOne: boolean;
}

interface SubtreePlaceResult {
  rootLayout: NodeLayout;
  subtreeHeight: number;
  subtreeLayouts: NodeLayout[];
  pendingEdges: PendingEdge[];
}

function finalizePendingEdges(
  pendingEdges: PendingEdge[],
  outConnections: TreeConnection[],
  themeProfile?: EffectiveThemeProfile
): void {
  for (const edge of pendingEdges) {
    const startPtX = edge.dir === 'right' ? edge.from.x + edge.from.width : edge.from.x;
    const startPtY = getBranchAnchorY(edge.from, themeProfile);
    const endPtX = edge.dir === 'right' ? edge.to.x : edge.to.x + edge.to.width;
    const endPtY = getBranchAnchorY(edge.to, themeProfile);
    outConnections.push({
      id: `conn-${edge.from.node.id}-${edge.to.node.id}`,
      from: edge.from,
      to: edge.to,
      path: buildBranchPath(
        startPtX,
        startPtY,
        endPtX,
        endPtY,
        edge.branchStyle,
        edge.isDepthOne
      ),
      branchStyle: edge.branchStyle,
      color: edge.color,
      lineStyle: edge.lineStyle,
      lineWidth: edge.lineWidth,
      arrowEnd: edge.arrowEnd,
      tapered: edge.tapered,
      isDepthOne: edge.isDepthOne,
    });
  }
}

/**
 * Pure L2 Level-Justified Alignment post-pass (Xmind "Justify Topic Alignment" parity).
 * Unifies column widths and monotonic depth x-origins per horizontal side, then updates edge paths.
 */
export function applyJustifyLevelAlignment(
  layouts: NodeLayout[],
  connections: TreeConnection[],
  levelGap: number,
  themeProfile?: EffectiveThemeProfile
): void {
  const rootL = layouts.find((l) => l.depth === 0 && !l.isFloatingRoot && !l.isSummaryTopic);
  if (!rootL) return;

  for (const side of ['right', 'left'] as const) {
    const maxWByDepth = new Map<number, number>();
    for (const l of layouts) {
      if (l.depth < 1 || l.isFloatingRoot || l.floatingId || l.isSummaryTopic) continue;
      if (l.side !== side) continue;
      const cur = maxWByDepth.get(l.depth) ?? 0;
      if (l.width > cur) maxWByDepth.set(l.depth, l.width);
    }
    if (maxWByDepth.size === 0) continue;

    const depths = Array.from(maxWByDepth.keys()).sort((a, b) => a - b);
    const xOriginByDepth = new Map<number, number>();
    let cursorX = side === 'right' ? rootL.x + rootL.width + levelGap : rootL.x - levelGap;
    for (const d of depths) {
      const colW = maxWByDepth.get(d)!;
      if (side === 'right') {
        xOriginByDepth.set(d, cursorX);
        cursorX += colW + levelGap;
      } else {
        xOriginByDepth.set(d, cursorX - colW);
        cursorX -= colW + levelGap;
      }
    }

    for (const l of layouts) {
      if (l.depth < 1 || l.isFloatingRoot || l.floatingId || l.isSummaryTopic) continue;
      if (l.side !== side) continue;
      const colW = maxWByDepth.get(l.depth);
      const colX = xOriginByDepth.get(l.depth);
      if (colW !== undefined && colX !== undefined) {
        l.x = colX;
        l.width = colW;
      }
    }
  }

  for (const conn of connections) {
    if (conn.from.floatingId || conn.to.floatingId || conn.to.isSummaryTopic) continue;
    const dir = conn.to.side === 'left' ? 'left' : 'right';
    const sx = dir === 'right' ? conn.from.x + conn.from.width : conn.from.x;
    const sy = getBranchAnchorY(conn.from, themeProfile);
    const ex = dir === 'right' ? conn.to.x : conn.to.x + conn.to.width;
    const ey = getBranchAnchorY(conn.to, themeProfile);
    conn.path = buildBranchPath(sx, sy, ex, ey, conn.branchStyle ?? 'curve', Boolean(conn.isDepthOne));
  }
}

function placeSubtreeRelative(
  node: MindMapNode,
  depth: number,
  startX: number,
  dir: 'right' | 'left',
  branchStyle: MindMapBranchStyle,
  palette: string[],
  params: InternalLayoutParams,
  inherited: InheritedBranchStyle = {},
  extraFlags?: { isSummaryTopic?: boolean; isFloatingRoot?: boolean; floatingId?: string }
): SubtreePlaceResult {
  const { width, height } = getNodeDimensions(depth, node.title, node, params.dimCtx);
  const nodeX = dir === 'right' ? startX : startX - width;
  const isCollapsed = node.collapsed === true;
  const children = !isCollapsed && node.children ? node.children : [];

  const currentLayout: NodeLayout = {
    node,
    x: nodeX,
    y: 0,
    width,
    height,
    depth,
    isCollapsed,
    side: depth === 0 ? undefined : dir,
    ...(extraFlags ?? {}),
  };

  if (children.length === 0) {
    return {
      rootLayout: currentLayout,
      subtreeHeight: height,
      subtreeLayouts: [currentLayout],
      pendingEdges: [],
    };
  }

  const selfInherited: InheritedBranchStyle =
    depth === 0
      ? {
          color: inherited.color ?? node.style?.branchColor,
          branchStyle: inherited.branchStyle ?? node.style?.branchLineStyle,
          lineWidth: inherited.lineWidth ?? node.style?.branchLineWidth,
          lineStyle: inherited.lineStyle ?? node.style?.branchLinePattern,
          arrowEnd: inherited.arrowEnd ?? node.style?.branchArrowEnd,
        }
      : inherited;

  const nextStartX =
    dir === 'right' ? nodeX + width + params.levelGap : nodeX - params.levelGap;
  let cursorY = 0;
  const childResults: Array<{
    res: SubtreePlaceResult;
    edgeColor?: string;
    edgeBranchStyle: MindMapBranchStyle;
    edgeLineWidth?: number;
    edgeLineStyle?: MindMapNodeLineStyle;
    edgeArrowEnd?: MindMapArrowShape;
  }> = [];
  const localMultiColors = node.style?.multiBranchColors === true && params.subBranchPalette.length > 0;

  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    const slotRainbowColor =
      depth === 0 && !extraFlags?.isSummaryTopic && palette.length > 0
        ? palette[i % palette.length]
        : localMultiColors
        ? params.subBranchPalette[i % params.subBranchPalette.length]
        : undefined;
    const edgeColor =
      child.style?.branchColor ?? (localMultiColors ? slotRainbowColor : selfInherited.color ?? slotRainbowColor);
    const cascadedBranchStyle = child.style?.branchLineStyle ?? selfInherited.branchStyle;
    const edgeBranchStyle = cascadedBranchStyle ?? branchStyle;
    const edgeLineWidth = child.style?.branchLineWidth ?? selfInherited.lineWidth;
    const edgeLineStyle = child.style?.branchLinePattern ?? selfInherited.lineStyle;
    const edgeArrowEnd = child.style?.branchArrowEnd ?? selfInherited.arrowEnd;
    const childInherited: InheritedBranchStyle = {
      color: edgeColor,
      branchStyle: cascadedBranchStyle,
      lineWidth: edgeLineWidth,
      lineStyle: edgeLineStyle,
      arrowEnd: edgeArrowEnd,
    };
    const res = placeSubtreeRelative(
      child,
      depth + 1,
      nextStartX,
      dir,
      branchStyle,
      palette,
      params,
      childInherited,
      extraFlags?.floatingId ? { floatingId: extraFlags.floatingId } : undefined
    );
    for (const l of res.subtreeLayouts) {
      l.y += cursorY;
    }
    res.rootLayout.parentId = node.id;
    childResults.push({
      res,
      edgeColor,
      edgeBranchStyle,
      edgeLineWidth,
      edgeLineStyle,
      edgeArrowEnd,
    });
    cursorY += res.subtreeHeight + params.siblingGap;
  }

  const childrenTotalH = cursorY - params.siblingGap;
  const firstAnchorY = getBranchAnchorY(childResults[0].res.rootLayout, params.dimCtx?.themeProfile);
  const lastAnchorY = getBranchAnchorY(
    childResults[childResults.length - 1].res.rootLayout,
    params.dimCtx?.themeProfile
  );
  const anchorRelY = (firstAnchorY + lastAnchorY) / 2;
  const parentAnchorOffset = getBranchAnchorOffset(
    node,
    height,
    depth,
    params.dimCtx?.themeProfile,
    extraFlags
  );
  const parentRelY = anchorRelY - parentAnchorOffset;

  const minRelY = Math.min(0, parentRelY);
  const maxRelY = Math.max(childrenTotalH, parentRelY + height);
  const shiftFromMin = -minRelY;

  currentLayout.y = parentRelY + shiftFromMin;
  const subtreeLayouts: NodeLayout[] = [currentLayout];
  const pendingEdges: PendingEdge[] = [];

  for (let i = 0; i < childResults.length; i++) {
    const {
      res,
      edgeColor,
      edgeBranchStyle,
      edgeLineWidth,
      edgeLineStyle,
      edgeArrowEnd,
    } = childResults[i];
    for (const l of res.subtreeLayouts) {
      l.y += shiftFromMin;
      subtreeLayouts.push(l);
    }
    pendingEdges.push({
      from: currentLayout,
      to: res.rootLayout,
      dir,
      branchStyle: edgeBranchStyle,
      color: edgeColor,
      lineStyle: edgeLineStyle,
      lineWidth: edgeLineWidth,
      arrowEnd: edgeArrowEnd,
      tapered: params.taperedBranch,
      isDepthOne: depth === 0 && !extraFlags?.isSummaryTopic,
    });
    pendingEdges.push(...res.pendingEdges);
  }

  return {
    rootLayout: currentLayout,
    subtreeHeight: maxRelY - minRelY,
    subtreeLayouts,
    pendingEdges,
  };
}

function layoutTreeSubtree(
  node: MindMapNode,
  depth: number,
  startX: number,
  startY: number,
  dir: 'right' | 'left',
  branchStyle: MindMapBranchStyle,
  palette: string[],
  layouts: NodeLayout[],
  connections: TreeConnection[],
  params: InternalLayoutParams,
  parentLayout?: NodeLayout,
  branchColor?: string,
  extraFlags?: { isSummaryTopic?: boolean; isFloatingRoot?: boolean; floatingId?: string }
): NodeLayout {
  const placed = placeSubtreeRelative(
    node,
    depth,
    startX,
    dir,
    branchStyle,
    palette,
    params,
    {
      color: node.style?.branchColor ?? branchColor,
      branchStyle: node.style?.branchLineStyle,
      lineWidth: node.style?.branchLineWidth,
      lineStyle: node.style?.branchLinePattern,
      arrowEnd: node.style?.branchArrowEnd,
    },
    extraFlags
  );
  for (const l of placed.subtreeLayouts) {
    l.y += startY;
    layouts.push(l);
  }
  if (parentLayout) {
    placed.rootLayout.parentId = parentLayout.node.id;
    placed.pendingEdges.unshift({
      from: parentLayout,
      to: placed.rootLayout,
      dir,
      branchStyle: node.style?.branchLineStyle ?? branchStyle,
      color: node.style?.branchColor ?? branchColor,
      lineStyle: node.style?.branchLinePattern,
      lineWidth: node.style?.branchLineWidth,
      arrowEnd: node.style?.branchArrowEnd,
      tapered: params.taperedBranch,
      isDepthOne: depth === 1 && !extraFlags?.isSummaryTopic,
    });
  }
  finalizePendingEdges(placed.pendingEdges, connections, params.dimCtx?.themeProfile);
  return placed.rootLayout;
}

function decorateTreesWithOverlays(
  roots: Array<{ node: MindMapNode; defaultSide: 'right' | 'left'; floatingId?: string }>,
  layouts: NodeLayout[],
  connections: TreeConnection[],
  branchStyle: MindMapBranchStyle,
  palette: string[],
  params: InternalLayoutParams
): {
  summaries: SummaryLayout[];
  boundaries: BoundaryLayout[];
  callouts: CalloutLayout[];
} {
  const byId = new Map<string, NodeLayout>();
  for (const l of layouts) byId.set(l.node.id, l);

  const summaries: SummaryLayout[] = [];
  const boundaries: BoundaryLayout[] = [];

  const processNodeOverlays = (node: MindMapNode, depth: number, floatingId?: string) => {
    const hostLayout = byId.get(node.id);
    if (!hostLayout) return;

    const children = node.children ?? [];

    // 1. 先计算外框 Boundaries（使后续概要括号能精确外移避让，不穿框重叠）
    if (node.boundaries && node.boundaries.length > 0) {
      for (const b of node.boundaries) {
        const covered: NodeLayout[] = [];
        if (b.rangeType === 'parent') {
          covered.push(...collectSubtreeLayouts(node, byId));
        } else if (!node.collapsed && children.length > 0) {
          const startIdx = Math.max(0, Math.min(b.rangeStart, children.length - 1));
          const endIdx = Math.max(startIdx, Math.min(b.rangeEnd, children.length - 1));
          for (let i = startIdx; i <= endIdx; i++) {
            covered.push(...collectSubtreeLayouts(children[i], byId));
          }
        }
        if (covered.length === 0) continue;

        let bMinX = Infinity;
        let bMinY = Infinity;
        let bMaxX = -Infinity;
        let bMaxY = -Infinity;
        for (const l of covered) {
          if (l.x < bMinX) bMinX = l.x;
          if (l.y < bMinY) bMinY = l.y;
          if (l.x + l.width > bMaxX) bMaxX = l.x + l.width;
          if (l.y + l.height > bMaxY) bMaxY = l.y + l.height;
        }

        const topPad = b.title ? BOUNDARY_PAD + 6 : BOUNDARY_PAD;
        boundaries.push({
          id: b.id,
          hostNodeId: node.id,
          boundary: b,
          x: bMinX - BOUNDARY_PAD,
          y: bMinY - topPad,
          width: bMaxX - bMinX + BOUNDARY_PAD * 2,
          height: bMaxY - bMinY + topPad + BOUNDARY_PAD,
        });
      }
    }

    // 2. 再计算概要 Summaries（检测重叠外框并自动外移避让）
    if (!node.collapsed && node.summaries && node.summaries.length > 0 && children.length > 0) {
      for (const s of node.summaries) {
        const startIdx = Math.max(0, Math.min(s.rangeStart, children.length - 1));
        const endIdx = Math.max(startIdx, Math.min(s.rangeEnd, children.length - 1));
        const firstChildLayout = byId.get(children[startIdx].id);
        const dir: 'right' | 'left' = firstChildLayout?.side === 'left' ? 'left' : 'right';

        const covered: NodeLayout[] = [];
        for (let i = startIdx; i <= endIdx; i++) {
          const sliceLayouts = collectSubtreeLayouts(children[i], byId, dir);
          covered.push(...sliceLayouts);
        }
        if (covered.length === 0) continue;

        let cMinX = Infinity;
        let cMinY = Infinity;
        let cMaxX = -Infinity;
        let cMaxY = -Infinity;
        for (const l of covered) {
          if (l.x < cMinX) cMinX = l.x;
          if (l.y < cMinY) cMinY = l.y;
          if (l.x + l.width > cMaxX) cMaxX = l.x + l.width;
          if (l.y + l.height > cMaxY) cMaxY = l.y + l.height;
        }

        const hasOverlappingBoundary =
          (node.boundaries ?? []).some((b) => {
            if (b.rangeType === 'parent') return true;
            const bStart = Math.max(0, Math.min(b.rangeStart, children.length - 1));
            const bEnd = Math.max(bStart, Math.min(b.rangeEnd, children.length - 1));
            return Math.max(bStart, startIdx) <= Math.min(bEnd, endIdx);
          }) ||
          covered.some((cl) => Boolean(cl.node.boundaries && cl.node.boundaries.length > 0));

        const boundaryOffset = hasOverlappingBoundary ? BOUNDARY_PAD + 6 : 0;
        const bx =
          dir === 'right'
            ? cMaxX + boundaryOffset + SUMMARY_BRACKET_GAP
            : cMinX - boundaryOffset - SUMMARY_BRACKET_GAP;
        const bracketShape: MindMapSummaryShape = s.bracketShape ?? 'brace';
        const lineWidth = s.lineWidth ?? 2;
        const bracketPath = buildSummaryBracketPath(bx, cMinY, cMaxY, dir, bracketShape);

        const sumSubtreeH = measureSubtreeHeight(s.topic, depth + 1, params.siblingGap, params.dimCtx);
        const midY = (cMinY + cMaxY) / 2;
        const topicStartY = midY - sumSubtreeH / 2;
        const topicStartX =
          dir === 'right' ? bx + SUMMARY_TOPIC_GAP : bx - SUMMARY_TOPIC_GAP;

        const sumLayouts: NodeLayout[] = [];
        const placedSum = placeSubtreeRelative(
          s.topic,
          depth + 1,
          topicStartX,
          dir,
          branchStyle,
          palette,
          params,
          { color: s.borderColor ?? '#38BDF8' },
          { isSummaryTopic: true, floatingId }
        );
        const topicAnchorOffset = getBranchAnchorY(placedSum.rootLayout, params.dimCtx?.themeProfile);
        const alignedStartY = midY - topicAnchorOffset;
        for (const sl of placedSum.subtreeLayouts) {
          sl.y += alignedStartY;
          sumLayouts.push(sl);
          layouts.push(sl);
          byId.set(sl.node.id, sl);
        }
        finalizePendingEdges(placedSum.pendingEdges, connections, params.dimCtx?.themeProfile);
        const topicLayout = placedSum.rootLayout;
        void sumSubtreeH;
        void topicStartY;

        summaries.push({
          id: s.id,
          hostNodeId: node.id,
          summary: s,
          bracketPath,
          bracketShape,
          lineWidth,
          bx,
          minY: cMinY,
          maxY: cMaxY,
          dir,
          topicLayout,
        });
      }
    }

    if (!node.collapsed) {
      for (const c of children) processNodeOverlays(c, depth + 1, floatingId);
      if (node.summaries) {
        for (const s of node.summaries) {
          processNodeOverlays(s.topic, depth + 1, floatingId);
        }
      }
    }
  };

  for (const r of roots) {
    processNodeOverlays(r.node, 0, r.floatingId);
  }

  // 3. 标注气泡 Callouts（支持自由相对偏移与四向吸附尾尖）
  const callouts: CalloutLayout[] = [];
  for (const l of layouts) {
    const list = l.node.callouts;
    if (!list || list.length === 0) continue;
    list.forEach((c, idx) => {
      const cw = Math.min(200, Math.max(68, estimateTextWidth(c.title, 11, false) + 20));
      const ch = 26;
      const cx = Math.round(l.x + l.width * 0.45 + idx * 14 + (c.offsetX ?? 0));
      const cy = Math.round(l.y - 34 - idx * 30 + (c.offsetY ?? 0));
      const ccx = cx + cw / 2;
      const ccy = cy + ch / 2;
      const ax = Math.max(l.x + 4, Math.min(l.x + l.width - 4, ccx));
      const ay = Math.max(l.y + 4, Math.min(l.y + l.height - 4, ccy));
      const dx = ax - ccx;
      const dy = ay - ccy;
      const len = Math.max(1, Math.hypot(dx, dy));
      const px = (-dy / len) * 6;
      const py = (dx / len) * 6;
      const tailPath = `M ${(ccx + px).toFixed(1)} ${(ccy + py).toFixed(1)} L ${ax.toFixed(1)} ${ay.toFixed(1)} L ${(ccx - px).toFixed(1)} ${(ccy - py).toFixed(1)} Z`;
      callouts.push({
        id: c.id,
        hostNodeId: l.node.id,
        callout: c,
        x: cx,
        y: cy,
        width: cw,
        height: ch,
        tailPath,
      });
    });
  }

  return { summaries, boundaries, callouts };
}

export function calculateMindMapLayout(
  root: MindMapNode,
  rainbowOrOptions?: string[] | MindMapLayoutOptions
): MindMapLayoutResult {
  const layouts: NodeLayout[] = [];
  const connections: TreeConnection[] = [];
  const {
    palette,
    subBranchPalette,
    branchStyle,
    globalBranchLineWidth,
    rootOffset,
    levelGap,
    siblingGap,
    taperedBranch,
    justifyAlignment,
  } = resolveLayoutOptions(rainbowOrOptions);
  const dimCtx: MindMapDimensionContext = {
    numberingEntryMap: computeNodeNumberingEntryMap(root),
    showTopicCount: !Array.isArray(rainbowOrOptions) ? rainbowOrOptions?.showTopicCount : undefined,
    expandAllNotes: !Array.isArray(rainbowOrOptions) ? rainbowOrOptions?.expandAllNotes : undefined,
    fontScale: !Array.isArray(rainbowOrOptions) ? rainbowOrOptions?.fontScale : undefined,
    liveTextOverrides: !Array.isArray(rainbowOrOptions) ? rainbowOrOptions?.liveTextOverrides : undefined,
    themeProfile: !Array.isArray(rainbowOrOptions) ? rainbowOrOptions?.themeProfile : undefined,
  };
  const params: InternalLayoutParams = {
    levelGap,
    siblingGap,
    taperedBranch,
    globalBranchLineWidth,
    subBranchPalette,
    justifyAlignment,
    dimCtx,
  };

  layoutTreeSubtree(
    root,
    0,
    80 + rootOffset.x,
    80 + rootOffset.y,
    'right',
    branchStyle,
    palette,
    layouts,
    connections,
    params
  );

  if (justifyAlignment) {
    applyJustifyLevelAlignment(layouts, connections, levelGap, dimCtx.themeProfile);
  }

  const overlays = decorateTreesWithOverlays(
    [{ node: root, defaultSide: 'right' }],
    layouts,
    connections,
    branchStyle,
    palette,
    params
  );

  return buildBounds(layouts, connections, overlays);
}

export function calculateBothLayout(
  root: MindMapNode,
  rainbowOrOptions?: string[] | MindMapLayoutOptions
): MindMapLayoutResult {
  const layouts: NodeLayout[] = [];
  const connections: TreeConnection[] = [];
  const {
    palette,
    subBranchPalette,
    branchStyle,
    globalBranchLineWidth,
    rootOffset,
    levelGap,
    siblingGap,
    taperedBranch,
    justifyAlignment,
  } = resolveLayoutOptions(rainbowOrOptions);
  const dimCtx: MindMapDimensionContext = {
    numberingEntryMap: computeNodeNumberingEntryMap(root),
    showTopicCount: !Array.isArray(rainbowOrOptions) ? rainbowOrOptions?.showTopicCount : undefined,
    expandAllNotes: !Array.isArray(rainbowOrOptions) ? rainbowOrOptions?.expandAllNotes : undefined,
    fontScale: !Array.isArray(rainbowOrOptions) ? rainbowOrOptions?.fontScale : undefined,
    liveTextOverrides: !Array.isArray(rainbowOrOptions) ? rainbowOrOptions?.liveTextOverrides : undefined,
    themeProfile: !Array.isArray(rainbowOrOptions) ? rainbowOrOptions?.themeProfile : undefined,
  };
  const params: InternalLayoutParams = {
    levelGap,
    siblingGap,
    taperedBranch,
    globalBranchLineWidth,
    subBranchPalette,
    justifyAlignment,
    dimCtx,
  };

  const children = root.children ?? [];
  const leftChildren: MindMapNode[] = [];
  const rightChildren: MindMapNode[] = [];
  const leftColors: Array<string | undefined> = [];
  const rightColors: Array<string | undefined> = [];

  for (let i = 0; i < children.length; i++) {
    const color = palette.length > 0 ? palette[i % palette.length] : undefined;
    if (i % 2 === 0) {
      leftChildren.push(children[i]);
      leftColors.push(color);
    } else {
      rightChildren.push(children[i]);
      rightColors.push(color);
    }
  }

  const rootDim = getNodeDimensions(0, root.title, root, params.dimCtx);
  const rootAnchorOffset = getBranchAnchorOffset(root, rootDim.height, 0, params.dimCtx?.themeProfile);
  const rootX = 480 + rootOffset.x;

  const rootLayout: NodeLayout = {
    node: root,
    x: rootX,
    y: 80 + rootOffset.y,
    width: rootDim.width,
    height: rootDim.height,
    depth: 0,
    isCollapsed: root.collapsed === true,
  };
  layouts.push(rootLayout);

  if (!root.collapsed) {
    const rootInherited: InheritedBranchStyle = {
      color: root.style?.branchColor,
      branchStyle: root.style?.branchLineStyle,
      lineWidth: root.style?.branchLineWidth,
      lineStyle: root.style?.branchLinePattern,
      arrowEnd: root.style?.branchArrowEnd,
    };
    const placeSide = (
      sideChildren: MindMapNode[],
      sideColors: Array<string | undefined>,
      dir: 'right' | 'left',
      sideStartX: number
    ) => {
      const results: Array<{
        res: SubtreePlaceResult;
        edgeColor?: string;
        edgeBranchStyle: MindMapBranchStyle;
        edgeLineWidth?: number;
        edgeLineStyle?: MindMapNodeLineStyle;
        edgeArrowEnd?: MindMapArrowShape;
      }> = [];
      let cursorY = 0;
      for (let i = 0; i < sideChildren.length; i++) {
        const child = sideChildren[i];
        const edgeColor = child.style?.branchColor ?? rootInherited.color ?? sideColors[i];
        const cascadedStyle = child.style?.branchLineStyle ?? rootInherited.branchStyle;
        const edgeBranchStyle = cascadedStyle ?? branchStyle;
        const edgeLineWidth = child.style?.branchLineWidth ?? rootInherited.lineWidth;
        const edgeLineStyle = child.style?.branchLinePattern ?? rootInherited.lineStyle;
        const edgeArrowEnd = child.style?.branchArrowEnd ?? rootInherited.arrowEnd;
        const res = placeSubtreeRelative(
          child,
          1,
          sideStartX,
          dir,
          branchStyle,
          palette,
          params,
          {
            color: edgeColor,
            branchStyle: cascadedStyle,
            lineWidth: edgeLineWidth,
            lineStyle: edgeLineStyle,
            arrowEnd: edgeArrowEnd,
          }
        );
        for (const l of res.subtreeLayouts) l.y += cursorY;
        res.rootLayout.parentId = root.id;
        results.push({
          res,
          edgeColor,
          edgeBranchStyle,
          edgeLineWidth,
          edgeLineStyle,
          edgeArrowEnd,
        });
        cursorY += res.subtreeHeight + siblingGap;
      }
      const spanH = results.length > 0 ? cursorY - siblingGap : 0;
      const anchorRelY =
        results.length > 0
          ? (getBranchAnchorY(results[0].res.rootLayout, params.dimCtx?.themeProfile) +
              getBranchAnchorY(results[results.length - 1].res.rootLayout, params.dimCtx?.themeProfile)) /
            2
          : rootAnchorOffset;
      return { results, spanH, anchorRelY };
    };

    const rightPlaced = placeSide(
      rightChildren,
      rightColors,
      'right',
      rootX + rootDim.width + levelGap
    );
    const leftPlaced = placeSide(leftChildren, leftColors, 'left', rootX - levelGap);

    const anchorCenterY = Math.max(
      rootAnchorOffset,
      rightChildren.length > 0 ? rightPlaced.anchorRelY : 0,
      leftChildren.length > 0 ? leftPlaced.anchorRelY : 0
    );
    const topY = 80 + rootOffset.y;
    rootLayout.y = topY + anchorCenterY - rootAnchorOffset;

    const commitSide = (
      placed: ReturnType<typeof placeSide>,
      sideChildren: MindMapNode[],
      dir: 'right' | 'left'
    ) => {
      if (sideChildren.length === 0) return;
      const shiftY = topY + (anchorCenterY - placed.anchorRelY);
      const pending: PendingEdge[] = [];
      for (let i = 0; i < placed.results.length; i++) {
        const {
          res,
          edgeColor,
          edgeBranchStyle,
          edgeLineWidth,
          edgeLineStyle,
          edgeArrowEnd,
        } = placed.results[i];
        for (const l of res.subtreeLayouts) {
          l.y += shiftY;
          layouts.push(l);
        }
        pending.push({
          from: rootLayout,
          to: res.rootLayout,
          dir,
          branchStyle: edgeBranchStyle,
          color: edgeColor,
          lineStyle: edgeLineStyle,
          lineWidth: edgeLineWidth,
          arrowEnd: edgeArrowEnd,
          tapered: params.taperedBranch,
          isDepthOne: true,
        });
        pending.push(...res.pendingEdges);
      }
      finalizePendingEdges(pending, connections, dimCtx.themeProfile);
    };

    commitSide(rightPlaced, rightChildren, 'right');
    commitSide(leftPlaced, leftChildren, 'left');
    if (justifyAlignment) {
      applyJustifyLevelAlignment(layouts, connections, levelGap, dimCtx.themeProfile);
    }
  }

  const overlays = decorateTreesWithOverlays(
    [{ node: root, defaultSide: 'right' }],
    layouts,
    connections,
    branchStyle,
    palette,
    params
  );

  return buildBounds(layouts, connections, overlays);
}

/**
 * 全文档双轨排版：主树 + 自由主题独立子树 + 概要 + 外框 + 标注
 */
export function calculateFullDocumentLayout(
  doc: Pick<
    MindMapDocument,
    | 'root'
    | 'floatingTopics'
    | 'layout'
    | 'branchStyle'
    | 'globalBranchLineWidth'
    | 'globalFontScale'
    | 'rainbowBranch'
    | 'rainbowPaletteId'
    | 'rootOffset'
    | 'compactLayout'
    | 'taperedBranch'
    | 'justifyAlignment'
  > & {
    showTopicCount?: boolean;
    expandAllNotes?: boolean;
    fontScale?: number;
    liveTextOverrides?: ReadonlyMap<string, string>;
    themeProfile?: EffectiveThemeProfile;
    widthPolicy?: NodeWidthPolicy;
  }
): MindMapLayoutResult {
  const activePalette = resolveRainbowPalette(doc.rainbowPaletteId);
  const opts: MindMapLayoutOptions = {
    rainbowBranch: doc.rainbowBranch === true,
    rainbowPaletteId: doc.rainbowPaletteId,
    rainbowColors: doc.rainbowBranch ? activePalette : [],
    branchStyle: doc.branchStyle ?? 'curve',
    globalBranchLineWidth: doc.globalBranchLineWidth,
    rootOffset: doc.rootOffset,
    compactLayout: doc.compactLayout,
    taperedBranch: doc.taperedBranch,
    justifyAlignment: doc.justifyAlignment,
    showTopicCount: doc.showTopicCount,
    expandAllNotes: doc.expandAllNotes,
    fontScale: doc.fontScale ?? doc.globalFontScale,
    liveTextOverrides: doc.liveTextOverrides,
    themeProfile: doc.themeProfile,
    widthPolicy: doc.widthPolicy,
  };
  const {
    palette,
    subBranchPalette,
    branchStyle,
    globalBranchLineWidth,
    levelGap,
    siblingGap,
    taperedBranch,
    justifyAlignment,
  } = resolveLayoutOptions(opts);
  const dimCtx: MindMapDimensionContext = {
    numberingEntryMap: computeNodeNumberingEntryMap(doc.root, doc.floatingTopics),
    showTopicCount: doc.showTopicCount,
    expandAllNotes: doc.expandAllNotes,
    fontScale: doc.fontScale ?? doc.globalFontScale,
    liveTextOverrides: doc.liveTextOverrides,
    themeProfile: doc.themeProfile,
    widthPolicy: doc.widthPolicy,
  };
  const params: InternalLayoutParams = {
    levelGap,
    siblingGap,
    taperedBranch,
    globalBranchLineWidth,
    subBranchPalette,
    justifyAlignment,
    dimCtx,
  };

  const structure: MindMapStructureType = doc.layout ?? 'right';
  const hasLocalMixedStructure = (function checkMixed(n: MindMapNode): boolean {
    if (!n.isRoot && n.structure) return true;
    return (n.children ?? []).some(checkMixed);
  })(doc.root);

  let mainRes: MindMapLayoutResult;
  if (!hasLocalMixedStructure && structure === 'both') {
    mainRes = calculateBothLayout(doc.root, opts);
  } else if (!hasLocalMixedStructure && structure === 'right') {
    mainRes = calculateMindMapLayout(doc.root, opts);
  } else {
    const structRes = layoutTreeWithStructure(
      doc.root,
      structure,
      (structure === 'both' ? 320 : 80) + (doc.rootOffset?.x ?? 0),
      80 + (doc.rootOffset?.y ?? 0),
      {
        levelGap,
        siblingGap,
        taperedBranch,
        globalBranchLineWidth,
        branchStyle,
        palette,
        subBranchPalette,
        getNodeDim: (d, t, n) => getNodeDimensions(d, t, n, dimCtx),
        getAnchorY: (l) => getBranchAnchorY(l, dimCtx.themeProfile),
        buildHorizontalBranchPath: buildBranchPath,
      }
    );
    if (justifyAlignment && (structure === 'left' || structure === 'right' || structure === 'both') && !hasLocalMixedStructure) {
      applyJustifyLevelAlignment(structRes.layouts, structRes.connections, levelGap, dimCtx.themeProfile);
    }
    const overlays = decorateTreesWithOverlays(
      [{ node: doc.root, defaultSide: structure === 'left' ? 'left' : 'right' }],
      structRes.layouts,
      structRes.connections,
      branchStyle,
      palette,
      params
    );
    mainRes = buildBounds(structRes.layouts, structRes.connections, overlays);
  }

  const floatingTopics = doc.floatingTopics ?? [];
  if (floatingTopics.length === 0) {
    return mainRes;
  }

  const layouts = [...mainRes.layouts];
  const connections = [...mainRes.connections];
  const floatRoots: Array<{ node: MindMapNode; defaultSide: 'right'; floatingId: string }> = [];

  for (const ft of floatingTopics) {
    layoutTreeSubtree(
      ft.node,
      0,
      ft.x,
      ft.y,
      'right',
      branchStyle,
      palette,
      layouts,
      connections,
      params,
      undefined,
      undefined,
      { isFloatingRoot: true, floatingId: ft.id }
    );
    floatRoots.push({ node: ft.node, defaultSide: 'right', floatingId: ft.id });
  }

  const floatOverlays = decorateTreesWithOverlays(
    floatRoots,
    layouts,
    connections,
    branchStyle,
    palette,
    params
  );

  return buildBounds(layouts, connections, {
    summaries: [...mainRes.summaries, ...floatOverlays.summaries],
    boundaries: [...mainRes.boundaries, ...floatOverlays.boundaries],
    callouts: floatOverlays.callouts,
  });
}

function buildBounds(
  layouts: NodeLayout[],
  connections: TreeConnection[],
  overlays: {
    summaries: SummaryLayout[];
    boundaries: BoundaryLayout[];
    callouts: CalloutLayout[];
  }
): MindMapLayoutResult {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const l of layouts) {
    if (l.x < minX) minX = l.x;
    if (l.y < minY) minY = l.y;
    if (l.x + l.width > maxX) maxX = l.x + l.width;
    if (l.y + l.height > maxY) maxY = l.y + l.height;
  }
  for (const b of overlays.boundaries) {
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x + b.width > maxX) maxX = b.x + b.width;
    if (b.y + b.height > maxY) maxY = b.y + b.height;
  }
  for (const c of overlays.callouts) {
    if (c.x < minX) minX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.x + c.width > maxX) maxX = c.x + c.width;
    if (c.y + c.height > maxY) maxY = c.y + c.height;
  }

  return {
    layouts,
    connections,
    summaries: overlays.summaries,
    boundaries: overlays.boundaries,
    callouts: overlays.callouts,
    bounds: {
      minX,
      minY,
      maxX,
      maxY,
      width: Math.max(200, maxX - minX),
      height: Math.max(200, maxY - minY),
    },
  };
}
