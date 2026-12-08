# Proposal: MindMap Desktop I/O Native Pipeline & Zero-Fake Style Inspector Overhaul

## 1. Original User Requests & Confirmed Gate 1 Rulings (100% Verbatim)
- **User Prompt**: 「你这个导入导出功能好像是来搞笑的啊，导出都没反应。另外导图的样式编辑工具很多也都是虚的（即使用时无效果），全部排一遍」
- **Gate 1 Confirmation**: User approved (`执行`) with recommended rulings **1A / 2A / 3A**:
  - **1A**: Desktop exports invoke native Windows Save As dialog, write real bytes to disk, display saved path + "打开所在文件夹" action, and distinguish cancellation from success.
  - **2A**: Selected objects (nodes, boundaries, relationships, summaries, callouts, zones) preserve their true border/stroke color, line style, and width while selected, using an outer offset selection halo so style edits are live WYSIWYG.
  - **3A**: Per-node branch color, branch line style, and branch line width apply to the node's incoming edge and cascade to descendant edges unless overridden.

## 2. 1:1 Requirement Traceability Matrix (RTM)

| Req ID | Issues Covered | Requirement Summary | Executable Verifier |
|---|---|---|---|
| **REQ-01** | `[ISSUE-01]` ~ `[ISSUE-04]` | Native desktop file save/open/reveal IPC + browser fallback SSOT; real `@media print` PDF flow; bidirectional standard Xmind `style.properties`, Tab-safe Markdown, BOM handling, canvas-drop error feedback, and body-portaled IO modal | `cargo test` (native file save/base64 round-trip) + `node scripts/test-mindmap-engines.mjs` (Xmind style props, Tab MD, SVG fidelity) + `pnpm run verify:mindmap` (full IO modal & portal assertions) |
| **REQ-02** | `[ISSUE-05]` ~ `[ISSUE-14]` | Zero-fake style inspector: real CJK italic/bold synthesis, 5 distinct Windows fonts, full card/row alignment, non-destructive outer selection halos across all 6 object types, transparent SVG fill + visible fill patterns + shape-accurate hand-drawn filter + visible 16-shape shadow, clean Quick Style reset, branch color/style/width cascade across all 15 structures, color theme canvas bg sync, visible dots/grid, and hidden floating-align on non-floating selections | `node scripts/test-mindmap-engines.mjs` (cascade, quick style cleanup, same-depth floating) + `pnpm run verify:mindmap` (exhaustive style-inspector CDP matrix asserting real computed styles / SVG attributes + visual screenshot inspection) |
| **REQ-03** | Systemic Prevention | Lock exhaustive style-inspector & IO contract assertions directly inside `scripts/verify-mindmap.mjs` and `scripts/test-mindmap-engines.mjs` | `pnpm run check` + `pnpm run verify:mindmap` (exit code 0) |

## 3. Dual Authorization Lists

### A. Proposed Mutation Scope (Causal Roles)
1. **`src-tauri/src/lib.rs`** *(L3 Native Desktop I/O Bridge — Class C/D)*: Add `save_binary_file_dialog`, `open_binary_file_dialog` (Win32 `comdlg32` `GetSaveFileNameW`/`GetOpenFileNameW` with owner HWND + direct `std::fs` read/write), `reveal_in_explorer`, and Rust unit tests.
2. **`src/services/fileExport.ts`** *(NEW L3 ACL Service — Class C)*: Unified SSOT `saveFileOutput`, `pickLocalFileWithDialog`, `revealSavedFile`, and `printSvgDocument` bridging Tauri IPC on desktop and safe delayed-revoke Blob download on web.
3. **`src/styles/globals.css`** *(L1 Design Tokens)*: Add `.mindmap-node-card { font-synthesis: weight style; }` and `@media print` isolated print-sheet rules.
4. **`src/types/mindmap.ts`** *(L1 Schema)*: Add optional `canvasBgColor` to `MindMapColorThemePreset` and assign distinct canvas tones across built-in themes.
5. **`src/components/mindmap/styleEngine.ts`** *(L2 Pure Style Engine — Class D)*: Fix Windows CJK font stacks, export `QUICK_STYLE_MANAGED_KEYS` & `normalizeNodeStylePatch`, fix `findSameDepthNodeIds` for floating roots.
6. **`src/components/mindmap/layout.ts`** & **`src/components/mindmap/structureLayout.ts`** *(L2 Pure Layout Engine — Class D)*: Cascade `branchColor`, `branchLineStyle`, `branchLineWidth` down subtrees; honor `branchStyle` and `branchLineWidth` across `org`/`tree`/`matrix`/`treetable`; stop leaking rainbow colors when `rainbowBranch === false`; account for mono font width.
7. **`src/components/mindmap/xmindCodec.ts`** *(L2 Codec — Class D)*: Bidirectional Xmind `style.properties` mapping, legacy Xmind 8 detection, Tab/BOM Markdown normalization, and higher-fidelity SVG rendering (`fontFamily`, `underline`/`strikethrough`, `fillPattern`, `handDrawn`, true `branchColor`).
8. **`src/components/mindmap/nodeShapeSvg.tsx`** *(L4)*: Respect `transparent` (`fill="none"`), visible `diagonal`/`hand-drawn` hatch patterns, SVG displacement filter for shape-accurate hand-drawn outlines on all 16 shapes, and `drop-shadow` support.
9. **`src/components/mindmap/MindMapCanvas.tsx`** *(L4)*: Non-destructive outer selection halos on nodes, boundaries, summaries, relationships (with per-relationship colored arrow markers), callouts, and zones; never hijack selected branch line color; visible shadows, card/row alignment, tapered branch rendering across styles, and legible dots/grid opacity.
10. **`src/components/mindmap/MindMapStylePrimitives.tsx`** & **`src/components/mindmap/MindMapStylePanel.tsx`** *(L4)*: Clean Quick Style reset/switch, fix `默认边框` to restore default (`undefined`) instead of `'transparent'`, pass real per-node depth in multi-select mixed detection, show accurate color well hex conversion for `rgba`, and conditionally render floating-topic align controls only when >= 2 floating topics are selected.
11. **`src/components/mindmap/MindMapIOModal.tsx`**, **`src/components/mindmap/MindMapGanttView.tsx`**, **`src/components/MindMapView.tsx`** *(L4)*: Portal `MindMapIOModal` to `document.body`, route all 8 exports + file picker + Print/PDF through `fileExport.ts` with real path & "打开所在文件夹" feedback, surface canvas-drop import errors visibly, apply `canvasBgColor` on color theme switch, and clean `undefined` keys in `handleUpdateNodeStyle`.
12. **`scripts/test-mindmap-engines.mjs`** & **`scripts/verify-mindmap.mjs`** *(L2 Gates)*: Add unit tests + exhaustive CDP style-panel & IO verification probes + visual screenshot audit.

### B. Unchanged Commitments
- Existing Quick Launcher, Tasks, Memos, Docs/Tables, and Toolbar Geometry (`verify:geometry`, `verify:memo`) remain untouched and regression-verified.
- MindMap context menu anchoring & Hand pan tool (`69192da`) and 0px zero-jump inline editing (`eed6c7a`) remain fully intact.
- Local verification and commit first; no `.exe` rebuild or `git push` until the user explicitly requests it.
