# Specification: Docs Context Menu, Docked AI Panel & Toggleable Format Toolbar

## ADDED Requirements

### Requirement: Non-Blocking Docked Docs AI Panel (`REQ-DOC-UX-02`)
Opening the Docs AI Assistant panel SHALL dock it as a right-hand sibling flex pane (`flex-1 min-w-0` editor stage + `shrink-0` AI panel) rather than an `absolute` overlay over the document body.

#### Scenario: Editor content reflows without overlap when AI panel opens
- **WHEN** the user opens the Docs AI panel (`docs-ai-panel`)
- **THEN** the editor canvas bounding box right edge SHALL sit to the left of (not underneath) `docs-ai-panel.getBoundingClientRect().left`, and horizontal overflow SHALL remain false.

### Requirement: Rich Right-Click Editing Context Menus (`REQ-DOC-UX-01`)
Right-clicking selected text or the editor surface SHALL provide practical editing & formatting actions alongside AI tools, clamped within the viewport.

#### Scenario: Selection right-click offers clipboard, formatting, and block transforms
- **WHEN** the user selects text in Milkdown and opens the context menu
- **THEN** the menu SHALL provide Copy, Cut, Paste, Select All, inline formatting (`bold`, `italic`, `strike`, `code`), block-type conversions (`paragraph`, `h1`–`h3`, `bullet`, `numbered`, `todo`, `quote`, `codeBlock`), Comment, and AI quick actions, all within viewport bounds.

### Requirement: Toggleable Formatting Toolbar (`REQ-DOC-UX-03`)
The Docs editor header SHALL provide a toggle button (`doc-format-toolbar-toggle`) that expands or collapses a formatting toolbar (`doc-format-toolbar`) and persists preference in `localStorage`.

#### Scenario: Toggling and using the formatting toolbar
- **WHEN** the user clicks `doc-format-toolbar-toggle`
- **THEN** `doc-format-toolbar` SHALL mount above the editor canvas, persist open state across reloads, and execute heading/inline/list/block commands on the active document.
