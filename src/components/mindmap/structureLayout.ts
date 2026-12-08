/**
 * L2 Composable Multi-Structure Tree Layout Engine (15 Xmind-parity structures + per-branch mixed structures).
 *
 * Architectural invariant:
 * - Every recursive call returns a normalized bounding box `[0..width] x [0..height]`.
 * - Any node at any depth may override `node.structure`; parent placers compose heterogeneous
 *   child boxes solely via their `(width, height)` and `rootLayout` anchor, guaranteeing zero overlap
 *   and finite non-NaN geometry across all structure combinations.
 * - SVG path strings are materialized only after final absolute coordinates are settled.
 */

import type {
  MindMapArrowShape,
  MindMapBranchStyle,
  MindMapNode,
  MindMapNodeLineStyle,
  MindMapStructureType,
  NodeLayout,
} from '../../types/mindmap.ts';

export interface StructureEdgeSpec {
  id: string;
  from: NodeLayout;
  to: NodeLayout;
  kind:
    | 'horizontal-right'
    | 'horizontal-left'
    | 'org-down'
    | 'org-up'
    | 'tree-right'
    | 'tree-left'
    | 'brace-right'
    | 'brace-left'
    | 'timeline-h-stem'
    | 'timeline-v-stem'
    | 'fishbone-bone'
    | 'matrix-link'
    | 'treetable-link'
    | 'spine';
  branchStyle: MindMapBranchStyle;
  color?: string;
  lineStyle?: MindMapNodeLineStyle;
  lineWidth?: number;
  arrowEnd?: MindMapArrowShape;
  tapered: boolean;
  isDepthOne: boolean;
  /** Optional explicit spine / group bounds computed from live NodeLayout references */
  groupSiblings?: NodeLayout[];
  spineFrom?: { x: number; y: number };
  spineTo?: { x: number; y: number };
  spineY?: number;
  spineX?: number;
  fishboneDir?: 'left' | 'right';
}

export interface StructureTreeConnection {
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

export interface InheritedStructureBranchStyle {
  color?: string;
  branchStyle?: MindMapBranchStyle;
  lineWidth?: number;
  lineStyle?: MindMapNodeLineStyle;
  arrowEnd?: MindMapArrowShape;
}

export interface StructureLayoutParams {
  levelGap: number;
  siblingGap: number;
  taperedBranch: boolean;
  globalBranchLineWidth?: number;
  branchStyle: MindMapBranchStyle;
  palette: string[];
  subBranchPalette?: string[];
  getNodeDim: (depth: number, title: string, node?: MindMapNode) => { width: number; height: number };
  getAnchorY: (l: Pick<NodeLayout, 'y' | 'height' | 'node'>) => number;
  buildHorizontalBranchPath: (
    sx: number,
    sy: number,
    ex: number,
    ey: number,
    style: MindMapBranchStyle,
    isDepthOne?: boolean
  ) => string;
}

interface PlacedBox {
  rootLayout: NodeLayout;
  layouts: NodeLayout[];
  edges: StructureEdgeSpec[];
  width: number;
  height: number;
}

function shiftPlacedBox(box: PlacedBox, dx: number, dy: number): void {
  for (const l of box.layouts) {
    l.x += dx;
    l.y += dy;
  }
  for (const e of box.edges) {
    if (e.spineFrom) {
      e.spineFrom = { x: e.spineFrom.x + dx, y: e.spineFrom.y + dy };
    }
    if (e.spineTo) {
      e.spineTo = { x: e.spineTo.x + dx, y: e.spineTo.y + dy };
    }
    if (e.spineY !== undefined) e.spineY += dy;
    if (e.spineX !== undefined) e.spineX += dx;
  }
}

function normalizePlacedBox(
  rootLayout: NodeLayout,
  layouts: NodeLayout[],
  edges: StructureEdgeSpec[]
): PlacedBox {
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
  if (!Number.isFinite(minX)) {
    return { rootLayout, layouts, edges, width: rootLayout.width, height: rootLayout.height };
  }
  const dx = -minX;
  const dy = -minY;
  const box: PlacedBox = {
    rootLayout,
    layouts,
    edges,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
  if (dx !== 0 || dy !== 0) {
    shiftPlacedBox(box, dx, dy);
  }
  return box;
}

function resolveChildStructure(
  child: MindMapNode,
  parentEffective: MindMapStructureType,
  fallbackSide: 'left' | 'right'
): MindMapStructureType {
  if (child.structure) return child.structure;
  switch (parentEffective) {
    case 'both':
      return fallbackSide === 'left' ? 'left' : 'right';
    case 'timeline-h':
    case 'timeline-v':
    case 'matrix':
      return 'right';
    case 'fishbone-l':
      return 'right';
    case 'fishbone-r':
      return 'left';
    default:
      return parentEffective;
  }
}

function resolveChildBranchCascade(
  child: MindMapNode,
  index: number,
  parentDepth: number,
  params: StructureLayoutParams,
  inherited: InheritedStructureBranchStyle,
  isSummaryTopic?: boolean,
  parentMultiColors?: boolean
): {
  edgeColor?: string;
  edgeBranchStyle: MindMapBranchStyle;
  edgeLineWidth?: number;
  edgeLineStyle?: MindMapNodeLineStyle;
  edgeArrowEnd?: MindMapArrowShape;
  childInherited: InheritedStructureBranchStyle;
} {
  const localPalette = params.subBranchPalette ?? params.palette;
  const slotRainbow =
    parentDepth === 0 && !isSummaryTopic && params.palette.length > 0
      ? params.palette[index % params.palette.length]
      : parentMultiColors && localPalette.length > 0
      ? localPalette[index % localPalette.length]
      : undefined;
  const edgeColor =
    child.style?.branchColor ?? (parentMultiColors ? slotRainbow : inherited.color ?? slotRainbow);
  const cascadedStyle = child.style?.branchLineStyle ?? inherited.branchStyle;
  const edgeBranchStyle = cascadedStyle ?? params.branchStyle;
  const edgeLineWidth = child.style?.branchLineWidth ?? inherited.lineWidth;
  const edgeLineStyle = child.style?.branchLinePattern ?? inherited.lineStyle;
  const edgeArrowEnd = child.style?.branchArrowEnd ?? inherited.arrowEnd;
  return {
    edgeColor,
    edgeBranchStyle,
    edgeLineWidth,
    edgeLineStyle,
    edgeArrowEnd,
    childInherited: {
      color: edgeColor,
      branchStyle: cascadedStyle,
      lineWidth: edgeLineWidth,
      lineStyle: edgeLineStyle,
      arrowEnd: edgeArrowEnd,
    },
  };
}

function mergeRootInherited(
  node: MindMapNode,
  depth: number,
  inherited: InheritedStructureBranchStyle
): InheritedStructureBranchStyle {
  if (depth !== 0) return inherited;
  return {
    color: inherited.color ?? node.style?.branchColor,
    branchStyle: inherited.branchStyle ?? node.style?.branchLineStyle,
    lineWidth: inherited.lineWidth ?? node.style?.branchLineWidth,
    lineStyle: inherited.lineStyle ?? node.style?.branchLinePattern,
    arrowEnd: inherited.arrowEnd ?? node.style?.branchArrowEnd,
  };
}

function placeHorizontalSide(
  node: MindMapNode,
  depth: number,
  dir: 'right' | 'left',
  isBrace: boolean,
  params: StructureLayoutParams,
  inherited: InheritedStructureBranchStyle = {},
  extraFlags?: { isSummaryTopic?: boolean; isFloatingRoot?: boolean; floatingId?: string }
): PlacedBox {
  const { width, height } = params.getNodeDim(depth, node.title, node);
  const isCollapsed = node.collapsed === true;
  const children = !isCollapsed && node.children ? node.children : [];
  const effectiveStructure: MindMapStructureType = isBrace
    ? dir === 'left'
      ? 'brace-left'
      : 'brace-right'
    : dir;

  const rootLayout: NodeLayout = {
    node,
    x: 0,
    y: 0,
    width,
    height,
    depth,
    isCollapsed,
    side: depth === 0 ? undefined : dir,
    effectiveStructure,
    ...(extraFlags ?? {}),
  };

  if (children.length === 0) {
    return { rootLayout, layouts: [rootLayout], edges: [], width, height };
  }

  const selfInherited = mergeRootInherited(node, depth, inherited);
  const gapX = isBrace ? params.levelGap + 18 : params.levelGap;
  const childPacks: Array<{
    box: PlacedBox;
    child: MindMapNode;
    cascade: ReturnType<typeof resolveChildBranchCascade>;
  }> = [];
  let cursorY = 0;

  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    const cascade = resolveChildBranchCascade(
      child,
      i,
      depth,
      params,
      selfInherited,
      extraFlags?.isSummaryTopic,
      node.style?.multiBranchColors === true
    );
    const childStruct = resolveChildStructure(child, effectiveStructure, dir);
    const box = placeSubtreeByStructure(
      child,
      depth + 1,
      childStruct,
      dir,
      params,
      cascade.childInherited,
      extraFlags?.floatingId ? { floatingId: extraFlags.floatingId } : undefined
    );
    const childX = dir === 'right' ? width + gapX : -gapX - box.width;
    shiftPlacedBox(box, childX, cursorY);
    box.rootLayout.parentId = node.id;
    box.rootLayout.side = dir;
    childPacks.push({ box, child, cascade });
    cursorY += box.height + params.siblingGap;
  }

  const firstAnchorY = params.getAnchorY(childPacks[0].box.rootLayout);
  const lastAnchorY = params.getAnchorY(childPacks[childPacks.length - 1].box.rootLayout);
  const midY = (firstAnchorY + lastAnchorY) / 2;
  const anchorOffset = params.getAnchorY(rootLayout);
  rootLayout.y = midY - anchorOffset;

  const layouts: NodeLayout[] = [rootLayout];
  const edges: StructureEdgeSpec[] = [];
  const siblingRoots = childPacks.map((p) => p.box.rootLayout);

  for (let i = 0; i < childPacks.length; i++) {
    const { box, child, cascade } = childPacks[i];
    layouts.push(...box.layouts);
    edges.push({
      id: `conn-${node.id}-${child.id}`,
      from: rootLayout,
      to: box.rootLayout,
      kind: isBrace
        ? dir === 'left'
          ? 'brace-left'
          : 'brace-right'
        : dir === 'left'
        ? 'horizontal-left'
        : 'horizontal-right',
      branchStyle: cascade.edgeBranchStyle,
      color: cascade.edgeColor,
      lineStyle: cascade.edgeLineStyle,
      lineWidth: cascade.edgeLineWidth,
      arrowEnd: cascade.edgeArrowEnd,
      tapered: params.taperedBranch && !isBrace,
      isDepthOne: depth === 0 && !extraFlags?.isSummaryTopic,
      groupSiblings: isBrace && i === 0 ? siblingRoots : undefined,
    });
    edges.push(...box.edges);
  }

  return normalizePlacedBox(rootLayout, layouts, edges);
}

function placeOrgChart(
  node: MindMapNode,
  depth: number,
  dir: 'down' | 'up',
  params: StructureLayoutParams,
  inherited: InheritedStructureBranchStyle = {},
  extraFlags?: { isSummaryTopic?: boolean; isFloatingRoot?: boolean; floatingId?: string }
): PlacedBox {
  const { width, height } = params.getNodeDim(depth, node.title, node);
  const isCollapsed = node.collapsed === true;
  const children = !isCollapsed && node.children ? node.children : [];
  const effectiveStructure: MindMapStructureType = dir === 'up' ? 'org-up' : 'org-down';

  const rootLayout: NodeLayout = {
    node,
    x: 0,
    y: 0,
    width,
    height,
    depth,
    isCollapsed,
    side: dir === 'up' ? 'top' : 'bottom',
    effectiveStructure,
    ...(extraFlags ?? {}),
  };

  if (children.length === 0) {
    return { rootLayout, layouts: [rootLayout], edges: [], width, height };
  }

  const selfInherited = mergeRootInherited(node, depth, inherited);
  const hGap = Math.max(18, params.siblingGap + 4);
  const vGap = Math.max(42, Math.round(params.levelGap * 0.72));
  const childPacks: Array<{
    box: PlacedBox;
    child: MindMapNode;
    cascade: ReturnType<typeof resolveChildBranchCascade>;
  }> = [];
  let cursorX = 0;

  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    const cascade = resolveChildBranchCascade(
      child,
      i,
      depth,
      params,
      selfInherited,
      extraFlags?.isSummaryTopic,
      node.style?.multiBranchColors === true
    );
    const childStruct = resolveChildStructure(child, effectiveStructure, 'right');
    const box = placeSubtreeByStructure(
      child,
      depth + 1,
      childStruct,
      'right',
      params,
      cascade.childInherited,
      extraFlags?.floatingId ? { floatingId: extraFlags.floatingId } : undefined
    );
    const childY = dir === 'down' ? height + vGap : -vGap - box.height;
    shiftPlacedBox(box, cursorX, childY);
    box.rootLayout.parentId = node.id;
    box.rootLayout.side = dir === 'up' ? 'top' : 'bottom';
    childPacks.push({ box, child, cascade });
    cursorX += box.width + hGap;
  }

  const firstCenterX = childPacks[0].box.rootLayout.x + childPacks[0].box.rootLayout.width / 2;
  const lastCenterX =
    childPacks[childPacks.length - 1].box.rootLayout.x +
    childPacks[childPacks.length - 1].box.rootLayout.width / 2;
  rootLayout.x = (firstCenterX + lastCenterX) / 2 - width / 2;

  const layouts: NodeLayout[] = [rootLayout];
  const edges: StructureEdgeSpec[] = [];
  const busY = dir === 'down' ? height + vGap * 0.45 : -vGap * 0.45;
  for (let i = 0; i < childPacks.length; i++) {
    const { box, child, cascade } = childPacks[i];
    layouts.push(...box.layouts);
    edges.push({
      id: `conn-${node.id}-${child.id}`,
      from: rootLayout,
      to: box.rootLayout,
      kind: dir === 'up' ? 'org-up' : 'org-down',
      branchStyle: cascade.edgeBranchStyle,
      color: cascade.edgeColor,
      lineStyle: cascade.edgeLineStyle,
      lineWidth: cascade.edgeLineWidth,
      arrowEnd: cascade.edgeArrowEnd,
      tapered: params.taperedBranch,
      isDepthOne: depth === 0 && !extraFlags?.isSummaryTopic,
      spineY: busY,
    });
    edges.push(...box.edges);
  }

  return normalizePlacedBox(rootLayout, layouts, edges);
}

function placeTreeChart(
  node: MindMapNode,
  depth: number,
  dir: 'right' | 'left',
  params: StructureLayoutParams,
  inherited: InheritedStructureBranchStyle = {},
  extraFlags?: { isSummaryTopic?: boolean; isFloatingRoot?: boolean; floatingId?: string }
): PlacedBox {
  const { width, height } = params.getNodeDim(depth, node.title, node);
  const isCollapsed = node.collapsed === true;
  const children = !isCollapsed && node.children ? node.children : [];
  const effectiveStructure: MindMapStructureType = dir === 'left' ? 'tree-left' : 'tree-right';

  const rootLayout: NodeLayout = {
    node,
    x: 0,
    y: 0,
    width,
    height,
    depth,
    isCollapsed,
    side: dir,
    effectiveStructure,
    ...(extraFlags ?? {}),
  };

  if (children.length === 0) {
    return { rootLayout, layouts: [rootLayout], edges: [], width, height };
  }

  const selfInherited = mergeRootInherited(node, depth, inherited);
  const indentX = 32;
  const vGap = Math.max(12, Math.round(params.siblingGap * 0.75));
  let cursorY = height + vGap;
  const layouts: NodeLayout[] = [rootLayout];
  const edges: StructureEdgeSpec[] = [];

  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    const cascade = resolveChildBranchCascade(
      child,
      i,
      depth,
      params,
      selfInherited,
      extraFlags?.isSummaryTopic,
      node.style?.multiBranchColors === true
    );
    const childStruct = resolveChildStructure(child, effectiveStructure, dir);
    const box = placeSubtreeByStructure(
      child,
      depth + 1,
      childStruct,
      dir,
      params,
      cascade.childInherited,
      extraFlags?.floatingId ? { floatingId: extraFlags.floatingId } : undefined
    );
    const childX = dir === 'right' ? indentX : width - indentX - box.width;
    shiftPlacedBox(box, childX, cursorY);
    box.rootLayout.parentId = node.id;
    box.rootLayout.side = dir;
    layouts.push(...box.layouts);
    edges.push({
      id: `conn-${node.id}-${child.id}`,
      from: rootLayout,
      to: box.rootLayout,
      kind: dir === 'left' ? 'tree-left' : 'tree-right',
      branchStyle: cascade.edgeBranchStyle,
      color: cascade.edgeColor,
      lineStyle: cascade.edgeLineStyle,
      lineWidth: cascade.edgeLineWidth,
      arrowEnd: cascade.edgeArrowEnd,
      tapered: params.taperedBranch,
      isDepthOne: depth === 0 && !extraFlags?.isSummaryTopic,
    });
    edges.push(...box.edges);
    cursorY += box.height + vGap;
  }

  return normalizePlacedBox(rootLayout, layouts, edges);
}

function placeTimelineHorizontal(
  node: MindMapNode,
  depth: number,
  params: StructureLayoutParams,
  inherited: InheritedStructureBranchStyle = {},
  extraFlags?: { isSummaryTopic?: boolean; isFloatingRoot?: boolean; floatingId?: string }
): PlacedBox {
  const { width, height } = params.getNodeDim(depth, node.title, node);
  const isCollapsed = node.collapsed === true;
  const children = !isCollapsed && node.children ? node.children : [];

  const rootLayout: NodeLayout = {
    node,
    x: 0,
    y: 0,
    width,
    height,
    depth,
    isCollapsed,
    effectiveStructure: 'timeline-h',
    ...(extraFlags ?? {}),
  };

  if (children.length === 0) {
    return { rootLayout, layouts: [rootLayout], edges: [], width, height };
  }

  const selfInherited = mergeRootInherited(node, depth, inherited);
  const spineY = height / 2;
  const stemLen = 36;
  const hGap = 36;
  let cursorX = width + 52;
  const layouts: NodeLayout[] = [rootLayout];
  const edges: StructureEdgeSpec[] = [];
  let lastAnchorX = width + 52;

  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    const isAbove = i % 2 === 0;
    const cascade = resolveChildBranchCascade(
      child,
      i,
      depth,
      params,
      selfInherited,
      extraFlags?.isSummaryTopic,
      node.style?.multiBranchColors === true
    );
    const childStruct = resolveChildStructure(child, 'timeline-h', 'right');
    const box = placeSubtreeByStructure(
      child,
      depth + 1,
      childStruct,
      'right',
      params,
      cascade.childInherited,
      extraFlags?.floatingId ? { floatingId: extraFlags.floatingId } : undefined
    );
    const childY = isAbove ? spineY - stemLen - box.height : spineY + stemLen;
    shiftPlacedBox(box, cursorX, childY);
    box.rootLayout.parentId = node.id;
    box.rootLayout.side = isAbove ? 'top' : 'bottom';
    lastAnchorX = box.rootLayout.x + box.rootLayout.width / 2;
    layouts.push(...box.layouts);
    edges.push({
      id: `conn-${node.id}-${child.id}`,
      from: rootLayout,
      to: box.rootLayout,
      kind: 'timeline-h-stem',
      branchStyle: cascade.edgeBranchStyle,
      color: cascade.edgeColor,
      lineStyle: cascade.edgeLineStyle,
      lineWidth: cascade.edgeLineWidth,
      arrowEnd: cascade.edgeArrowEnd,
      tapered: params.taperedBranch,
      isDepthOne: depth === 0 && !extraFlags?.isSummaryTopic,
      spineY,
    });
    edges.push(...box.edges);
    cursorX += box.width + hGap;
  }

  edges.unshift({
    id: `spine-th-${node.id}`,
    from: rootLayout,
    to: rootLayout,
    kind: 'spine',
    branchStyle: 'straight',
    color: selfInherited.color ?? (params.palette.length > 0 ? params.palette[0] : undefined),
    lineWidth: selfInherited.lineWidth ?? 3,
    tapered: false,
    isDepthOne: true,
    spineFrom: { x: width, y: spineY },
    spineTo: { x: Math.max(width + 40, lastAnchorX + 24), y: spineY },
  });

  return normalizePlacedBox(rootLayout, layouts, edges);
}

function placeTimelineVertical(
  node: MindMapNode,
  depth: number,
  params: StructureLayoutParams,
  inherited: InheritedStructureBranchStyle = {},
  extraFlags?: { isSummaryTopic?: boolean; isFloatingRoot?: boolean; floatingId?: string }
): PlacedBox {
  const { width, height } = params.getNodeDim(depth, node.title, node);
  const isCollapsed = node.collapsed === true;
  const children = !isCollapsed && node.children ? node.children : [];

  const rootLayout: NodeLayout = {
    node,
    x: 0,
    y: 0,
    width,
    height,
    depth,
    isCollapsed,
    effectiveStructure: 'timeline-v',
    ...(extraFlags ?? {}),
  };

  if (children.length === 0) {
    return { rootLayout, layouts: [rootLayout], edges: [], width, height };
  }

  const selfInherited = mergeRootInherited(node, depth, inherited);
  const spineX = width / 2;
  const stemLen = 40;
  const vGap = 24;
  let cursorY = height + 44;
  const layouts: NodeLayout[] = [rootLayout];
  const edges: StructureEdgeSpec[] = [];
  let lastAnchorY = height + 44;

  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    const isRight = i % 2 === 0;
    const side: 'right' | 'left' = isRight ? 'right' : 'left';
    const cascade = resolveChildBranchCascade(
      child,
      i,
      depth,
      params,
      selfInherited,
      extraFlags?.isSummaryTopic,
      node.style?.multiBranchColors === true
    );
    const childStruct = child.structure ?? side;
    const box = placeSubtreeByStructure(
      child,
      depth + 1,
      childStruct,
      side,
      params,
      cascade.childInherited,
      extraFlags?.floatingId ? { floatingId: extraFlags.floatingId } : undefined
    );
    const childX = isRight ? spineX + stemLen : spineX - stemLen - box.width;
    shiftPlacedBox(box, childX, cursorY);
    box.rootLayout.parentId = node.id;
    box.rootLayout.side = side;
    lastAnchorY = box.rootLayout.y + box.rootLayout.height / 2;
    layouts.push(...box.layouts);
    edges.push({
      id: `conn-${node.id}-${child.id}`,
      from: rootLayout,
      to: box.rootLayout,
      kind: 'timeline-v-stem',
      branchStyle: cascade.edgeBranchStyle,
      color: cascade.edgeColor,
      lineStyle: cascade.edgeLineStyle,
      lineWidth: cascade.edgeLineWidth,
      arrowEnd: cascade.edgeArrowEnd,
      tapered: params.taperedBranch,
      isDepthOne: depth === 0 && !extraFlags?.isSummaryTopic,
      spineX,
    });
    edges.push(...box.edges);
    cursorY += box.height + vGap;
  }

  edges.unshift({
    id: `spine-tv-${node.id}`,
    from: rootLayout,
    to: rootLayout,
    kind: 'spine',
    branchStyle: 'straight',
    color: selfInherited.color ?? (params.palette.length > 0 ? params.palette[0] : undefined),
    lineWidth: selfInherited.lineWidth ?? 3,
    tapered: false,
    isDepthOne: true,
    spineFrom: { x: spineX, y: height },
    spineTo: { x: spineX, y: Math.max(height + 40, lastAnchorY + 24) },
  });

  return normalizePlacedBox(rootLayout, layouts, edges);
}

function placeFishbone(
  node: MindMapNode,
  depth: number,
  headSide: 'left' | 'right',
  params: StructureLayoutParams,
  inherited: InheritedStructureBranchStyle = {},
  extraFlags?: { isSummaryTopic?: boolean; isFloatingRoot?: boolean; floatingId?: string }
): PlacedBox {
  const { width, height } = params.getNodeDim(depth, node.title, node);
  const isCollapsed = node.collapsed === true;
  const children = !isCollapsed && node.children ? node.children : [];
  const effectiveStructure: MindMapStructureType = headSide === 'right' ? 'fishbone-r' : 'fishbone-l';

  const rootLayout: NodeLayout = {
    node,
    x: 0,
    y: 0,
    width,
    height,
    depth,
    isCollapsed,
    effectiveStructure,
    ...(extraFlags ?? {}),
  };

  if (children.length === 0) {
    return { rootLayout, layouts: [rootLayout], edges: [], width, height };
  }

  const selfInherited = mergeRootInherited(node, depth, inherited);
  const spineY = height / 2;
  const boneRise = 46;
  const dirSign = headSide === 'left' ? 1 : -1;
  let cursorOffset = 60;
  const layouts: NodeLayout[] = [rootLayout];
  const edges: StructureEdgeSpec[] = [];
  let maxSpineExtent = 60;

  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    const isTop = i % 2 === 0;
    const cascade = resolveChildBranchCascade(
      child,
      i,
      depth,
      params,
      selfInherited,
      extraFlags?.isSummaryTopic,
      node.style?.multiBranchColors === true
    );
    const subDir: 'right' | 'left' = headSide === 'left' ? 'right' : 'left';
    const childStruct = resolveChildStructure(child, effectiveStructure, subDir);
    const box = placeSubtreeByStructure(
      child,
      depth + 1,
      childStruct,
      subDir,
      params,
      cascade.childInherited,
      extraFlags?.floatingId ? { floatingId: extraFlags.floatingId } : undefined
    );
    const boneX = headSide === 'left' ? width + cursorOffset : -cursorOffset - box.width;
    const boneY = isTop ? spineY - boneRise - box.height : spineY + boneRise;
    shiftPlacedBox(box, boneX, boneY);
    box.rootLayout.parentId = node.id;
    box.rootLayout.side = isTop ? 'top' : 'bottom';
    layouts.push(...box.layouts);
    edges.push({
      id: `conn-${node.id}-${child.id}`,
      from: rootLayout,
      to: box.rootLayout,
      kind: 'fishbone-bone',
      branchStyle: cascade.edgeBranchStyle,
      color: cascade.edgeColor,
      lineStyle: cascade.edgeLineStyle,
      lineWidth: cascade.edgeLineWidth,
      arrowEnd: cascade.edgeArrowEnd,
      tapered: params.taperedBranch,
      isDepthOne: depth === 0 && !extraFlags?.isSummaryTopic,
      spineY,
      fishboneDir: headSide,
    });
    edges.push(...box.edges);
    maxSpineExtent = Math.max(maxSpineExtent, cursorOffset + box.width * 0.55);
    cursorOffset += Math.max(120, Math.round(box.width * 0.72) + 34);
  }

  const spineStart = headSide === 'left' ? width : 0;
  const spineEnd = spineStart + dirSign * (maxSpineExtent + 36);
  edges.unshift({
    id: `spine-fb-${node.id}`,
    from: rootLayout,
    to: rootLayout,
    kind: 'spine',
    branchStyle: 'straight',
    color: selfInherited.color ?? (params.palette.length > 0 ? params.palette[0] : undefined),
    lineWidth: selfInherited.lineWidth ?? 3.2,
    tapered: false,
    isDepthOne: true,
    spineFrom: { x: spineStart, y: spineY },
    spineTo: { x: spineEnd, y: spineY },
  });

  return normalizePlacedBox(rootLayout, layouts, edges);
}

function placeMatrix(
  node: MindMapNode,
  depth: number,
  params: StructureLayoutParams,
  inherited: InheritedStructureBranchStyle = {},
  extraFlags?: { isSummaryTopic?: boolean; isFloatingRoot?: boolean; floatingId?: string }
): PlacedBox {
  const { width, height } = params.getNodeDim(depth, node.title, node);
  const isCollapsed = node.collapsed === true;
  const children = !isCollapsed && node.children ? node.children : [];

  const rootLayout: NodeLayout = {
    node,
    x: 0,
    y: 0,
    width,
    height,
    depth,
    isCollapsed,
    effectiveStructure: 'matrix',
    cellBorder: true,
    ...(extraFlags ?? {}),
  };

  if (children.length === 0) {
    return { rootLayout, layouts: [rootLayout], edges: [], width, height };
  }

  const selfInherited = mergeRootInherited(node, depth, inherited);
  const cols = children.length <= 2 ? children.length : children.length <= 4 ? 2 : 3;
  const cellGapX = 28;
  const cellGapY = 24;
  const childBoxes = children.map((child, i) => {
    const cascade = resolveChildBranchCascade(
      child,
      i,
      depth,
      params,
      selfInherited,
      extraFlags?.isSummaryTopic,
      node.style?.multiBranchColors === true
    );
    const childStruct = child.structure ?? 'tree-right';
    const box = placeSubtreeByStructure(
      child,
      depth + 1,
      childStruct,
      'right',
      params,
      cascade.childInherited,
      extraFlags?.floatingId ? { floatingId: extraFlags.floatingId } : undefined
    );
    box.rootLayout.cellBorder = true;
    return { box, child, cascade };
  });

  const colWidths = new Array<number>(cols).fill(0);
  const rowCount = Math.ceil(childBoxes.length / cols);
  const rowHeights = new Array<number>(rowCount).fill(0);

  childBoxes.forEach(({ box }, idx) => {
    const c = idx % cols;
    const r = Math.floor(idx / cols);
    colWidths[c] = Math.max(colWidths[c], box.width);
    rowHeights[r] = Math.max(rowHeights[r], box.height);
  });

  const totalGridW = colWidths.reduce((a, b) => a + b, 0) + (cols - 1) * cellGapX;
  rootLayout.x = Math.max(0, (totalGridW - width) / 2);

  const layouts: NodeLayout[] = [rootLayout];
  const edges: StructureEdgeSpec[] = [];
  let rowY = height + 36;

  for (let r = 0; r < rowCount; r++) {
    let colX = 0;
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      if (idx >= childBoxes.length) break;
      const { box, child, cascade } = childBoxes[idx];
      shiftPlacedBox(box, colX, rowY);
      box.rootLayout.parentId = node.id;
      layouts.push(...box.layouts);
      edges.push({
        id: `conn-${node.id}-${child.id}`,
        from: rootLayout,
        to: box.rootLayout,
        kind: 'matrix-link',
        branchStyle: cascade.edgeBranchStyle,
        color: cascade.edgeColor,
        lineStyle: cascade.edgeLineStyle,
        lineWidth: cascade.edgeLineWidth,
        arrowEnd: cascade.edgeArrowEnd,
        tapered: params.taperedBranch,
        isDepthOne: depth === 0 && !extraFlags?.isSummaryTopic,
      });
      edges.push(...box.edges);
      colX += colWidths[c] + cellGapX;
    }
    rowY += rowHeights[r] + cellGapY;
  }

  return normalizePlacedBox(rootLayout, layouts, edges);
}

function placeTreeTable(
  node: MindMapNode,
  depth: number,
  params: StructureLayoutParams,
  inherited: InheritedStructureBranchStyle = {},
  extraFlags?: { isSummaryTopic?: boolean; isFloatingRoot?: boolean; floatingId?: string }
): PlacedBox {
  const { width, height } = params.getNodeDim(depth, node.title, node);
  const isCollapsed = node.collapsed === true;
  const children = !isCollapsed && node.children ? node.children : [];

  const rootLayout: NodeLayout = {
    node,
    x: 0,
    y: 0,
    width,
    height,
    depth,
    isCollapsed,
    effectiveStructure: 'treetable',
    cellBorder: true,
    ...(extraFlags ?? {}),
  };

  if (children.length === 0) {
    return { rootLayout, layouts: [rootLayout], edges: [], width, height };
  }

  const selfInherited = mergeRootInherited(node, depth, inherited);
  const colGap = 16;
  const rowGap = 10;
  let cursorY = 0;
  const layouts: NodeLayout[] = [rootLayout];
  const edges: StructureEdgeSpec[] = [];

  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    const cascade = resolveChildBranchCascade(
      child,
      i,
      depth,
      params,
      selfInherited,
      extraFlags?.isSummaryTopic,
      node.style?.multiBranchColors === true
    );
    const childStruct = child.structure ?? 'treetable';
    const box = placeSubtreeByStructure(
      child,
      depth + 1,
      childStruct,
      'right',
      params,
      cascade.childInherited,
      extraFlags?.floatingId ? { floatingId: extraFlags.floatingId } : undefined
    );
    shiftPlacedBox(box, width + colGap, cursorY);
    box.rootLayout.parentId = node.id;
    box.rootLayout.side = 'right';
    layouts.push(...box.layouts);
    edges.push({
      id: `conn-${node.id}-${child.id}`,
      from: rootLayout,
      to: box.rootLayout,
      kind: 'treetable-link',
      branchStyle: cascade.edgeBranchStyle,
      color: cascade.edgeColor,
      lineStyle: cascade.edgeLineStyle,
      lineWidth: cascade.edgeLineWidth,
      arrowEnd: cascade.edgeArrowEnd,
      tapered: params.taperedBranch,
      isDepthOne: depth === 0 && !extraFlags?.isSummaryTopic,
    });
    edges.push(...box.edges);
    cursorY += box.height + rowGap;
  }

  const totalH = Math.max(height, cursorY - rowGap);
  rootLayout.y = (totalH - height) / 2;
  return normalizePlacedBox(rootLayout, layouts, edges);
}

function placeBalancedBoth(
  node: MindMapNode,
  depth: number,
  params: StructureLayoutParams,
  inherited: InheritedStructureBranchStyle = {},
  extraFlags?: { isSummaryTopic?: boolean; isFloatingRoot?: boolean; floatingId?: string }
): PlacedBox {
  const { width, height } = params.getNodeDim(depth, node.title, node);
  const isCollapsed = node.collapsed === true;
  const children = !isCollapsed && node.children ? node.children : [];

  const rootLayout: NodeLayout = {
    node,
    x: 0,
    y: 0,
    width,
    height,
    depth,
    isCollapsed,
    effectiveStructure: 'both',
    ...(extraFlags ?? {}),
  };

  if (children.length === 0) {
    return { rootLayout, layouts: [rootLayout], edges: [], width, height };
  }

  const selfInherited = mergeRootInherited(node, depth, inherited);
  const leftItems: Array<{ child: MindMapNode; cascade: ReturnType<typeof resolveChildBranchCascade> }> = [];
  const rightItems: Array<{ child: MindMapNode; cascade: ReturnType<typeof resolveChildBranchCascade> }> = [];

  for (let i = 0; i < children.length; i++) {
    const cascade = resolveChildBranchCascade(
      children[i],
      i,
      depth,
      params,
      selfInherited,
      extraFlags?.isSummaryTopic,
      node.style?.multiBranchColors === true
    );
    if (i % 2 === 0) leftItems.push({ child: children[i], cascade });
    else rightItems.push({ child: children[i], cascade });
  }

  const placeSideList = (
    items: Array<{ child: MindMapNode; cascade: ReturnType<typeof resolveChildBranchCascade> }>,
    side: 'left' | 'right'
  ) => {
    const boxes: Array<{
      box: PlacedBox;
      child: MindMapNode;
      cascade: ReturnType<typeof resolveChildBranchCascade>;
    }> = [];
    let cursorY = 0;
    for (const item of items) {
      const childStruct = resolveChildStructure(item.child, 'both', side);
      const box = placeSubtreeByStructure(
        item.child,
        depth + 1,
        childStruct,
        side,
        params,
        item.cascade.childInherited,
        extraFlags?.floatingId ? { floatingId: extraFlags.floatingId } : undefined
      );
      const childX = side === 'right' ? width + params.levelGap : -params.levelGap - box.width;
      shiftPlacedBox(box, childX, cursorY);
      box.rootLayout.parentId = node.id;
      box.rootLayout.side = side;
      boxes.push({ box, child: item.child, cascade: item.cascade });
      cursorY += box.height + params.siblingGap;
    }
    const anchorMidY =
      boxes.length > 0
        ? (params.getAnchorY(boxes[0].box.rootLayout) +
            params.getAnchorY(boxes[boxes.length - 1].box.rootLayout)) /
          2
        : height / 2;
    return { boxes, anchorMidY };
  };

  const rightSide = placeSideList(rightItems, 'right');
  const leftSide = placeSideList(leftItems, 'left');
  const rootAnchorOffset = params.getAnchorY(rootLayout);
  const targetAnchorY = Math.max(
    rootAnchorOffset,
    rightSide.boxes.length > 0 ? rightSide.anchorMidY : 0,
    leftSide.boxes.length > 0 ? leftSide.anchorMidY : 0
  );
  rootLayout.y = targetAnchorY - rootAnchorOffset;

  const layouts: NodeLayout[] = [rootLayout];
  const edges: StructureEdgeSpec[] = [];

  const commitSide = (
    sidePack: ReturnType<typeof placeSideList>,
    side: 'left' | 'right'
  ) => {
    if (sidePack.boxes.length === 0) return;
    const shiftY = targetAnchorY - sidePack.anchorMidY;
    for (const { box, child, cascade } of sidePack.boxes) {
      shiftPlacedBox(box, 0, shiftY);
      layouts.push(...box.layouts);
      edges.push({
        id: `conn-${node.id}-${child.id}`,
        from: rootLayout,
        to: box.rootLayout,
        kind: side === 'left' ? 'horizontal-left' : 'horizontal-right',
        branchStyle: cascade.edgeBranchStyle,
        color: cascade.edgeColor,
        lineStyle: cascade.edgeLineStyle,
        lineWidth: cascade.edgeLineWidth,
        arrowEnd: cascade.edgeArrowEnd,
        tapered: params.taperedBranch,
        isDepthOne: depth === 0 && !extraFlags?.isSummaryTopic,
      });
      edges.push(...box.edges);
    }
  };

  commitSide(rightSide, 'right');
  commitSide(leftSide, 'left');

  return normalizePlacedBox(rootLayout, layouts, edges);
}

export function placeSubtreeByStructure(
  node: MindMapNode,
  depth: number,
  structure: MindMapStructureType,
  fallbackSide: 'right' | 'left',
  params: StructureLayoutParams,
  inherited: InheritedStructureBranchStyle = {},
  extraFlags?: { isSummaryTopic?: boolean; isFloatingRoot?: boolean; floatingId?: string }
): PlacedBox {
  const effective = node.structure ?? structure;
  switch (effective) {
    case 'both':
      return depth === 0
        ? placeBalancedBoth(node, depth, params, inherited, extraFlags)
        : placeHorizontalSide(node, depth, fallbackSide, false, params, inherited, extraFlags);
    case 'left':
      return placeHorizontalSide(node, depth, 'left', false, params, inherited, extraFlags);
    case 'right':
      return placeHorizontalSide(node, depth, 'right', false, params, inherited, extraFlags);
    case 'brace-right':
      return placeHorizontalSide(node, depth, 'right', true, params, inherited, extraFlags);
    case 'brace-left':
      return placeHorizontalSide(node, depth, 'left', true, params, inherited, extraFlags);
    case 'org-down':
      return placeOrgChart(node, depth, 'down', params, inherited, extraFlags);
    case 'org-up':
      return placeOrgChart(node, depth, 'up', params, inherited, extraFlags);
    case 'tree-right':
      return placeTreeChart(node, depth, 'right', params, inherited, extraFlags);
    case 'tree-left':
      return placeTreeChart(node, depth, 'left', params, inherited, extraFlags);
    case 'timeline-h':
      return placeTimelineHorizontal(node, depth, params, inherited, extraFlags);
    case 'timeline-v':
      return placeTimelineVertical(node, depth, params, inherited, extraFlags);
    case 'fishbone-l':
      return placeFishbone(node, depth, 'left', params, inherited, extraFlags);
    case 'fishbone-r':
      return placeFishbone(node, depth, 'right', params, inherited, extraFlags);
    case 'matrix':
      return placeMatrix(node, depth, params, inherited, extraFlags);
    case 'treetable':
      return placeTreeTable(node, depth, params, inherited, extraFlags);
  }
}

function buildOrgEdgePath(
  sx: number,
  sy: number,
  ex: number,
  ey: number,
  branchStyle: MindMapBranchStyle,
  busY?: number
): string {
  const midY = busY !== undefined ? busY : (sy + ey) / 2;
  if (branchStyle === 'straight' || Math.abs(ex - sx) < 1) {
    return `M ${sx} ${sy} L ${ex} ${ey}`;
  }
  if (branchStyle === 'curve') {
    return `M ${sx} ${sy} C ${sx} ${midY}, ${ex} ${midY}, ${ex} ${ey}`;
  }
  const dirX = ex > sx ? 1 : -1;
  const dirY = ey > sy ? 1 : -1;
  const r = Math.min(8, Math.abs(ex - sx) / 2, Math.abs(midY - sy) / 2, Math.abs(ey - midY) / 2);
  if (r < 1) {
    return `M ${sx} ${sy} L ${sx} ${midY} L ${ex} ${midY} L ${ex} ${ey}`;
  }
  return [
    `M ${sx} ${sy}`,
    `L ${sx} ${midY - dirY * r}`,
    `Q ${sx} ${midY} ${sx + dirX * r} ${midY}`,
    `L ${ex - dirX * r} ${midY}`,
    `Q ${ex} ${midY} ${ex} ${midY + dirY * r}`,
    `L ${ex} ${ey}`,
  ].join(' ');
}

function buildBraceGroupPath(
  from: NodeLayout,
  siblings: NodeLayout[],
  dir: 'right' | 'left',
  getAnchorY: (l: Pick<NodeLayout, 'y' | 'height' | 'node'>) => number
): string {
  const sx = dir === 'right' ? from.x + from.width : from.x;
  const sy = getAnchorY(from);
  const s = dir === 'right' ? 1 : -1;
  const firstY = siblings[0].y + siblings[0].height / 2;
  const lastY = siblings[siblings.length - 1].y + siblings[siblings.length - 1].height / 2;
  const childEdgeX =
    dir === 'right'
      ? Math.min(...siblings.map((c) => c.x))
      : Math.max(...siblings.map((c) => c.x + c.width));
  const midX = sx + (childEdgeX - sx) * 0.52;
  const parts: string[] = [
    `M ${sx} ${sy} L ${midX - 6 * s} ${sy}`,
    `M ${midX - 6 * s} ${sy} C ${midX + 4 * s} ${sy}, ${midX - 2 * s} ${firstY}, ${midX + 8 * s} ${firstY}`,
    `M ${midX - 6 * s} ${sy} C ${midX + 4 * s} ${sy}, ${midX - 2 * s} ${lastY}, ${midX + 8 * s} ${lastY}`,
  ];
  for (const c of siblings) {
    const cy = c.y + c.height / 2;
    const tx = dir === 'right' ? c.x : c.x + c.width;
    parts.push(`M ${midX + 8 * s} ${cy} L ${tx} ${cy}`);
  }
  return parts.join(' ');
}

export function materializeStructureEdges(
  edges: StructureEdgeSpec[],
  params: StructureLayoutParams
): StructureTreeConnection[] {
  const out: StructureTreeConnection[] = [];

  for (const e of edges) {
    let path = '';
    switch (e.kind) {
      case 'spine': {
        if (e.spineFrom && e.spineTo) {
          path = `M ${e.spineFrom.x} ${e.spineFrom.y} L ${e.spineTo.x} ${e.spineTo.y}`;
        }
        break;
      }
      case 'horizontal-right': {
        const sx = e.from.x + e.from.width;
        const sy = params.getAnchorY(e.from);
        const ex = e.to.x;
        const ey = params.getAnchorY(e.to);
        path = params.buildHorizontalBranchPath(sx, sy, ex, ey, e.branchStyle, e.isDepthOne);
        break;
      }
      case 'horizontal-left': {
        const sx = e.from.x;
        const sy = params.getAnchorY(e.from);
        const ex = e.to.x + e.to.width;
        const ey = params.getAnchorY(e.to);
        path = params.buildHorizontalBranchPath(sx, sy, ex, ey, e.branchStyle, e.isDepthOne);
        break;
      }
      case 'brace-right':
      case 'brace-left': {
        if (e.groupSiblings && e.groupSiblings.length > 0) {
          path = buildBraceGroupPath(
            e.from,
            e.groupSiblings,
            e.kind === 'brace-left' ? 'left' : 'right',
            params.getAnchorY
          );
        } else {
          continue;
        }
        break;
      }
      case 'org-down': {
        const sx = e.from.x + e.from.width / 2;
        const sy = e.from.y + e.from.height;
        const ex = e.to.x + e.to.width / 2;
        const ey = e.to.y;
        path = buildOrgEdgePath(sx, sy, ex, ey, e.branchStyle, e.spineY);
        break;
      }
      case 'org-up': {
        const sx = e.from.x + e.from.width / 2;
        const sy = e.from.y;
        const ex = e.to.x + e.to.width / 2;
        const ey = e.to.y + e.to.height;
        path = buildOrgEdgePath(sx, sy, ex, ey, e.branchStyle, e.spineY);
        break;
      }
      case 'tree-right': {
        const sx = e.from.x + 14;
        const sy = e.from.y + e.from.height;
        const ex = e.to.x;
        const ey = e.to.y + e.to.height / 2;
        if (e.branchStyle === 'straight') {
          path = `M ${sx} ${sy} L ${ex} ${ey}`;
        } else if (e.branchStyle === 'curve') {
          path = `M ${sx} ${sy} C ${sx} ${ey}, ${sx} ${ey}, ${ex} ${ey}`;
        } else {
          path = `M ${sx} ${sy} L ${sx} ${ey} L ${ex} ${ey}`;
        }
        break;
      }
      case 'tree-left': {
        const sx = e.from.x + e.from.width - 14;
        const sy = e.from.y + e.from.height;
        const ex = e.to.x + e.to.width;
        const ey = e.to.y + e.to.height / 2;
        if (e.branchStyle === 'straight') {
          path = `M ${sx} ${sy} L ${ex} ${ey}`;
        } else if (e.branchStyle === 'curve') {
          path = `M ${sx} ${sy} C ${sx} ${ey}, ${sx} ${ey}, ${ex} ${ey}`;
        } else {
          path = `M ${sx} ${sy} L ${sx} ${ey} L ${ex} ${ey}`;
        }
        break;
      }
      case 'timeline-h-stem': {
        const cx = e.to.x + e.to.width / 2;
        const sy = e.spineY ?? e.from.y + e.from.height / 2;
        const ey = e.to.side === 'top' ? e.to.y + e.to.height : e.to.y;
        path = `M ${cx} ${sy} L ${cx} ${ey}`;
        break;
      }
      case 'timeline-v-stem': {
        const sx = e.spineX ?? e.from.x + e.from.width / 2;
        const cy = e.to.y + e.to.height / 2;
        const ex = e.to.side === 'left' ? e.to.x + e.to.width : e.to.x;
        path = `M ${sx} ${cy} L ${ex} ${cy}`;
        break;
      }
      case 'fishbone-bone': {
        const sy = e.spineY ?? e.from.y + e.from.height / 2;
        const ex = e.to.x + e.to.width / 2;
        const ey = e.to.side === 'top' ? e.to.y + e.to.height : e.to.y;
        const slant = e.fishboneDir === 'right' ? 28 : -28;
        path = `M ${ex + slant} ${sy} L ${ex} ${ey}`;
        break;
      }
      case 'matrix-link': {
        const sx = e.from.x + e.from.width / 2;
        const sy = e.from.y + e.from.height;
        const ex = e.to.x + e.to.width / 2;
        const ey = e.to.y;
        path = buildOrgEdgePath(sx, sy, ex, ey, e.branchStyle, sy + 16);
        break;
      }
      case 'treetable-link': {
        const sx = e.from.x + e.from.width;
        const sy = e.from.y + e.from.height / 2;
        const ex = e.to.x;
        const ey = e.to.y + e.to.height / 2;
        path = params.buildHorizontalBranchPath(sx, sy, ex, ey, e.branchStyle, e.isDepthOne);
        break;
      }
    }

    if (path) {
      out.push({
        id: e.id,
        from: e.from,
        to: e.to,
        path,
        branchStyle: e.branchStyle,
        color: e.color,
        lineStyle: e.lineStyle,
        lineWidth: e.lineWidth,
        arrowEnd: e.arrowEnd,
        tapered: e.tapered,
        isDepthOne: e.isDepthOne,
      });
    }
  }

  return out;
}

export function layoutTreeWithStructure(
  root: MindMapNode,
  structure: MindMapStructureType,
  originX: number,
  originY: number,
  params: StructureLayoutParams,
  extraFlags?: { isSummaryTopic?: boolean; isFloatingRoot?: boolean; floatingId?: string }
): { layouts: NodeLayout[]; connections: StructureTreeConnection[] } {
  const placed = placeSubtreeByStructure(
    root,
    0,
    structure,
    structure === 'left' ? 'left' : 'right',
    params,
    {},
    extraFlags
  );
  shiftPlacedBox(placed, originX, originY);
  const connections = materializeStructureEdges(placed.edges, params);
  return { layouts: placed.layouts, connections };
}
