# Design: Label-Aware Relationship Routing & Along-Curve Label Placement

## 1. L0–L4 Layering & Axiom 85 4D Universality Proof
- **L2 Pure Geometry (`src/components/mindmap/relationshipRouter.ts`)**:
  - Zero React/DOM dependencies, zero business/instance literals.
  - `estimateRelationshipLabelSize(label?: string, fontSize = 10)`: pure Unicode-range typographic width estimator (CJK/full-width `>= 0x2E80` -> `1.05 * fs`, narrow punctuation/space -> `0.42 * fs`, standard Latin/digits -> `0.64 * fs`, plus pill padding) returning `{ halfW, halfH }`.
  - `resolveBestLabelPointOnCubicBezier(...)` & `resolveBestLabelPointOnPolyline(...)`:
    - Tests center-first parameter list `[0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.2, 0.8]` against `allNodeRects = [...obstacles, srcRect, dstRect]` with `LABEL_CLEARANCE_PAD = 12`.
    - Scores each candidate `(px, py)` by `hits * 12000 + proximityPenalty + Math.abs(t - 0.5) * 45`, where `proximityPenalty` rewards >= `16px` breathing clearance from the nearest node card edge.
    - When `t = 0.5` is already clear with >= `16px` margin, `t = 0.5` wins unconditionally (zero unnecessary drift).
    - When `t = 0.5` falls in a tight corridor between two cards (e.g. central node left + sibling node right), the label slides smoothly along the curve to the nearest open space — or if no `t` on that curve is clear, `lblHits >= 1` (`+12000`) forces the router to pick a wider outer bypass arc where both curve and label achieve `0` collisions.
  - **Axiom 85 4D Check & Bidirectional Counter-Examples**:
    - *FP guard*: Short or empty label (`!hasLabel`) skips label evaluation cleanly (`labelT = 0.5`, `labelCollisionCount = 0`). Manual curves (`hasManualOffset || freeEndPt`) keep `t = 0.5` so labels track user drag handles predictably.
    - *FN guard*: Long 16-CJK-char or large-font (`fontSize = 16`) label in a `110px` narrow gap between central & middle branch cards accurately detects overlap (`halfW > 55`), slides to an open segment or selects an outer bypass, achieving `collisionCount === 0 && labelCollisionCount === 0`.
- **L4 Telemetry (`src/components/mindmap/MindMapCanvas.tsx`)**:
  - Add `data-rel-label-collisions={routed.labelCollisionCount}` on the relationship `<path>`.

## 2. Verification Plan
- **Unit Tests (`scripts/test-mindmap-engines.mjs`)**:
  - Reproduce the exact screenshot geometry: central card on left (`x: 120, y: 240, w: 260, h: 52`), top/middle/bottom right-side branches (`x: 430`), relationship connecting top-right to bottom-right with `"100% 能力图谱覆盖"` label — assert `collisionCount === 0`, `labelCollisionCount === 0`, and that the label AABB does NOT overlap ANY node rect (`central`, `mid`, `top`, `bottom`).
  - Test long CJK label (`fontSize: 15`) and angled polyline label avoidance.
- **CDP E2E (`scripts/verify-mindmap.mjs`)**:
  - Verify live relationship path renders with `data-rel-collisions="0"` and `data-rel-label-collisions="0"` and zero DOM bounding-box overlap between rendered relationship label `<span>` and all `[data-node-id]` cards.
