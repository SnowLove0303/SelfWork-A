# Technical Design: MindMap Visual Gallery Selectors & Comprehensive Catalog Expansion

## 1. Architecture & Tri-Partition (Engine / Schema / Fixture) — Axiom 84, 97

| Partition | Layer | Assets & Responsibilities |
| :--- | :--- | :--- |
| **Pluggable Catalog / Schema (Policy & Data)** | **L1 Schema** | `src/types/mindmap.ts` (expanded union types + 20 `MINDMAP_COLOR_THEMES`), `src/components/mindmap/catalogs.ts` (24 `EXPANDED_NODE_SHAPES`), `src/components/mindmap/themeCatalog.ts` (`MAX_STROKE_WIDTH = 8`, `BORDER_WIDTH_VALUES` 0–8, `LINE_WIDTH_VALUES` 1–8, 6 `LINE_PATTERN_SPECS`, 10 `ARROW_SHAPE_SPECS`, 7 `BRANCH_STYLE_SPECS`, 7 `FILL_PATTERN_SPECS`, 12 `RAINBOW_PALETTE_PRESETS`, 10 `MINDMAP_SKELETON_PRESETS`, 63-swatch `XMIND_COLOR_WALL_SWATCHES`, 18 `XMIND_FONT_SIZE_PRESETS`). Pure declarative L1 tables; zero runtime side effects. |
| **Engine Primitives (Mechanism)** | **L2 Core** | `layout.ts` (`buildBranchPath` 7 parametric path generators, SSOT `buildBoundaryOutlinePath` for 8 boundary shapes), `styleEngine.ts` (9 `FONT_FAMILY_OPTIONS` + table-driven `composeFontStack`, `resolveBranchStrokeWidth` clamped to `[1, MAX_STROKE_WIDTH]`, `resolveStrokeDashArray`, `resolveArrowMarkerGeometry` supporting `hollow` + `bar` markers, 12 `QUICK_STYLE_PRESETS`), `multiSelectEngine.ts` (reads SSOT `MAX_STROKE_WIDTH`), `xmindCodec.ts` (24 shapes, 7 branch styles, 6 line patterns, 10 hollow/solid arrow markers, 8 boundary shapes in `.xmind` + High-Fidelity SVG). |
| **Visual Galleries & Inspector UI** | **L4 UI** | `src/components/mindmap/MindMapVisualGalleries.tsx` (new cohesive data-driven thumbnail/glyph library: `SkeletonThumbnailSvg`, `ThemeThumbnailSvg`, `StructureThumbGlyph`, `BranchStyleGlyph`, `FillPatternGlyph`, `OverlayShapeGlyph`), `nodeShapeSvg.tsx` (24 shapes + 7 fill patterns + `double` stroke rendering + 24 `TopicShapeGlyph`), `MindMapStylePrimitives.tsx` (2-col `SelectDropdown`, `optionStyle`, 3-col 18-step `FontSizeCombo`, 63-color + theme-strip `ColorWell`, 2-col 12-card `QuickStylePopover`), `MindMapStylePanel.tsx` (twin visual cards + zero prose), `MindMapCanvas.tsx` (hollow/bar arrow markers, 8 boundary shapes, 6 callout shapes, `double` borders), `MindMapThemeEditorModal.tsx` (syncs expanded catalogs). |
| **Fixtures & Automated Gates** | **Test Fixtures** | `scripts/test-mindmap-engines.mjs` (orthogonal unit + schema-swap + negative tests across all expanded L1/L2 primitives) and `scripts/verify-mindmap.mjs` (Probe 19 real Chromium CDP verification of visual galleries & expanded options). |

### Class A–D Triage
- **Class B (Catalog / Preset Expansion)** -> 100% solved declaratively in **L1 Schema** (`themeCatalog.ts`, `catalogs.ts`, `src/types/mindmap.ts`).
- **Class D (Missing Universal Geometry & Rendering Primitives)** -> Minimal, pure parametric geometry additions in **L2** (`buildBranchPath` 3 new parametric curve families, `buildBoundaryOutlinePath`, `resolveArrowMarkerGeometry` `hollow` flag, `MAX_STROKE_WIDTH` SSOT) and data-driven SVG preview components in **L4** (`MindMapVisualGalleries.tsx`).

---

## 2. Axiom 85 Four-Dimensional Universality Proof (For L2 Changes)

1. **Scenario-Stripping Validity**:
   - `buildBranchPath` (`step-chamfer`, `organic-wave`, `arc`), `buildBoundaryOutlinePath` (parametric box-to-path geometry), `resolveArrowMarkerGeometry` (`hollow` stroke vs filled marker descriptors), and table-driven `composeFontStack` hold over arbitrary coordinate pairs, arbitrary bounding boxes, and arbitrary font tables even if every built-in MindMap theme or sample fixture is deleted.
2. **Non-Externalizability to L1**:
   - Computing cubic/quadratic Bézier control points for `organic-wave`/`arc`, chamfered/wavy SVG path segments over arbitrary `(width, height)` bounds, and stroke-width-scaled dash patterns are continuous mathematical functions—not static lookup strings.
3. **Universal Invariants Declared**:
   - **Finite Geometry Invariant**: For any finite `(startX, startY, endX, endY)` or positive `(width, height)`, `buildBranchPath` and `buildBoundaryOutlinePath` produce valid finite SVG path commands without `NaN` or `Infinity`, degrading smoothly to a straight segment when `|dy| < 0.5` or bounds collapse.
   - **Data-Driven Gallery Zero-Hardcoding Invariant**: `SkeletonThumbnailSvg` and `ThemeThumbnailSvg` derive 100% of their visual output from `MindMapSkeletonPreset` and `resolveEffectiveThemeProfile(...)`; swapping in an arbitrary synthetic L1 theme or user custom theme renders faithfully with zero code edits.
   - **Hollow vs Solid Marker Consistency**: Both Canvas `renderSvgArrowMarker` and SVG Export `appendSvgMarker` consume the single `resolveArrowMarkerGeometry` descriptor (`hollow?: boolean`).
   - **SSOT Stroke Width Ceiling**: `MAX_STROKE_WIDTH = 8` in `themeCatalog.ts` is the single source of truth shared by `styleEngine.ts`, `multiSelectEngine.ts`, `MindMapStylePanel.tsx`, and `MindMapInspectorSections.tsx`.
4. **$\ge 2$ Orthogonal Verification Scenarios**:
   - **Scenario A (Dark & Light Orthogonal Composition)**: Pairing newly added `circuit-tech` / `borderless-clean` skeletons with newly added dark (`deep-ocean`, `crimson-lava`) and light (`morandi-sand`, `sakura-journal`) themes verifies orthogonal polarity × skeleton × palette resolution.
   - **Scenario B (Expanded Geometry & Export Round-Trip)**: Rendering and `.xmind` + SVG exporting a sheet using `step-chamfer`/`organic-wave`/`arc` branches, `octagon`/`speech`/`folded-note` node shapes, `dots`/`gradient` fill patterns, `double` 8px borders, `open-diamond`/`bar` arrows, and `chamfer`/`wave` boundaries.
   - **Scenario C (Negative / Boundary & Schema-Swap Probes)**: Zero/degenerate coordinates in `buildBranchPath` and `buildBoundaryOutlinePath`, out-of-range widths (`-5`, `99`, `NaN`), unknown font/arrow/pattern IDs, and custom synthetic themes with empty `roleOverrides`.

---

## 3. UI Craft & Radical Text Economy Compliance (`ui-ux-design-engineering`)
- **Zero Prose Cleanup**:
  - Remove `正交骨架风格（与颜色主题自由组合）`, all per-skeleton description lines, `中心分布模式控制整图骨架走向`, and `选择彩虹色环`.
- **Visual Affordance First**:
  - Canvas panel 「骨架与主题」 shows two clean visual preview buttons (live `SkeletonThumbnailSvg` + name; live `ThemeThumbnailSvg` + name) opening 2-column gallery popovers (`maxHeight` clamped cleanly to viewport by `StylePopoverPortal`).
  - All 15 structures, 7 branch styles, 24 topic shapes, 8 boundary shapes, 6 callout shapes, 3 summary brackets, 3 relationship paths, 7 fill patterns, 6 line patterns, 10 arrows, 12 quick styles, 9 WYSIWYG fonts, 18 font sizes, and 63 swatches are self-explanatory via crisp miniature graphics.
  - All Tailwind opacity classes strictly adhere to Tailwind v3 scale (`5`-multiples or `/[0.xx]`) and pass `check-tailwind-opacity.mjs` & `check-ui-slop.mjs`.

---

## 4. Concrete Input -> Decision -> Output Examples (Axiom 92)

1. **Positive Example (Visual Gallery Theme & Skeleton Styling)**:
   - **Input**: User opens 「画布 → 骨架与主题」, clicks the Theme visual card, picks 「莫兰迪暖砂」 from the 2-column 20-theme miniature-map gallery, then clicks the Skeleton visual card and picks 「科技电路」 from the 10-skeleton gallery.
   - **Decision**: `resolveEffectiveThemeProfile` composes `surfaceMode: 'light'` + `circuit-tech` shapes/chamfered lines + `morandi-sand` warm paper palette; trigger cards update live with miniature previews.
   - **Output**: Canvas immediately transforms into a warm paper circuit-style mindmap; zero text explanations cluttering either popover.
2. **Cross-Scenario Heterogeneous Example (Rich Node Styling + Multi-Select)**:
   - **Input**: User selects 3 branches, picks Quick Style 「风险警告」 from the 2-column 12-preset grid, sets 「造型」 to 「折角便签」, 「填充纹理」 to 「细腻波点」, 「边框」 to `double` + `4px`, 「字号」 to `20`, 「字体」 to 「文艺楷体」, and 「分支末端箭头」 to 「空心菱形」.
   - **Decision**: Multi-select L2 batch mutator applies all patches atomically; `NodeShapeSvg` renders the folded-note silhouette with dot pattern and double stroke; Canvas & SVG export render hollow diamond markers.
   - **Output**: All 3 branches update live with crisp typography, texture, shape, and hollow arrow markers, and export losslessly to SVG/`.xmind`.
3. **Boundary / Counter-Example (Legacy Doc & Narrow 960px Viewport)**:
   - **Input**: User opens an older saved mindmap using legacy `midnight` + `classic` + `rounded` in a `960×680` window and clicks the 20-theme gallery or 63-color wall.
   - **Decision**: Legacy IDs resolve identically with zero visual regression; `StylePopoverPortal` automatically clamps `left`, `top`, and `maxHeight` within viewport bounds with smooth internal scroll.
   - **Output**: Zero clipping, zero horizontal overflow, 100% legacy fidelity.

---

## 5. Planned Changes vs Unchanged Guarantees (Gate 2 Dual Lists)

### Planned Mutation Scope (with Causal Roles)
1. **L1 Types & 20 Themes**: `src/types/mindmap.ts` — `[L1 Schema]` Expand union types (`BranchStyle` 7, `NodeShape` 24, `BoundaryShape` 8, `CalloutShape` 6, `FillPattern` 7, `LineStyle` 6, `ArrowShape` 10, `FontFamily` 9, `QuickStyleId` 12) + expand `MINDMAP_COLOR_THEMES` to 20 themes (10 dark + 10 light).
2. **L1 Shape & Style Catalogs**: `src/components/mindmap/catalogs.ts`, `src/components/mindmap/themeCatalog.ts` — `[L1 Schema]` Expand to 24 shapes, 10 skeletons, 12 rainbow palettes, `MAX_STROKE_WIDTH = 8`, 6 line patterns, 10 arrows, 7 branch styles, 7 fill patterns, 63-color wall matrix, 18 font sizes.
3. **L2 Pure Geometry, Style & Codec Engines**: `src/components/mindmap/layout.ts`, `src/components/mindmap/styleEngine.ts`, `src/components/mindmap/multiSelectEngine.ts`, `src/components/mindmap/xmindCodec.ts` — `[L2 Root Source]` Parametric 7 branch paths, 8 boundary paths, 10 hollow/solid arrow markers, 9 font stacks, 12 quick styles, 0–8px stroke SSOT, and `.xmind`/SVG fidelity.
4. **New L4 Data-Driven Visual Gallery Library**: `src/components/mindmap/MindMapVisualGalleries.tsx` *(new)* — `[L4 Visual Producer]` `SkeletonThumbnailSvg`, `ThemeThumbnailSvg`, `StructureThumbGlyph` (15), `BranchStyleGlyph` (7), `FillPatternGlyph` (7), `OverlayShapeGlyph` (boundary/callout/summary/rel).
5. **L4 SVG Node Shell & Primitives**: `src/components/mindmap/nodeShapeSvg.tsx`, `src/components/mindmap/MindMapStylePrimitives.tsx` — `[L4 Primitive]` 24 node shapes + 7 fill patterns + `double` border rendering + 24 `TopicShapeGlyph`; 2-col `SelectDropdown` with `optionStyle`, 3-col 18-step `FontSizeCombo`, 63-swatch + theme-strip `ColorWell`, 2-col 12-card `QuickStylePopover`.
6. **L4 Inspector, Canvas & Theme Editor Integration**: `src/components/mindmap/MindMapStylePanel.tsx`, `src/components/mindmap/MindMapInspectorSections.tsx`, `src/components/mindmap/MindMapCanvas.tsx`, `src/components/mindmap/MindMapThemeEditorModal.tsx` — `[L4 Assembler]` Wire twin visual skeleton/theme cards & galleries, remove verbose prose, wire 2-col visual structure & expanded branch/shape/pattern/arrow/border/font/color selectors, render expanded shapes/patterns/hollow arrows on canvas & Theme Editor.
7. **Verification Suites**: `scripts/test-mindmap-engines.mjs`, `scripts/verify-mindmap.mjs` — `[L2/CDP Gate]` Positive + $\ge 30\%$ negative L2 tests + Probe 19 visual galleries & expanded options real-browser CDP probe.

### Unchanged Commitment List (保持现状承诺清单)
- Canvas drag physics, GPU rigid pan, snap guides, Hold-Space hand pan, outline `Ctrl/Shift` multi-selection, and tri-state batch marker/label/todo/collapse engine (`canvasTools.ts`, `outlinerOps.ts`, `focusAndFilter.ts`, `ganttEngine.ts`, `pitchEngine.ts`, `MindMapFloatingToolbar.tsx`, `MindMapContextMenu.tsx`, `MindMapPopovers.tsx`) **remain untouched**.
- Top titlebar layout contract, Memo editor, Tasks, Launcher, and SQLite persistence services **remain untouched**.
- Every existing built-in theme ID (`midnight`, `vivid`, `cyber`, `emerald`, `amber`, `obsidian-gold`, `paper-ivory`, `snow-minimal`, `sage-paper`), skeleton ID (`classic`, `logic-underline`, `hand-drawn`, `bold-outline`, `editorial-pill`), and existing CDP `data-testid` / `data-control-id` / `data-apply-theme` / `data-skeleton-option` anchors **remain 100% backward-compatible**.
