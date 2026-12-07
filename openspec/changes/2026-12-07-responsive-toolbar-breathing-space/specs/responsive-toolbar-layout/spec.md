## ADDED Requirements

### Requirement: Container-Aware Progressive Toolbar Density Resolution
The workbench SHALL resolve toolbar density modes and elastic input slot widths strictly from the host stage container's measured width using a pure, content-agnostic L2 solver parameterized by declarative L1 tier policies, rather than viewport media queries or inline hardcoded magic numbers.

#### Scenario: Wide stage preserves comfortable full-text layout
- **WHEN** the Quick Launcher center stage container width is `>= 900px` and the telemetry drawer is closed
- **THEN** the toolbar renders in `comfortable` density with full button labels, readable left heading with item count, and elastic search width within `[136px, 176px]`
- **AND** the rightmost primary CTA preserves the full right stage breathing gutter (`>= 24px` from stage right edge).

#### Scenario: Medium-narrow window or widened sidebar triggers compact tier without right-edge invasion
- **WHEN** the window shrinks (e.g., `1100px–1280px`) or sidebars are dragged wider so the Quick Launcher center stage width falls in `[640px, 900px)`
- **THEN** the toolbar transitions cleanly to `compact` density (icon-only secondary tools with tooltips, compact status badges, elastic search slot, full-label primary CTA)
- **AND** the left category title remains readable (not crushed to a single character)
- **AND** the rightmost primary CTA preserves the full `>= 24px` right breathing space aligned with the canvas below with zero horizontal overflow (`scrollWidth <= clientWidth`).

#### Scenario: Extreme narrow stage collapses secondary actions into an overflow menu
- **WHEN** the Quick Launcher center stage width drops below `640px` (down to its minimum `460px`, such as a `960px` window with telemetry panel open)
- **THEN** the toolbar transitions to `tight` density, grouping secondary tool actions into an accessible overflow popover button (`更多工具`)
- **AND** all tools remain clickable while the primary CTA stays unclipped and preserves the full `>= 24px` right breathing gutter.

### Requirement: Multi-Select Toolbar Overflow Protection
When batch multi-select mode is active in the Quick Launcher, the top toolbar SHALL compact labels and allow elastic spacing under narrow stage widths so batch controls (`归组`, `保存为组合`, split-launch, `启动`, `退出`) never overflow into the right breathing gutter or clip dropdown menus.

#### Scenario: Narrow stage multi-select mode preserves right gutter and popover visibility
- **WHEN** a user enters multi-select mode and selects 2–4 items at a narrow stage width (`< 820px`)
- **THEN** the batch toolbar fits within the container's inner width (`scrollWidth <= clientWidth`), preserves `>= 24px` right breathing space, and renders the group-assignment popover without clipping.

### Requirement: Cross-Module Right Breathing Space Parity
All four workbench modules (`Launcher`, `Tasks & Memos`, `MindMap`, `Docs & Table`) SHALL maintain non-invaded right breathing gutters and flex-safe headers (`min-w-0`, elastic/truncating left titles, non-overflowing right action groups) at all supported window sizes (`>= 960px`) and split-panel configurations.

#### Scenario: Tasks split panels stay within bounds at minimum widths
- **WHEN** `TasksPanel` narrows to `340px–459px` or `MemoBoard` narrows to `260px`
- **THEN** `TasksPanel` enters compact header density (hiding redundant summary counter and tightening tab padding) with zero horizontal overflow into its right gutter
- **AND** `MemoBoard` maintains `>= 20px` right breathing space aligned between header and card stream.

#### Scenario: MindMap partition header and Docs/Table headers preserve right breathing space
- **WHEN** `MindMapPartitionView` narrows to `460px` or `DocsView` / `TableDatabaseView` displays long breadcrumbs or multiple tabs in a narrow window
- **THEN** titles and breadcrumbs truncate gracefully (`min-w-0`), search inputs size elastically from container width, and rightmost buttons preserve `>= 24px` right breathing space without wrapping or clipping.
