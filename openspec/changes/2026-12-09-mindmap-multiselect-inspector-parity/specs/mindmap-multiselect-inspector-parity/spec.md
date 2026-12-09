## ADDED Requirements

### Requirement: Multi-Selection Branch Section Parity (`[ISSUE-01]`)
When two or more nodes are selected and at least one selected node is a branch-eligible node (`main` or `sub`), the Format inspector SHALL display the full 「分支」 section (branch line class, branch line width `1-6px`, branch color, 5 branch line patterns, 6 branch arrow ends, local mixed branch structure, and local multi-branch colors) with accurate mixed-state indicators and atomic batch mutation targeting only the branch-eligible subset.

#### Scenario: Batch-editing 3 sibling main branches
- **GIVEN** three sibling main branches are selected on the canvas
- **WHEN** the user opens the Format inspector and sets branch line class to `rounded-elbow`, width to `3px`, pattern to `dashed`, and end arrow to `diamond`
- **THEN** all three branches update immediately in a single undoable snapshot
- **AND** pressing `Ctrl+Z` restores all three branches simultaneously.

#### Scenario: Mixed selection containing central root and branches
- **GIVEN** the user selects the central root plus two main branches
- **WHEN** the user opens the Format inspector
- **THEN** the 「分支」 section remains visible with a concise eligible-count indicator (e.g. `2 分支`)
- **AND** applying a branch line style or local branch structure updates only the two branch nodes without mutating the central root's structure or branch properties.

### Requirement: Explicit Vector Topic Shape Editor (`[ISSUE-02]`)
Both single-selection and multi-selection 「形状」 sections SHALL render an explicit 「造型」 form row containing a miniature vector SVG glyph of the active shape (reusing SSOT node shape geometry) alongside its Chinese label, opening a 16-shape vector preview grid popover. When selected nodes have differing shapes, the control SHALL render a dedicated mixed-shape vector icon with label 「多种形状」 rather than hiding the entry or showing bare text.

#### Scenario: Cross-depth multi-selection shape unification
- **GIVEN** the user marquee-selects a main branch (`rounded`) and its sub-topics (`underline`)
- **WHEN** the Format inspector displays the 「形状」 section
- **THEN** the explicit 「造型」 row displays the mixed vector glyph and 「多种形状」 label
- **AND** picking 「胶囊」 from the 16-shape vector grid applies `pill` to all selected nodes atomically and updates the row to show the pill vector glyph and 「胶囊」.

### Requirement: Multi-Selection Fixed Width & Texture/Hand-Drawn Mixed-State Parity (`[ISSUE-03]`)
The multi-selection 「形状」 section SHALL expose 「固定宽度」 (with mixed-state placeholder and atomic commit/reset across all selected nodes) and accurately compute and display mixed states for `fillPattern` and `handDrawn`.

#### Scenario: Batch fixed width and hand-drawn toggle on heterogeneous selection
- **GIVEN** two selected branches have different fixed widths (one unset, one `180`) and different `handDrawn` flags (`false` vs `true`)
- **WHEN** the user inspects the 「形状」 section
- **THEN** 「固定宽度」 shows a mixed indicator placeholder and 「手绘」 displays a mixed visual indicator
- **AND** entering `200` sets `fixedWidth: 200` on both nodes, clicking 「自动」 clears `fixedWidth` on both, and clicking 「手绘」 unifies `handDrawn: true` across both nodes.

### Requirement: Multi-Selection Numbering & Image Style Parity (`[ISSUE-04]`)
When two or more nodes are selected, the Format inspector SHALL render 「子主题编号」 (batch format, tiered toggle, starts-here toggle) and, whenever at least one selected node contains an attached image, SHALL render 「图片样式与尺寸」 to batch-update image dimensions, border style/width/color, shadow, opacity, rotation, and removal on all image-bearing selected nodes.

#### Scenario: Batch numbering and batch image border styling
- **GIVEN** two selected branches where both have children and attached images
- **WHEN** the user chooses `arabic` numbering and sets image border width to `2px` with shadow enabled
- **THEN** both branches receive `arabic` numbering and updated image border/shadow styles in atomic undoable steps.

### Requirement: Full-Workbench Multi-Selection Alignment for Markers, Labels, Toolbar & Context Menu (`[ISSUE-05]`)
Multi-selection semantics SHALL apply consistently across the right 「标记」 panel, top floating toolbar, label popover, keyboard shortcuts (`F3`, `Ctrl+T`), and node context menu.

#### Scenario: Tri-state batch marker and label operations
- **GIVEN** two branches are selected where Branch A has marker `p0` and label `紧急` while Branch B has neither
- **WHEN** the user opens the right 「标记」 panel
- **THEN** the header indicates `已选 2 主题`, marker `p0` and label `紧急` display a partial-selection indicator
- **AND** clicking `p0` adds `p0` to Branch B (unifying all selected nodes to `all`), and clicking `p0` a second time removes `p0` from both branches
- **AND** opening the 「标签」 button from the top floating toolbar or `F3` adds or removes labels across all selected branches atomically.

#### Scenario: Multi-selection context menu batch execution
- **GIVEN** two branches with custom styles and child topics are selected
- **WHEN** the user right-clicks one of the selected branches and clicks 「重置样式」, 「待办」, or 「折叠子树」
- **THEN** the action applies to all selected branches in one undoable snapshot rather than only the right-clicked node.

### Requirement: Left Outline Navigation Multi-Selection (`[ISSUE-06]`)
The docked left outline navigation sidebar SHALL support `Ctrl`/`Cmd` click to toggle individual nodes in the active selection and `Shift` click to select a contiguous linear range between the selection anchor and clicked node, synchronized bidirectionally with the canvas and right inspector. Plain click without modifiers SHALL preserve existing single-select + viewport-focus behavior.

#### Scenario: Ctrl-toggle and Shift-range selection from outline sidebar
- **GIVEN** the left outline navigation sidebar is open
- **WHEN** the user clicks Branch 1, then `Ctrl`-clicks Branch 3, then `Shift`-clicks Branch 2
- **THEN** canvas selection and the right inspector immediately reflect the multi-node selection (`已选 N 主题`) without overwriting prior selections on `Ctrl`-click, and plain clicking Branch 1 still focuses Branch 1 as a single selection.
