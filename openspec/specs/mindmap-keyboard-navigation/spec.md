# mindmap-keyboard-navigation Specification

## Purpose
Provide fast, topology-aware directional keyboard navigation (`ArrowUp`/`ArrowDown`/`ArrowLeft`/`ArrowRight`), empty-selection central-topic bootstrap, `Shift + Arrow` contiguous multi-selection, `Ctrl + Arrow` / `Tab` in-edit authoring continuity, and minimal-margin viewport auto-reveal across all MindMap layouts.

## Requirements

### Requirement: Topology-Aware Directional MindMap Navigation & Empty-Selection Bootstrap
Pressing `ArrowUp`, `ArrowDown`, `ArrowLeft`, or `ArrowRight` while the MindMap canvas is active MUST deterministically move selection to the matching topological or spatial neighbor (`child`, `parent`, `sibling`, same-depth cousin, or corridor-aligned floating topic), and MUST select the main central topic if no node is currently selected.

#### Scenario: Empty selection bootstrap and bidirectional tall-tree navigation
- **WHEN** no MindMap node is currently selected and the user presses any arrow key on the active canvas
- **THEN** the main central topic is selected immediately
- **AND WHEN** navigating across tall branches or multi-structure layouts (`both`, `right`, `org-down`), outward/inward arrow keys reliably enter children and return to parents regardless of subtree vertical height, while sibling-axis arrow keys advance between siblings before stepping to adjacent branches.

### Requirement: Minimal-Margin Viewport Follow, Multi-Select Extension & In-Edit Authoring Continuity
Keyboard arrow navigation MUST smoothly pan the canvas by the minimal margin required when the newly selected node lies outside the safe viewport area, MUST support `Shift + Arrow` selection extension, and MUST allow `Ctrl + Arrow` (commit and navigate) and `Tab` (commit and add child) from inline editing without trapping focus.

#### Scenario: Off-screen arrow navigation reveals target and Ctrl+Arrow / Tab continue editing
- **WHEN** arrow navigation selects an off-screen node or `Ctrl + Arrow` / `Tab` is pressed inside an active node editor
- **THEN** the canvas pans only the minimal offset needed to reveal the node within `DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY.viewportMarginPx` without resetting zoom
- **AND** `Ctrl + Arrow` commits the edited title and moves selection in that direction, while `Tab` commits and opens inline editing on a newly added child node.
