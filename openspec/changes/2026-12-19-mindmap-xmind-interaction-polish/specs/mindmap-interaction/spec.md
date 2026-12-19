# Specification: MindMap Xmind-Style Interaction & Drag-Merge Preview

## ADDED Requirements

### Requirement: High-Contrast Node Selection & Tactile Click Feedback (`REQ-MM-UX-01`)
MindMap interactive elements SHALL provide immediate, unmistakable visual feedback on hover, pointer press (`active`), and selection (`data-selected` / `aria-pressed`).

#### Scenario: Canvas node selection is visually unmistakable on dark and light surfaces
- **WHEN** a user clicks a MindMap topic node on the canvas
- **THEN** the selected node SHALL display a high-contrast selection outline, outer glow (`box-shadow`), and `data-selected="true"` clearly distinguishable from unselected sibling nodes even when the node's theme border matches the brand hue.

#### Scenario: Style inspector, outline sidebar, and toolbar buttons provide press & active feedback
- **WHEN** a user hovers, presses, or selects controls in the MindMap style inspector, outline sidebar, or floating toolbars
- **THEN** each interactive control SHALL exhibit tactile active press feedback and high-contrast selected/pressed styling without causing layout overflow (`verify:geometry` 26/26 pass, `check:opacity` 0 violations).

### Requirement: Xmind-Style Drag-Merge Branch Preview Curve & Ghost Placeholder (`REQ-MM-UX-02`)
Dragging a MindMap branch over a drop target or blank detach zone SHALL render an Xmind-style live Bezier branch preview curve (拟线), parent anchor indicator, and ghost placeholder preview in the canvas coordinate space.

#### Scenario: Reparenting a branch into a target node (`inside`)
- **WHEN** a user drags a branch onto the `inside` zone of a target node
- **THEN** `computeDragPreviewGeometry` SHALL compute a ghost preview box positioned beside the target node (respecting branch direction) and a smooth cubic Bezier SVG path (`M ... C ...`) from the target node's exit anchor to the ghost box's entry anchor.
- **AND** the canvas SHALL render the dashed/accented Bezier preview curve (`data-testid="mindmap-drag-preview-line"`), target highlight, and ghost preview box (`data-testid="mindmap-drag-ghost"`).

#### Scenario: Reordering a branch before or after a sibling (`before` / `after`)
- **WHEN** a user drags a branch onto the `before` or `after` zone of a sibling node whose parent layout exists
- **THEN** `computeDragPreviewGeometry` SHALL compute the Bezier preview curve from the parent's exit anchor to an insertion slot positioned above (`before`) or below (`after`) the target sibling, plus a sibling insertion slot indicator line.

#### Scenario: Detaching a branch into blank canvas (`detach`)
- **WHEN** a non-root branch is dragged outside the detach margin with no drop target
- **THEN** the canvas SHALL display a floating ghost preview box at the detach coordinates with no parent branch curve.

#### Scenario: Schema-Swap Blind Test
- **WHEN** `computeDragPreviewGeometry` is called with a custom `MindMapDragPreviewPolicy` (different `offsetX`, `slotGapY`, `curveTension`, `ghostMinWidth`)
- **THEN** all returned coordinates, ghost dimensions, and Bezier control points SHALL reflect the injected L1 policy with zero hardcoded engine constants.
