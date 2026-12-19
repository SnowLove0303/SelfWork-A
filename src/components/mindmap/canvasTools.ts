/**
 * L2 Canvas Geometry Tools: Multi-Rect Alignment, Distribution, Smart Snap Guidelines,
 * and Zone Superpowers (Fit-to-Content, Z-Order, Enclosure Predicate).
 */

import type { MindMapZone } from '../../types/mindmap.ts';

export interface CanvasRectItem {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export type CanvasAlignment = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

export function alignRectItems(
  items: CanvasRectItem[],
  alignment: CanvasAlignment
): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  if (items.length < 2) return out;

  const minX = Math.min(...items.map((i) => i.x));
  const maxX = Math.max(...items.map((i) => i.x + i.width));
  const minY = Math.min(...items.map((i) => i.y));
  const maxY = Math.max(...items.map((i) => i.y + i.height));
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;

  for (const item of items) {
    let x = item.x;
    let y = item.y;
    if (alignment === 'left') x = minX;
    else if (alignment === 'center') x = midX - item.width / 2;
    else if (alignment === 'right') x = maxX - item.width;
    else if (alignment === 'top') y = minY;
    else if (alignment === 'middle') y = midY - item.height / 2;
    else if (alignment === 'bottom') y = maxY - item.height;
    out.set(item.id, { x: Math.round(x), y: Math.round(y) });
  }
  return out;
}

export function distributeRectItems(
  items: CanvasRectItem[],
  axis: 'horizontal' | 'vertical'
): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  if (items.length < 3) return out;

  if (axis === 'horizontal') {
    const sorted = [...items].sort((a, b) => a.x - b.x);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const totalSpan = last.x + last.width - first.x;
    const totalWidth = sorted.reduce((acc, i) => acc + i.width, 0);
    const gap = (totalSpan - totalWidth) / (sorted.length - 1);
    let cursor = first.x;
    for (const item of sorted) {
      out.set(item.id, { x: Math.round(cursor), y: item.y });
      cursor += item.width + gap;
    }
  } else {
    const sorted = [...items].sort((a, b) => a.y - b.y);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const totalSpan = last.y + last.height - first.y;
    const totalHeight = sorted.reduce((acc, i) => acc + i.height, 0);
    const gap = (totalSpan - totalHeight) / (sorted.length - 1);
    let cursor = first.y;
    for (const item of sorted) {
      out.set(item.id, { x: item.x, y: Math.round(cursor) });
      cursor += item.height + gap;
    }
  }

  return out;
}

export interface SnapGuideLine {
  axis: 'x' | 'y';
  pos: number;
  from: number;
  to: number;
}

export function computeSnapGuidelines(
  moving: Pick<CanvasRectItem, 'x' | 'y' | 'width' | 'height'>,
  peers: CanvasRectItem[],
  threshold = 6
): { x: number; y: number; guides: SnapGuideLine[] } {
  let snappedX = moving.x;
  let snappedY = moving.y;
  let bestDx = threshold + 1;
  let bestDy = threshold + 1;
  let guideX: SnapGuideLine | null = null;
  let guideY: SnapGuideLine | null = null;

  const mEdgesX = [
    { offset: 0, val: moving.x },
    { offset: moving.width / 2, val: moving.x + moving.width / 2 },
    { offset: moving.width, val: moving.x + moving.width },
  ];
  const mEdgesY = [
    { offset: 0, val: moving.y },
    { offset: moving.height / 2, val: moving.y + moving.height / 2 },
    { offset: moving.height, val: moving.y + moving.height },
  ];

  for (const p of peers) {
    const pValsX = [p.x, p.x + p.width / 2, p.x + p.width];
    for (const mx of mEdgesX) {
      for (const px of pValsX) {
        const d = Math.abs(mx.val - px);
        if (d <= threshold && d < bestDx) {
          bestDx = d;
          snappedX = Math.round(px - mx.offset);
          guideX = {
            axis: 'x',
            pos: Math.round(px),
            from: Math.min(moving.y, p.y) - 16,
            to: Math.max(moving.y + moving.height, p.y + p.height) + 16,
          };
        }
      }
    }

    const pValsY = [p.y, p.y + p.height / 2, p.y + p.height];
    for (const my of mEdgesY) {
      for (const py of pValsY) {
        const d = Math.abs(my.val - py);
        if (d <= threshold && d < bestDy) {
          bestDy = d;
          snappedY = Math.round(py - my.offset);
          guideY = {
            axis: 'y',
            pos: Math.round(py),
            from: Math.min(moving.x, p.x) - 16,
            to: Math.max(moving.x + moving.width, p.x + p.width) + 16,
          };
        }
      }
    }
  }

  const guides: SnapGuideLine[] = [];
  if (guideX) guides.push(guideX);
  if (guideY) guides.push(guideY);
  return { x: snappedX, y: snappedY, guides };
}

export function isRectInsideZone(
  rect: Pick<CanvasRectItem, 'x' | 'y' | 'width' | 'height'>,
  zone: Pick<MindMapZone, 'x' | 'y' | 'width' | 'height'>
): boolean {
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  return (
    cx >= zone.x &&
    cx <= zone.x + zone.width &&
    cy >= zone.y &&
    cy <= zone.y + zone.height
  );
}

export function computeZoneFitRect(
  zone: MindMapZone,
  candidateRects: CanvasRectItem[],
  pad = 22
): { x: number; y: number; width: number; height: number } | null {
  const enclosed = candidateRects.filter((r) => isRectInsideZone(r, zone));
  if (enclosed.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of enclosed) {
    if (r.x < minX) minX = r.x;
    if (r.y < minY) minY = r.y;
    if (r.x + r.width > maxX) maxX = r.x + r.width;
    if (r.y + r.height > maxY) maxY = r.y + r.height;
  }

  const topPad = pad + 20;
  return {
    x: Math.round(minX - pad),
    y: Math.round(minY - topPad),
    width: Math.max(140, Math.round(maxX - minX + pad * 2)),
    height: Math.max(90, Math.round(maxY - minY + topPad + pad)),
  };
}

export function applyZoneZOrder(
  zones: MindMapZone[],
  zoneId: string,
  direction: 'front' | 'back'
): MindMapZone[] {
  const target = zones.find((z) => z.id === zoneId);
  if (!target) return zones;
  const zVals = zones.map((z, idx) => z.zIndex ?? idx);
  const nextZ =
    direction === 'front' ? Math.max(...zVals, 0) + 1 : Math.min(...zVals, 0) - 1;
  return zones.map((z) => (z.id === zoneId ? { ...z, zIndex: nextZ } : z));
}

export interface PopoverAnchorRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface PopoverPlacementInput {
  pointX: number;
  pointY: number;
  anchorRect?: PopoverAnchorRect;
  menuWidth: number;
  menuHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  gap?: number;
  margin?: number;
}

export interface PopoverPlacementResult {
  left: number;
  top: number;
  maxHeight: number;
  side: 'right' | 'left' | 'pointer';
}

function clampFinite(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.max(min, Math.min(value, max));
}

/**
 * Computes viewport-safe popover coordinates anchored preferentially to the right of
 * an object's bounding rect (flipping left when right space is insufficient), or beside
 * the pointer when no anchor rect is supplied.
 */
export function computePopoverPosition(
  input: PopoverPlacementInput
): PopoverPlacementResult {
  const safeMargin = Math.max(0, input.margin ?? 10);
  const safeGap = Math.max(0, input.gap ?? 8);
  const safeW = Math.max(1, input.menuWidth);
  const safeH = Math.max(1, input.menuHeight);
  const vpW = Math.max(1, input.viewportWidth);
  const vpH = Math.max(1, input.viewportHeight);

  const maxHeight = Math.max(1, Math.floor(vpH - safeMargin * 2));
  const effectiveH = Math.min(safeH, maxHeight);
  const maxLeft = Math.max(safeMargin, vpW - safeW - safeMargin);
  const maxTop = Math.max(safeMargin, vpH - effectiveH - safeMargin);

  let left: number;
  let top: number;
  let side: 'right' | 'left' | 'pointer';

  if (input.anchorRect) {
    const anchor = input.anchorRect;
    const rightCandidate = anchor.right + safeGap;
    const leftCandidate = anchor.left - safeGap - safeW;

    if (rightCandidate + safeW <= vpW - safeMargin) {
      side = 'right';
      left = clampFinite(rightCandidate, safeMargin, maxLeft);
    } else if (leftCandidate >= safeMargin) {
      side = 'left';
      left = clampFinite(leftCandidate, safeMargin, maxLeft);
    } else {
      const rightRoom = vpW - safeMargin - rightCandidate;
      const leftRoom = anchor.left - safeGap - safeMargin;
      side = rightRoom >= leftRoom ? 'right' : 'left';
      left = clampFinite(
        side === 'right' ? rightCandidate : leftCandidate,
        safeMargin,
        maxLeft
      );
    }

    const rawTop =
      input.pointY - anchor.top > effectiveH / 2
        ? Math.min(anchor.bottom, input.pointY) - effectiveH / 2
        : anchor.top;
    top = clampFinite(rawTop, safeMargin, maxTop);
  } else {
    side = 'pointer';
    const pointerOffset = Math.round(safeGap / 2);
    const rightCandidate = input.pointX + pointerOffset;
    const leftCandidate = input.pointX - pointerOffset - safeW;
    left =
      rightCandidate + safeW <= vpW - safeMargin
        ? clampFinite(rightCandidate, safeMargin, maxLeft)
        : clampFinite(leftCandidate, safeMargin, maxLeft);
    top = clampFinite(input.pointY + pointerOffset, safeMargin, maxTop);
  }

  return {
    left: Math.round(left),
    top: Math.round(top),
    maxHeight,
    side,
  };
}

export interface ContinuousDragDeltaInput {
  startX: number;
  startY: number;
  clientX: number;
  clientY: number;
  zoom: number;
  deadzonePx?: number;
  anchor?: { x: number; y: number } | null;
}

export interface ContinuousDragDeltaResult {
  active: boolean;
  anchor: { x: number; y: number } | null;
  dx: number;
  dy: number;
}

/**
 * Pure 2D deadzone-reanchored drag delta primitive:
 * - Remains inactive (0, 0) while pointer displacement stays inside `deadzonePx`.
 * - Upon crossing `deadzonePx`, locks a radial anchor on the deadzone circle along the
 *   motion vector so slow drags launch smoothly from ~0px (zero teleport jump) while
 *   single-frame fast flicks preserve `dist - deadzonePx`.
 * - Scales by clamped positive `zoom` with sub-pixel floating precision.
 */
export function computeContinuousDragDelta(
  input: ContinuousDragDeltaInput
): ContinuousDragDeltaResult {
  const safeZoom = Number.isFinite(input.zoom) && input.zoom > 0 ? input.zoom : 1;
  const deadzone = Math.max(0, Number.isFinite(input.deadzonePx) ? input.deadzonePx! : 5);

  let anchor = input.anchor ?? null;
  if (!anchor) {
    const rawDx = input.clientX - input.startX;
    const rawDy = input.clientY - input.startY;
    const dist = Math.hypot(rawDx, rawDy);
    if (dist < deadzone) {
      return { active: false, anchor: null, dx: 0, dy: 0 };
    }
    if (deadzone === 0 || dist === 0) {
      anchor = { x: input.startX, y: input.startY };
    } else {
      const ratio = deadzone / dist;
      anchor = {
        x: input.startX + rawDx * ratio,
        y: input.startY + rawDy * ratio,
      };
    }
  }

  return {
    active: true,
    anchor,
    dx: (input.clientX - anchor.x) / safeZoom,
    dy: (input.clientY - anchor.y) / safeZoom,
  };
}

export interface MindMapInteractionPolicy {
  readonly hitPadX: number;
  readonly hitPadY: number;
  readonly beforeZoneRatio: number;
  readonly afterZoneRatio: number;
  readonly detachMarginPx: number;
}

export const DEFAULT_MINDMAP_INTERACTION_POLICY: MindMapInteractionPolicy = {
  hitPadX: 10,
  hitPadY: 8,
  beforeZoneRatio: 0.25,
  afterZoneRatio: 0.75,
  detachMarginPx: 44,
};

export interface CanvasDropCandidateLayout {
  nodeId: string;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  isFloatingRoot?: boolean;
  isSummaryTopic?: boolean;
}

export interface CanvasDropHitResult {
  targetId: string;
  targetTitle: string;
  zone: 'before' | 'inside' | 'after';
}

/**
 * Pure L2 vertical drop-zone classifier parameterized by L1 interaction policy.
 * Shared across MindMap canvas nodes, Outliner rows, and Left Outline Sidebar rows.
 */
export function resolveVerticalDropZone(params: {
  relY: number;
  isRootLevel: boolean;
  policy?: MindMapInteractionPolicy;
}): 'before' | 'inside' | 'after' {
  const { relY, isRootLevel, policy = DEFAULT_MINDMAP_INTERACTION_POLICY } = params;
  if (isRootLevel) return 'inside';
  if (relY < policy.beforeZoneRatio) return 'before';
  if (relY > policy.afterZoneRatio) return 'after';
  return 'inside';
}

/**
 * Pure L2 canvas drop-target resolver shared uniformly across branch, batch, and floating-topic drags.
 */
export function resolveCanvasDropHit(params: {
  cx: number;
  cy: number;
  layouts: readonly CanvasDropCandidateLayout[];
  excludedTargetIds: ReadonlySet<string>;
  policy?: MindMapInteractionPolicy;
}): CanvasDropHitResult | null {
  const {
    cx,
    cy,
    layouts,
    excludedTargetIds,
    policy = DEFAULT_MINDMAP_INTERACTION_POLICY,
  } = params;

  for (const l of layouts) {
    if (excludedTargetIds.has(l.nodeId) || l.isSummaryTopic) continue;
    if (
      cx >= l.x - policy.hitPadX &&
      cx <= l.x + l.width + policy.hitPadX &&
      cy >= l.y - policy.hitPadY &&
      cy <= l.y + l.height + policy.hitPadY
    ) {
      const zone = resolveVerticalDropZone({
        relY: (cy - l.y) / Math.max(1, l.height),
        isRootLevel: Boolean(l.depth === 0 || l.isFloatingRoot),
        policy,
      });
      return {
        targetId: l.nodeId,
        targetTitle: l.title,
        zone,
      };
    }
  }
  return null;
}

/**
 * Pure L2 predicate determining when a non-root branch dragged into blank canvas detaches into a floating topic.
 */
export function shouldDetachDragToFloating(params: {
  cx: number;
  cy: number;
  origRect: { x: number; y: number; width: number; height: number };
  hasDropTarget: boolean;
  isFloatingRoot: boolean;
  isMainRoot: boolean;
  policy?: MindMapInteractionPolicy;
}): boolean {
  const {
    cx,
    cy,
    origRect,
    hasDropTarget,
    isFloatingRoot,
    isMainRoot,
    policy = DEFAULT_MINDMAP_INTERACTION_POLICY,
  } = params;
  if (hasDropTarget || isFloatingRoot || isMainRoot) return false;
  const m = policy.detachMarginPx;
  return (
    cx < origRect.x - m ||
    cx > origRect.x + origRect.width + m ||
    cy < origRect.y - m ||
    cy > origRect.y + origRect.height + m
  );
}

export interface MindMapDragPreviewPolicy {
  readonly childOffsetX: number;
  readonly slotGapY: number;
  readonly curveTension: number;
  readonly ghostMinWidth: number;
  readonly ghostMaxWidth: number;
  readonly ghostMinHeight: number;
  readonly ghostHeight: number;
  readonly cursorBiasFactor: number;
  readonly maxCursorBiasY: number;
  readonly colors: {
    readonly inside: string;
    readonly before: string;
    readonly after: string;
    readonly detach: string;
  };
}

export const DEFAULT_MINDMAP_DRAG_PREVIEW_POLICY: MindMapDragPreviewPolicy = {
  childOffsetX: 46,
  slotGapY: 16,
  curveTension: 0.52,
  ghostMinWidth: 96,
  ghostMaxWidth: 220,
  ghostMinHeight: 24,
  ghostHeight: 34,
  cursorBiasFactor: 0.35,
  maxCursorBiasY: 28,
  colors: {
    inside: '#34D399',
    before: '#38BDF8',
    after: '#38BDF8',
    detach: '#A78BFA',
  },
};

export interface DragPreviewBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface DragPreviewGeometry {
  readonly mode: 'inside' | 'before' | 'after' | 'detach';
  readonly ghostRect: DragPreviewBox;
  readonly anchorPoint: { readonly x: number; readonly y: number } | null;
  readonly entryPoint: { readonly x: number; readonly y: number } | null;
  readonly curvePath: string | null;
  readonly slotLine: { readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number } | null;
  readonly accentColor: string;
}

function buildHorizontalBezier(
  ax: number,
  ay: number,
  ex: number,
  ey: number,
  tension: number
): string {
  const dx = ex - ax;
  const c1x = ax + dx * tension;
  const c2x = ex - dx * tension;
  return `M ${ax.toFixed(1)} ${ay.toFixed(1)} C ${c1x.toFixed(1)} ${ay.toFixed(1)}, ${c2x.toFixed(1)} ${ey.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`;
}

/**
 * Pure L2 Xmind-style branch drag-merge preview geometry engine.
 * Computes ghost placeholder bounds, parent-to-ghost Bezier guide curve (拟线),
 * and sibling insertion slot indicator from layout rects and L1 policy.
 */
export function computeDragPreviewGeometry(params: {
  draggedRect: DragPreviewBox;
  targetRect: DragPreviewBox | null;
  parentRect?: DragPreviewBox | null;
  zone: 'before' | 'inside' | 'after' | null;
  isLeftBranch?: boolean;
  isTargetRoot?: boolean;
  detachPos?: { readonly x: number; readonly y: number } | null;
  cursorCanvas?: { readonly x: number; readonly y: number } | null;
  policy?: MindMapDragPreviewPolicy;
}): DragPreviewGeometry | null {
  const {
    draggedRect,
    targetRect,
    parentRect = null,
    zone,
    isLeftBranch = false,
    isTargetRoot = false,
    detachPos = null,
    cursorCanvas = null,
    policy = DEFAULT_MINDMAP_DRAG_PREVIEW_POLICY,
  } = params;

  const ghostW = Math.max(
    policy.ghostMinWidth,
    Math.min(policy.ghostMaxWidth, Math.round(draggedRect.width))
  );
  const ghostH = Math.max(
    policy.ghostMinHeight,
    Math.min(Math.round(draggedRect.height), policy.ghostHeight)
  );

  if (targetRect && zone) {
    if (zone === 'inside') {
      const targetMidX = targetRect.x + targetRect.width / 2;
      const goLeft = isTargetRoot && cursorCanvas ? cursorCanvas.x < targetMidX : isLeftBranch;
      const dir = goLeft ? -1 : 1;

      const ghostX =
        dir > 0
          ? Math.round(targetRect.x + targetRect.width + policy.childOffsetX)
          : Math.round(targetRect.x - policy.childOffsetX - ghostW);
      const targetMidY = targetRect.y + targetRect.height / 2;
      const rawBias = cursorCanvas ? (cursorCanvas.y - targetMidY) * policy.cursorBiasFactor : 0;
      const cursorBias = Math.max(-policy.maxCursorBiasY, Math.min(policy.maxCursorBiasY, rawBias));
      const ghostY = Math.round(targetMidY - ghostH / 2 + cursorBias);

      const ax = dir > 0 ? targetRect.x + targetRect.width : targetRect.x;
      const ay = targetMidY;
      const ex = dir > 0 ? ghostX : ghostX + ghostW;
      const ey = ghostY + ghostH / 2;

      return {
        mode: 'inside',
        ghostRect: { x: ghostX, y: ghostY, width: ghostW, height: ghostH },
        anchorPoint: { x: ax, y: ay },
        entryPoint: { x: ex, y: ey },
        curvePath: buildHorizontalBezier(ax, ay, ex, ey, policy.curveTension),
        slotLine: null,
        accentColor: policy.colors.inside,
      };
    }

    // Sibling insertion ('before' | 'after')
    const slotY =
      zone === 'before'
        ? Math.round(targetRect.y - policy.slotGapY)
        : Math.round(targetRect.y + targetRect.height + policy.slotGapY);
    const ghostX = isLeftBranch
      ? Math.round(targetRect.x + targetRect.width - ghostW)
      : Math.round(targetRect.x);
    const ghostY = Math.round(slotY - ghostH / 2);

    let anchorPoint: { x: number; y: number } | null = null;
    let entryPoint: { x: number; y: number } | null = null;
    let curvePath: string | null = null;

    if (parentRect) {
      const parentMidX = parentRect.x + parentRect.width / 2;
      const targetMidX = targetRect.x + targetRect.width / 2;
      const dir = targetMidX < parentMidX ? -1 : 1;
      const ax = dir > 0 ? parentRect.x + parentRect.width : parentRect.x;
      const ay = parentRect.y + parentRect.height / 2;
      const ex = dir > 0 ? ghostX : ghostX + ghostW;
      const ey = ghostY + ghostH / 2;
      anchorPoint = { x: ax, y: ay };
      entryPoint = { x: ex, y: ey };
      curvePath = buildHorizontalBezier(ax, ay, ex, ey, policy.curveTension);
    }

    return {
      mode: zone,
      ghostRect: { x: ghostX, y: ghostY, width: ghostW, height: ghostH },
      anchorPoint,
      entryPoint,
      curvePath,
      slotLine: {
        x1: Math.round(targetRect.x),
        y1: slotY,
        x2: Math.round(targetRect.x + targetRect.width),
        y2: slotY,
      },
      accentColor: policy.colors[zone],
    };
  }

  if (detachPos) {
    return {
      mode: 'detach',
      ghostRect: {
        x: Math.round(detachPos.x),
        y: Math.round(detachPos.y),
        width: ghostW,
        height: ghostH,
      },
      anchorPoint: null,
      entryPoint: null,
      curvePath: null,
      slotLine: null,
      accentColor: policy.colors.detach,
    };
  }

  return null;
}
