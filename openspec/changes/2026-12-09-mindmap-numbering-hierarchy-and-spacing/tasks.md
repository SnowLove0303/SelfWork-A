# Tasks: MindMap Hierarchical Numbering Clarity, Formats & Adjustable Spacing

## 1. L1 Schema & Numbering Catalog (`[ISSUE-01, 02, 03]`)
- [x] 1.1 Expand `MindMapNumberingPattern` (`chinese`, `paren-arabic`, `circled`) and add `gap?: number` on `MindMapNumberingConfig` in `src/types/mindmap.ts`; export SSOT `DEFAULT_NUMBERING_GAP`, `MIN_NUMBERING_GAP`, `MAX_NUMBERING_GAP`, `NUMBERING_GAP_PRESETS`, and `NUMBERING_PATTERN_SPECS` in `src/components/mindmap/themeCatalog.ts`.

## 2. L2 Numbering, Layout, Multi-Select & Codec Engines (`[ISSUE-01, 02, 03]`)
- [x] 2.1 Implement `clampNumberingGap`, `computeNodeNumberingEntryMap`, and 7-format `formatNumberIndex` (`chinese`, `paren-arabic`, `circled`) in `src/components/mindmap/focusAndFilter.ts`.
- [x] 2.2 Integrate `numberingEntryMap` and dynamic `gap`-aware width budgeting in `src/components/mindmap/layout.ts`, extend `BatchNumberingUpdate` / `applyBatchNodeNumbering` / summary with `gap` in `src/components/mindmap/multiSelectEngine.ts`, and render `<tspan dx="${gap}">` + round-trip `gap` & new formats in `src/components/mindmap/xmindCodec.ts`.

## 3. L4 Canvas Alignment Fix & Dual-Target Numbering Inspector (`[ISSUE-01, 02, 03]`)
- [x] 3.1 Fix centered numbering-to-title chasm in `src/components/mindmap/MindMapCanvas.tsx` (cohesive `flex-1` baseline wrapper with `columnGap: numberingGap`, zero-jump inline edit preserved) and wire `numberingEntryMap` through `src/components/MindMapView.tsx`, `src/components/mindmap/MindMapOutlinerView.tsx`, and `src/components/mindmap/MindMapIOModal.tsx`.
- [x] 3.2 Upgrade `TopicNumberingSection` in `src/components/mindmap/MindMapInspectorSections.tsx` and wire dual-target (`当前同级` / `下级子主题`), leaf auto-default, 8 format options, and `0–16px` adjustable `编号间距` control in `src/components/mindmap/MindMapStylePanel.tsx`.

## 4. Verification, Independent Audit & Auto Build/Push Gate
- [x] 4.1 Add positive & >=30% negative L2 unit tests in `scripts/test-mindmap-engines.mjs` and add Probe 20 in `scripts/verify-mindmap.mjs` verifying leaf-node sibling numbering, recursive vs direct-child numbering, centered tight numbering gap (zero chasm), live `0..16px` gap adjustment, and Chinese/paren/circled formats in real Chromium CDP.
- [x] 4.2 Run full verification suite (`pnpm run check`, `pnpm build`, `verify-mindmap.mjs` + visual screenshot inspection, `verify:geometry`, `check-anti-hardcoding.mjs`, `check-ui-slop.mjs`, `openspec validate --strict`), pass independent `/ortho-audit`, commit locally, and auto-execute `打包推` (`pnpm tauri build --no-bundle`, sync 3 `.exe` + SHA-256 verify, relaunch `玄枢.exe`, `git push origin main`).

## 5. Option A Follow-up: Non-Root Branch Default to `当前同级`
- [x] 5.1 Default all single-selected non-root nodes (`parentId != null`, branch or leaf) to `当前同级` in `src/components/mindmap/MindMapStylePanel.tsx` (with subtle inactive-scope active indicator dot in `src/components/mindmap/MindMapInspectorSections.tsx`), keep Central/Floating roots on `下级子主题`, and update CDP Probes 17 & 20 in `scripts/verify-mindmap.mjs`.
- [x] 5.2 Re-run full verification gates (`pnpm run check`, `pnpm build`, `verify-mindmap.mjs` 21/21, `verify:geometry` 21/21, static audits, `openspec validate --strict`), pass independent `/ortho-audit`, commit locally, and auto-execute `打包推`.

## 6. Multi-Select `当前同级` Parity & Proportional Numbering Font Scaling
- [x] 6.1 Export SSOT `resolveNumberingFontSize` in `src/components/mindmap/focusAndFilter.ts` and `summarizeNodeNumbering` in `src/components/mindmap/multiSelectEngine.ts`; wire proportional numbering sizing across `layout.ts`, `MindMapCanvas.tsx`, and `xmindCodec.ts`; wire `selectedMultiNumberingMeta` (`parentNodes`, `allHaveParent`, `inheritedOwnerNodes`) from `MindMapView.tsx` into `MindMapStylePanel.tsx` so multi-selected non-root branches default to `当前同级` (numbering themselves immediately) with full `下级子主题` switching.
- [x] 6.2 Add L2 unit tests for `resolveNumberingFontSize` & `summarizeNodeNumbering` in `scripts/test-mindmap-engines.mjs`, add multi-select sibling-branch numbering + proportional font-size CDP assertions in `scripts/verify-mindmap.mjs`, pass all verification gates + independent `/ortho-audit`, commit, and auto-execute `打包推`.
