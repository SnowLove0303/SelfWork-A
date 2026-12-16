# Tasks: MindMap Hierarchy Reparenting & Precision Inline Editing

- [x] 1.1 Add L2 universal forest detach/reparent/batch-move/detach-to-floating/clipboard/target-list primitives in `src/components/mindmap/treeOps.ts`
- [x] 1.2 Add `DEFAULT_MINDMAP_INTERACTION_POLICY`, `resolveCanvasDropHit`, and `shouldDetachDragToFloating` in `src/components/mindmap/canvasTools.ts`
- [x] 1.3 Upgrade `MindMapCanvas.tsx` for unified floating/branch/multi-select drop detection, blank-canvas detach-to-floating with live drag cues, inline editor click isolation, and double-click caret / `F2` end-caret placement
- [x] 1.4 Wire cross-parent `Ctrl+X`/`Ctrl+C`/`Ctrl+V`, multi-node drop, detach-to-floating, outline drag-and-drop reparenting, and context menu `移动至主题...`/`脱离为自由主题`/clipboard actions across `MindMapView.tsx`, `MindMapOutlinerView.tsx`, and `MindMapContextMenu.tsx` (checking capability graph coverage)
- [x] 1.5 Add unit tests in `scripts/mindmap-treeOps.test.mjs` and CDP real-browser probes in `scripts/verify-mindmap.mjs`; run `pnpm run check`, `pnpm run build`, `pnpm run verify:mindmap`, `pnpm run verify:geometry`, and independent `/ortho-audit`
