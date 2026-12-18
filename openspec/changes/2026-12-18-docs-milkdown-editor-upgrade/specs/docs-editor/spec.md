## ADDED Requirements

### Requirement: Unified Milkdown Markdown Editor with Lossless DocBlock Interoperability (REQ-DOC-01, ISSUE-01)
The Docs module SHALL provide a Milkdown (ProseMirror) single-document WYSIWYG Markdown editor as the default editing surface for Markdown-compatible documents while persisting canonically to `DocBlock[]` through a bidirectional codec that preserves block IDs, inline formatting, links/page-links, code blocks, GFM tables, todos, quotes, dividers, and nested lists. Documents containing non-Markdown custom blocks declared in L1 policy (`mindmap`, `columns`, `synced`, `media`, `toggle`, `toc`) SHALL automatically render in Block Mode without data loss, and Markdown-compatible documents SHALL allow switching between Markdown and Block modes.

#### Scenario: Standard document opens and edits in Milkdown while preserving block IDs
- **WHEN** a user opens a Markdown-compatible document and edits paragraphs, headings, lists, code blocks, or tables in Milkdown
- **THEN** top-level rendered nodes expose matching `id="block-<id>"` anchors for outline ScrollSpy and Docs AI navigation, edits persist to `DocBlock[]`, and reloading restores identical structure and content

#### Scenario: Custom-block document automatically preserves fidelity in Block Mode
- **WHEN** a user opens a document containing a non-Markdown custom block such as `mindmap`, `columns`, `synced`, `media`, `toggle`, or `toc`
- **THEN** the editor resolves to Block Mode automatically without discarding custom block properties, while still supporting full-width layout, zoom, and `Ctrl+A` select-all

#### Scenario: External Docs AI and snapshot updates synchronize cleanly into Milkdown
- **WHEN** Docs AI applies or undoes an edit proposal, or the user restores a history snapshot or applies a template while in Milkdown mode
- **THEN** the Milkdown surface updates immediately to reflect the new `DocBlock[]` without triggering redundant save loops or stale-page flashes

### Requirement: Full-Width Default Layout and Switchable Reading Width (REQ-DOC-02, ISSUE-02)
The Docs editor viewport SHALL default to full-width layout (`full`) utilizing available horizontal space with balanced breathing padding, eliminating the left-aligned right-side dead zone on wide screens. Users SHALL be able to toggle between full-width (`full`) and centered reading width (`reading`), with the preference persisted across reloads and adapting cleanly without horizontal overflow when the outline or Docs AI panel is opened.

#### Scenario: Wide viewport defaults to full width without right dead zone
- **WHEN** a document is opened at 1440px, 1600px, or 1920px viewport width with no prior width preference
- **THEN** the editor defaults to `full` mode, the content container spans available canvas width (with symmetric horizontal padding), and `documentElement.scrollWidth <= documentElement.clientWidth`

#### Scenario: Switching to centered reading width persists across reload
- **WHEN** the user toggles width mode to `reading` and reloads the page
- **THEN** the content container centers symmetrically (`max-w` with auto horizontal margins), and the `reading` preference remains active after reload

### Requirement: Document Canvas Free Zoom with Persistence (REQ-DOC-03, ISSUE-03)
The Docs editor SHALL allow users to zoom the document content surface between L1-configured bounds (default 70% to 200%, 10% step) via `Ctrl+Wheel`, `Ctrl+=`/`Ctrl+-`/`Ctrl+0`, and visible zoom controls (zoom out, current percentage reset, zoom in). Zoom SHALL apply only to the document content viewport (preserving shell chrome and toolbar geometry), reflow text cleanly without whole-page horizontal overflow, persist across reloads, and remain focus-scoped when `compact` mode is enabled.

#### Scenario: Zoom via keyboard shortcuts, wheel, and controls reflows cleanly
- **WHEN** the user zooms in to 130% via `Ctrl+=` or zoom buttons, zooms out via `Ctrl+-` or `Ctrl+Wheel`, and resets via `Ctrl+0` or clicking the percentage pill
- **THEN** the zoom indicator updates accurately within `[70%, 200%]`, computed editor body font-size scales proportionally, shell/toolbar geometry has zero overflow, and reload preserves the last chosen zoom level

#### Scenario: Compact embedded editor scopes zoom shortcuts to focused container
- **WHEN** `BlockEditor` is rendered with `compact={true}` (e.g., MindMap synergy pane) and focus is outside the editor container
- **THEN** `Ctrl+=`, `Ctrl+-`, `Ctrl+0`, and `Ctrl+Wheel` outside the editor container are not hijacked by the document zoom controller

### Requirement: Scoped `Ctrl+A` Full-Document Selection Lifecycle (REQ-DOC-04, ISSUE-04)
The Docs editor SHALL support `Ctrl+A` (`Cmd+A` on macOS) full-document selection in both Milkdown and Block modes according to L1-configured scoping rules: pressing `Ctrl+A` in regular document prose SHALL select the entire document body on the first press; pressing `Ctrl+A` inside a scoped container (`code_block` or table cell) SHALL select that container on the first press and escalate to the entire document on a consecutive second press. Standalone `<input>`, `<textarea>`, and `<select>` controls (such as page title, sidebar search, find bar, and AI input) SHALL retain native local `Ctrl+A`. Full-document selection SHALL support copy (`Ctrl+C`), cut (`Ctrl+X`), delete (`Backspace`/`Delete`), direct paste replacement, and single-step undo (`Ctrl+Z`).

#### Scenario: First-press `Ctrl+A` in prose selects all and supports copy, delete, and undo
- **WHEN** the cursor is inside a normal document paragraph and the user presses `Ctrl+A`
- **THEN** the entire document content is selected, `Ctrl+C` copies the full document text/Markdown, `Backspace` clears the document body to a clean empty paragraph, and `Ctrl+Z` restores the full document

#### Scenario: Two-stage `Ctrl+A` inside code block or table cell
- **WHEN** the cursor is inside a code block or table cell and the user presses `Ctrl+A` once, then presses `Ctrl+A` a second time
- **THEN** the first press selects only the current code block or table cell content, and the second press escalates selection to the entire document

#### Scenario: Title and search inputs preserve native local `Ctrl+A`
- **WHEN** focus is inside the document title input, sidebar search input, find/replace input, or AI composer textarea and the user presses `Ctrl+A`
- **THEN** only that input's text is selected and the document body is neither selected nor mutated

### Requirement: Continuous Ordered-List Numbering Across Nested Sub-Items (REQ-DOC-05, ISSUE-05)
Ordered lists interrupted by nested sub-items (such as nested bullet lists, indented code blocks, or continuable paragraphs) SHALL maintain continuous incrementing sequence numbers (`1.`, `2.`, `3.`) during Milkdown editing, Block Mode rendering, Markdown import, and Markdown export, resetting only at explicit structural boundaries declared in L1 policy (such as headings, dividers, or tables).

#### Scenario: Ordered list with nested bullets preserves incrementing numbers
- **WHEN** a document contains ordered list items interleaved with nested bullet list items under the same section
- **THEN** Milkdown renders them as a continuous ordered list (`1.`, `2.`, `3.`), Block Mode computes continuous `seqNumber` values, and Markdown export writes sequential numbers rather than resetting every item to `1.`
