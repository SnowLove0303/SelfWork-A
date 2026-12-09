# Change: MindMap Visual Gallery Selectors & Comprehensive Style/Theme Catalog Expansion

## Why
The current MindMap inspector dropdowns and preset catalogs are visually plain, text-heavy, and too sparse for expressive diagramming:
1. **`[ISSUE-01]` Plain, prose-heavy skeleton dropdown & tiny catalog**: Only 5 skeletons exist, rendered as verbose two-line text descriptions (`正交骨架风格（与颜色主题自由组合）` + long subtitle per row) with zero visual preview.
2. **`[ISSUE-02]` Sparse color themes & plain swatch cards**: Only 9 built-in themes (6 dark + 3 light) and 6 rainbow palettes exist; theme cards show only 3–4 tiny color squares instead of miniature mindmap canvas previews.
3. **`[ISSUE-03]` Text-only structure & sparse branch selectors**: All 15 structures render as plain text rows with no topology icons; only 4 branch line styles exist (without path glyphs); the central-node panel still carries filler prose (`中心分布模式控制整图骨架走向`).
4. **`[ISSUE-04]` Limited node & overlay shape catalogs**: 16 node shapes, 4 boundary shapes, and 3 callout shapes; boundary, callout, summary, and relationship selectors still rely on obscure Unicode characters (`⌐`, `□`, `∿`, `╱`, `┐`).
5. **`[ISSUE-05]` Sparse Quick Styles**: Only 5 single-column quick style rows exist.
6. **`[ISSUE-06]` Tiny 27-color swatch wall**: Lacks full luminance/neutral/Morandi/pastel/earth/dark progressions and quick theme-recommended colors.
7. **`[ISSUE-07]` Coarse font sizes & minimal font families**: Only 8 font size presets (`10..32`) and 5 font families rendered without live font preview.
8. **`[ISSUE-08]` Limited borders, arrows & fill patterns**: Widths cap at `6px`, no `double` line pattern, only 6 arrow shapes (missing hollow/bar UML-style markers), and only 3 fill patterns with no visual pattern swatches.

## What Changes
- **L1 Pluggable Catalog Expansion (`src/types/mindmap.ts`, `src/components/mindmap/catalogs.ts`, `src/components/mindmap/themeCatalog.ts`, `src/components/mindmap/styleEngine.ts`)**:
  - Built-in color themes: **9 -> 20** (10 dark + 10 light/paper); rainbow palettes: **6 -> 12**; orthogonal skeletons: **5 -> 10**.
  - Node shapes: **16 -> 24**; boundary shapes: **4 -> 8**; callout shapes: **3 -> 6**; branch styles: **4 -> 7**; line patterns: **5 -> 6** (adding `double`); border/line widths: **0–6px -> 0–8px**; arrow shapes: **6 -> 10** (adding hollow triangle/dot/diamond + bar endcap); fill patterns: **3 -> 7** (`cross-grid`, `dots`, `gradient`, `horizontal`).
  - Quick styles: **5 -> 12**; color wall: **27 -> 63** (7×9 curated matrix + active-theme quick strip); font sizes: **8 -> 18** (`9..56`); font families: **5 -> 9** (WYSIWYG font-rendered options).
- **L2 Pure Engine Primitives (`layout.ts`, `styleEngine.ts`, `multiSelectEngine.ts`, `xmindCodec.ts`)**:
  - Extend `buildBranchPath` (7 branch styles), add SSOT `buildBoundaryOutlinePath` (8 boundary shapes), extend `resolveArrowMarkerGeometry` (`hollow` flag + 10 markers), extend `resolveStrokeDashArray` & `resolveBranchStrokeWidth` (`MAX_STROKE_WIDTH = 8`), extend `composeFontStack` (9 font families), and preserve 100% fidelity in `.xmind` & High-Fidelity SVG codecs.
- **L4 Data-Driven Visual Galleries & Radical Text Economy (`src/components/mindmap/MindMapVisualGalleries.tsx` [new], `nodeShapeSvg.tsx`, `MindMapStylePrimitives.tsx`, `MindMapStylePanel.tsx`, `MindMapCanvas.tsx`, `MindMapThemeEditorModal.tsx`)**:
  - Introduce data-driven `SkeletonThumbnailSvg` and `ThemeThumbnailSvg` (dynamically rendering any L1 or user-custom skeleton/theme into a real miniature mindmap preview card with zero hardcoded theme artwork).
  - Add `StructureThumbGlyph` (15 topologies), `BranchStyleGlyph` (7 SSOT paths), `FillPatternGlyph` (7 swatches), and `OverlayShapeGlyph` (boundary/callout/summary/relationship vector glyphs).
  - Remove all verbose explanation prose from skeleton/rainbow/central selectors; upgrade canvas panel to twin visual preview cards opening 2-column visual galleries; upgrade Quick Styles to a 2-column 12-card grid, Font Size to a 3-column 18-step grid, and Structure dropdown to a 2-column visual icon grid.

## Impact
- **Affected specs**: `mindmap-visual-galleries-and-catalog-expansion` (new capability spec building orthogonally on `mindmap-xmind-style-canvas-theme-suite` and `mindmap-multiselect-inspector-parity`).
- **Backward Compatibility**: All existing document IDs, theme IDs, skeleton IDs, shape IDs, arrow IDs, custom themes, and existing CDP test anchors remain 100% backward-compatible.
