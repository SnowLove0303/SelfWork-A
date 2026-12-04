## ADDED Requirements

### Requirement: Content-Agnostic Category Sub-Groups
The Quick Launcher SHALL allow users to optionally create, rename, and safely delete second-level sub-groups inside any category, and assign or batch-move non-bundle launcher items between sub-groups and the ungrouped area without hardcoding any category name or item content.

#### Scenario: Creating and populating sub-groups in any category
- **WHEN** a user creates one or more sub-groups in any category and assigns items via the item modal, item menu, or multi-select batch-assign action
- **THEN** assigned items render under their corresponding sub-group sections, unassigned items remain in the ungrouped section, sub-group metadata persists in `LauncherStorageData`, and categories without custom sub-groups preserve their existing single-tier layout with zero extra chrome.

#### Scenario: Safe deletion of a sub-group preserves all items
- **WHEN** a user deletes an existing custom sub-group
- **THEN** only the sub-group metadata is removed, every item previously referencing that sub-group clears its `groupId` and returns cleanly to the ungrouped section, and no launcher item is deleted.

#### Scenario: Deleting a category cleans dangling sub-groups and assignments
- **WHEN** a user deletes a non-default category that contains custom sub-groups
- **THEN** sub-groups owned by that deleted category are removed and reassigned items have their `groupId` cleared so no dangling cross-category references persist.

### Requirement: Universal Collapsible Launcher Canvas Sections
Every section header on the Quick Launcher canvas—including built-in workflow bundle sections, standard/ungrouped sections, and user-created sub-groups—SHALL support click and keyboard toggling between expanded and collapsed states with local persistence, collapsed running-status awareness, and non-destructive search override.

#### Scenario: Collapsing a canvas section persists state and surfaces running count
- **WHEN** a user clicks any section header to collapse it
- **THEN** its item grid hides cleanly, the collapsed state persists across reloads keyed by category and section ID, and if any item inside the collapsed section is currently running, a compact running indicator with count displays beside the section title.

#### Scenario: Search temporarily reveals matching items inside collapsed sections
- **WHEN** a user enters a search query that matches items inside one or more collapsed sections
- **THEN** matching sections temporarily render expanded so search hits are never hidden, empty non-matching sub-groups are omitted during search, and clearing the search query restores the user's saved collapsed states.

#### Scenario: Creating or moving an item into a collapsed section auto-expands it
- **WHEN** a user creates a new item or moves items into a section that is currently collapsed
- **THEN** that target section automatically expands so the user immediately sees the resulting items.

### Requirement: Collapsible Workflow Combo Cards with Right-Aligned Icon-Only Launch Control
Every workflow combo card (`type === 'bundle'`) SHALL support independent expand/collapse toggling with local persistence and top-aligned grid placement; when collapsed, the card SHALL hide its sub-item matrix and bottom full-width action bar and present a compact single-row header with an icon-only launch/realign button control (no text label) positioned on the right side of the card.

#### Scenario: Collapsing a workflow combo card switches to compact header with right-aligned icon-only launch button
- **WHEN** a user toggles a workflow combo card into its collapsed state
- **THEN** the sub-item grid and bottom full-width launch button bar hide, the card compacts to a single-row header aligned at the top of its grid track (`items-start`) without stretching to match taller expanded siblings, and an icon-only launch/realign button control with zero text label renders at the right end of the card header with an accessible tooltip and triggers normal combo launch on click without toggling expansion.

#### Scenario: Expanding a collapsed workflow combo card restores full detail view
- **WHEN** a user clicks the expand toggle or header area of a collapsed workflow combo card
- **THEN** the card restores its 2×2 sub-item matrix and bottom full-width launch/realign bar, and persists the expanded state locally.

#### Scenario: Left-anchored toggle maintains zero coordinate drift and isolates destructive stop control
- **WHEN** a user repeatedly clicks the collapse/expand chevron on any workflow combo card (including a running combo) without moving the pointer
- **THEN** the collapse/expand chevron remains anchored at the left side of the card header with `0px` horizontal and `0px` vertical coordinate shift across collapsed and expanded states, the collapsed-state running dot renders as a non-destructive read-only status indicator, and stop/close actions stay safely isolated on the expanded-state status pill and the overflow menu.
