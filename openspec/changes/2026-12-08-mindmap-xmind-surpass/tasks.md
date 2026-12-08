# Tasks: MindMap Xmind-Surpass Full Capability Suite

## Wave 1: Multi-Sheet Model, Catalogs, Native `.xmind` / OPML / Markdown / Full-Fidelity I/O (REQ-01, REQ-02)
- [x] 1.1 Extend L1 types (`src/types/mindmap.ts`) & L1 catalogs (`src/components/mindmap/catalogs.ts`: 15 structures, 16 shapes, 8 marker categories, 8 templates) + multi-sheet normalization helpers (`src/services/db.ts`). Verify: `pnpm run check` (exit 0).
- [x] 1.2 Implement L2 `src/components/mindmap/zipCodec.ts` (RFC 1951/PKZIP zero-dep reader/writer) and `src/components/mindmap/xmindCodec.ts` (`.xmind` bidirectional, OPML, complete Markdown, full-doc JSON, High-Fidelity SVG/PNG/PDF, `.ics` helper). Verify: `node scripts/test-mindmap-engines.mjs` (exit 0).
- [x] 1.3 Upgrade & mount `MindMapIOModal.tsx`, add `MindMapSheetTabs.tsx`, wire drag-and-drop file import & `newSheetFromTopic` in `MindMapView.tsx` and `MindMapPartitionView.tsx`. Verify: `pnpm run check && pnpm build` (exit 0).

## Wave 2: Multi-Structure Layout Engine & Per-Branch Mixed Structures (REQ-03)
- [x] 2.1 Implement L2 `src/components/mindmap/structureLayout.ts` (15 structures + composable per-branch mixed structure layout + zero-overlap bounds) and wire into `layout.ts`. Verify: `node scripts/test-mindmap-engines.mjs && node scripts/mindmap-treeOps.test.mjs` (exit 0).
- [x] 2.2 Render all 16 shapes, hand-drawn stroke style, and structure-specific connectors/spines/braces/grids in `MindMapCanvas.tsx` and `xmindCodec.ts`, and add Central + Local Branch Structure picker in `MindMapStylePanel.tsx`. Verify: `pnpm run check && pnpm build` (exit 0).

## Wave 3: Focus, Level Folding, Multi-Filter, Find & Replace, Structural Edits, Numbering, Key Assist (REQ-04, REQ-05)
- [x] 3.1 Implement L2 `src/components/mindmap/focusAndFilter.ts` (branch-only resolver, foldToLevel 1..9, multi-filter spotlight, find & replace, hierarchical numbering) and extend `treeOps.ts` (`applyInsertParentTopic`, `applyInsertTopicBefore`, `applyKeepTextOnly`, `applyTopicTextTransform`). Verify: `node scripts/mindmap-treeOps.test.mjs && node scripts/test-mindmap-engines.mjs` (exit 0).
- [x] 3.2 Build L4 `MindMapFilterBar.tsx` and `MindMapKeyAssistModal.tsx`; wire Branch-Only breadcrumb, level folding, topic count badges, expanded notes display, multiline node editing (`Shift+Enter`), numbering badges & panel controls, and updated context menus/shortcuts in `MindMapView.tsx`, `MindMapCanvas.tsx`, `MindMapStylePanel.tsx`, `MindMapContextMenu.tsx`. Verify: `pnpm run check && pnpm build` (exit 0).

## Wave 4: Editable Outliner, Gantt + Tasks Bidirectional Sync, Pitch Presentation Mode (REQ-06, REQ-07, REQ-08)
- [x] 4.1 Implement L2 `outlinerOps.ts`, `ganttEngine.ts`, `pitchEngine.ts` and L3 `src/services/mindmapTaskSync.ts`. Verify: `node scripts/test-mindmap-engines.mjs` (exit 0).
- [x] 4.2 Build L4 `MindMapOutlinerView.tsx`, `MindMapGanttView.tsx`, `MindMapPitchOverlay.tsx` and wire 4-mode switcher (`导图 | 大纲 | 甘特 | 演说`) cleanly into `MindMapView.tsx`. Verify: `pnpm run check && pnpm build` (exit 0).

## Wave 5: Alignment/Guidelines, Zone Superpowers, Expanded Markers, Image Tools, Map Shot, Data Masking, Templates (REQ-09, REQ-10)
- [x] 5.1 Implement L2 `src/components/mindmap/canvasTools.ts` (align/distribute, snap guidelines, zone fold/fit/z-order/clear, data masking). Verify: `node scripts/test-mindmap-engines.mjs` (exit 0).
- [x] 5.2 Build `MindMapTemplateModal.tsx`; integrate 8-category SVG Marker Panel, Image rotation & lightbox preview, Region Map Shot PNG capture, Data Masking blur toggle, Alignment controls & snap guides, and Zone fold/fit/z-order in `MindMapView.tsx`, `MindMapCanvas.tsx`, `MindMapStylePanel.tsx`, `MindMapContextMenu.tsx`, `MindMapPartitionView.tsx`. Verify: `pnpm run check && pnpm build` (exit 0).

## Wave 6: Real User-Perspective Headless CDP Verification, Visual Inspection & Final Audit (REQ-11)
- [x] 6.1 Author `scripts/verify-mindmap.mjs` on `scripts/cdp-harness.mjs` covering all 10 capability domains via real clicks/keys/DOM assertions + visual screenshots, wire `test-mindmap-engines.mjs` into `test:unit` and `verify:mindmap` into `package.json`, update `AGENTS.md`. Verify: `pnpm run check && pnpm build && pnpm run verify:geometry && pnpm run verify:memo && pnpm run verify:mindmap` (exit 0).
- [x] 6.2 Inspect all rendered screenshots via `read_file`, fix any visual/interaction defect found, run Ps-openspec L2 anti-hardcoding/ortho-audit & `openspec validate 2026-12-08-mindmap-xmind-surpass --strict`, and ensure clean local commits. Verify: all commands exit `0`.
