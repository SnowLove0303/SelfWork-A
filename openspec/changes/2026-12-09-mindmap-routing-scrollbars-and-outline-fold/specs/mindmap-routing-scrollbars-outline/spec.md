# mindmap-routing-scrollbars-outline Specification

## ADDED Requirements

### Requirement: Obstacle-Aware Relationship Routing (`[ISSUE-01]`)
Default Relationship lines (where the user has not manually set custom control offsets) SHALL avoid crossing intermediate node bounding boxes and avoid placing relationship labels over intermediate nodes, identically on the live canvas and in exported SVG snapshots.

#### Scenario: Skip-sibling and cross-central relationships avoid intermediate nodes
- **WHEN** a relationship connects two non-adjacent nodes whose direct line or naive midpoint arc intersects one or more intermediate node rectangles
- **THEN** the router SHALL automatically select an unobstructed outer-bypass Bezier (or orthogonal) path with `collisionCount === 0` and label coordinates clear of intermediate node boxes.

#### Scenario: Manual control points are preserved
- **WHEN** the user manually drags a relationship control handle (`controlOffset` or `control2Offset` is defined)
- **THEN** the router SHALL render the user's exact custom curve without overriding it back to automatic bypass.

### Requirement: Canvas and Outline Horizontal Scrollbars (`[ISSUE-02]`)
Both the MindMap main canvas and the left Outline Navigation sidebar SHALL provide horizontal scrolling (`左右滑动框`) when content exceeds viewport width, without overlapping bottom sheet tabs or bottom-right HUD controls.

#### Scenario: Drag canvas horizontal scrollbar to pan wide mindmap
- **WHEN** a mindmap extends beyond the visible canvas viewport horizontally
- **THEN** a bottom horizontal scrollbar (`data-testid="mindmap-h-scrollbar"`) SHALL appear with thumb size proportional to the visible ratio; dragging the thumb SHALL pan the canvas smoothly in 1:1 sync with viewport bounds.

#### Scenario: Horizontally scroll deeply indented Outline Navigation
- **WHEN** deeply indented node titles exceed the width of the left Outline Navigation sidebar
- **THEN** the sidebar SHALL provide horizontal scrolling without truncating titles irrecoverably.

### Requirement: Full Ancestor-Chain Outline Folding with Sync Toggle (`[ISSUE-03]`)
Every non-leaf node in the left Outline Navigation sidebar (the entire ancestor chain above all leaf nodes) SHALL provide an interactive collapse/expand chevron, accompanied by Expand All / Collapse All controls and a user toggle between Independent Outline Fold mode and Canvas-Synced Fold mode.

#### Scenario: Fold and unfold any ancestor node above leaf level
- **WHEN** a node has one or more children (root, level 1, level 2, ..., depth `maxDepth - 1`)
- **THEN** its row in Outline Navigation SHALL render an interactive fold chevron (`data-outline-fold-toggle`); clicking it SHALL hide all descendants, display a hidden-count indicator, and preserve nested child fold states upon re-expansion, while leaf nodes render no fold chevron.

#### Scenario: Toggle between Independent Fold and Canvas-Synced Fold
- **WHEN** the user switches the Outline Navigation fold mode toggle (`data-testid="outline-fold-sync-toggle"`)
- **THEN** in Independent mode folding in Outline SHALL NOT alter node collapse state on the main canvas; in Synced mode folding in Outline SHALL toggle the corresponding node's collapse state on the main canvas atomically.
