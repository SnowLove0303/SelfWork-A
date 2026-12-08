# Design: Xmind-Grade MindMap Style, Canvas & Theme Suite

## 1. Tri-Partition Architecture (L0–L4 & Mechanism-vs-Policy Orthogonality)
- **L0 (Protocol/Math Invariants)**: SVG stroke-dasharray math, finite numeric clamps (`borderWidth ∈ [0, 6]`, `lineWidth ∈ [1, 6]`, `fixedWidth ∈ [80, 600]`, `opacity ∈ [0.1, 1.0]`), standard CSS font fallback & text-transform tokens.
- **L1 (Pluggable Schema & Catalog Data — zero logic)**:
  - `src/types/mindmap.ts`: Optional, backward-compatible type extensions (`MindMapNodeLineStyle`, `MindMapBranchStyle`, `MindMapArrowShape`, `MindMapTextTransform`, `MindMapRoleStyleOverride`, `MindMapSkeletonPreset`, `MindMapColorThemePreset` with `surfaceMode` & optional `roleOverrides`/`skeletonId`/`rainbowPaletteId`/`globalBranchLineWidth`/`taperedBranch`/`branchStyle`, plus sheet/document fields).
  - `src/components/mindmap/themeCatalog.ts` (**NEW**): Declarative L1 data tables ONLY:
    - `LINE_PATTERN_SPECS` (5 patterns: `solid`, `dashed`, `dotted`, `dash-dot`, `dash-dot-dot`)
    - `ARROW_SHAPE_SPECS` (6 shapes: `none`, `arrow`, `dot`, `diamond`, `square`, `spearhead`)
    - `RAINBOW_PALETTE_PRESETS` (6 multi-color branch palettes)
    - `MINDMAP_SKELETON_PRESETS` (5 orthogonal structural/style skeletons)
    - `MINDMAP_ENHANCED_COLOR_THEMES` (6 dark themes including all 5 legacy IDs + 3 eye-friendly light/paper themes: `paper-ivory`, `snow-minimal`, `sage-paper`)
  - `src/components/mindmap/catalogs.ts`: Extend `buildSheetFromDocumentFields` & `syncActiveSheetToDocFields` to preserve all new optional sheet/document properties losslessly.
- **L2 (Generic Pure Engines — Class D Primitives only, zero hardcoded theme names or UI literals)**:
  - `src/components/mindmap/styleEngine.ts`:
    - `resolveStrokeDashArray(pattern, strokeWidth)`: Pure SSOT mapping 5 line patterns + stroke width to SVG `strokeDasharray` strings.
    - `resolveArrowMarkerGeometry(shape)`: Pure SSOT descriptor returning SVG marker geometry (`path` / `circle` / `polygon` + `refX`/`refY`/`viewBox`) for any arrow shape.
    - `composeFontStack(globalFontFamily, cjkFontFamily)`: Pure CSS font stack composer layering Latin/global + CJK font stacks.
    - `resolveEffectiveThemeProfile(opts)`: Pure orthogonal composer merging `Skeleton × ColorTheme × CustomRoleOverrides` into a unified `EffectiveThemeProfile` (role defaults for `central`, `main`, `sub`, `floating`, `summary`, `boundary`, `relationship`, `callout`, plus `surfaceMode: 'dark' | 'light'`).
    - Upgrade `resolveEffectiveNodeStyle`, `pickVisualStyle`, `resolveMultiSelectionStyleSummary` to resolve the full 5-tier cascade: `System/Surface Baseline -> Skeleton -> Color Theme / Custom Theme Role Override -> Quick Style -> Local Node Style`.
    - `applyNumberingToSiblings(snapshot, nodeId)`: Pure immutable tree transform copying a node's `numbering` config to all sibling nodes under the same parent.
  - `src/components/mindmap/layout.ts` & `src/components/mindmap/structureLayout.ts`:
    - `buildBranchPath`: Support `'rounded-elbow'` (generous smooth corner `r <= 14`) alongside crisp `'elbow'` (sharp 90° orthogonal polyline), `'curve'`, and `'straight'`.
    - `getNodeDimensions`: Honor `node.style?.fixedWidth` (clamped `[80, 600]`) by wrapping inner text width to `fixedWidth - chrome` and computing exact wrapped vertical line height.
    - `applyJustifyLevelAlignment(layouts, connections, structure)`: Pure L2 layout pass unifying same-depth horizontal column widths per side (`left`/`right`) when `justifyAlignment` is enabled, then re-materializing affected horizontal edge endpoints cleanly.
    - Cascade `globalBranchLineWidth`, `branchLinePattern`, `branchArrowEnd`, and localized `multiBranchColors` (sub-branch rainbow on any main topic) through `placeSubtreeRelative` and `structureLayout`.
  - `src/components/mindmap/xmindCodec.ts`: Map `rounded-elbow`, `dash-dot`, `dash-dot-dot`, arrow shapes, and new sheet metadata cleanly in `.xmind` round-trip and high-fidelity SVG export (using SSOT `resolveStrokeDashArray` and light/dark canvas background fidelity).
- **L4 (Presentation / Interactive UI)**:
  - `src/components/mindmap/nodeShapeSvg.tsx`: Honor `strokeWidth === 0` (`stroke="none"`) across all 16 SVG shapes and consume SSOT dash strings.
  - `src/components/mindmap/MindMapCanvas.tsx`:
    - Consume `EffectiveThemeProfile` so light/paper themes render dark crisp grid/dot texture, high-contrast ink text, and theme-consistent default borders/fills for nodes, boundaries, summaries, callouts, and relationships.
    - Render `borderWidth: 0` cleanly (zero border artifact), `textTransform`, `fixedWidth` wrapping, and dual `globalFontFamily + cjkFontFamily`.
    - Render node image with optional `borderStyle`/`borderWidth`/`borderColor`/`shadow`/`opacity`.
    - Render branch connections with global/local width, 5 dash patterns, and dynamic endpoint `<marker>` arrows; render relationships with independent start/end 6-shape arrows, `'angled'` orthogonal elbow path, and optional `autoColorRelationships`.
    - Render boundaries, summaries, callouts, and zones with full `0/1–6px` widths and 5 dash patterns.
  - `src/components/mindmap/MindMapThemeEditorModal.tsx` (**NEW**, decoupled from `MindMapStylePanel.tsx` to avoid monolith bloat):
    - Portal modal with live mini MindMap SVG/DOM preview + role tabs (`画布 / 中心主题 / 主分支 / 子主题 / 自由主题 / 外框 / 联系线 / 概要`), editing shape, fill, border pattern, border width (`0–6px`), border color, branch style/width, text size/bold/color, surface mode, rainbow palette, and saving/updating/duplicating custom themes.
  - `src/components/mindmap/MindMapStylePanel.tsx`:
    - Upgrade Object inspector controls (Topic width, Text transform, `0–6px` borders, 5 line patterns, Branch `rounded-elbow`/pattern/arrow/local-rainbow, Image border/shadow/opacity, Numbering apply-to-siblings, Relationship dual arrows + angled path, Boundary/Summary/Callout/Zone full line controls).
    - Upgrade Canvas & Theme tab (Skeleton selector popover, Color Theme popover with dark + light paper + custom theme rename/duplicate/edit/delete + "主题编辑器" trigger, Global Branch Line Width + Tapered fusion dropdown, Rainbow Palette ring picker, Global + CJK font selectors, Justify Alignment & Auto-Color toggles).
  - `src/components/MindMapView.tsx`:
    - Wire new sheet config fields (`skeletonId`, `globalBranchLineWidth`, `rainbowPaletteId`, `cjkFontFamily`, `justifyAlignment`, `autoColorFloating`, `autoColorRelationships`) and custom theme CRUD handlers (`handleSaveCustomTheme`, `handleUpdateCustomTheme`, `handleRenameCustomTheme`, `handleDuplicateCustomTheme`, `handleDeleteCustomTheme`) + `MindMapThemeEditorModal` state.

## 2. Class A–D Classification & Axiom 85 4-Part Universality Proof (for L2 Additions)
All L2 additions (`resolveStrokeDashArray`, `resolveArrowMarkerGeometry`, `composeFontStack`, `resolveEffectiveThemeProfile`, `applyJustifyLevelAlignment`, `applyNumberingToSiblings`) are **Class D (Missing Universal Style/Layout Primitives)**:
1. **Context Stripping**: Every function operates purely on abstract structural/style inputs (pattern enum, width number, shape enum, role maps, layout rects, tree nodes). Deleting all built-in Xmind/SelfWork theme presets does not break or alter any L2 function; custom user schemas work identically.
2. **Irreducibility to L1 Config**: Stroke dash scaling proportional to `strokeWidth`, SVG marker anchor math, 5-layer cascade merging, multi-line fixed-width box reflow, and column-level geometric justification are algorithmic transformations that cannot be expressed as flat key-value lookups.
3. **Universal Invariants**:
   - `borderWidth === 0` always suppresses stroke (`none` / `0px`) while preserving fill and layout stability.
   - Higher-priority cascade layers (local override > quick style > theme role > skeleton > surface baseline) strictly override lower layers without mutating input objects.
   - `fixedWidth` strictly clamps to `[80, 600]` and increases height monotonically as line wraps increase.
   - `applyJustifyLevelAlignment` preserves non-overlapping layout bounds and monotonic left/right depth ordering.
4. **>= 2 Orthogonal Use Scenarios**:
   - `resolveStrokeDashArray`: reused across Topic SVG shapes, Topic CSS/SVG overlays, Branch edges, Boundaries, Relationships, Callouts, Zones, and `.xmind`/SVG export (`xmindCodec`).
   - `resolveArrowMarkerGeometry`: reused across Branch connection endpoints AND Relationship start/end markers in both live canvas and SVG export.
   - `resolveEffectiveThemeProfile`: drives live canvas rendering, right inspector resolved previews, Theme Editor live preview, and high-fidelity SVG export across both dark and light/paper themes.

## 3. Examples (Input -> Decision -> Output)
1. **Positive (Global + Local Stroke Cascade)**: User sets Canvas Global Branch Line Width = `4px (渐细)`, selects subtopic `N2` and sets `borderWidth = 0`, `branchLinePattern = 'dash-dot'`, `branchLineWidth = 2`, `branchArrowEnd = 'diamond'`. Canvas renders 4px tapered main trunks, borderless `N2`, and `2px` dash-dot child edge ending in a diamond marker.
2. **Orthogonal (Skeleton × Light Paper Theme + Theme Editor)**: User selects Skeleton `极简下划线` + Color Theme `象牙纸感` (light surface) -> canvas flips to warm paper `#F8F5EE` with dark ink text `#1E293B`, dark subtle dot matrix, and underline subtopics; user opens Theme Editor, customizes Boundary default to `3px dash-dot` crimson, saves as `评审标准`, and re-applies to another map with 1 click.
3. **Boundary / Negative (Legacy Map & Mixed Multi-Select & Clamped Width)**: Legacy doc without new fields resolves identically to dark midnight baseline; multi-selecting a `0px solid` topic and a `5px dash-dot` topic marks `borderWidth` and `lineStyle` as `mixed` (`多值`); entering `fixedWidth = 10` clamps to `80` (and `9999` clamps to `600`).
