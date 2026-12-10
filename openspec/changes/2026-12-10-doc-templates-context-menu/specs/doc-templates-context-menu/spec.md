## ADDED Requirements

### Requirement: Clean Blank Document Canvas Without Inline Template Cards
Blank documents in `BlockEditor` (both in standalone `DocsView` and in MindMap `并排`/`文档` synergy modes) MUST NOT render inline template recommendation cards inside the document body.

#### Scenario: Opening an empty document or unbound MindMap node shows zero inline template cards
- **WHEN** the user opens an empty document or selects an unbound MindMap node in `并排` / `文档` mode
- **THEN** only the document icon, title, and editable paragraph block canvas appear with zero inline template cards

### Requirement: Right-Click Context Menu Template Picker
Right-clicking inside `BlockEditor`'s document canvas MUST open a viewport-clamped floating context menu containing all document templates (`DOC_TEMPLATES`) for one-click loading, while `Shift + Right-Click` preserves native context menu access.

#### Scenario: Right-clicking in BlockEditor loads a template into the document
- **WHEN** the user right-clicks inside the document editor canvas and clicks a template item in `doc-editor-context-menu`
- **THEN** the context menu closes and the selected template's blocks are inserted and persisted via `persistDocBlocks`
