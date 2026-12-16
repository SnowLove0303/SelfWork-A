# Tasks: Modular Decomposition of MindMap Monoliths

- [x] 1.1 Extract `src/components/mindmap/MindMapOutlineSidebar.tsx` from `MindMapView.tsx` and wire clean typed props + `PanelResizeHandle`
- [x] 1.2 Extract `src/components/mindmap/useMindMapStructureOps.ts` from `MindMapView.tsx` preserving clean capability-graph handler bindings (`const handleXxx = structureOps.xxx`) with zero duplicated logic
- [x] 1.3 Extract `src/components/mindmap/MindMapNodeCard.tsx` (`NodeCardItem`, `PRIORITY_COLORS`, `toCssBorderStyle`, `resolveTitleCaretOffsetAtPoint`) from `MindMapCanvas.tsx` with zero helper duplication
- [x] 1.4 Run full verification (`pnpm run check`, `pnpm run build`, `pnpm run verify:mindmap`, `pnpm run verify:geometry`, independent `/ortho-audit`), archive OpenSpec, commit, and sync desktop `.exe`
