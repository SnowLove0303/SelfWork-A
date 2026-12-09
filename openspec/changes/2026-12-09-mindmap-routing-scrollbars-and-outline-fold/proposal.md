# Change: MindMap Obstacle-Aware Relationship Routing, Canvas & Outline Scrollbars, and Full-Chain Outline Folding

## Why
Real-world usage on complex balanced mindmaps revealed three usability defects (`[ISSUE-01]`–`[ISSUE-03]`):
1. Default Relationship lines use a naive fixed 48px perpendicular offset and cut directly across intermediate central/sibling node boxes (with labels overlapping nodes).
2. Wide mindmaps and deeply indented outline navigation trees lack horizontal scrollbars (`左右滑动框`), making horizontal exploration and reading long indented outline titles cumbersome.
3. The left Outline Navigation sidebar renders static dots for every row with no expand/collapse controls across ancestor chains above leaf nodes, and lacks a toggle between independent outline folding and canvas-synced folding.

## What Changes
- Introduce pure L2 **Obstacle-Aware Relationship Router** (`src/components/mindmap/relationshipRouter.ts`) shared 1:1 by live `MindMapCanvas.tsx` and high-fidelity SVG export `xmindCodec.ts`, scoring outer-bypass & perpendicular cubic/orthogonal candidate routes against all non-endpoint node bounding boxes to eliminate node-crossing and label overlaps by default while preserving user-dragged custom control offsets.
- Introduce pure L2 **Canvas Scrollbar Geometry Engine** (`src/components/mindmap/canvasViewportMath.ts`) and L4 **Canvas Horizontal & Vertical Scrollbar Overlay** (`src/components/mindmap/MindMapCanvasScrollbars.tsx`) positioned cleanly clear of bottom sheet tabs and bottom-right HUD, plus enable native horizontal scrolling (`overflow-x-auto` + `min-w-max`) inside the left Outline Navigation sidebar.
- Upgrade pure L2 `outlinerOps.ts` (`flattenTreeForOutliner` / `buildDocumentOutlineGroups`) with injectable `isNodeCollapsed` predicate and `descendantCount`, and upgrade the left `大纲导航` sidebar in `MindMapView.tsx` so **every non-leaf ancestor node above leaf nodes** displays an interactive fold/unfold chevron (`▾`/`▸`), hidden-descendant badge, Expand All / Collapse All buttons, and a one-click **Independent Fold ↔ Sync-with-Canvas Fold** mode switch.

## Impact
- Affected specs: `mindmap-routing-scrollbars-outline` (new capability spec)
- Affected modules: new pure L2 `relationshipRouter.ts` & `canvasViewportMath.ts`, new L4 `MindMapCanvasScrollbars.tsx`, updated `outlinerOps.ts`, `MindMapCanvas.tsx`, `MindMapView.tsx`, `xmindCodec.ts`, and unit + Chromium CDP tests.
- Backend / MCP impact: **Zero** Rust/SQLite/MCP changes; SVG snapshots rendered via MCP automatically inherit obstacle-aware routing via `xmindCodec.ts`.
