## ADDED Requirements

### Requirement: Data-Driven Visual Skeleton & Theme Galleries with Radical Text Economy (`[ISSUE-01]`, `[ISSUE-02]`)
The Canvas panel 「骨架与主题」 section SHALL provide twin visual preview trigger cards (for Skeleton and Color Theme) that open 2-column visual gallery popovers containing at least 10 built-in skeletons, 20 built-in color themes (10 dark + 10 light/paper), and 12 rainbow palettes. Each skeleton and theme card SHALL render a data-driven miniature SVG mindmap preview (dynamically reflecting canvas background, grid/dots texture, node shapes, branch path geometry, and palette colors) alongside a concise 2–5 character label, with zero explanatory prose paragraphs or per-item description subtitles.

#### Scenario: Switching skeleton and light theme via visual galleries
- **GIVEN** the user opens the Canvas tab in the right inspector
- **WHEN** the user opens the Skeleton gallery popover and selects one of the 10 skeletons (e.g. `circuit-tech` or `borderless-clean`), then opens the Color Theme gallery popover and selects one of the 20 themes (e.g. a new light paper or dark theme)
- **THEN** both popovers display miniature SVG mindmap previews without prose descriptions
- **AND** the live canvas updates its surface polarity, background color, node shapes, and branch geometry immediately
- **AND** user-created custom themes automatically render accurate live miniature previews in the 「我的主题」 section.

### Requirement: Visual Structure & Expanded Branch Style Selectors (`[ISSUE-03]`)
All 15 structure options SHALL render with miniature topology vector icons in a 2-column visual selector (both in Canvas and Branch/Central structure dropdowns), with zero filler prose in the central-node structure section. Branch line styles SHALL expand from 4 to 7 (`curve`, `elbow`, `rounded-elbow`, `straight`, `step-chamfer`, `organic-wave`, `arc`), each rendered with an SSOT path preview glyph and real canvas/SVG geometry.

#### Scenario: Applying expanded branch path geometry and visual structure selector
- **GIVEN** a branch node or the canvas panel is active
- **WHEN** the user opens the Structure dropdown and selects a layout, and sets Branch Style to `step-chamfer`, `organic-wave`, or `arc`
- **THEN** every structure option displays a miniature SVG topology glyph
- **AND** every branch option displays an SVG path glyph and renders its distinct path geometry (`L`/`C`/`Q`) on the canvas and in SVG export.

### Requirement: Expanded 24 Node Shapes & Vector Overlay Shapes (`[ISSUE-04]`)
Node shapes SHALL expand from 16 to 24 full-vector shapes, boundary shapes from 4 to 8, and callout shapes from 3 to 6. All topic, boundary, callout, summary, and relationship shape pickers SHALL display miniature SVG vector glyphs instead of fallback Unicode symbols, and all new shapes SHALL render authentically on the live canvas and in High-Fidelity SVG export.

#### Scenario: Applying newly added node and boundary shapes
- **GIVEN** one or more topics are selected on the canvas
- **WHEN** the user opens the 「造型」 picker and selects any of the 24 shapes (e.g. `octagon`, `speech`, `folded-note`, `accent-left`)
- **THEN** the grid renders 24 miniature SVG glyphs and the live canvas cards and SVG export render the exact chosen vector silhouette.

### Requirement: Expanded 12-Preset 2-Column Quick Styles & 63-Color Palette Wall (`[ISSUE-05]`, `[ISSUE-06]`)
Quick styles SHALL expand from 5 to 12 presets presented in a compact 2-column visual capsule grid with authentic fill, border, dash, bold, and strikethrough previews. Color pickers (`ColorWell`) SHALL present a 63-swatch (7×9) structured luminance/hue matrix plus an optional active-theme recommended color strip.

#### Scenario: Applying expanded quick style and curated color swatch
- **GIVEN** one or more topics are selected
- **WHEN** the user opens 「主题快速样式」 and applies one of the 12 presets (e.g. `focus-core` or `risk-alert`), and picks a swatch from the 63-color wall or theme quick strip
- **THEN** the quick-style popover renders all 12 previews in 2 columns, the color popover renders all 63 swatches plus theme colors, and the selected nodes update immediately.

### Requirement: 18-Step Font Size Scale & 9 WYSIWYG Font Families (`[ISSUE-07]`)
Font size presets SHALL expand from 8 to 18 steps (`9` through `56`) in a compact multi-column popover grid, and font families SHALL expand from 5 to 9 CJK+Latin stacks where each dropdown item previews its own typeface directly.

#### Scenario: Picking expanded font size and WYSIWYG font family
- **GIVEN** a topic or the canvas font control is active
- **WHEN** the user opens the Font Family dropdown and selects one of the 9 families (e.g. `kaiti` or `fangsong`) and chooses one of the 18 font sizes (e.g. `20` or `36`)
- **THEN** each font option displays in its matching CSS font family, and the canvas node computes the exact chosen font stack and pixel size.

### Requirement: Expanded Borders (0–8px + Double), 10 Arrow Shapes & 7 Visual Fill Patterns (`[ISSUE-08]`)
Border and branch widths SHALL expand to `0–8px` (borders) and `1–8px` (branches), line patterns SHALL add `double`, arrow shapes SHALL expand from 6 to 10 (adding `open-arrow`, `open-dot`, `open-diamond`, `bar`), and topic fill patterns SHALL expand from 3 to 7 (`solid`, `diagonal`, `hand-drawn`, `cross-grid`, `dots`, `gradient`, `horizontal`) with miniature visual preview swatches rendered consistently across Canvas, Style Panel, and SVG export.

#### Scenario: Rendering 8px double border, hollow arrow, and gradient/dots fill pattern
- **GIVEN** a branch node is selected
- **WHEN** the user sets border width to `8px`, border pattern to `double`, fill pattern to `dots` or `gradient`, and branch arrow end to `open-diamond` or `bar`
- **THEN** the canvas renders the 8px double stroke, pattern/gradient SVG shell, and hollow/bar arrow marker, and High-Fidelity SVG export reproduces them accurately.
