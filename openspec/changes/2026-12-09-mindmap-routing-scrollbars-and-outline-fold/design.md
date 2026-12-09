# Design: Obstacle-Aware Relationship Router, Dual Scrollbars & Full-Chain Outline Folding

## 1. L0–L4 Layering & Tri-Split (Engine / Schema / Fixture)
- **L0 (Mathematical & Geometric Constants)**: Cubic Bezier parametric evaluation `B(t)`, Liang-Barsky / segment-AABB intersection math, scrollbar thumb clamping ratios (`Category 4`).
- **L1 (Pluggable Parameters)**: Configurable routing clearance margins (`obstaclePad = 12`, `bypassMargin = 28`, `labelHalfW = 54`, `labelHalfH = 16`), scrollbar padding & minimum thumb length (`minThumbPx = 36`). Zero domain/instance literals.
- **L2 (Pure Engine Primitives — Class D)**:
  - `src/components/mindmap/relationshipRouter.ts` (NEW pure L2 module):
    - `routeRelationshipGeometry({ srcRect, dstRect, obstacles, rel, defaultStyle, freeEndPt? })` -> `{ sx, sy, tx, ty, c1x, c1y, c2x, c2y, pathD, labelX, labelY, collisionCount, usedAutoBypass }`.
    - When `rel.controlOffset` and `rel.control2Offset` are BOTH undefined (default auto mode) and `effStyle === 'curve'`:
      1. Builds candidate routes across: (a) perpendicular offsets (`±48, ±110, ±190, ±280, ±380`) on auto-anchors; (b) 4 outer-corridor bypass routes (**Left**, **Right**, **Top**, **Bottom** outside the bounding envelope of colliding corridor obstacles, selecting matching side anchors when `sourceAnchor`/`targetAnchor` are `'auto'`).
      2. Scores each candidate by sampling `N = 28` segments along the cubic Bezier against all inflated obstacle rects (`obstacles` excludes `sourceId` & `targetId`):
         - `score = hitObstacles * 10000 + hitSegments * 800 + labelOverlap * 3000 + approxLength * 0.35`.
      3. Picks the deterministic minimum-score route: any **0-collision, 0-label-overlap** smooth outer arc strictly beats any node-crossing curve.
    - When `effStyle === 'angled'`: evaluates standard mid-elbow plus 4 obstacle-free outer orthogonal detour polylines.
    - When user manually dragged `controlOffset` or `control2Offset`: honors user's exact custom control points verbatim (zero snap-back).
    - Shared 1:1 by `MindMapCanvas.tsx` AND `xmindCodec.ts` (`buildHighFidelitySvg`) so canvas and exported SVG/MCP snapshots match identically!
  - `src/components/mindmap/canvasViewportMath.ts` (NEW pure L2 module):
    - `computeAxisScrollbar({ contentMin, contentMax, viewMin, viewMax, trackPx, paddingWorld?, minThumbPx? })`: returns `{ needed, thumbStartPx, thumbLengthPx, scrollMin, scrollMax, scrollSpan }`.
    - `computePanFromThumbDelta({ deltaPx, trackPx, thumbLengthPx, scrollSpan, zoom })`: exact 1:1 pan delta for dragging the scrollbar thumb smoothly at any zoom level (`0.35x`–`2.5x`).
  - `src/components/mindmap/outlinerOps.ts` (L2 enhancement):
    - Add `descendantCount: number` to `OutlinerRow`.
    - Add optional `isNodeCollapsed?: (node: MindMapNode) => boolean` to `flattenTreeForOutliner` and `buildDocumentOutlineGroups` (defaults to `n => Boolean(n.collapsed)` for 100% backwards compatibility).
    - Add pure helper `collectCollapsibleNodeIds(root, floatingTopics)`: returns IDs of **every node with `children.length > 0`** across main tree and floating topics (the complete ancestor chain above all leaf nodes).
- **L4 (Presentation Components)**:
  - `src/components/mindmap/MindMapCanvasScrollbars.tsx` (NEW cohesive L4 component):
    - Horizontal scrollbar track (`data-testid="mindmap-h-scrollbar"`) at `bottom-1 left-3 right-3 h-2.5` (sheet tabs & HUD shifted cleanly to `bottom-5` so zero overlap across 960px–1600px) + vertical scrollbar track (`data-testid="mindmap-v-scrollbar"`) at `right-1 top-[64px] bottom-6 w-2.5`.
    - Supports direct thumb drag (`pointerdown`/`pointermove`/`pointerup` with `setPointerCapture`), track click jump, and fades smoothly when content fits entirely within the viewport.
  - `src/components/MindMapView.tsx` (Left Outline Navigation upgrade):
    - Scrollable container uses `overflow-auto` with inner `min-w-max` so deeply indented titles scroll horizontally cleanly via native bottom horizontal scrollbar (`data-testid="mindmap-outline-sidebar"`).
    - Every row with `row.hasChildren` renders a dedicated fold/unfold chevron button (`data-outline-fold-toggle={node.id}`, `aria-expanded={!row.collapsed}`) with `e.stopPropagation()`, plus compact `+{row.descendantCount}` badge when folded; leaf nodes (`!row.hasChildren`) keep aligned dot indicator without a fold chevron.
    - Outline header adds compact controls:
      - `outline-fold-sync-toggle` (`独立折叠` ↔ `同步画布`, persisted in `localStorage`, default independent)
      - `outline-expand-all-btn` (`全部展开`)
      - `outline-collapse-all-btn` (`全部折叠`, collapses all collapsible branch/sub-branch ancestors while keeping root visible or collapsible per click!)
- **Sample Fixtures / Verification**: `scripts/test-mindmap-engines.mjs` (unit tests for `relationshipRouter`, `canvasViewportMath`, and `outlinerOps` independent/synced fold chains) + Chromium CDP probes in `scripts/verify-mindmap.mjs` + visual screenshot inspection via `read_file`.

## 2. Class A–D Classification & Axiom 85 4-Part Universality Proof
- **Classification**: **Class D (Universal Geometry & Tree Navigation Primitives)**. Zero domain/template hardcoding, zero magic node-ID checks.
- **Axiom 85 4-Part Universality Proof**:
  1. **Context-Stripped Validity**: Obstacle-aware Bezier routing against arbitrary obstacle AABBs, viewport-to-scrollbar projection math, and predicate-driven tree folding are pure computational geometry / tree-view primitives valid for any graph, diagram, or outline regardless of node text or domain.
  2. **Why Non-Externalizable**: Bezier-AABB intersection scoring, scrollbar thumb inverse kinematics, and tree visibility traversal require deterministic geometric computation in L2 code.
  3. **Universal Invariants**:
     - If an unobstructed outer bypass channel exists around intermediate nodes, `routeRelationshipGeometry` ALWAYS returns `collisionCount === 0` (strictly zero node crossings) and `labelX/labelY` clear of obstacle boxes.
     - If the user supplied custom `controlOffset`/`control2Offset`, `routeRelationshipGeometry` ALWAYS preserves exact manual coordinates.
     - Scrollbar thumb bounds ALWAYS satisfy `0 <= thumbStartPx` and `thumbStartPx + thumbLengthPx <= trackPx`, and dragging thumb right moves `pan.x` strictly left (monotonic inverse).
     - Every node with `children.length > 0` (from root down to depth `maxDepth - 1`) is toggleable in Outline Navigation; collapsing hides all descendants and restores nested child fold states upon re-expansion.
  4. **>= 2 Orthogonal Scenarios**:
     - Scenario A (Balanced MindMap cross-side & same-side skip relationships): Left-bottom to right-top (across Central Topic) routes cleanly over the top/outer corridor; right-top to right-bottom (skipping middle sibling) routes cleanly outside the right/inner clear corridor with zero crossings.
     - Scenario B (Org-Chart / Logic-Right deep tree + Outline Navigation): 5-level deep hierarchy folds/unfolds at every non-leaf level (level 0, 1, 2, 3) both independently and synced with canvas; horizontal scrollbars allow smooth left-right navigation on both the wide canvas and the narrow outline sidebar.

## 3. Atomic Issue Ledger (`[ISSUE-01]`–`[ISSUE-03]`)
- **`[ISSUE-01]`**: `relationshipRouter.ts` obstacle-aware Bezier & orthogonal routing wired into `MindMapCanvas.tsx` and `xmindCodec.ts`.
- **`[ISSUE-02]`**: `canvasViewportMath.ts` + `MindMapCanvasScrollbars.tsx` (canvas H/V scrollbars) + horizontal scroll in `大纲导航` (`overflow-auto` + `min-w-max`).
- **`[ISSUE-03]`**: `outlinerOps.ts` injectable collapse predicate + `descendantCount` + `MindMapView.tsx` full ancestor-chain fold chevrons + Expand All / Collapse All + `独立折叠 ↔ 同步画布` mode switch.
