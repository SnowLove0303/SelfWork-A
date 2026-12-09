# Tasks: MindMap Visual Gallery Selectors & Comprehensive Catalog Expansion

> Each `[ISSUE-xx]` maps cleanly to atomic, independently verifiable tasks. Strictly enforce `[-]` single-focus lock during Step 3.

## 1. L1 Schema & Catalog Expansion (`[ISSUE-01..08]` Data Layer)
- [x] 1.1 Expand union types (`BranchStyle` 7, `NodeShape` 24, `BoundaryShape` 8, `CalloutShape` 6, `FillPattern` 7, `LineStyle` 6, `ArrowShape` 10, `FontFamily` 9, `QuickStyleId` 12) and expand `MINDMAP_COLOR_THEMES` from 9 to 20 (10 dark + 10 light/paper) in `src/types/mindmap.ts`.
- [x] 1.2 Expand `EXPANDED_NODE_SHAPES` to 24 in `src/components/mindmap/catalogs.ts`, and expand `src/components/mindmap/themeCatalog.ts` with `MAX_STROKE_WIDTH = 8`, 0–8px width scales, 6 line patterns (`double`), 10 arrow specs, 7 branch style specs, 7 fill pattern specs, 12 rainbow palettes, 10 orthogonal skeletons, 63-swatch color wall matrix, and 18 font size presets.

## 2. L2 Parametric Geometry, Style & Codec Engines (`[ISSUE-03, 04, 05, 07, 08]`)
- [x] 2.1 Extend `buildBranchPath` (7 branch styles) and export SSOT `buildBoundaryOutlinePath` (8 boundary shapes) in `src/components/mindmap/layout.ts`.
- [x] 2.2 Upgrade `src/components/mindmap/styleEngine.ts` (9 font families + table-driven `composeFontStack`, 12 `QUICK_STYLE_PRESETS`, `MAX_STROKE_WIDTH = 8` in `resolveBranchStrokeWidth`, `resolveArrowMarkerGeometry` hollow/bar support for 10 arrows) and align `MAX_STROKE_WIDTH` in `src/components/mindmap/multiSelectEngine.ts`.
- [x] 2.3 Upgrade `src/components/mindmap/xmindCodec.ts` to preserve all 24 node shapes, 7 branch styles, 6 line patterns, 10 hollow/solid arrow markers, and 8 boundary shapes across `.xmind` and High-Fidelity SVG export.

## 3. L4 Data-Driven Visual Galleries & Expanded Vector Primitives (`[ISSUE-01..08]`)
- [x] 3.1 Create `src/components/mindmap/MindMapVisualGalleries.tsx` exporting data-driven `SkeletonThumbnailSvg`, `ThemeThumbnailSvg`, `StructureThumbGlyph` (15), `BranchStyleGlyph` (7), `FillPatternGlyph` (7), and `OverlayShapeGlyph` (boundary/callout/summary/relationship).
- [x] 3.2 Upgrade `src/components/mindmap/nodeShapeSvg.tsx` to render all 24 node shapes, 7 fill patterns (`cross-grid`, `dots`, `gradient`, `horizontal`), `double` border lines, and all 24 SSOT `TopicShapeGlyph` icons.
- [x] 3.3 Upgrade `src/components/mindmap/MindMapStylePrimitives.tsx` with 2-column & `optionStyle` support in `SelectDropdown`, 3-column 18-step `FontSizeCombo`, 63-swatch + theme-recommended `ColorWell`, and 2-column 12-preset `QuickStylePopover`.

## 4. L4 Inspector, Canvas & Theme Editor Integration (`[ISSUE-01..08]`)
- [x] 4.1 Upgrade `src/components/mindmap/MindMapStylePanel.tsx` and `src/components/mindmap/MindMapInspectorSections.tsx`: twin visual skeleton/theme cards + 2-column galleries, zero filler prose, 2-column visual structure dropdown, 7 visual branch paths, 24 shapes, 8 boundary & 6 callout vector pickers, 7 visual fill patterns, 0–8px/`double` borders, 10 arrows, 9 WYSIWYG fonts, and active-theme recommended colors in `ColorWell`.
- [x] 4.2 Upgrade `src/components/mindmap/MindMapCanvas.tsx` (10 hollow/solid arrow markers, 8 boundary shapes via SSOT `buildBoundaryOutlinePath`, 6 callout shapes, `double` borders/overlays, 0–8px strokes) and sync expanded catalogs in `src/components/mindmap/MindMapThemeEditorModal.tsx`.

## 5. Verification, Independent Audits & Commit Gate
- [x] 5.1 Add comprehensive positive & $\ge 30\%$ negative L2 unit tests covering all expanded catalogs, 7 branch paths, 8 boundary paths, 10 hollow/solid arrows, 9 font stacks, 12 quick styles, 20 themes, 10 skeletons, and `.xmind`/SVG round-trip in `scripts/test-mindmap-engines.mjs`.
- [x] 5.2 Add Probe 19 in `scripts/verify-mindmap.mjs` verifying visual skeleton/theme galleries (zero prose + live SVG thumbnails), 20 themes, 10 skeletons, 24 shapes, 12 quick styles, 63-color wall, 18 font sizes, 9 WYSIWYG fonts, 7 fill patterns, 8px double border, and 10 arrows in real Chromium CDP.
- [x] 5.3 Run full verification suite (`pnpm run check`, `pnpm build`, `pnpm run verify:mindmap`, `pnpm run verify:geometry`, `check-anti-hardcoding.mjs`, `check-ui-slop.mjs`, `openspec validate --strict`), visually inspect real Chromium screenshots, and pass independent `/ortho-audit` review.
