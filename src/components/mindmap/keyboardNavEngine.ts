import type { MindMapStructureType, NodeLayout } from '../../types/mindmap.ts';
import type { MindMapKeyboardNavPolicy, MindMapStructureSpec } from './catalogs.ts';

export type MindMapNavDirection = 'up' | 'down' | 'left' | 'right';

export type NavStructureAxisSpec = Pick<
  MindMapStructureSpec,
  'id' | 'navAxis' | 'bilateralSplit'
>;

export interface KeyboardNavInput {
  readonly layouts: readonly NodeLayout[];
  readonly direction: MindMapNavDirection;
  readonly currentSelectedIds: readonly string[];
  readonly anchorId: string | null;
  readonly currentId?: string | null;
  readonly shiftKey?: boolean;
  readonly policy: MindMapKeyboardNavPolicy;
  readonly structureSpecs?: readonly NavStructureAxisSpec[];
}

export interface KeyboardNavResult {
  readonly targetId: string | null;
  readonly nextSelectedIds: string[];
  readonly nextAnchorId: string | null;
}

function centerX(l: NodeLayout): number {
  return l.x + l.width / 2;
}

function centerY(l: NodeLayout): number {
  return l.y + l.height / 2;
}

function axisUnit(dir: MindMapNavDirection): { ux: number; uy: number; isHorizontal: boolean } {
  switch (dir) {
    case 'right':
      return { ux: 1, uy: 0, isHorizontal: true };
    case 'left':
      return { ux: -1, uy: 0, isHorizontal: true };
    case 'down':
      return { ux: 0, uy: 1, isHorizontal: false };
    case 'up':
      return { ux: 0, uy: -1, isHorizontal: false };
  }
}

function signedBoxGapX(from: NodeLayout, to: NodeLayout): number {
  if (to.x >= from.x + from.width - 4) return to.x - (from.x + from.width);
  if (from.x >= to.x + to.width - 4) return from.x - (to.x + to.width);
  return -Math.min(
    Math.min(from.x + from.width, to.x + to.width) - Math.max(from.x, to.x),
    from.width,
    to.width
  );
}

function signedBoxGapY(from: NodeLayout, to: NodeLayout): number {
  if (to.y >= from.y + from.height - 4) return to.y - (from.y + from.height);
  if (from.y >= to.y + to.height - 4) return from.y - (to.y + to.height);
  return -Math.min(
    Math.min(from.y + from.height, to.y + to.height) - Math.max(from.y, to.y),
    from.height,
    to.height
  );
}

function isBoxInDir(from: NodeLayout, to: NodeLayout, dir: MindMapNavDirection): boolean {
  switch (dir) {
    case 'right':
      return to.x >= from.x + from.width - 4;
    case 'left':
      return to.x + to.width <= from.x + 4;
    case 'down':
      return to.y >= from.y + from.height - 4;
    case 'up':
      return to.y + to.height <= from.y + 4;
  }
}

function isDominantCenterDir(from: NodeLayout, to: NodeLayout, dir: MindMapNavDirection): boolean {
  const { ux, uy } = axisUnit(dir);
  const dx = centerX(to) - centerX(from);
  const dy = centerY(to) - centerY(from);
  const dot = dx * ux + dy * uy;
  const perp = Math.abs(dx * uy - dy * ux);
  return dot > 8 && dot >= perp;
}

/**
 * Resolves a parent->children expansion axis from L1 structure metadata (`navAxis`),
 * falling back to topological `side` metadata or pure orthogonal box overlap when unannotated.
 */
function resolveParentExpansionAxis(
  parent: NodeLayout,
  children: readonly NodeLayout[],
  specById: ReadonlyMap<MindMapStructureType, NavStructureAxisSpec>
): 'horizontal' | 'vertical' | 'grid' {
  const spec = parent.effectiveStructure ? specById.get(parent.effectiveStructure) : undefined;
  if (spec) return spec.navAxis;

  if (children.length > 0) {
    const hasVerticalSides = children.some((c) => c.side === 'top' || c.side === 'bottom');
    const hasHorizontalSides = children.some((c) => c.side === 'left' || c.side === 'right');
    if (hasVerticalSides && !hasHorizontalSides) return 'vertical';
    if (hasHorizontalSides && !hasVerticalSides) {
      const allVertSeparated = children.every((c) => signedBoxGapY(parent, c) > 2);
      const allHorizSeparated = children.every((c) => signedBoxGapX(parent, c) > 2);
      if (allVertSeparated && !allHorizSeparated) return 'vertical';
      return 'horizontal';
    }
    const minGapX = Math.min(...children.map((c) => signedBoxGapX(parent, c)));
    const minGapY = Math.min(...children.map((c) => signedBoxGapY(parent, c)));
    if (minGapY > 2 && minGapX <= 2) return 'vertical';
    if (minGapX > 2 && minGapY <= 2) return 'horizontal';
  }
  return 'horizontal';
}

function isAxisAlignedWithExpansion(
  isHorizontal: boolean,
  axis: 'horizontal' | 'vertical' | 'grid'
): boolean {
  if (axis === 'grid') return true;
  return isHorizontal ? axis === 'horizontal' : axis === 'vertical';
}

function isChildEligibleInDir(
  parent: NodeLayout,
  child: NodeLayout,
  allChildren: readonly NodeLayout[],
  dir: MindMapNavDirection,
  specById: ReadonlyMap<MindMapStructureType, NavStructureAxisSpec>
): boolean {
  const { isHorizontal } = axisUnit(dir);
  const axis = resolveParentExpansionAxis(parent, allChildren, specById);
  if (!isAxisAlignedWithExpansion(isHorizontal, axis)) {
    return false;
  }
  return isBoxInDir(parent, child, dir) || isDominantCenterDir(parent, child, dir);
}

function isParentEligibleInDir(
  child: NodeLayout,
  parent: NodeLayout,
  siblingsIncludingSelf: readonly NodeLayout[],
  dir: MindMapNavDirection,
  specById: ReadonlyMap<MindMapStructureType, NavStructureAxisSpec>
): boolean {
  const { isHorizontal } = axisUnit(dir);
  const axis = resolveParentExpansionAxis(parent, siblingsIncludingSelf, specById);
  if (!isAxisAlignedWithExpansion(isHorizontal, axis)) {
    return false;
  }
  return isBoxInDir(child, parent, dir) || isDominantCenterDir(child, parent, dir);
}

function pickBestChild(
  from: NodeLayout,
  candidates: readonly NodeLayout[],
  dir: MindMapNavDirection,
  orderById: ReadonlyMap<string, number>
): NodeLayout | null {
  if (candidates.length === 0) return null;
  const { isHorizontal } = axisUnit(dir);
  const fx = centerX(from);
  const fy = centerY(from);
  return [...candidates].sort((a, b) => {
    const aPerp = isHorizontal ? Math.abs(centerY(a) - fy) : Math.abs(centerX(a) - fx);
    const bPerp = isHorizontal ? Math.abs(centerY(b) - fy) : Math.abs(centerX(b) - fx);
    if (Math.abs(aPerp - bPerp) > 4) return aPerp - bPerp;
    const aGap = isHorizontal ? Math.abs(signedBoxGapX(from, a)) : Math.abs(signedBoxGapY(from, a));
    const bGap = isHorizontal ? Math.abs(signedBoxGapX(from, b)) : Math.abs(signedBoxGapY(from, b));
    if (Math.abs(aGap - bGap) > 4) return aGap - bGap;
    return (orderById.get(a.node.id) ?? 0) - (orderById.get(b.node.id) ?? 0);
  })[0];
}

function getHorizontalSplitBranchSide(
  node: NodeLayout,
  parent: NodeLayout
): 'left' | 'right' {
  if (node.side === 'left' || node.side === 'right') return node.side;
  return centerX(node) < centerX(parent) ? 'left' : 'right';
}

function hasBilateralHorizontalSplit(
  parent: NodeLayout | undefined,
  children: readonly NodeLayout[],
  specById: ReadonlyMap<MindMapStructureType, NavStructureAxisSpec>
): boolean {
  if (!parent) return false;
  const spec = parent.effectiveStructure ? specById.get(parent.effectiveStructure) : undefined;
  if (spec) return spec.bilateralSplit === true;
  if (children.length < 2) return false;
  const hasLeft = children.some((c) => c.side === 'left');
  const hasRight = children.some((c) => c.side === 'right');
  return hasLeft && hasRight;
}

function areOnSameHorizontalSplitSide(
  a: NodeLayout,
  b: NodeLayout,
  parent: NodeLayout | undefined,
  parentChildren: readonly NodeLayout[],
  specById: ReadonlyMap<MindMapStructureType, NavStructureAxisSpec>
): boolean {
  if (!hasBilateralHorizontalSplit(parent, parentChildren, specById) || !parent) {
    return true;
  }
  return getHorizontalSplitBranchSide(a, parent) === getHorizontalSplitBranchSide(b, parent);
}

function pickDirectionalNearest(
  from: NodeLayout,
  candidates: readonly NodeLayout[],
  dir: MindMapNavDirection,
  perpWeight: number,
  orderById: ReadonlyMap<string, number>
): NodeLayout | null {
  const { ux, uy } = axisUnit(dir);
  const fx = centerX(from);
  const fy = centerY(from);
  let best: NodeLayout | null = null;
  let bestScore = Infinity;

  for (const cand of candidates) {
    const dx = centerX(cand) - fx;
    const dy = centerY(cand) - fy;
    const primary = dx * ux + dy * uy;
    const perp = Math.abs(dx * uy - dy * ux);
    if (primary <= 4) continue;
    const score = primary + perp * perpWeight;
    if (
      score < bestScore - 0.5 ||
      (Math.abs(score - bestScore) <= 0.5 &&
        (orderById.get(cand.node.id) ?? 0) < (orderById.get(best?.node.id ?? '') ?? Infinity))
    ) {
      bestScore = score;
      best = cand;
    }
  }
  return best;
}

function resolveShiftSelection(
  cur: NodeLayout,
  target: NodeLayout,
  currentSelectedIds: readonly string[],
  anchorId: string | null,
  siblingsByParent: ReadonlyMap<string, NodeLayout[]>,
  byId: ReadonlyMap<string, NodeLayout>,
  dir: MindMapNavDirection,
  orderById: ReadonlyMap<string, number>,
  specById: ReadonlyMap<MindMapStructureType, NavStructureAxisSpec>
): { nextSelectedIds: string[]; nextAnchorId: string } {
  const effectiveAnchorId = anchorId && byId.has(anchorId) ? anchorId : cur.node.id;
  const anchorLayout = byId.get(effectiveAnchorId);
  const { ux, uy, isHorizontal } = axisUnit(dir);

  if (
    anchorLayout &&
    anchorLayout.parentId &&
    anchorLayout.parentId === cur.parentId &&
    cur.parentId === target.parentId
  ) {
    const rawSiblings = siblingsByParent.get(anchorLayout.parentId) ?? [];
    const parentLayout = byId.get(anchorLayout.parentId);
    const parentSpec = parentLayout?.effectiveStructure
      ? specById.get(parentLayout.effectiveStructure)
      : undefined;
    const sameSideSibs = rawSiblings.filter((s) =>
      areOnSameHorizontalSplitSide(s, anchorLayout, parentLayout, rawSiblings, specById)
    );
    // In 2D grid layouts (e.g. matrix), constrain Shift+Arrow range to the anchor's row/column band.
    const bandSibs =
      parentSpec?.navAxis === 'grid'
        ? sameSideSibs.filter((s) => {
            const orthDelta = isHorizontal
              ? Math.abs(centerY(s) - centerY(anchorLayout))
              : Math.abs(centerX(s) - centerX(anchorLayout));
            const orthBand = isHorizontal
              ? Math.max(anchorLayout.height, s.height) * 0.65
              : Math.max(anchorLayout.width, s.width) * 0.65;
            return orthDelta <= orthBand;
          })
        : sameSideSibs;

    const ordered = [...bandSibs].sort((a, b) => {
      const pa = centerX(a) * Math.abs(ux) + centerY(a) * Math.abs(uy);
      const pb = centerX(b) * Math.abs(ux) + centerY(b) * Math.abs(uy);
      if (Math.abs(pa - pb) > 2) return pa - pb;
      return (orderById.get(a.node.id) ?? 0) - (orderById.get(b.node.id) ?? 0);
    });
    const aIdx = ordered.findIndex((s) => s.node.id === anchorLayout.node.id);
    const tIdx = ordered.findIndex((s) => s.node.id === target.node.id);
    if (aIdx >= 0 && tIdx >= 0) {
      const start = Math.min(aIdx, tIdx);
      const end = Math.max(aIdx, tIdx);
      const rangeIds = ordered.slice(start, end + 1).map((s) => s.node.id);
      if (tIdx < aIdx) rangeIds.reverse();
      return { nextSelectedIds: rangeIds, nextAnchorId: effectiveAnchorId };
    }
  }

  const deduped = currentSelectedIds.filter((id) => id !== target.node.id && byId.has(id));
  if (!deduped.includes(cur.node.id)) deduped.unshift(cur.node.id);
  return {
    nextSelectedIds: [...deduped, target.node.id],
    nextAnchorId: effectiveAnchorId,
  };
}

/**
 * Pure L2 topology-first + spatial-fallback keyboard navigation engine for MindMap canvases.
 * Uses injected L1 structure axis specs and NodeLayout topology/geometry so all 15 Xmind
 * structures, mixed subtrees, and floating topics navigate deterministically.
 */
export function resolveMindMapKeyboardNavigation(input: KeyboardNavInput): KeyboardNavResult {
  const {
    layouts,
    direction,
    currentSelectedIds,
    anchorId,
    currentId,
    shiftKey = false,
    policy,
    structureSpecs = [],
  } = input;
  if (layouts.length === 0) {
    return { targetId: null, nextSelectedIds: [], nextAnchorId: null };
  }

  const specById = new Map<MindMapStructureType, NavStructureAxisSpec>();
  for (const s of structureSpecs) specById.set(s.id, s);

  const byId = new Map<string, NodeLayout>();
  const orderById = new Map<string, number>();
  const childrenByParent = new Map<string, NodeLayout[]>();
  layouts.forEach((l, idx) => {
    byId.set(l.node.id, l);
    orderById.set(l.node.id, idx);
    if (l.parentId) {
      const arr = childrenByParent.get(l.parentId) ?? [];
      arr.push(l);
      childrenByParent.set(l.parentId, arr);
    }
  });

  const centralRoot = layouts.find((l) => l.depth === 0 && !l.isFloatingRoot) ?? layouts[0];
  const hasActiveSelection = currentSelectedIds.some((id) => byId.has(id));
  const focusId = hasActiveSelection
    ? (currentId && byId.has(currentId) ? currentId : null) ??
      [...currentSelectedIds].reverse().find((id) => byId.has(id)) ??
      null
    : null;

  // Empty selection bootstrap ([ISSUE-01])
  if (!focusId) {
    if (!policy.autoSelectRootWhenEmpty) {
      return { targetId: null, nextSelectedIds: [], nextAnchorId: null };
    }
    const rootId = centralRoot.node.id;
    return { targetId: rootId, nextSelectedIds: [rootId], nextAnchorId: rootId };
  }

  const cur = byId.get(focusId)!;
  const { ux, uy, isHorizontal } = axisUnit(direction);
  let target: NodeLayout | null = null;

  // 1. Direct visible children separated along pressed direction
  const children = childrenByParent.get(cur.node.id) ?? [];
  const childCandidates = children.filter((c) =>
    isChildEligibleInDir(cur, c, children, direction, specById)
  );
  target = pickBestChild(cur, childCandidates, direction, orderById);

  // 2. Direct visible parent separated along pressed direction
  if (!target && cur.parentId) {
    const parent = byId.get(cur.parentId);
    if (parent) {
      const sibs = childrenByParent.get(parent.node.id) ?? [cur];
      if (isParentEligibleInDir(cur, parent, sibs, direction, specById)) {
        target = parent;
      }
    }
  }

  // 3. Same-parent visible siblings (preserving bilateral split side only when bilateralSplit applies)
  if (!target && cur.parentId) {
    const parent = byId.get(cur.parentId);
    const parentChildren = childrenByParent.get(cur.parentId) ?? [];
    const sameSideSibs = parentChildren.filter(
      (s) =>
        s.node.id !== cur.node.id &&
        areOnSameHorizontalSplitSide(s, cur, parent, parentChildren, specById)
    );
    const dirSibs = sameSideSibs.filter((s) => {
      const dx = centerX(s) - centerX(cur);
      const dy = centerY(s) - centerY(cur);
      const primary = dx * ux + dy * uy;
      const perp = Math.abs(dx * uy - dy * ux);
      return primary > 4 && primary >= perp * 0.4;
    });
    target = pickDirectionalNearest(cur, dirSibs, direction, 1.5, orderById);
  }

  // 4. Same-depth cross-branch cousin stepping
  if (!target && policy.allowCrossBranchCousinFallback && !cur.isFloatingRoot && cur.depth > 0) {
    const centralChildren = childrenByParent.get(centralRoot.node.id) ?? [];
    const cousins = layouts.filter((l) => {
      if (l.node.id === cur.node.id || l.isFloatingRoot || l.depth !== cur.depth) return false;
      if (
        !isHorizontal &&
        hasBilateralHorizontalSplit(centralRoot, centralChildren, specById) &&
        getHorizontalSplitBranchSide(l, centralRoot) !==
          getHorizontalSplitBranchSide(cur, centralRoot)
      ) {
        return false;
      }
      const dx = centerX(l) - centerX(cur);
      const dy = centerY(l) - centerY(cur);
      const primary = dx * ux + dy * uy;
      const perp = Math.abs(dx * uy - dy * ux);
      return (
        primary > 6 &&
        perp <= Math.max(cur.width, cur.height) + policy.cousinPerpSlackPx &&
        primary >= perp * 0.45
      );
    });
    target = pickDirectionalNearest(cur, cousins, direction, 0.5, orderById);
  }

  // 5. Tight corridor spatial & floating-topic fallback (thresholds driven by L1 policy)
  if (!target && policy.allowFloatingSpatialFallback) {
    const fx = centerX(cur);
    const fy = centerY(cur);
    const spatialCandidates = layouts.filter((l) => {
      if (l.node.id === cur.node.id) return false;
      const dx = centerX(l) - fx;
      const dy = centerY(l) - fy;
      const primary = dx * ux + dy * uy;
      const perp = Math.abs(dx * uy - dy * ux);
      if (primary <= 8) return false;
      if (cur.isFloatingRoot || l.isFloatingRoot) {
        return perp <= Math.max(64, primary * policy.spatialCorridorRatio);
      }
      const corridorHalf = isHorizontal
        ? Math.max(cur.height, l.height) * 0.5 + policy.horizontalSpatialSlackPx
        : Math.max(cur.width, l.width) * 0.5 + policy.spatialCrossAxisSlackPx;
      return perp <= corridorHalf && primary >= perp * 0.85;
    });
    target = pickDirectionalNearest(cur, spatialCandidates, direction, 2.2, orderById);
  }

  if (!target) {
    return {
      targetId: null,
      nextSelectedIds: [...currentSelectedIds],
      nextAnchorId: anchorId,
    };
  }

  if (shiftKey) {
    const { nextSelectedIds, nextAnchorId } = resolveShiftSelection(
      cur,
      target,
      currentSelectedIds,
      anchorId,
      childrenByParent,
      byId,
      direction,
      orderById,
      specById
    );
    return {
      targetId: target.node.id,
      nextSelectedIds,
      nextAnchorId,
    };
  }

  return {
    targetId: target.node.id,
    nextSelectedIds: [target.node.id],
    nextAnchorId: target.node.id,
  };
}
