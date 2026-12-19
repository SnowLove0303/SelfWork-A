# Spec Delta

## ADDED Requirements

### Requirement: Long titles fully visible

The mindmap node layout SHALL size every node so its full title is visible: display titles wrap inside the node content box, and no CSS truncation path may hide title text.

#### Scenario: Long title without fixed width
- **WHEN** a node title exceeds the default maximum content width
- **THEN** the title wraps to multiple lines inside the node
- **AND** the node height reflects the wrapped line count
- **AND** no character is hidden by ellipsis truncation

#### Scenario: Title with explicit line breaks
- **WHEN** a title contains `\n` (typed via `Shift+Enter`)
- **THEN** each explicit segment renders on its own line in display state

### Requirement: Manual line breaks discoverable in editor

The inline title editor SHALL expose a visible `Shift+Enter` hint, and manual line breaks SHALL persist in the saved title and render in display state.

#### Scenario: User inserts a manual break
- **WHEN** the user presses `Shift+Enter` inside the inline editor
- **THEN** a new line appears in the draft
- **AND** after commit the saved title keeps the `\n` and display state shows both lines

#### Scenario: Editor height follows draft content
- **WHEN** the draft grows beyond one wrapped line
- **THEN** the editing box height grows with the draft lines
- **AND** no draft text is clipped during editing

### Requirement: Width policy in one place

Node width bounds (minimum, default natural maximum, fixed-width clamp) SHALL be defined once as injected policy and consumed by layout measurement, the drag handle, and the style panel; layout code SHALL NOT hardcode width ceilings. The default natural maximum is 800.

#### Scenario: Natural width capped by policy
- **WHEN** `fixedWidth` is unset and title's natural width exceeds the policy maximum
- **THEN** node width equals the policy maximum and title wraps inside it

#### Scenario: Fixed width drives line count
- **WHEN** `fixedWidth` is set
- **THEN** line count is derived from the fixed content width
- **AND** node width equals `fixedWidth` clamped by policy

### Requirement: Node width drag resize

A selected node SHALL expose a drag handle that changes its width in place; on release the width is committed to the existing `style.fixedWidth` field (clamped by policy) and height re-derives from wrapped lines. Height SHALL NOT be stored or locked separately.

#### Scenario: Drag handle widens a node
- **WHEN** the user drags the selected node's width handle wider and releases
- **THEN** `style.fixedWidth` holds the new clamped width
- **AND** the wrapped line count and node height decrease accordingly

#### Scenario: Drag below minimum
- **WHEN** the user drags narrower than the policy minimum
- **THEN** the committed width equals the policy minimum

### Requirement: Note fully readable

With note expansion enabled, the card note slot SHALL show the full note text with height derived from note content. The note popover editor and preview SHALL grow with content and remain manually resizable.

#### Scenario: Long note on card
- **WHEN** `expandAllNotes` is on and a note spans many lines
- **THEN** the card shows all note lines (no two-line clamp hiding content)
- **AND** node height includes the full note slot

#### Scenario: Note popover with long content
- **WHEN** the note popover opens on a long note
- **THEN** the editor/preview area has grown to fit the content (scrolling only beyond the grown cap)
- **AND** the user can still drag-resize the editor taller
