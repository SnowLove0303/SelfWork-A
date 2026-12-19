# Proposal: MindMap Xmind-Style Click/Selection Feedback & Drag-Merge Branch Preview (`2026-12-19-mindmap-xmind-interaction-polish`)

## Why
1. **Weak Click & Selection Feedback (`ISSUE-01`, `ISSUE-02`)**: On dark/themed canvases, selected MindMap nodes rely on a subtle `ring-brand-primary/80` border that blends into blue theme borders (as seen in the user screenshot), while many buttons in the style inspector, floating toolbars, and outline sidebar lack `active:scale-*` tactile press feedback and unmistakable selected indicators.
2. **Missing Xmind Drag-Merge Preview Curve (`ISSUE-03`)**: Dragging a branch onto another node to reparent (`inside`) or reorder (`before` / `after`) currently only shows a floating text pill near the cursor (`↳ 挂入…`). There is no Xmind-style live Bezier branch preview line (拟线), no parent anchor dot, and no ghost placeholder card on the canvas showing where the merged branch will land.

## What Changes
- **L1 Policy (`canvasTools.ts` / `themeCatalog.ts`)**: Parameterize drag-preview geometry constants (`MINDMAP_DRAG_PREVIEW_POLICY`: curve tension, slot gap, ghost width/height bounds, accent colors per drop mode) and selection halo tokens (`NODE_SELECTION_HALO_TOKENS`).
- **L2 Pure Engine (`canvasTools.ts`)**: Add `computeDragPreviewGeometry(...)` pure function that deterministically computes the ghost preview box, parent anchor point, Bezier curve SVG path (`M ... C ...`), and sibling slot indicator line for `inside`, `before`, `after`, and `detach` states — with zero DOM/React/storage dependencies.
- **L4 UI (`MindMapNodeCard.tsx`, `MindMapCanvas.tsx`, `MindMapStylePanel.tsx`, `MindMapOutlineSidebar.tsx`, `MindMapFloatingToolbar.tsx`)**:
  - Upgrade node selection ring + outer glow + subtle press feedback (`active:scale-[0.985]`) + hover border cue.
  - Render the SVG Xmind-style Bezier preview line (拟线), parent anchor circle, sibling insertion slot bar, and canvas-space ghost preview card in `MindMapCanvas.tsx`.
  - Add consistent press/hover/selected states across `MindMapStylePanel`, `MindMapOutlineSidebar`, and `MindMapFloatingToolbar`.
- **Verification**: Add L2 unit + Schema-Swap blind tests (`scripts/test-mindmap-engines.mjs`) and live headless Chromium CDP E2E assertions (`scripts/verify-mindmap.mjs`), plus `pnpm check`, `pnpm build`, `verify:geometry`, and independent `/ortho-audit`.

## Impact
- **Isolated to MindMap module only**. Zero changes to Docs, Tasks, Launcher, Compare, SQLite schema, or Rust backend.
