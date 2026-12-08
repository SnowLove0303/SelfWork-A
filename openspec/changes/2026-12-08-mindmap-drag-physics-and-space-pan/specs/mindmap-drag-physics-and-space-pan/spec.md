# Spec Delta: MindMap Drag Physics, Floating Snap Guides & Hold-Space Hand Pan

## ADDED Requirements

### Requirement: Zero-Tear Drop Commit for Tree and Floating Drag
The MindMap canvas SHALL transition only non-geometric visual properties on node cards and SHALL synchronize transform release with committed layout coordinates so that dropping a dragged main mindmap tree or floating topic produces zero reverse bounce and zero desynchronization between node cards and SVG connections, boundaries, summaries, or callouts.

#### Scenario: Dropping the dragged main mindmap tree stays locked at drop point
- **WHEN** a user drags the central topic by `(+180, +90)` screen pixels and releases the mouse button
- **THEN** at 0ms, 40ms, and 180ms after `mouseup`, the central topic card, descendant cards, and connected SVG branch paths remain stationary at the committed drop coordinates with <= 1px variance and zero reverse jump toward the pre-drag position

#### Scenario: Dropping a dragged floating topic stays locked at drop point
- **WHEN** a user drags a floating topic root to a new canvas position and releases the mouse button
- **THEN** the floating topic card and any descendant nodes/edges remain locked at the drop position with zero 150ms slide-back animation

### Requirement: Continuous Zero-Jump Drag Activation and Sub-Pixel Frame-Aligned Tracking
The MindMap canvas SHALL activate node/tree dragging using a deadzone-anchored continuous delta calculation so that crossing the activation threshold produces zero sudden 6px teleportation, SHALL align live drag and viewport pan DOM transforms to `requestAnimationFrame` with sub-pixel precision, and SHALL display `grab` cursor affordance on movable tree roots.

#### Scenario: Slow drag across deadzone launches smoothly without a 6px snap
- **WHEN** a user presses left mouse on the central topic and slowly moves 7px right
- **THEN** the drag activates upon crossing the deadzone threshold with an initial displacement of <= 2.5px rather than jumping 6–7px in a single frame

#### Scenario: Fast single-frame flick preserves pointer displacement beyond deadzone
- **WHEN** a user flicks 40px in a single pointer update across the deadzone
- **THEN** the computed displacement equals `40 - deadzone` divided by `zoom` without swallowing the fast motion

#### Scenario: Dragging and panning at high zoom produces smooth sub-pixel motion without full parent re-renders
- **WHEN** the canvas is zoomed to `180%` and the user slowly drags the central topic or pans the viewport
- **THEN** live transforms use floating-point `translate3d` updated at most once per animation frame and only round/commit final coordinates on release

### Requirement: External Release and Window Blur Drag Recovery
The MindMap canvas SHALL terminate active tree drag, floating drag, and canvas pan gestures cleanly whenever the window loses focus, the document becomes hidden, or a pointer move event arrives with `buttons === 0`.

#### Scenario: Window blur mid-drag releases sticky drag state
- **WHEN** a user is actively dragging the central topic or panning the canvas and `window` fires `blur`
- **THEN** the drag/pan state terminates immediately, commits or resets transforms cleanly, and subsequent pointer motion no longer drags the mindmap

### Requirement: Magnetic Snap Guidelines During Floating Topic Drag
The MindMap canvas SHALL compute and render visual alignment guide lines using `computeSnapGuidelines` while dragging a floating topic root near peer floating roots or the main tree root, and SHALL bypass snapping when the `Alt` key is held.

#### Scenario: Dragging a floating topic near another topic aligns with snap guidelines
- **WHEN** a user drags a floating topic root within the snap threshold of the central topic or another floating topic's edge/center without holding `Alt`
- **THEN** visible dashed guide line(s) render along the matched X and/or Y alignment axis and releasing commits the snapped coordinate

#### Scenario: Holding Alt disables floating topic snapping
- **WHEN** a user drags a floating topic within the snap threshold while holding `Alt`
- **THEN** no snap guide lines render and the floating topic follows the exact unsnapped pointer position

### Requirement: Hold-Space Temporary Hand Pan with Short-Tap Collapse Preservation
The MindMap workbench SHALL activate temporary Hand Pan mode while the user holds the Spacebar outside text inputs/modals, allowing left-click dragging anywhere on the canvas to pan the entire viewport, while preserving short-tap Space (< 350ms without panning) to toggle collapse on a selected node or edit a selected boundary title.

#### Scenario: Holding Space and left-dragging over a node pans the entire viewport without collapsing
- **WHEN** a branch node with children is selected, the user presses and holds Space, drags left mouse across the canvas by `(+120, +60)`, and releases Space
- **THEN** the entire viewport pans by `(+120, +60)` (moving main tree, floating topics, and zones together), temporary hand mode exits on keyup, and the selected node does not toggle collapse

#### Scenario: Short-tapping Space without panning toggles node collapse
- **WHEN** a branch node with children is selected and the user taps Space briefly without dragging
- **THEN** the node toggles its `collapsed` state as before

#### Scenario: Pressing Space inside an inline editor or input never triggers temporary Hand Pan
- **WHEN** the user is inline-editing a node title or typing in a search/form input and presses Space
- **THEN** a literal space character is entered and temporary Hand Pan mode does not activate
