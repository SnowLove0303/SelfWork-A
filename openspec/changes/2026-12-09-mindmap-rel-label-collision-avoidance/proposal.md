# Proposal: Relationship Label Collision Avoidance, Dynamic Along-Curve Label Placement & Corridor Clearance

## Problem Statement
1. **`[ISSUE-01]` Relationship Label Overlapping Neighboring Node Cards**: When an obstacle-avoiding relationship curve threads through a narrow corridor between two horizontally adjacent nodes (e.g., central topic on the left and a branch topic on the right), the curve itself avoids collisions (`collisionCount === 0`) while its midpoint (`t = 0.5`) text badge overlaps an adjacent node's border/icons because label size is underestimated as a fixed `96px`, label collisions are only lightly penalized (`3000 < 10000`), source/target rects are excluded from label collision checks, and label placement is rigidly pinned to `t = 0.5`.
2. **`[ISSUE-02]` Tight Curve-to-Node Corridor Grazing**: `OBSTACLE_PAD = 10` and `BYPASS_CLEARANCE = 34` allow auto-routed curves to skim tightly against adjacent node borders.

## Proposed Solution (Approved Direction: Plan A)
- **Pure L2 (`src/components/mindmap/relationshipRouter.ts`)**:
  - Add pure L2 `estimateRelationshipLabelSize(label, fontSize)` accounting for CJK/wide vs Latin/narrow character widths, `fontSize`, and badge padding.
  - Elevate label-vs-any-node overlap (checking ALL nodes: `obstacles` + `srcRect` + `dstRect` with `LABEL_CLEARANCE_PAD = 12`) to a hard collision penalty (`12000`, equal to line-vs-obstacle collision).
  - Add pure L2 along-curve label placement search (`t ∈ [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.2, 0.8]`) for cubic Beziers and segment sampling for angled/straight polylines, keeping `t = 0.5` whenever open and sliding to the nearest unobstructed open spot when the midpoint corridor is too tight for the label badge.
  - Increase default auto-routing clearance (`OBSTACLE_PAD = 14`, `BYPASS_CLEARANCE = 44`) and propagate dynamic label dimensions into `bounds` so exported SVGs never clip wide labels.
  - Expose `labelCollisionCount` and `labelT` on `RoutedRelationshipGeometry`.
- **L4 Telemetry (`src/components/mindmap/MindMapCanvas.tsx`)**:
  - Emit `data-rel-label-collisions={routed.labelCollisionCount}` on rendered relationship paths for deterministic E2E DOM verification (1-line addition).

## Out of Scope
- Manual curve handle dragging behavior (preserves user-dragged `controlOffset` / `control2Offset` verbatim).
- Scrollbars, sheet collector, outline navigation, and backend/MCP schemas.
