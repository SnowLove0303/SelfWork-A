# Design: MindMap Native I/O Pipeline & Zero-Fake Style Inspector

## 1. Tri-Ledger & Axiom 85 Universality Proof

| Layer | Modules | Role & Class |
|---|---|---|
| **L1 Schema & Tokens** | `src/types/mindmap.ts`, `src/styles/globals.css` | Theme `canvasBgColor` schema, `.mindmap-node-card` font-synthesis token, `@media print` sheet rules |
| **L2 Pure Engine** | `styleEngine.ts`, `layout.ts`, `structureLayout.ts`, `xmindCodec.ts` | Class D: `normalizeNodeStylePatch`, `QUICK_STYLE_MANAGED_KEYS`, subtree branch style cascade, structure edge style/width fidelity, bidirectional Xmind `style.properties` |
| **L3 ACL Bridge** | `src-tauri/src/lib.rs`, `src/services/fileExport.ts` | Class C: Native Win32 `comdlg32` save/open dialogs + `std::fs` I/O + Explorer reveal + unified Web/Tauri file I/O adapter |
| **L4 Presentation** | `MindMapCanvas.tsx`, `nodeShapeSvg.tsx`, `MindMapStylePanel.tsx`, `MindMapStylePrimitives.tsx`, `MindMapIOModal.tsx`, `MindMapGanttView.tsx`, `MindMapView.tsx` | Non-destructive selection halos, portal modal, live style rendering, real error/path feedback |
| **L2 Gates** | `scripts/test-mindmap-engines.mjs`, `scripts/verify-mindmap.mjs`, `cargo test` | Rust + Node unit tests + exhaustive CDP style/IO matrix + visual screenshot audit |

### Axiom 85 4-Part Universality Proof (L2 Changes)
1. **Context Stripping**: All L2 additions (style patch normalization, subtree branch property inheritance, structure edge path routing by `branchStyle`, Xmind standard `style.properties` codec, and Tab/BOM Markdown normalization) operate purely on abstract graph/style/document structures with zero template/instance literals.
2. **Cannot Be Externalized**: Subtree inheritance, edge path geometry, and Xmind format serialization are core engine algorithms that must execute deterministically across canvas layout, SVG export, and unit testing.
3. **Universal Invariants**:
   - Clearing a style key (`undefined`) deletes the property rather than leaving zombie keys; resetting a Quick Style clears every key in `QUICK_STYLE_MANAGED_KEYS`.
   - Any node overriding `branchColor`/`branchLineStyle`/`branchLineWidth` applies identically to its incoming edge and inherits to descendants unless overridden; disabling `rainbowBranch` never leaks rainbow palette strokes.
   - All 15 structures respect explicit `branchStyle` and `branchLineWidth` while preserving finite non-overlapping coordinates.
4. **$\ge 2$ Orthogonal Scenarios**:
   - (1) Live interactive canvas editing across `both`, `right`, `org-down`, `tree-right`, `matrix`, and `treetable`.
   - (2) Headless High-Fidelity SVG export and `.xmind` round-trip interoperability with external Xmind Desktop workbooks.

## 2. Atomic Issue Resolution Plan (`[ISSUE-01]` ~ `[ISSUE-14]`)

- **`[ISSUE-01]` Desktop Export No-Op**: Add Rust `save_binary_file_dialog` (`comdlg32::GetSaveFileNameW` modal to main HWND + `std::fs::write`), `open_binary_file_dialog` (`GetOpenFileNameW`), and `reveal_in_explorer` (`explorer.exe /select,<path>`). Route all 8 export flows (`.xmind`, PNG, SVG, MD, OPML, JSON, MapShot, Gantt `.ics`) through SSOT `src/services/fileExport.ts`. Example: User clicks「导出 .xmind」in `玄枢.exe` → native Windows Save As opens in front → saves `项目规划.xmind` → banner shows real path +「打开所在文件夹」; clicking Cancel shows「已取消导出」instead of false success.
- **`[ISSUE-02]` Print/PDF & SVG Fidelity**: Replace hidden `0×0` iframe print with a body-portaled `@media print` vector print-sheet container + `window.print()`; upgrade `buildHighFidelitySvg` to render `fontFamily`, `underline`/`strikethrough`, `fillPattern`, `handDrawn`, and real `sheet.branchColor`.
- **`[ISSUE-03]` Xmind Style Interop & Import Diagnostics**: Map standard Xmind `style.properties` bidirectionally in `xmindCodec.ts`; detect legacy Xmind 8 `content.xml` with explicit error; strip BOM and normalize `\t` indentation in `markdownToTree`; display dismissible error toast in `MindMapView` when canvas drag-drop import fails; support native `open_binary_file_dialog` on desktop file import.
- **`[ISSUE-04]` IO Modal Offset**: Render `MindMapIOModal` via `createPortal(..., document.body)` so backdrop covers the entire window including sidebar and titlebar.
- **`[ISSUE-05]` Italic/Bold Dead on CJK**: Enable `font-synthesis: weight style` on `.mindmap-node-card` (`globals.css` + inline `cardStyle`). Example: Clicking `I` on Chinese node「关键里程碑」visibly slants the glyphs immediately (`getComputedStyle` shows `fontStyle: 'italic'` and `fontSynthesisStyle: 'auto'`).
- **`[ISSUE-06]` Indistinguishable Fonts**: Give each of the 5 font presets distinct Windows-available CJK + Latin font stacks (`default`, `sans` YaHei, `serif` SimSun/Songti, `mono` JetBrains+FangSong, `hand` KaiTi) and adjust `mono` width factor in `getNodeDimensions`.
- **`[ISSUE-07]` Weak Alignment**: Bind card flex column `items-start/center/end` and title row `justify-start/center/end` to `resolved.textAlign` alongside `textAlign` on the text element.
- **`[ISSUE-08]` Selected Node Border & Line Style Masked + Broken「默认边框」**: Remove `isSelected ? '#328fe5'` override on `effBorderColor` and `border-brand-primary` class; render selection via outer `ring-2 ring-brand-primary/80 ring-offset-2 ring-offset-canvas-default`; fix `默认边框` clear button to pass `undefined` instead of `'transparent'`.
- **`[ISSUE-09]` SVG Transparent Fill, Faint Patterns, Fake Hand-Drawn Rect, Invisible Shadow**: In `nodeShapeSvg.tsx`, map `'transparent'` to `fill="none"`; give `diagonal` and `hand-drawn` hatch patterns clear contrast; replace the hardcoded rect overlay in `handDrawn` mode with an SVG `feTurbulence`+`feDisplacementMap` sketch filter matching all 16 geometries; apply high-contrast elevation shadows on CSS shapes and `drop-shadow` filter on SVG shapes.
- **`[ISSUE-10]` Dirty Quick Style Reset**: Clear all `QUICK_STYLE_MANAGED_KEYS` when switching to「默认样式」or changing Quick Style presets; strip `undefined` keys in `handleUpdateNodeStyle`.
- **`[ISSUE-11]` Branch Color Hijacked & Theme Incomplete**: Stop overriding selected branch edge stroke color to fixed blue; cascade node `branchColor` / `branchLineStyle` / `branchLineWidth` to descendant edges in `layout.ts` & `structureLayout.ts`; stop injecting rainbow colors when `rainbowBranch === false`; add `canvasBgColor` to `MINDMAP_COLOR_THEMES` and apply it on theme selection.
- **`[ISSUE-12]` Branch Style/Width Ignored on Structures + Tapered Branch + Faint Dots/Grid**: Honor `branchStyle` (`curve`/`elbow`/`straight`) and `branchLineWidth` across `org`, `tree`, `matrix`, `treetable` in `structureLayout.ts`; support `taperedBranch` visual tapering across curve/straight/elbow and multi-depth hierarchies; raise dots/grid visibility (`opacity-40`).
- **`[ISSUE-13]` Overlay Selection Hijacks Color & Fixed Orange Arrow**: Keep real user colors on Boundary, Summary, Relationship, Callout, and Zone when selected (indicate selection via outer glow/offset halo); render per-relationship colored SVG arrow markers matching `rel.color`.
- **`[ISSUE-14]` Dead Floating-Align Buttons & Multi-Select Depth / Floating Same-Depth**: Pass `onAlignFloatingTopics`/`onDistributeFloatingTopics` only when `>= 2` / `>= 3` floating roots are selected; compute true per-node depth in `resolveMultiSelectionStyleSummary`; fix `findSameDepthNodeIds` for floating roots.
