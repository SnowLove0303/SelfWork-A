import type {
  MindMapBoundary,
  MindMapBranchStyle,
  MindMapCallout,
  MindMapDocument,
  MindMapNode,
  MindMapNodeLineStyle,
  MindMapStructureType,
  MindMapSummary,
  MindMapSummaryShape,
  NodeLayout,
} from '../../types/mindmap.ts';
import { layoutTreeWithStructure } from './structureLayout.ts';
import { computeNodeNumberingMap } from './focusAndFilter.ts';

export interface TreeConnection {
  id: string;
  from: NodeLayout;
  to: NodeLayout;
  path: string;
  branchStyle?: MindMapBranchStyle;
  color?: string;
  lineStyle?: MindMapNodeLineStyle;
  lineWidth?: number;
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
  showTopicCount?: boolean;
  expandAllNotes?: boolean;
  liveTextOverrides?: ReadonlyMap<string, string>;
}

export interface MindMapLayoutOptions {
  rainbowColors?: string[];
  rainbowBranch?: boolean;
  branchStyle?: MindMapBranchStyle;
  rootOffset?: { x: number; y: number };
  compactLayout?: boolean;
  taperedBranch?: boolean;
  showTopicCount?: boolean;
  expandAllNotes?: boolean;
  liveTextOverrides?: ReadonlyMap<string, string>;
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

export const RAINBOW_COLORS = ['#4F87FF', '#FF6B6B', '#FFD93D', '#6BCB77', '#C77DFF', '#FF9A3C'];

function resolveLayoutOptions(
  rainbowOrOptions?: string[] | MindMapLayoutOptions
): {
  palette: string[];
  branchStyle: MindMapBranchStyle;
  rootOffset: { x: number; y: number };
  levelGap: number;
  siblingGap: number;
  taperedBranch: boolean;
} {
  if (Array.isArray(rainbowOrOptions)) {
    return {
      palette: rainbowOrOptions,
      branchStyle: 'curve',
      rootOffset: { x: 0, y: 0 },
      levelGap: 68,
      siblingGap: 18,
      taperedBranch: false,
    };
  }
  const compact = rainbowOrOptions?.compactLayout === true;
  const palette =
    rainbowOrOptions?.rainbowColors !== undefined
      ? rainbowOrOptions.rainbowColors
      : rainbowOrOptions?.rainbowBranch === false
      ? []
      : RAINBOW_COLORS;
  return {
    palette,
    branchStyle: rainbowOrOptions?.branchStyle ?? 'curve',
    rootOffset: rainbowOrOptions?.rootOffset ?? { x: 0, y: 0 },
    levelGap: compact ? 46 : 68,
    siblingGap: compact ? 10 : 18,
    taperedBranch: rainbowOrOptions?.taperedBranch === true,
  };
}

export function getBranchAnchorY(
  l: Pick<NodeLayout, 'y' | 'height' | 'node'>
): number {
  if (l.node.style?.shape === 'underline') {
    return l.y + l.height - 1;
  }
  return l.y + l.height / 2;
}

function getBranchAnchorOffset(node: MindMapNode, height: number): number {
  return node.style?.shape === 'underline' ? height - 1 : height / 2;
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
    const dirX = dx >= 0 ? 1 : -1;
    const dirY = dy >= 0 ? 1 : -1;
    const midX = startX + dx * 0.42;
    const maxR = Math.min(10, Math.abs(dy) / 2, Math.abs(dx) * 0.25);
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
  const defaultFontSize = depth === 0 ? 15 : depth === 1 ? 13 : 12;
  const fontSize = node?.style?.fontSize ?? defaultFontSize;
  const isBold = node?.style?.bold ?? depth <= 1;
  const fontFactor = node?.style?.fontFamily === 'mono' ? 1.06 : 1;
  const textW = Math.ceil(estimateTextWidth(effectiveTitle, fontSize, isBold) * fontFactor);

  const markerCount = node?.markers?.length ?? 0;
  const hasTodo = Boolean(node?.todo);
  const hasPriority = Boolean(node?.task?.priority);
  const numberingLabel = node ? dimCtx?.numberingMap?.get(node.id) : undefined;
  const numberingW = numberingLabel ? Math.ceil(numberingLabel.length * 7.2 + 10) : 0;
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

  const leftExtraW =
    (hasTodo ? 22 : 0) +
    (hasPriority ? 26 : 0) +
    numberingW +
    (markerCount > 0 ? markerCount * 28 + 8 : 0);
  const rightExtraW =
    (hasNote ? 20 : 0) +
    (hasLink ? 20 : 0) +
    (hasAttachments ? 20 : 0) +
    (hasTopicCountPill ? 24 : 0);
  const shape = node?.style?.shape ?? 'rounded';
  const shapeExtraW =
    shape === 'diamond'
      ? 36
      : shape === 'parallelogram' || shape === 'hexagon' || shape === 'arrow-right' || shape === 'trapezoid'
      ? 24
      : shape === 'ellipse' || shape === 'cloud'
      ? 22
      : 0;
  const shapeExtraH =
    shape === 'diamond' ? 14 : shape === 'database' || shape === 'cloud' ? 8 : 0;

  const minBaseW = depth === 0 ? 140 : depth === 1 ? 120 : 100;
  const padW = (depth === 0 ? 48 : depth === 1 ? 38 : 32) + shapeExtraW;
  const maxCardW = 480;
  const maxInnerTextW = Math.max(80, maxCardW - padW - leftExtraW - rightExtraW);

  const lines = (effectiveTitle || ' ').split('\n');
  const longestLineW = Math.max(
    ...lines.map((ln) => Math.ceil(estimateTextWidth(ln, fontSize, isBold) * fontFactor))
  );
  let visualLines = 0;
  for (const ln of lines) {
    const lw = Math.ceil(estimateTextWidth(ln, fontSize, isBold) * fontFactor);
    visualLines += Math.max(1, Math.ceil(lw / maxInnerTextW));
  }
  const multiLineExtraH = Math.max(0, visualLines - 1) * Math.round(fontSize * 1.42);

  const imageW = node?.image ? Math.min(200, Math.max(60, node.image.width)) : 0;
  const imageH = node?.image ? Math.min(130, Math.max(36, node.image.height)) + 8 : 0;
  const eqH = node?.equation && node.equation.trim().length > 0 ? 28 : 0;
  const eqW = node?.equation && node.equation.trim().length > 0 ? 150 : 0;
  const labelCount = node?.labels?.length ?? 0;
  const labelsH = labelCount > 0 ? Math.max(1, Math.ceil(labelCount / 3)) * 19 : 0;
  const taskRowH = hasTaskInfo || hasTodoRollup ? 18 : 0;
  const expandedNoteH = dimCtx?.expandAllNotes && hasNote ? 34 : 0;

  const baseHeight = depth === 0 ? 44 : depth === 1 ? 38 : 32;
  const titleRowH = Math.max(baseHeight, Math.round(fontSize * 1.9 + 12)) + shapeExtraH + multiLineExtraH;
  const totalH = titleRowH + imageH + eqH + labelsH + taskRowH + expandedNoteH;

  const contentW = Math.max(longestLineW + padW + leftExtraW + rightExtraW, imageW + 24, eqW + 24);
  void textW;

  return {
    width: Math.min(maxCardW, Math.max(minBaseW, contentW)),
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
  const w = Math.max(32, width);
  const h = Math.max(24, height);
  const pitch = 24;
  const amp = 7;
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
  dimCtx?: MindMapDimensionContext;
}

interface InheritedBranchStyle {
  color?: string;
  branchStyle?: MindMapBranchStyle;
  lineWidth?: number;
}

interface PendingEdge {
  from: NodeLayout;
  to: NodeLayout;
  dir: 'right' | 'left';
  branchStyle: MindMapBranchStyle;
  color?: string;
  lineWidth?: number;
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
  outConnections: TreeConnection[]
): void {
  for (const edge of pendingEdges) {
    const startPtX = edge.dir === 'right' ? edge.from.x + edge.from.width : edge.from.x;
    const startPtY = getBranchAnchorY(edge.from);
    const endPtX = edge.dir === 'right' ? edge.to.x : edge.to.x + edge.to.width;
    const endPtY = getBranchAnchorY(edge.to);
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
      lineWidth: edge.lineWidth,
      tapered: edge.tapered,
      isDepthOne: edge.isDepthOne,
    });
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
  }> = [];

  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    const slotRainbowColor =
      depth === 0 && !extraFlags?.isSummaryTopic && palette.length > 0
        ? palette[i % palette.length]
        : undefined;
    const edgeColor = child.style?.branchColor ?? selfInherited.color ?? slotRainbowColor;
    const cascadedBranchStyle = child.style?.branchLineStyle ?? selfInherited.branchStyle;
    const edgeBranchStyle = cascadedBranchStyle ?? branchStyle;
    const edgeLineWidth = child.style?.branchLineWidth ?? selfInherited.lineWidth;
    const childInherited: InheritedBranchStyle = {
      color: edgeColor,
      branchStyle: cascadedBranchStyle,
      lineWidth: edgeLineWidth,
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
    childResults.push({ res, edgeColor, edgeBranchStyle, edgeLineWidth });
    cursorY += res.subtreeHeight + params.siblingGap;
  }

  const childrenTotalH = cursorY - params.siblingGap;
  const firstAnchorY = getBranchAnchorY(childResults[0].res.rootLayout);
  const lastAnchorY = getBranchAnchorY(childResults[childResults.length - 1].res.rootLayout);
  const anchorRelY = (firstAnchorY + lastAnchorY) / 2;
  const parentAnchorOffset = getBranchAnchorOffset(node, height);
  const parentRelY = anchorRelY - parentAnchorOffset;

  const minRelY = Math.min(0, parentRelY);
  const maxRelY = Math.max(childrenTotalH, parentRelY + height);
  const shiftFromMin = -minRelY;

  currentLayout.y = parentRelY + shiftFromMin;
  const subtreeLayouts: NodeLayout[] = [currentLayout];
  const pendingEdges: PendingEdge[] = [];

  for (let i = 0; i < childResults.length; i++) {
    const { res, edgeColor, edgeBranchStyle, edgeLineWidth } = childResults[i];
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
      lineWidth: edgeLineWidth,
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
      lineWidth: node.style?.branchLineWidth,
      tapered: params.taperedBranch,
      isDepthOne: depth === 1 && !extraFlags?.isSummaryTopic,
    });
  }
  finalizePendingEdges(placed.pendingEdges, connections);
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
        const topicAnchorOffset = getBranchAnchorY(placedSum.rootLayout);
        const alignedStartY = midY - topicAnchorOffset;
        for (const sl of placedSum.subtreeLayouts) {
          sl.y += alignedStartY;
          sumLayouts.push(sl);
          layouts.push(sl);
          byId.set(sl.node.id, sl);
        }
        finalizePendingEdges(placedSum.pendingEdges, connections);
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
  const { palette, branchStyle, rootOffset, levelGap, siblingGap, taperedBranch } =
    resolveLayoutOptions(rainbowOrOptions);
  const dimCtx: MindMapDimensionContext = {
    numberingMap: computeNodeNumberingMap(root),
    showTopicCount: !Array.isArray(rainbowOrOptions) ? rainbowOrOptions?.showTopicCount : undefined,
    expandAllNotes: !Array.isArray(rainbowOrOptions) ? rainbowOrOptions?.expandAllNotes : undefined,
    liveTextOverrides: !Array.isArray(rainbowOrOptions) ? rainbowOrOptions?.liveTextOverrides : undefined,
  };
  const params: InternalLayoutParams = { levelGap, siblingGap, taperedBranch, dimCtx };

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
  const { palette, branchStyle, rootOffset, levelGap, siblingGap, taperedBranch } =
    resolveLayoutOptions(rainbowOrOptions);
  const dimCtx: MindMapDimensionContext = {
    numberingMap: computeNodeNumberingMap(root),
    showTopicCount: !Array.isArray(rainbowOrOptions) ? rainbowOrOptions?.showTopicCount : undefined,
    expandAllNotes: !Array.isArray(rainbowOrOptions) ? rainbowOrOptions?.expandAllNotes : undefined,
    liveTextOverrides: !Array.isArray(rainbowOrOptions) ? rainbowOrOptions?.liveTextOverrides : undefined,
  };
  const params: InternalLayoutParams = { levelGap, siblingGap, taperedBranch, dimCtx };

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
  const rootAnchorOffset = getBranchAnchorOffset(root, rootDim.height);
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
      }> = [];
      let cursorY = 0;
      for (let i = 0; i < sideChildren.length; i++) {
        const child = sideChildren[i];
        const edgeColor = child.style?.branchColor ?? rootInherited.color ?? sideColors[i];
        const cascadedStyle = child.style?.branchLineStyle ?? rootInherited.branchStyle;
        const edgeBranchStyle = cascadedStyle ?? branchStyle;
        const edgeLineWidth = child.style?.branchLineWidth ?? rootInherited.lineWidth;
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
          }
        );
        for (const l of res.subtreeLayouts) l.y += cursorY;
        res.rootLayout.parentId = root.id;
        results.push({ res, edgeColor, edgeBranchStyle, edgeLineWidth });
        cursorY += res.subtreeHeight + siblingGap;
      }
      const spanH = results.length > 0 ? cursorY - siblingGap : 0;
      const anchorRelY =
        results.length > 0
          ? (getBranchAnchorY(results[0].res.rootLayout) +
              getBranchAnchorY(results[results.length - 1].res.rootLayout)) /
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
        const { res, edgeColor, edgeBranchStyle, edgeLineWidth } = placed.results[i];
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
          lineWidth: edgeLineWidth,
          tapered: params.taperedBranch,
          isDepthOne: true,
        });
        pending.push(...res.pendingEdges);
      }
      finalizePendingEdges(pending, connections);
    };

    commitSide(rightPlaced, rightChildren, 'right');
    commitSide(leftPlaced, leftChildren, 'left');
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
    | 'rainbowBranch'
    | 'rootOffset'
    | 'compactLayout'
    | 'taperedBranch'
  > & {
    showTopicCount?: boolean;
    expandAllNotes?: boolean;
    liveTextOverrides?: ReadonlyMap<string, string>;
  }
): MindMapLayoutResult {
  const opts: MindMapLayoutOptions = {
    rainbowBranch: doc.rainbowBranch === true,
    rainbowColors: doc.rainbowBranch ? RAINBOW_COLORS : [],
    branchStyle: doc.branchStyle ?? 'curve',
    rootOffset: doc.rootOffset,
    compactLayout: doc.compactLayout,
    taperedBranch: doc.taperedBranch,
    showTopicCount: doc.showTopicCount,
    expandAllNotes: doc.expandAllNotes,
    liveTextOverrides: doc.liveTextOverrides,
  };
  const { palette, branchStyle, levelGap, siblingGap, taperedBranch } =
    resolveLayoutOptions(opts);
  const dimCtx: MindMapDimensionContext = {
    numberingMap: computeNodeNumberingMap(doc.root),
    showTopicCount: doc.showTopicCount,
    expandAllNotes: doc.expandAllNotes,
    liveTextOverrides: doc.liveTextOverrides,
  };
  const params: InternalLayoutParams = { levelGap, siblingGap, taperedBranch, dimCtx };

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
        branchStyle,
        palette,
        getNodeDim: (d, t, n) => getNodeDimensions(d, t, n, dimCtx),
        getAnchorY: getBranchAnchorY,
        buildHorizontalBranchPath: buildBranchPath,
      }
    );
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
