# MindMap Borderless Inline Editing Specification

## ADDED Requirements

### Requirement: Borderless Inline Surface Primitive (Zero Inner Box)
The application MUST provide a reusable embedded inline-editor CSS surface (`.vk-inline-editor`) that removes browser and global `:focus-visible` outlines, inner borders, box shadows, background fills, and scrollbars from inline canvas/row text editors while preserving global `:focus-visible` rings on standalone buttons, form inputs, selects, and links.

#### Scenario: Editing a topic node shows only the node's own outer boundary
- **WHEN** a user double-clicks a MindMap topic node or presses `F2`
- **THEN** the focused inline `<textarea>` inside the node card MUST have computed `outlineStyle === 'none'`, `borderTopWidth === '0px'`, `boxShadow === 'none'`, and transparent background, with no nested rectangular frame rendered inside the node card.

#### Scenario: Editing in Outliner, Sheet Tabs, Callout, Boundary, Zone, and Relationship labels has zero inner focus box
- **WHEN** a user focuses an Outliner row input, renames a Sheet tab, or edits a Callout, Boundary title, Zone title, or Relationship label
- **THEN** the focused inline `<input>` MUST render with `outlineStyle === 'none'` and no nested box-in-box frame inside its parent container.

### Requirement: Live Auto-Expanding Topic Layout While Typing
The L2 layout engine MUST accept optional `liveTextOverrides?: ReadonlyMap<string, string>` inside `MindMapDimensionContext` so that typing longer text or multiline `Shift+Enter` breaks dynamically recalculates the editing node's card width/height and surrounding tree layout in real time without mutating persisted document state or creating intermediate Undo snapshots.

#### Scenario: Typing long text or multiline breaks expands the card live without clipping or scrolling
- **WHEN** a user edits a topic node and types a 24-character line or inserts a newline with `Shift+Enter`
- **THEN** the rendered `.mindmap-node-card` width and/or height MUST increase immediately while still in edit mode, the `<textarea>` MUST satisfy `scrollWidth <= clientWidth + 2` and `scrollHeight <= clientHeight + 2`, and committing with `Enter` MUST create at most one Undo snapshot.

#### Scenario: Confirming IME composition does not prematurely exit edit mode
- **WHEN** a user presses `Enter` while an IME composition session (`isComposing === true` or `keyCode === 229`) is active inside the inline topic editor
- **THEN** the editor MUST remain open and preserve the composed text until a non-composing `Enter` or blur commits the edit.

### Requirement: Zero-Jump Edit Entry & Exit Continuity
While a topic node is in edit mode, the node card MUST retain its structural inline chrome (hierarchical numbering badge, markers, todo checkbox, priority chip, bottom labels/task summary) and apply the node's resolved `textAlign` directly to the inline editor so entering and exiting edit mode causes zero abrupt horizontal or vertical displacement.

#### Scenario: Numbered and marked node keeps chrome intact during editing
- **WHEN** a user enters edit mode on a node displaying hierarchical numbering and markers
- **THEN** `[data-numbering]` and markers MUST remain rendered in place beside the inline editor and the `<textarea>` `textAlign` MUST match the node's resolved alignment.

### Requirement: Direct Type-to-Edit on Selected Node (Option 1A)
When a single topic node is selected in `map` view with no modal, popover, or text input focused, pressing a printable character key (excluding reserved single-key shortcuts `Space`, `/`, `?`) MUST immediately enter borderless inline edit mode seeded with that character, while `Space` continues to toggle branch collapse/expand and `Escape` cancels and restores the original title untouched.

#### Scenario: Direct typing replaces title on commit and restores original on Escape
- **WHEN** a user selects a node titled `"目标与范围"`, types `"A"` directly without double-clicking, and presses `Escape`
- **THEN** the editor MUST close and the node title MUST remain `"目标与范围"`.
- **WHEN** the user instead types `"新"` and `"标题"` followed by `Enter`
- **THEN** the node title MUST update to `"新标题"` with a single Undo step back to `"目标与范围"`.
