# Spec Delta

## ADDED Requirements

### Requirement: Outliner titles fully visible

Each outliner title row SHALL display the full title wrapped at the row width, with row height growing to fit the wrapped lines. No horizontal single-line truncation may hide title text.

#### Scenario: Long title in outliner
- **WHEN** a title exceeds the row width without explicit breaks
- **THEN** it wraps to multiple lines inside the row
- **AND** the whole title is visible without horizontal scrolling

#### Scenario: Canvas multiline title in outliner
- **WHEN** a title contains `\n` (created on the canvas)
- **THEN** the outliner row shows each segment on its own line
- **AND** editing preserves the line breaks

### Requirement: Outliner manual line breaks

In the outliner, `Shift+Enter` SHALL insert a newline into the title (matching canvas semantics) and SHALL NOT create a child node. The former outliner `Shift+Enter` add-child shortcut is removed; adding a child remains available via the row "+" button.

#### Scenario: Insert newline in outliner
- **WHEN** the user presses `Shift+Enter` inside an outliner title
- **THEN** a new line appears in that title
- **AND** no child node is created

### Requirement: Root document title stays single-line

When the root node's title contains newlines, the derived document title SHALL use only the first line. The node title itself SHALL keep its line breaks.

#### Scenario: Multiline root title syncs to document
- **WHEN** the root title is saved with a newline
- **THEN** the document title equals the first line only
- **AND** the root node title retains all lines

### Requirement: Outliner keyboard navigation preserved

`Tab` indent, `Shift+Tab` outdent, `Enter` add-next-sibling, and focus hand-off to newly created rows SHALL behave as before the multiline change.

#### Scenario: Create sibling from outliner
- **WHEN** the user presses `Enter` (without shift) in an outliner title
- **THEN** a new sibling row is created and focused
