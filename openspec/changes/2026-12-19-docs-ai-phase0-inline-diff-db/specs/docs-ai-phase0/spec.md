# Specification: Docs AI Phase 0 (Inline `/ai`, Wide Diff Drawer & DB Autofill)

## ADDED Requirements

### Requirement: ProseMirror Native Inline `/ai` Streaming Preview (`REQ-P0-INLINE-AI`)
Triggering `/ai` inside `MilkdownDocSurface` SHALL open an anchored inline prompt bar and render streaming AI output via ProseMirror `Decoration.widget` without altering `EditorState.doc` or the editor Undo stack until the user explicitly accepts.

#### Scenario: Accepting or discarding inline `/ai` preview
- **WHEN** the user triggers `/ai`, submits a prompt, and receives streamed content
- **THEN** `EditorState.doc` SHALL remain unchanged and `undo()` SHALL NOT see intermediate streaming chunks.
- **WHEN** the user clicks `Accept` (or presses `Enter`)
- **THEN** the preview SHALL commit into the document as a single Undo-able edit.
- **WHEN** the user clicks `Discard` (or presses `Escape`)
- **THEN** the `Decoration.widget` SHALL clear with zero changes to the document.

### Requirement: Wide-Screen Side-by-Side Diff Drawer with Selective Apply (`REQ-P0-WIDE-DIFF`)
`DocsAiProposalCard` SHALL provide a wide-screen Diff review trigger that opens `DocsAiWideDiffDrawer` with side-by-side Before/After comparison and per-block selection checkboxes.

#### Scenario: Applying a subset of diff entries
- **WHEN** a user opens the wide Diff drawer for a multi-block proposal, unchecks one diff entry, and clicks "应用所选"
- **THEN** only the checked entries SHALL be applied to the target document while preserving single-step Undo.

### Requirement: TableDatabaseView AI Read/Write & Column Autofill (`REQ-P0-DB-AUTOFILL`)
Docs AI tools SHALL support querying `DbCollection` schemas/rows, and `TableDatabaseView` SHALL offer a column-header `AI 自动填充` workflow with preview and confirmed write-back.

#### Scenario: Column header AI autofill
- **WHEN** the user triggers `AI 自动填充` on a column in `TableDatabaseView`, enters an instruction, and confirms the generated cell values
- **THEN** the target column cells SHALL update and persist to `DbCollectionRow[]`.
