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
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  collisionCount: number;
  usedAutoBypass: boolean;
}

export interface RouteRelationshipInput {
  srcRect: RectBox;
  dstRect: RectBox;
  obstacles: readonly RectBox[];
  rel: Pick<
    MindMapRelationship,
    'sourceAnchor' | 'targetAnchor' | 'controlOffset' | 'control2Offset' | 'style' | 'label'
  >;
  defaultStyle?: 'curve' | 'angled' | 'straight';
  freeEndPt?: { mode: 'sourceEnd' | 'targetEnd'; x: number; y: number } | null;
}

const OBSTACLE_PAD = 10;
const BYPASS_CLEARANCE = 34;
const LABEL_HALF_W = 48;
const LABEL_HALF_H = 14;
const BEZIER_SAMPLES = 28;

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

function rectsOverlap(a: RectBox, b: RectBox, pad = 0): boolean {
  return !(
    a.x + a.width <= b.x - pad ||
    a.x >= b.x + b.width + pad ||
    a.y + a.height <= b.y - pad ||
    a.y >= b.y + b.height + pad
  );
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
  pad = OBSTACLE_PAD
): { hitObstacles: number; hitSegments: number; approxLength: number } {
  if (obstacles.length === 0) {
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

  if (relevantObstacles.length === 0) {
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
    prev = cur;
  }

  return { hitObstacles: hitObstacleSet.size, hitSegments, approxLength };
}

function countPolylineCollisions(
  points: ReadonlyArray<{ x: number; y: number }>,
  obstacles: readonly RectBox[],
  pad = OBSTACLE_PAD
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
  }
  return { hitObstacles: hitObstacleSet.size, hitSegments, approxLength };
}

function labelOverlapsObstacles(
  labelX: number,
  labelY: number,
  hasLabel: boolean,
  obstacles: readonly RectBox[]
): number {
  if (!hasLabel || obstacles.length === 0) return 0;
  const labelRect: RectBox = {
    x: labelX - LABEL_HALF_W,
    y: labelY - LABEL_HALF_H,
    width: LABEL_HALF_W * 2,
    height: LABEL_HALF_H * 2,
  };
  let hits = 0;
  for (const obs of obstacles) {
    if (rectsOverlap(labelRect, obs, 4)) hits += 1;
  }
  return hits;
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
  hasLabel: boolean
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
    minX = Math.min(minX, labelX - LABEL_HALF_W - 12);
    maxX = Math.max(maxX, labelX + LABEL_HALF_W + 12);
    minY = Math.min(minY, labelY - LABEL_HALF_H - 6);
    maxY = Math.max(maxY, labelY + LABEL_HALF_H + 6);
  }
  return { minX, minY, maxX, maxY };
}

function makeManualCurveGeometry(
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
  usedAutoBypass: boolean,
  hasLabel: boolean
): RoutedRelationshipGeometry {
  const dx = tx - sx;
  const dy = ty - sy;
  const anchor1X = sx + dx * 0.3;
  const anchor1Y = sy + dy * 0.3;
  const anchor2X = sx + dx * 0.7;
  const anchor2Y = sy + dy * 0.7;
  const labelX = 0.125 * sx + 0.375 * c1x + 0.375 * c2x + 0.125 * tx;
  const labelY = 0.125 * sy + 0.375 * c1y + 0.375 * c2y + 0.125 * ty;
  const { hitObstacles } = countCubicBezierCollisions(
    sx,
    sy,
    c1x,
    c1y,
    c2x,
    c2y,
    tx,
    ty,
    obstacles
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
      hasLabel
    ),
    collisionCount: hitObstacles,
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
    const midX = (baseSx + baseTx) / 2;
    const midY = (baseSy + baseTy) / 2;
    const { hitObstacles } = countPolylineCollisions(
      [
        { x: baseSx, y: baseSy },
        { x: baseTx, y: baseTy },
      ],
      obstacles
    );
    const straightBounds = {
      minX: Math.min(baseSx, baseTx, hasLabel ? midX - LABEL_HALF_W - 12 : baseSx),
      maxX: Math.max(baseSx, baseTx, hasLabel ? midX + LABEL_HALF_W + 12 : baseSx),
      minY: Math.min(baseSy, baseTy, hasLabel ? midY - LABEL_HALF_H - 6 : baseSy),
      maxY: Math.max(baseSy, baseTy, hasLabel ? midY + LABEL_HALF_H + 6 : baseSy),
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
      labelX: midX,
      labelY: midY,
      bounds: straightBounds,
      collisionCount: hitObstacles,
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
    return makeManualCurveGeometry(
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
      false,
      hasLabel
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
      labelX: number;
      labelY: number;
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
        labelX: midX,
        labelY: midY,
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
        labelX: midX,
        labelY: midY,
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

    const bypassLeftX = Math.min(leftPts.sx, leftPts.tx, envMinX) - BYPASS_CLEARANCE;
    const bypassRightX = Math.max(rightPts.sx, rightPts.tx, envMaxX) + BYPASS_CLEARANCE;
    const bypassTopY = Math.min(topPts.sy, topPts.ty, envMinY) - BYPASS_CLEARANCE;
    const bypassBotY = Math.max(botPts.sy, botPts.ty, envMaxY) + BYPASS_CLEARANCE;

    polyCandidates.push(
      {
        pts: [
          { x: leftPts.sx, y: leftPts.sy },
          { x: bypassLeftX, y: leftPts.sy },
          { x: bypassLeftX, y: leftPts.ty },
          { x: leftPts.tx, y: leftPts.ty },
        ],
        labelX: bypassLeftX,
        labelY: (leftPts.sy + leftPts.ty) / 2,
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
        labelX: bypassRightX,
        labelY: (rightPts.sy + rightPts.ty) / 2,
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
        labelX: (topPts.sx + topPts.tx) / 2,
        labelY: bypassTopY,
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
        labelX: (botPts.sx + botPts.tx) / 2,
        labelY: bypassBotY,
        resolvedSourceAnchor: botPts.sourceSide,
        resolvedTargetAnchor: botPts.targetSide,
        usedAutoBypass: true,
      }
    );

    let best = polyCandidates[0];
    let bestScore = Infinity;
    let bestHits = 0;

    for (const cand of polyCandidates) {
      const { hitObstacles, hitSegments, approxLength } = countPolylineCollisions(
        cand.pts,
        obstacles
      );
      const lblHits = labelOverlapsObstacles(cand.labelX, cand.labelY, hasLabel, obstacles);
      const score = hitObstacles * 10000 + hitSegments * 800 + lblHits * 3000 + approxLength * 0.35;
      if (score < bestScore) {
        bestScore = score;
        best = cand;
        bestHits = hitObstacles;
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
      pMinX = Math.min(pMinX, best.labelX - LABEL_HALF_W - 12);
      pMaxX = Math.max(pMaxX, best.labelX + LABEL_HALF_W + 12);
      pMinY = Math.min(pMinY, best.labelY - LABEL_HALF_H - 6);
      pMaxY = Math.max(pMaxY, best.labelY + LABEL_HALF_H + 6);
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
      labelX: best.labelX,
      labelY: best.labelY,
      bounds: { minX: pMinX, minY: pMinY, maxX: pMaxX, maxY: pMaxY },
      collisionCount: bestHits,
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
    const limits = [corridorLimit, globalLimit];
    for (const lim of limits) {
      if (side === 'left') {
        const cx = Math.min(pts.sx, pts.tx, lim) - BYPASS_CLEARANCE;
        // Pull control X slightly further so Bezier midpoint (0.125*s + 0.75*c + 0.125*t) clears `lim`
        const ctrlX = cx - Math.max(24, Math.abs(pts.sx - cx) * 0.35);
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
        const cx = Math.max(pts.sx, pts.tx, lim) + BYPASS_CLEARANCE;
        const ctrlX = cx + Math.max(24, Math.abs(cx - pts.sx) * 0.35);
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
        const cy = Math.min(pts.sy, pts.ty, lim) - BYPASS_CLEARANCE;
        const ctrlY = cy - Math.max(24, Math.abs(pts.sy - cy) * 0.35);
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
        const cy = Math.max(pts.sy, pts.ty, lim) + BYPASS_CLEARANCE;
        const ctrlY = cy + Math.max(24, Math.abs(cy - pts.sy) * 0.35);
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

  // Also add clean local-gap C-curves for vertically stacked nodes (tight inner/outer clearance)
  const localClearances = [48, 86, 130];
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
      obstacles
    );
    const lblX = 0.125 * cand.sx + 0.375 * cand.c1x + 0.375 * cand.c2x + 0.125 * cand.tx;
    const lblY = 0.125 * cand.sy + 0.375 * cand.c1y + 0.375 * cand.c2y + 0.125 * cand.ty;
    const lblHits = labelOverlapsObstacles(lblX, lblY, hasLabel, obstacles);
    const bypassBias = cand.usedAutoBypass ? 8 : 0;
    const score =
      hitObstacles * 10000 +
      hitSegments * 800 +
      lblHits * 3000 +
      approxLength * 0.35 +
      bypassBias;
    if (score < bestScore) {
      bestScore = score;
      bestCandidate = cand;
    }
  }

  return makeManualCurveGeometry(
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
    bestCandidate.usedAutoBypass,
    hasLabel
  );
}
