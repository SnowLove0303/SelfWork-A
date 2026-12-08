# Spec Delta: Xmind-Grade MindMap Style, Canvas & Theme Suite

## ADDED Requirements

### Requirement: Full-Range Stroke Widths and Five Line Patterns Across All Canvas Objects
The MindMap style system SHALL support `0px` (borderless) through `6px` border widths on topics and images, `1px` through `6px` line widths on canvas global branches, per-node branches, relationships, boundaries, summaries, callouts, and zones, and all five dash patterns (`solid`, `dashed`, `dotted`, `dash-dot`, `dash-dot-dot`) rendered consistently via a shared SSOT dash-array resolver.

#### Scenario: Setting topic border width to 0px hides the border while preserving fill and text
- **WHEN** a user selects a topic and sets its border width to `0px (无边框)`
- **THEN** both CSS-rendered and SVG-rendered topic shells render zero border stroke while keeping background fill and typography intact

#### Scenario: Setting canvas global branch line width and tapered mode updates unoverridden branches
- **WHEN** a user sets Canvas Global Branch Line Width to `4px (渐细)`
- **THEN** all branches without a local `branchLineWidth` override render at `4px` base thickness with tapered depth-1 ribbons, while a branch with local `branchLineWidth = 2` retains `2px`

#### Scenario: Applying dash-dot and dash-dot-dot patterns renders distinct SVG dash arrays
- **WHEN** a user selects `dash-dot` or `dash-dot-dot` on a branch, boundary, relationship, or topic border
- **THEN** the rendered SVG `stroke-dasharray` reflects the distinct alternating dash-dot rhythm rather than collapsing to generic dashed

### Requirement: Enhanced Branch Connections and Independent Relationship Arrows
The MindMap layout and canvas SHALL support a `rounded-elbow` branch path alongside `curve`, `elbow`, and `straight`, per-branch dash patterns and 6 endpoint arrow shapes (`none`, `arrow`, `dot`, `diamond`, `square`, `spearhead`), and relationship lines with independent start/end 6-shape arrows plus an orthogonal `angled` path style.

#### Scenario: Branch line with rounded-elbow, dash-dot, and diamond arrow renders accurately
- **WHEN** a user configures a main branch with `branchLineStyle = 'rounded-elbow'`, `branchLinePattern = 'dash-dot'`, and `branchArrowEnd = 'diamond'`
- **THEN** the branch SVG path uses rounded orthogonal corners, dash-dot stroke array, and a diamond end marker

#### Scenario: Relationship line renders independent start and end arrow markers and angled path
- **WHEN** a user sets a relationship to `style = 'angled'`, `arrowStart = 'dot'`, and `arrowEnd = 'spearhead'`
- **THEN** the relationship renders an orthogonal angled path with a circular dot marker at its source and a spearhead marker at its target

### Requirement: Topic Fixed Width, Text Transform, Image Styling, and Sibling Numbering Sync
The MindMap inspector and renderer SHALL support clamping and applying explicit topic fixed widths (`80px–600px`) with automatic text wrapping and one-click auto-width reset, text case transformations (`none`, `uppercase`, `lowercase`, `capitalize`), node image border/shadow/opacity styling, and one-click propagation of subtopic numbering to all sibling nodes.

#### Scenario: Locking topic fixed width wraps text and increases card height
- **WHEN** a user sets `fixedWidth = 140` on a topic with a long single-line title
- **THEN** the rendered node card width locks to `140px` and wraps the title cleanly across multiple lines, and clicking reset clears `fixedWidth` back to auto-fit

#### Scenario: Styling a node image applies border, shadow, and opacity immediately
- **WHEN** a user sets `borderWidth = 3`, `borderStyle = 'dashed'`, `borderColor = '#38BDF8'`, `shadow = true`, and `opacity = 0.6` on a node image
- **THEN** the rendered `<img>` element reflects the border, drop-shadow, and `0.6` opacity live on the canvas

#### Scenario: Applying numbering to siblings copies numbering configuration to peer branches
- **WHEN** a user configures arabic tiered numbering on one main branch and clicks "应用到同级"
- **THEN** all sibling branches under the same parent receive the same numbering configuration in a single undoable step

### Requirement: Multi-Palette Rainbow Branches, Dual Global/CJK Fonts, Justify Alignment, and Auto-Coloring
The MindMap canvas panel SHALL provide selectable multi-color rainbow palettes (at least 6 curated palettes) usable globally and per main branch, independent Global + CJK font family selection, Level-Justified Alignment (`justifyAlignment`) aligning same-depth node widths per side, and auto-color toggles for floating topics and relationships.

#### Scenario: Switching rainbow palette updates depth-1 branch colors deterministically
- **WHEN** rainbow branches are enabled and the user switches from `活力彩` to `莫兰迪`
- **THEN** depth-1 branch connections update to colors drawn from the `莫兰迪` palette without mutating individual node styles

#### Scenario: Enabling Level-Justified Alignment unifies sibling column widths per depth
- **WHEN** a user enables `按层级齐行` on a horizontal mindmap containing siblings of varying title lengths
- **THEN** nodes at the same depth and side align to a uniform column width with connected edges re-anchored cleanly

### Requirement: Orthogonal Skeleton × Color Theme Architecture (Dark + Light Paper) and Theme Editor
The MindMap workbench SHALL decouple Skeleton presets (controlling default role shapes, line classes, border widths, and font weights) from Color Theme presets (including dark themes and at least 3 eye-friendly light/paper themes with dark ink contrast and theme-appropriate canvas grid/dot polarity), and SHALL provide full custom theme lifecycle management (create, apply, rename, duplicate, edit, delete) via a live-preview role-based Theme Editor modal.

#### Scenario: Combining a Skeleton with a Light Paper Color Theme updates full visual polarity legibly
- **WHEN** a user applies Skeleton `极简下划线` and Color Theme `象牙纸感` (light surface)
- **THEN** the canvas background updates to warm paper `#F8F5EE`, default topic typography switches to high-contrast dark ink, and subtopics render with underline shape without requiring manual per-node edits

#### Scenario: Theme Editor creates, edits, renames, duplicates, and applies custom role-based themes
- **WHEN** a user opens the Theme Editor, customizes `centralTopic` and `boundary` defaults, saves the theme as `自定义方案`, renames it, duplicates it, and applies it to the active sheet
- **THEN** the custom theme persists in MindMap storage, previews live inside the editor, and updates active canvas roles immediately upon application
