# Spec: MindMap Desktop I/O Native Pipeline & Zero-Fake Style Inspector

## ADDED Requirements

### Requirement: Native Desktop File Export, Open, Reveal & Print Pipeline
The workbench MUST persist exported MindMap files (`.xmind`, `.png`, `.svg`, `.md`, `.opml`, `.json`, MapShot `.png`, Gantt `.ics`) via native OS save dialogs on desktop runtimes and delayed-revoke Blob downloads on web runtimes, never displaying false success messages on cancellation or error.

#### Scenario: Desktop native save dialog writes verified bytes and exposes reveal action
- **GIVEN** the application runs in Tauri desktop mode
- **WHEN** the user triggers any export action (`.xmind`, PNG, SVG, Markdown, OPML, JSON, MapShot, or Gantt `.ics`)
- **THEN** the native Windows Save As dialog opens in front of the main window with the suggested filename and extension filter
- **AND** selecting a path writes exact bytes to disk, returns the physical path, and offers a one-click action to highlight the file in Explorer
- **AND** cancelling the dialog returns a cancelled state without showing a fake success banner.

#### Scenario: Browser fallback export & print PDF isolation
- **GIVEN** the application runs in browser / headless test mode
- **WHEN** the user triggers file export or Print/PDF
- **THEN** Blob downloads revoke object URLs asynchronously after dispatch, and Print/PDF renders a dedicated `@media print` vector print-sheet container for `window.print()`.

#### Scenario: Bidirectional Xmind style properties & resilient import feedback
- **GIVEN** a MindMap document with custom node fills, borders, text styles, or Tab-indented Markdown
- **WHEN** exported to `.xmind` and re-imported, or dropped onto the canvas
- **THEN** standard Xmind `style.properties` are preserved on export and parsed on import, Tab-indented Markdown builds accurate hierarchy, legacy Xmind 8 archives yield a clear diagnostic message, and invalid canvas-dropped files surface a visible error banner instead of failing silently.

### Requirement: WYSIWYG Zero-Fake MindMap Style Inspector
Every visible control in the MindMap Style Inspector (`MindMapStylePanel`) MUST produce an immediate, observable visual and DOM/SVG state change on the canvas without being masked by selection highlights or dead handlers.

#### Scenario: Text italic, bold, font families, and alignment apply visibly on CJK & Latin nodes
- **GIVEN** a selected Chinese/English node on the MindMap canvas
- **WHEN** the user toggles Bold, Italic, Strikethrough, Underline, Font Family (`system`/`sans`/`serif`/`mono`/`hand`), Font Size, or Alignment (`left`/`center`/`right`)
- **THEN** the node card permits font synthesis (`weight style`), resolves distinct Windows-available font stacks, and aligns both the title row and stacked metadata cleanly.

#### Scenario: Non-destructive outer selection halos preserve live color, border, and branch edits
- **GIVEN** any selected MindMap object (Node, Boundary, Relationship, Summary, Callout, or Zone)
- **WHEN** the user changes its border color, fill color, line pattern, line width, branch color, or color theme while selected
- **THEN** the object renders its real updated color, stroke style, and width immediately (including matching relationship arrow markers and cascading branch styles to descendants), while selection state is communicated via an outer offset halo.

#### Scenario: SVG shapes, transparent fill, fill patterns, hand-drawn mode, shadow, quick style reset, and conditional multi-select controls
- **GIVEN** a node using any of the 16 shapes, a Quick Style preset, or a multi-selection
- **WHEN** the user clears fill to transparent, selects diagonal/hand-drawn pattern, toggles hand-drawn or shadow, resets Quick Style to default, clicks `默认边框`, or selects multiple non-floating nodes
- **THEN** transparent SVG fills render `fill="none"`, fill patterns are clearly visible, hand-drawn outlines follow the actual geometry without adding a rectangle overlay, shadows render visibly on all 16 shapes, Quick Style reset clears all preset-managed properties, `默认边框` restores default border instead of hiding it, and floating-only alignment buttons appear solely when at least two floating topics are selected.
