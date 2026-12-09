/**
 * L2 Pure Obstacle-Aware Relationship Routing Engine (Zero React/DOM dependencies).
 * Shared 1:1 between live `MindMapCanvas.tsx` and high-fidelity SVG export `xmindCodec.ts`.
 *
 * When a relationship has no user-dragged custom control offsets (`controlOffset` / `control2Offset`),
 * evaluates standard and outer-corridor bypass candidates against all non-endpoint node AABBs
 * to pick an unobstructed, label-clear smooth Bezier (or orthogonal) path.
 * When the user has manually dragged control handles, preserves their exact custom curve verbatim.
 */

import type { MindMapRelAnchorSide, MindMapRelationship } from '../../types/mindmap.ts';

export interface RectBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ConcreteAnchorSide = Exclude<MindMapRelAnchorSide, 'auto'>;

export interface RoutedRelationshipGeometry {
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  c1x: number;
  c1y: number;
  c2x: number;
  c2y: number;
  anchor1X: number;
  anchor1Y: number;
  anchor2X: number;
  anchor2Y: number;
  resolvedSourceAnchor: ConcreteAnchorSide;
  resolvedTargetAnchor: ConcreteAnchorSide;
  pathD: string;
  labelX: number;
  labelY: number;
  labelT: number;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  collisionCount: number;
  labelCollisionCount: number;
  usedAutoBypass: boolean;
}

export interface RouteRelationshipInput {
  srcRect: RectBox;
  dstRect: RectBox;
  obstacles: readonly RectBox[];
  rel: Pick<
    MindMapRelationship,
    'sourceAnchor' | 'targetAnchor' | 'controlOffset' | 'control2Offset' | 'style' | 'label' | 'fontSize'
  >;
  defaultStyle?: 'curve' | 'angled' | 'straight';
  freeEndPt?: { mode: 'sourceEnd' | 'targetEnd'; x: number; y: number } | null;
}

export interface EstimatedLabelHalfSize {
  halfW: number;
  halfH: number;
}

const OBSTACLE_PAD = 14;
const BYPASS_CLEARANCE = 44;
const LABEL_HARD_PAD = 4;
const LABEL_CLEARANCE_PAD = 12;
const LABEL_MIN_BREATHING = 16;
const BEZIER_SAMPLES = 28;
const LABEL_T_CANDIDATES = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.2, 0.8] as const;

/**
 * Pure L2 typographic bounding-box estimator for relationship label badges.
 * Scales dynamically with CJK/fullwidth vs Latin character widths and font size.
 */
export function estimateRelationshipLabelSize(
  label: string | undefined,
  fontSize?: number
): EstimatedLabelHalfSize {
  const trimmed = label?.trim();
  if (!trimmed) return { halfW: 0, halfH: 0 };
  const fs =
    typeof fontSize === 'number' && Number.isFinite(fontSize) && fontSize > 0
      ? Math.max(8, Math.min(36, fontSize))
      : 10;
  let textW = 0;
  for (const ch of trimmed) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp >= 0x2e80) {
      textW += fs * 1.05;
    } else if (ch === ' ' || /[.,:;!|'"()[\]{}]/.test(ch)) {
      textW += fs * 0.42;
    } else {
      textW += fs * 0.64;
    }
  }
  const width = Math.max(44, Math.ceil(textW + 20));
  const height = Math.max(24, Math.ceil(fs * 1.6 + 8));
  return { halfW: Math.ceil(width / 2), halfH: Math.ceil(height / 2) };
}

export function getSideAnchorPoint(
  rect: RectBox,
  side: ConcreteAnchorSide
): { x: number; y: number } {
  if (side === 'left') return { x: rect.x, y: rect.y + rect.height / 2 };
  if (side === 'right') return { x: rect.x + rect.width, y: rect.y + rect.height / 2 };
  if (side === 'top') return { x: rect.x + rect.width / 2, y: rect.y };
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height };
}

export function computeEdgeAnchors(
  src: RectBox,
  dst: RectBox,
  sourceAnchor: MindMapRelAnchorSide = 'auto',
  targetAnchor: MindMapRelAnchorSide = 'auto'
): {
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  sourceSide: ConcreteAnchorSide;
  targetSide: ConcreteAnchorSide;
} {
  const scx = src.x + src.width / 2;
  const scy = src.y + src.height / 2;
  const dcx = dst.x + dst.width / 2;
  const dcy = dst.y + dst.height / 2;
  const dx = dcx - scx;
  const dy = dcy - scy;
  const autoSrcSide: ConcreteAnchorSide =
    Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : dy >= 0 ? 'bottom' : 'top';
  const autoDstSide: ConcreteAnchorSide =
    Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'left' : 'right') : dy >= 0 ? 'top' : 'bottom';
  const sourceSide = sourceAnchor !== 'auto' ? sourceAnchor : autoSrcSide;
  const targetSide = targetAnchor !== 'auto' ? targetAnchor : autoDstSide;
  const sp = getSideAnchorPoint(src, sourceSide);
  const tp = getSideAnchorPoint(dst, targetSide);
  return { sx: sp.x, sy: sp.y, tx: tp.x, ty: tp.y, sourceSide, targetSide };
}

/**
 * Liang-Barsky exact line segment vs axis-aligned bounding box intersection test.
 */
export function segmentIntersectsRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rect: RectBox,
  pad = 0
): boolean {
  const minX = rect.x - pad;
  const maxX = rect.x + rect.width + pad;
  const minY = rect.y - pad;
  const maxY = rect.y + rect.height + pad;

  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;

  const p = [-dx, dx, -dy, dy];
  const q = [x1 - minX, maxX - x1, y1 - minY, maxY - y1];

  for (let i = 0; i < 4; i += 1) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return t0 <= t1;
}

function evalCubicBezier(
  t: number,
  sx: number,
  sy: number,
  c1x: number,
  c1y: number,
  c2x: number,
  c2y: number,
  tx: number,
  ty: number
): { x: number; y: number } {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * sx + 3 * uu * t * c1x + 3 * u * tt * c2x + ttt * tx,
    y: uuu * sy + 3 * uu * t * c1y + 3 * u * tt * c2y + ttt * ty,
  };
}

export function countCubicBezierCollisions(
  sx: number,
  sy: number,
  c1x: number,
  c1y: number,
  c2x: number,
  c2y: number,
  tx: number,
  ty: number,
  obstacles: readonly RectBox[],
  pad = OBSTACLE_PAD,
  endpointRects: readonly RectBox[] = []
): { hitObstacles: number; hitSegments: number; approxLength: number } {
  if (obstacles.length === 0 && endpointRects.length === 0) {
    let approxLength = 0;
    let prev = { x: sx, y: sy };
    for (let i = 1; i <= BEZIER_SAMPLES; i += 1) {
      const cur = evalCubicBezier(i / BEZIER_SAMPLES, sx, sy, c1x, c1y, c2x, c2y, tx, ty);
      approxLength += Math.hypot(cur.x - prev.x, cur.y - prev.y);
      prev = cur;
    }
    return { hitObstacles: 0, hitSegments: 0, approxLength };
  }

  // Convex-hull AABB pre-filter: a cubic Bezier lies strictly inside the hull of its 4 control points.
  const hullMinX = Math.min(sx, c1x, c2x, tx);
  const hullMaxX = Math.max(sx, c1x, c2x, tx);
  const hullMinY = Math.min(sy, c1y, c2y, ty);
  const hullMaxY = Math.max(sy, c1y, c2y, ty);
  const relevantObstacles: RectBox[] = [];
  for (let i = 0; i < obstacles.length; i += 1) {
    const obs = obstacles[i];
    if (
      obs.x + obs.width + pad >= hullMinX &&
      obs.x - pad <= hullMaxX &&
      obs.y + obs.height + pad >= hullMinY &&
      obs.y - pad <= hullMaxY
    ) {
      relevantObstacles.push(obs);
    }
  }

  if (relevantObstacles.length === 0 && endpointRects.length === 0) {
    let approxLength = 0;
    let prev = { x: sx, y: sy };
    for (let i = 1; i <= BEZIER_SAMPLES; i += 1) {
      const cur = evalCubicBezier(i / BEZIER_SAMPLES, sx, sy, c1x, c1y, c2x, c2y, tx, ty);
      approxLength += Math.hypot(cur.x - prev.x, cur.y - prev.y);
      prev = cur;
    }
    return { hitObstacles: 0, hitSegments: 0, approxLength };
  }

  const hitObstacleSet = new Set<number>();
  let hitSegments = 0;
  let approxLength = 0;
  let prev = { x: sx, y: sy };

  for (let i = 1; i <= BEZIER_SAMPLES; i += 1) {
    const cur = evalCubicBezier(i / BEZIER_SAMPLES, sx, sy, c1x, c1y, c2x, c2y, tx, ty);
    approxLength += Math.hypot(cur.x - prev.x, cur.y - prev.y);
    for (let oIdx = 0; oIdx < relevantObstacles.length; oIdx += 1) {
      if (segmentIntersectsRect(prev.x, prev.y, cur.x, cur.y, relevantObstacles[oIdx], pad)) {
        hitObstacleSet.add(oIdx);
        hitSegments += 1;
      }
    }
    // Interior curve segments must also never pierce through the interior of source or target cards
    if (endpointRects.length > 0 && i >= 2 && i <= BEZIER_SAMPLES - 1) {
      for (let eIdx = 0; eIdx < endpointRects.length; eIdx += 1) {
        if (segmentIntersectsRect(prev.x, prev.y, cur.x, cur.y, endpointRects[eIdx], -2)) {
          hitObstacleSet.add(relevantObstacles.length + eIdx);
          hitSegments += 1;
        }
      }
    }
    prev = cur;
  }

  return { hitObstacles: hitObstacleSet.size, hitSegments, approxLength };
}

function countPolylineCollisions(
  points: ReadonlyArray<{ x: number; y: number }>,
  obstacles: readonly RectBox[],
  pad = OBSTACLE_PAD,
  endpointRects: readonly RectBox[] = []
): { hitObstacles: number; hitSegments: number; approxLength: number } {
  const hitObstacleSet = new Set<number>();
  let hitSegments = 0;
  let approxLength = 0;

  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    approxLength += Math.hypot(b.x - a.x, b.y - a.y);
    for (let oIdx = 0; oIdx < obstacles.length; oIdx += 1) {
      if (segmentIntersectsRect(a.x, a.y, b.x, b.y, obstacles[oIdx], pad)) {
        hitObstacleSet.add(oIdx);
        hitSegments += 1;
      }
    }
    if (endpointRects.length > 0) {
      // Trim 4% off attachment ends so legitimate border contact is allowed while interior piercing is penalized
      const trimStart = i === 1 ? 0.04 : 0;
      const trimEnd = i === points.length - 1 ? 0.96 : 1;
      const ax = a.x + (b.x - a.x) * trimStart;
      const ay = a.y + (b.y - a.y) * trimStart;
      const bx = a.x + (b.x - a.x) * trimEnd;
      const by = a.y + (b.y - a.y) * trimEnd;
      for (let eIdx = 0; eIdx < endpointRects.length; eIdx += 1) {
        if (segmentIntersectsRect(ax, ay, bx, by, endpointRects[eIdx], -2)) {
          hitObstacleSet.add(obstacles.length + eIdx);
          hitSegments += 1;
        }
      }
    }
  }
  return { hitObstacles: hitObstacleSet.size, hitSegments, approxLength };
}

interface LabelPlacementResult {
  labelX: number;
  labelY: number;
  labelT: number;
  labelHits: number;
  minClearance: number;
  penalty: number;
}

function evaluateLabelPlacement(
  labelX: number,
  labelY: number,
  labelSize: EstimatedLabelHalfSize,
  allNodeRects: readonly RectBox[]
): { hits: number; minClearance: number } {
  if (labelSize.halfW <= 0 || labelSize.halfH <= 0 || allNodeRects.length === 0) {
    return { hits: 0, minClearance: Infinity };
  }
  const lx1 = labelX - labelSize.halfW;
  const lx2 = labelX + labelSize.halfW;
  const ly1 = labelY - labelSize.halfH;
  const ly2 = labelY + labelSize.halfH;

  let hits = 0;
  let minClearance = Infinity;
  for (let i = 0; i < allNodeRects.length; i += 1) {
    const r = allNodeRects[i];
    const gx = Math.max(r.x - lx2, lx1 - (r.x + r.width));
    const gy = Math.max(r.y - ly2, ly1 - (r.y + r.height));
    if (gx < LABEL_HARD_PAD && gy < LABEL_HARD_PAD) {
      hits += 1;
    }
    const clearance = Math.max(gx, gy);
    if (clearance < minClearance) minClearance = clearance;
  }
  return { hits, minClearance };
}

function scoreLabelPlacement(
  hits: number,
  minClearance: number,
  t: number
): number {
  const proximityPenalty =
    minClearance < LABEL_MIN_BREATHING
      ? (LABEL_MIN_BREATHING - Math.max(0, minClearance)) * 24
      : 0;
  return hits * 12000 + proximityPenalty + Math.abs(t - 0.5) * 45;
}

function resolveBestLabelPointOnCubicBezier(
  sx: number,
  sy: number,
  c1x: number,
  c1y: number,
  c2x: number,
  c2y: number,
  tx: number,
  ty: number,
  hasLabel: boolean,
  labelSize: EstimatedLabelHalfSize,
  allNodeRects: readonly RectBox[]
): LabelPlacementResult {
  const mid = evalCubicBezier(0.5, sx, sy, c1x, c1y, c2x, c2y, tx, ty);
  if (!hasLabel) {
    return {
      labelX: mid.x,
      labelY: mid.y,
      labelT: 0.5,
      labelHits: 0,
      minClearance: Infinity,
      penalty: 0,
    };
  }
  let best: LabelPlacementResult | null = null;
  for (let i = 0; i < LABEL_T_CANDIDATES.length; i += 1) {
    const t = LABEL_T_CANDIDATES[i];
    const pt = evalCubicBezier(t, sx, sy, c1x, c1y, c2x, c2y, tx, ty);
    const { hits, minClearance } = evaluateLabelPlacement(pt.x, pt.y, labelSize, allNodeRects);
    const penalty = scoreLabelPlacement(hits, minClearance, t);
    if (!best || penalty < best.penalty) {
      best = {
        labelX: pt.x,
        labelY: pt.y,
        labelT: t,
        labelHits: hits,
        minClearance,
        penalty,
      };
      // Fast exit when exact midpoint is completely unobstructed with ample breathing space
      if (t === 0.5 && hits === 0 && minClearance >= LABEL_MIN_BREATHING) {
        return best;
      }
    }
  }
  return best!;
}

function samplePointAlongPolyline(
  pts: ReadonlyArray<{ x: number; y: number }>,
  t: number
): { x: number; y: number } {
  if (pts.length === 0) return { x: 0, y: 0 };
  if (pts.length === 1) return pts[0];
  let totalLen = 0;
  const segLens: number[] = [];
  for (let i = 1; i < pts.length; i += 1) {
    const len = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    segLens.push(len);
    totalLen += len;
  }
  if (totalLen <= 0) return pts[0];
  const targetDist = Math.max(0, Math.min(1, t)) * totalLen;
  let acc = 0;
  for (let i = 0; i < segLens.length; i += 1) {
    const len = segLens[i];
    if (acc + len >= targetDist || i === segLens.length - 1) {
      const localT = len > 0 ? (targetDist - acc) / len : 0;
      const a = pts[i];
      const b = pts[i + 1];
      return { x: a.x + (b.x - a.x) * localT, y: a.y + (b.y - a.y) * localT };
    }
    acc += len;
  }
  return pts[pts.length - 1];
}

function resolveBestLabelPointOnPolyline(
  pts: ReadonlyArray<{ x: number; y: number }>,
  hasLabel: boolean,
  labelSize: EstimatedLabelHalfSize,
  allNodeRects: readonly RectBox[]
): LabelPlacementResult {
  const mid = samplePointAlongPolyline(pts, 0.5);
  if (!hasLabel) {
    return {
      labelX: mid.x,
      labelY: mid.y,
      labelT: 0.5,
      labelHits: 0,
      minClearance: Infinity,
      penalty: 0,
    };
  }
  let best: LabelPlacementResult | null = null;
  for (let i = 0; i < LABEL_T_CANDIDATES.length; i += 1) {
    const t = LABEL_T_CANDIDATES[i];
    const pt = samplePointAlongPolyline(pts, t);
    const { hits, minClearance } = evaluateLabelPlacement(pt.x, pt.y, labelSize, allNodeRects);
    const penalty = scoreLabelPlacement(hits, minClearance, t);
    if (!best || penalty < best.penalty) {
      best = {
        labelX: pt.x,
        labelY: pt.y,
        labelT: t,
        labelHits: hits,
        minClearance,
        penalty,
      };
      if (t === 0.5 && hits === 0 && minClearance >= LABEL_MIN_BREATHING) {
        return best;
      }
    }
  }
  return best!;
}

interface CurveCandidate {
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  c1x: number;
  c1y: number;
  c2x: number;
  c2y: number;
  resolvedSourceAnchor: ConcreteAnchorSide;
  resolvedTargetAnchor: ConcreteAnchorSide;
  usedAutoBypass: boolean;
}

function computeCubicBezierBounds(
  sx: number,
  sy: number,
  c1x: number,
  c1y: number,
  c2x: number,
  c2y: number,
  tx: number,
  ty: number,
  labelX: number,
  labelY: number,
  hasLabel: boolean,
  labelSize: EstimatedLabelHalfSize
): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Math.min(sx, tx);
  let maxX = Math.max(sx, tx);
  let minY = Math.min(sy, ty);
  let maxY = Math.max(sy, ty);
  for (let i = 1; i < BEZIER_SAMPLES; i += 1) {
    const pt = evalCubicBezier(i / BEZIER_SAMPLES, sx, sy, c1x, c1y, c2x, c2y, tx, ty);
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }
  if (hasLabel) {
    const padX = Math.max(48, labelSize.halfW) + 12;
    const padY = Math.max(14, labelSize.halfH) + 6;
    minX = Math.min(minX, labelX - padX);
    maxX = Math.max(maxX, labelX + padX);
    minY = Math.min(minY, labelY - padY);
    maxY = Math.max(maxY, labelY + padY);
  }
  return { minX, minY, maxX, maxY };
}

function makeCurveGeometry(
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  c1x: number,
  c1y: number,
  c2x: number,
  c2y: number,
  resolvedSourceAnchor: ConcreteAnchorSide,
  resolvedTargetAnchor: ConcreteAnchorSide,
  obstacles: readonly RectBox[],
  endpointRects: readonly RectBox[],
  allNodeRects: readonly RectBox[],
  usedAutoBypass: boolean,
  hasLabel: boolean,
  labelSize: EstimatedLabelHalfSize,
  precomputedLabel?: LabelPlacementResult
): RoutedRelationshipGeometry {
  const dx = tx - sx;
  const dy = ty - sy;
  const anchor1X = sx + dx * 0.3;
  const anchor1Y = sy + dy * 0.3;
  const anchor2X = sx + dx * 0.7;
  const anchor2Y = sy + dy * 0.7;
  const mid = evalCubicBezier(0.5, sx, sy, c1x, c1y, c2x, c2y, tx, ty);
  const labelX = precomputedLabel ? precomputedLabel.labelX : mid.x;
  const labelY = precomputedLabel ? precomputedLabel.labelY : mid.y;
  const labelT = precomputedLabel ? precomputedLabel.labelT : 0.5;
  const labelCollisionCount = precomputedLabel
    ? precomputedLabel.labelHits
    : hasLabel
    ? evaluateLabelPlacement(labelX, labelY, labelSize, allNodeRects).hits
    : 0;
  const { hitObstacles } = countCubicBezierCollisions(
    sx,
    sy,
    c1x,
    c1y,
    c2x,
    c2y,
    tx,
    ty,
    obstacles,
    OBSTACLE_PAD,
    endpointRects
  );
  return {
    sx,
    sy,
    tx,
    ty,
    c1x,
    c1y,
    c2x,
    c2y,
    anchor1X,
    anchor1Y,
    anchor2X,
    anchor2Y,
    resolvedSourceAnchor,
    resolvedTargetAnchor,
    pathD: `M ${sx} ${sy} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${tx} ${ty}`,
    labelX,
    labelY,
    labelT,
    bounds: computeCubicBezierBounds(
      sx,
      sy,
      c1x,
      c1y,
      c2x,
      c2y,
      tx,
      ty,
      labelX,
      labelY,
      hasLabel,
      labelSize
    ),
    collisionCount: hitObstacles,
    labelCollisionCount,
    usedAutoBypass,
  };
}

export function routeRelationshipGeometry(
  input: RouteRelationshipInput
): RoutedRelationshipGeometry {
  const { srcRect, dstRect, obstacles, rel, defaultStyle = 'curve', freeEndPt } = input;
  const srcAnchor = rel.sourceAnchor ?? 'auto';
  const dstAnchor = rel.targetAnchor ?? 'auto';
  const relStyle = rel.style ?? defaultStyle;
  const hasLabel = Boolean(rel.label && rel.label.trim());
  const labelSize = estimateRelationshipLabelSize(rel.label, rel.fontSize);
  const endpointRects: RectBox[] = [srcRect, dstRect];
  const allNodeRects: RectBox[] = [...obstacles, srcRect, dstRect];

  const baseAnchors = computeEdgeAnchors(srcRect, dstRect, srcAnchor, dstAnchor);
  const baseSx = freeEndPt?.mode === 'sourceEnd' ? freeEndPt.x : baseAnchors.sx;
  const baseSy = freeEndPt?.mode === 'sourceEnd' ? freeEndPt.y : baseAnchors.sy;
  const baseTx = freeEndPt?.mode === 'targetEnd' ? freeEndPt.x : baseAnchors.tx;
  const baseTy = freeEndPt?.mode === 'targetEnd' ? freeEndPt.y : baseAnchors.ty;

  const baseDx = baseTx - baseSx;
  const baseDy = baseTy - baseSy;
  const baseLen = Math.max(1, Math.hypot(baseDx, baseDy));
  const defaultOff = {
    dx: (-baseDy / baseLen) * Math.min(48, baseLen * 0.18),
    dy: (baseDx / baseLen) * Math.min(48, baseLen * 0.18),
  };

  const hasManualOffset = Boolean(rel.controlOffset || rel.control2Offset);

  // 1. Straight line (explicit straight mode)
  if (relStyle === 'straight') {
    const straightPts = [
      { x: baseSx, y: baseSy },
      { x: baseTx, y: baseTy },
    ];
    const { hitObstacles } = countPolylineCollisions(
      straightPts,
      obstacles,
      OBSTACLE_PAD,
      endpointRects
    );
    const straightLabel = resolveBestLabelPointOnPolyline(
      straightPts,
      hasLabel,
      labelSize,
      allNodeRects
    );
    const padX = Math.max(48, labelSize.halfW) + 12;
    const padY = Math.max(14, labelSize.halfH) + 6;
    const straightBounds = {
      minX: Math.min(baseSx, baseTx, hasLabel ? straightLabel.labelX - padX : baseSx),
      maxX: Math.max(baseSx, baseTx, hasLabel ? straightLabel.labelX + padX : baseSx),
      minY: Math.min(baseSy, baseTy, hasLabel ? straightLabel.labelY - padY : baseSy),
      maxY: Math.max(baseSy, baseTy, hasLabel ? straightLabel.labelY + padY : baseSy),
    };
    return {
      sx: baseSx,
      sy: baseSy,
      tx: baseTx,
      ty: baseTy,
      c1x: baseSx + baseDx * 0.3,
      c1y: baseSy + baseDy * 0.3,
      c2x: baseSx + baseDx * 0.7,
      c2y: baseSy + baseDy * 0.7,
      anchor1X: baseSx + baseDx * 0.3,
      anchor1Y: baseSy + baseDy * 0.3,
      anchor2X: baseSx + baseDx * 0.7,
      anchor2Y: baseSy + baseDy * 0.7,
      resolvedSourceAnchor: baseAnchors.sourceSide,
      resolvedTargetAnchor: baseAnchors.targetSide,
      pathD: `M ${baseSx} ${baseSy} L ${baseTx} ${baseTy}`,
      labelX: straightLabel.labelX,
      labelY: straightLabel.labelY,
      labelT: straightLabel.labelT,
      bounds: straightBounds,
      collisionCount: hitObstacles,
      labelCollisionCount: straightLabel.labelHits,
      usedAutoBypass: false,
    };
  }

  // 2. Manual curve control offsets: respect user's custom drag handles verbatim
  if (relStyle === 'curve' && (hasManualOffset || freeEndPt)) {
    const off1 = rel.controlOffset ?? defaultOff;
    const off2 = rel.control2Offset ?? rel.controlOffset ?? defaultOff;
    const a1x = baseSx + baseDx * 0.3;
    const a1y = baseSy + baseDy * 0.3;
    const a2x = baseSx + baseDx * 0.7;
    const a2y = baseSy + baseDy * 0.7;
    return makeCurveGeometry(
      baseSx,
      baseSy,
      baseTx,
      baseTy,
      a1x + off1.dx,
      a1y + off1.dy,
      a2x + off2.dx,
      a2y + off2.dy,
      baseAnchors.sourceSide,
      baseAnchors.targetSide,
      obstacles,
      endpointRects,
      allNodeRects,
      false,
      hasLabel,
      labelSize
    );
  }

  // Compute corridor bounding box + obstacle envelope for bypass candidate generation
  const pairMinX = Math.min(srcRect.x, dstRect.x);
  const pairMaxX = Math.max(srcRect.x + srcRect.width, dstRect.x + dstRect.width);
  const pairMinY = Math.min(srcRect.y, dstRect.y);
  const pairMaxY = Math.max(srcRect.y + srcRect.height, dstRect.y + dstRect.height);

  let envMinX = pairMinX;
  let envMaxX = pairMaxX;
  let envMinY = pairMinY;
  let envMaxY = pairMaxY;

  // Include all obstacles inside an expanded corridor around src/dst
  const corridorPad = 140;
  for (const obs of obstacles) {
    if (
      obs.x + obs.width >= pairMinX - corridorPad &&
      obs.x <= pairMaxX + corridorPad &&
      obs.y + obs.height >= pairMinY - corridorPad &&
      obs.y <= pairMaxY + corridorPad
    ) {
      envMinX = Math.min(envMinX, obs.x);
      envMaxX = Math.max(envMaxX, obs.x + obs.width);
      envMinY = Math.min(envMinY, obs.y);
      envMaxY = Math.max(envMaxY, obs.y + obs.height);
    }
  }

  // Also track overall graph envelope as outer fallback if corridor is dense
  let allMinX = envMinX;
  let allMaxX = envMaxX;
  let allMinY = envMinY;
  let allMaxY = envMaxY;
  for (const obs of obstacles) {
    allMinX = Math.min(allMinX, obs.x);
    allMaxX = Math.max(allMaxX, obs.x + obs.width);
    allMinY = Math.min(allMinY, obs.y);
    allMaxY = Math.max(allMaxY, obs.y + obs.height);
  }

  // 3. Angled (orthogonal) obstacle-aware routing
  if (relStyle === 'angled') {
    const midX = (baseSx + baseTx) / 2;
    const midY = (baseSy + baseTy) / 2;
    const polyCandidates: Array<{
      pts: Array<{ x: number; y: number }>;
      resolvedSourceAnchor: ConcreteAnchorSide;
      resolvedTargetAnchor: ConcreteAnchorSide;
      usedAutoBypass: boolean;
    }> = [
      {
        pts: [
          { x: baseSx, y: baseSy },
          { x: midX, y: baseSy },
          { x: midX, y: baseTy },
          { x: baseTx, y: baseTy },
        ],
        resolvedSourceAnchor: baseAnchors.sourceSide,
        resolvedTargetAnchor: baseAnchors.targetSide,
        usedAutoBypass: false,
      },
      {
        pts: [
          { x: baseSx, y: baseSy },
          { x: baseSx, y: midY },
          { x: baseTx, y: midY },
          { x: baseTx, y: baseTy },
        ],
        resolvedSourceAnchor: baseAnchors.sourceSide,
        resolvedTargetAnchor: baseAnchors.targetSide,
        usedAutoBypass: false,
      },
    ];

    // Add 4 outer orthogonal bypass corridors
    const leftPts = computeEdgeAnchors(
      srcRect,
      dstRect,
      srcAnchor === 'auto' ? 'left' : srcAnchor,
      dstAnchor === 'auto' ? 'left' : dstAnchor
    );
    const rightPts = computeEdgeAnchors(
      srcRect,
      dstRect,
      srcAnchor === 'auto' ? 'right' : srcAnchor,
      dstAnchor === 'auto' ? 'right' : dstAnchor
    );
    const topPts = computeEdgeAnchors(
      srcRect,
      dstRect,
      srcAnchor === 'auto' ? 'top' : srcAnchor,
      dstAnchor === 'auto' ? 'top' : dstAnchor
    );
    const botPts = computeEdgeAnchors(
      srcRect,
      dstRect,
      srcAnchor === 'auto' ? 'bottom' : srcAnchor,
      dstAnchor === 'auto' ? 'bottom' : dstAnchor
    );

    const horizBypassClearance = hasLabel
      ? Math.max(BYPASS_CLEARANCE, labelSize.halfW + LABEL_CLEARANCE_PAD)
      : BYPASS_CLEARANCE;
    const vertBypassClearance = hasLabel
      ? Math.max(BYPASS_CLEARANCE, labelSize.halfH + LABEL_CLEARANCE_PAD)
      : BYPASS_CLEARANCE;

    const bypassLeftX = Math.min(leftPts.sx, leftPts.tx, envMinX) - horizBypassClearance;
    const bypassRightX = Math.max(rightPts.sx, rightPts.tx, envMaxX) + horizBypassClearance;
    const bypassTopY = Math.min(topPts.sy, topPts.ty, envMinY) - vertBypassClearance;
    const bypassBotY = Math.max(botPts.sy, botPts.ty, envMaxY) + vertBypassClearance;

    polyCandidates.push(
      {
        pts: [
          { x: leftPts.sx, y: leftPts.sy },
          { x: bypassLeftX, y: leftPts.sy },
          { x: bypassLeftX, y: leftPts.ty },
          { x: leftPts.tx, y: leftPts.ty },
        ],
        resolvedSourceAnchor: leftPts.sourceSide,
        resolvedTargetAnchor: leftPts.targetSide,
        usedAutoBypass: true,
      },
      {
        pts: [
          { x: rightPts.sx, y: rightPts.sy },
          { x: bypassRightX, y: rightPts.sy },
          { x: bypassRightX, y: rightPts.ty },
          { x: rightPts.tx, y: rightPts.ty },
        ],
        resolvedSourceAnchor: rightPts.sourceSide,
        resolvedTargetAnchor: rightPts.targetSide,
        usedAutoBypass: true,
      },
      {
        pts: [
          { x: topPts.sx, y: topPts.sy },
          { x: topPts.sx, y: bypassTopY },
          { x: topPts.tx, y: bypassTopY },
          { x: topPts.tx, y: topPts.ty },
        ],
        resolvedSourceAnchor: topPts.sourceSide,
        resolvedTargetAnchor: topPts.targetSide,
        usedAutoBypass: true,
      },
      {
        pts: [
          { x: botPts.sx, y: botPts.sy },
          { x: botPts.sx, y: bypassBotY },
          { x: botPts.tx, y: bypassBotY },
          { x: botPts.tx, y: botPts.ty },
        ],
        resolvedSourceAnchor: botPts.sourceSide,
        resolvedTargetAnchor: botPts.targetSide,
        usedAutoBypass: true,
      }
    );

    let best = polyCandidates[0];
    let bestScore = Infinity;
    let bestHits = 0;
    let bestLabel: LabelPlacementResult = resolveBestLabelPointOnPolyline(
      polyCandidates[0].pts,
      hasLabel,
      labelSize,
      allNodeRects
    );

    for (const cand of polyCandidates) {
      const { hitObstacles, hitSegments, approxLength } = countPolylineCollisions(
        cand.pts,
        obstacles,
        OBSTACLE_PAD,
        endpointRects
      );
      const lbl = resolveBestLabelPointOnPolyline(cand.pts, hasLabel, labelSize, allNodeRects);
      const score = hitObstacles * 12000 + hitSegments * 800 + lbl.penalty + approxLength * 0.35;
      if (score < bestScore) {
        bestScore = score;
        best = cand;
        bestHits = hitObstacles;
        bestLabel = lbl;
      }
    }

    const first = best.pts[0];
    const last = best.pts[best.pts.length - 1];
    const ddx = last.x - first.x;
    const ddy = last.y - first.y;
    const pathD = best.pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
      .join(' ');
    let pMinX = Infinity;
    let pMaxX = -Infinity;
    let pMinY = Infinity;
    let pMaxY = -Infinity;
    for (const p of best.pts) {
      if (p.x < pMinX) pMinX = p.x;
      if (p.x > pMaxX) pMaxX = p.x;
      if (p.y < pMinY) pMinY = p.y;
      if (p.y > pMaxY) pMaxY = p.y;
    }
    if (hasLabel) {
      const padX = Math.max(48, labelSize.halfW) + 12;
      const padY = Math.max(14, labelSize.halfH) + 6;
      pMinX = Math.min(pMinX, bestLabel.labelX - padX);
      pMaxX = Math.max(pMaxX, bestLabel.labelX + padX);
      pMinY = Math.min(pMinY, bestLabel.labelY - padY);
      pMaxY = Math.max(pMaxY, bestLabel.labelY + padY);
    }
    return {
      sx: first.x,
      sy: first.y,
      tx: last.x,
      ty: last.y,
      c1x: first.x + ddx * 0.3,
      c1y: first.y + ddy * 0.3,
      c2x: first.x + ddx * 0.7,
      c2y: first.y + ddy * 0.7,
      anchor1X: first.x + ddx * 0.3,
      anchor1Y: first.y + ddy * 0.3,
      anchor2X: first.x + ddx * 0.7,
      anchor2Y: first.y + ddy * 0.7,
      resolvedSourceAnchor: best.resolvedSourceAnchor,
      resolvedTargetAnchor: best.resolvedTargetAnchor,
      pathD,
      labelX: bestLabel.labelX,
      labelY: bestLabel.labelY,
      labelT: bestLabel.labelT,
      bounds: { minX: pMinX, minY: pMinY, maxX: pMaxX, maxY: pMaxY },
      collisionCount: bestHits,
      labelCollisionCount: bestLabel.labelHits,
      usedAutoBypass: best.usedAutoBypass,
    };
  }

  // 4. Obstacle-aware smooth cubic Bezier routing
  const candidates: CurveCandidate[] = [];

  // 4A. Standard perpendicular arcs on base anchors (both sides, escalating bulge)
  const perpX = -baseDy / baseLen;
  const perpY = baseDx / baseLen;
  const baseBulge = Math.min(48, baseLen * 0.18);
  const bulges = [baseBulge, -baseBulge, 120, -120, 220, -220, 340, -340, 480, -480];
  for (let i = 0; i < bulges.length; i += 1) {
    const b = bulges[i];
    candidates.push({
      sx: baseSx,
      sy: baseSy,
      tx: baseTx,
      ty: baseTy,
      c1x: baseSx + baseDx * 0.3 + perpX * b,
      c1y: baseSy + baseDy * 0.3 + perpY * b,
      c2x: baseSx + baseDx * 0.7 + perpX * b,
      c2y: baseSy + baseDy * 0.7 + perpY * b,
      resolvedSourceAnchor: baseAnchors.sourceSide,
      resolvedTargetAnchor: baseAnchors.targetSide,
      usedAutoBypass: i >= 2,
    });
  }

  // 4B. Outer corridor bypass arcs (Left / Right / Top / Bottom) for both corridor & global envelopes
  const horizChannelClearance = hasLabel
    ? Math.max(BYPASS_CLEARANCE, labelSize.halfW + LABEL_CLEARANCE_PAD)
    : BYPASS_CLEARANCE;
  const vertChannelClearance = hasLabel
    ? Math.max(BYPASS_CLEARANCE, labelSize.halfH + LABEL_CLEARANCE_PAD)
    : BYPASS_CLEARANCE;

  const addChannelBypass = (
    side: ConcreteAnchorSide,
    corridorLimit: number,
    globalLimit: number
  ) => {
    const pts = computeEdgeAnchors(
      srcRect,
      dstRect,
      srcAnchor === 'auto' ? side : srcAnchor,
      dstAnchor === 'auto' ? side : dstAnchor
    );
    const midAnchorX = (pts.sx + pts.tx) / 2;
    const midAnchorY = (pts.sy + pts.ty) / 2;
    const limits = [corridorLimit, globalLimit];
    for (const lim of limits) {
      if (side === 'left') {
        const cx = Math.min(pts.sx, pts.tx, lim) - horizChannelClearance;
        // Exact closed-form Bezier midpoint x(0.5) = 0.25*midAnchorX + 0.75*ctrlX <= cx
        const ctrlX = cx - Math.max(24, Math.max(0, midAnchorX - cx) / 3);
        candidates.push({
          sx: pts.sx,
          sy: pts.sy,
          tx: pts.tx,
          ty: pts.ty,
          c1x: ctrlX,
          c1y: pts.sy,
          c2x: ctrlX,
          c2y: pts.ty,
          resolvedSourceAnchor: pts.sourceSide,
          resolvedTargetAnchor: pts.targetSide,
          usedAutoBypass: true,
        });
      } else if (side === 'right') {
        const cx = Math.max(pts.sx, pts.tx, lim) + horizChannelClearance;
        const ctrlX = cx + Math.max(24, Math.max(0, cx - midAnchorX) / 3);
        candidates.push({
          sx: pts.sx,
          sy: pts.sy,
          tx: pts.tx,
          ty: pts.ty,
          c1x: ctrlX,
          c1y: pts.sy,
          c2x: ctrlX,
          c2y: pts.ty,
          resolvedSourceAnchor: pts.sourceSide,
          resolvedTargetAnchor: pts.targetSide,
          usedAutoBypass: true,
        });
      } else if (side === 'top') {
        const cy = Math.min(pts.sy, pts.ty, lim) - vertChannelClearance;
        const ctrlY = cy - Math.max(24, Math.max(0, midAnchorY - cy) / 3);
        candidates.push({
          sx: pts.sx,
          sy: pts.sy,
          tx: pts.tx,
          ty: pts.ty,
          c1x: pts.sx,
          c1y: ctrlY,
          c2x: pts.tx,
          c2y: ctrlY,
          resolvedSourceAnchor: pts.sourceSide,
          resolvedTargetAnchor: pts.targetSide,
          usedAutoBypass: true,
        });
      } else {
        const cy = Math.max(pts.sy, pts.ty, lim) + vertChannelClearance;
        const ctrlY = cy + Math.max(24, Math.max(0, cy - midAnchorY) / 3);
        candidates.push({
          sx: pts.sx,
          sy: pts.sy,
          tx: pts.tx,
          ty: pts.ty,
          c1x: pts.sx,
          c1y: ctrlY,
          c2x: pts.tx,
          c2y: ctrlY,
          resolvedSourceAnchor: pts.sourceSide,
          resolvedTargetAnchor: pts.targetSide,
          usedAutoBypass: true,
        });
      }
    }
  };

  addChannelBypass('left', envMinX, allMinX);
  addChannelBypass('right', envMaxX, allMaxX);
  addChannelBypass('top', envMinY, allMinY);
  addChannelBypass('bottom', envMaxY, allMaxY);

  // 4C. Outer-pole wrap arcs: exit opposite outer poles (e.g. top of upper -> bottom of lower)
  // and sweep around global bounds so tightly sandwiched sibling pairs never self-pierce or collide.
  const srcCx = srcRect.x + srcRect.width / 2;
  const srcCy = srcRect.y + srcRect.height / 2;
  const dstCx = dstRect.x + dstRect.width / 2;
  const dstCy = dstRect.y + dstRect.height / 2;
  if (Math.abs(dstCy - srcCy) >= Math.abs(dstCx - srcCx)) {
    const srcPole: ConcreteAnchorSide = dstCy >= srcCy ? 'top' : 'bottom';
    const dstPole: ConcreteAnchorSide = dstCy >= srcCy ? 'bottom' : 'top';
    const polePts = computeEdgeAnchors(
      srcRect,
      dstRect,
      srcAnchor === 'auto' ? srcPole : srcAnchor,
      dstAnchor === 'auto' ? dstPole : dstAnchor
    );
    const outSign = dstCy >= srcCy ? -1 : 1;
    const poleMidX = (polePts.sx + polePts.tx) / 2;
    const wrapLeftCx = Math.min(polePts.sx, polePts.tx, allMinX) - horizChannelClearance;
    const wrapLeftCtrlX = wrapLeftCx - Math.max(32, Math.max(0, poleMidX - wrapLeftCx) / 3);
    const wrapRightCx = Math.max(polePts.sx, polePts.tx, allMaxX) + horizChannelClearance;
    const wrapRightCtrlX = wrapRightCx + Math.max(32, Math.max(0, wrapRightCx - poleMidX) / 3);
    for (const ctrlX of [wrapLeftCtrlX, wrapRightCtrlX]) {
      candidates.push({
        sx: polePts.sx,
        sy: polePts.sy,
        tx: polePts.tx,
        ty: polePts.ty,
        c1x: ctrlX,
        c1y: polePts.sy + outSign * 56,
        c2x: ctrlX,
        c2y: polePts.ty - outSign * 56,
        resolvedSourceAnchor: polePts.sourceSide,
        resolvedTargetAnchor: polePts.targetSide,
        usedAutoBypass: true,
      });
    }
  } else {
    const srcPole: ConcreteAnchorSide = dstCx >= srcCx ? 'left' : 'right';
    const dstPole: ConcreteAnchorSide = dstCx >= srcCx ? 'right' : 'left';
    const polePts = computeEdgeAnchors(
      srcRect,
      dstRect,
      srcAnchor === 'auto' ? srcPole : srcAnchor,
      dstAnchor === 'auto' ? dstPole : dstAnchor
    );
    const outSign = dstCx >= srcCx ? -1 : 1;
    const poleMidY = (polePts.sy + polePts.ty) / 2;
    const wrapTopCy = Math.min(polePts.sy, polePts.ty, allMinY) - vertChannelClearance;
    const wrapTopCtrlY = wrapTopCy - Math.max(32, Math.max(0, poleMidY - wrapTopCy) / 3);
    const wrapBotCy = Math.max(polePts.sy, polePts.ty, allMaxY) + vertChannelClearance;
    const wrapBotCtrlY = wrapBotCy + Math.max(32, Math.max(0, wrapBotCy - poleMidY) / 3);
    for (const ctrlY of [wrapTopCtrlY, wrapBotCtrlY]) {
      candidates.push({
        sx: polePts.sx,
        sy: polePts.sy,
        tx: polePts.tx,
        ty: polePts.ty,
        c1x: polePts.sx + outSign * 56,
        c1y: ctrlY,
        c2x: polePts.tx - outSign * 56,
        c2y: ctrlY,
        resolvedSourceAnchor: polePts.sourceSide,
        resolvedTargetAnchor: polePts.targetSide,
        usedAutoBypass: true,
      });
    }
  }

  // Also add clean local-gap C-curves for vertically stacked nodes (tight inner/outer clearance)
  const localClearances = [56, 100, 150];
  const leftAnchors = computeEdgeAnchors(
    srcRect,
    dstRect,
    srcAnchor === 'auto' ? 'left' : srcAnchor,
    dstAnchor === 'auto' ? 'left' : dstAnchor
  );
  const rightAnchors = computeEdgeAnchors(
    srcRect,
    dstRect,
    srcAnchor === 'auto' ? 'right' : srcAnchor,
    dstAnchor === 'auto' ? 'right' : dstAnchor
  );
  for (const clr of localClearances) {
    const lx = Math.min(leftAnchors.sx, leftAnchors.tx) - clr;
    candidates.push({
      sx: leftAnchors.sx,
      sy: leftAnchors.sy,
      tx: leftAnchors.tx,
      ty: leftAnchors.ty,
      c1x: lx,
      c1y: leftAnchors.sy,
      c2x: lx,
      c2y: leftAnchors.ty,
      resolvedSourceAnchor: leftAnchors.sourceSide,
      resolvedTargetAnchor: leftAnchors.targetSide,
      usedAutoBypass: true,
    });
    const rx = Math.max(rightAnchors.sx, rightAnchors.tx) + clr;
    candidates.push({
      sx: rightAnchors.sx,
      sy: rightAnchors.sy,
      tx: rightAnchors.tx,
      ty: rightAnchors.ty,
      c1x: rx,
      c1y: rightAnchors.sy,
      c2x: rx,
      c2y: rightAnchors.ty,
      resolvedSourceAnchor: rightAnchors.sourceSide,
      resolvedTargetAnchor: rightAnchors.targetSide,
      usedAutoBypass: true,
    });
  }

  let bestCandidate = candidates[0];
  let bestLabelPlacement: LabelPlacementResult | undefined;
  let bestScore = Infinity;

  for (const cand of candidates) {
    const { hitObstacles, hitSegments, approxLength } = countCubicBezierCollisions(
      cand.sx,
      cand.sy,
      cand.c1x,
      cand.c1y,
      cand.c2x,
      cand.c2y,
      cand.tx,
      cand.ty,
      obstacles,
      OBSTACLE_PAD,
      endpointRects
    );
    const lbl = resolveBestLabelPointOnCubicBezier(
      cand.sx,
      cand.sy,
      cand.c1x,
      cand.c1y,
      cand.c2x,
      cand.c2y,
      cand.tx,
      cand.ty,
      hasLabel,
      labelSize,
      allNodeRects
    );
    const bypassBias = cand.usedAutoBypass ? 8 : 0;
    const score =
      hitObstacles * 12000 +
      hitSegments * 800 +
      lbl.penalty +
      approxLength * 0.35 +
      bypassBias;
    if (score < bestScore) {
      bestScore = score;
      bestCandidate = cand;
      bestLabelPlacement = lbl;
    }
  }

  return makeCurveGeometry(
    bestCandidate.sx,
    bestCandidate.sy,
    bestCandidate.tx,
    bestCandidate.ty,
    bestCandidate.c1x,
    bestCandidate.c1y,
    bestCandidate.c2x,
    bestCandidate.c2y,
    bestCandidate.resolvedSourceAnchor,
    bestCandidate.resolvedTargetAnchor,
    obstacles,
    endpointRects,
    allNodeRects,
    bestCandidate.usedAutoBypass,
    hasLabel,
    labelSize,
    bestLabelPlacement
  );
}
