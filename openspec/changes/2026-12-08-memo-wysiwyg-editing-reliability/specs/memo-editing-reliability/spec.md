## ADDED Requirements

### Requirement: Handle-Scoped Card Drag and Reliable Mouse Drag-Selection Toolbar (`[ISSUE-01]`)
Memo cards SHALL keep HTML5 drag-and-drop scoped exclusively to the explicit drag grip handle so mouse drag-selection inside a memo body is never intercepted as a card drag, and the floating format toolbar SHALL appear reliably when a mouse drag starting inside the editor releases either inside or outside the editor bounds.

#### Scenario: Mouse drag-selection releasing on card padding opens floating toolbar
- **WHEN** the user presses the mouse button inside a memo body, drags across characters, and releases the mouse button over the card padding outside the text box
- **THEN** the text selection remains intact, no card drag operation is triggered, and the portaled floating format toolbar opens aligned to the selection

#### Scenario: Dragging card reorder handle still reorders memo cards
- **WHEN** the user grabs the top grip handle of a memo card and drags it onto another card
- **THEN** card drag reordering works normally while body editing remains unaffected

### Requirement: Visually Distinct Italic Rendering on Bundled Fonts (`[ISSUE-02]`)
The memo WYSIWYG editor SHALL allow oblique font synthesis (`font-synthesis: style weight`) so `<em>`, `<i>`, and `<blockquote>` render clearly slanted glyphs for both Chinese (`HarmonyOS Sans`) and English (`Inter Variable`) text.

#### Scenario: Applying italic to Chinese and English text renders visible slant
- **WHEN** the user selects Chinese or English text in a memo and clicks the Italic button or presses `Ctrl+I`
- **THEN** the selection wraps in semantic `<em>` with active Italic state, and computed typography allows oblique synthesis so the rendered glyphs visibly slant

### Requirement: Race-Free Link Insertion Preserving Selected Text (`[ISSUE-03]`)
Confirming a URL in the floating link input popover SHALL restore the original pre-popover text selection without being overwritten by focus-induced `selectionchange` events, wrapping the exact selected text in a safe external anchor.

#### Scenario: Inserting a link on selected text via popover Enter or Confirm button
- **WHEN** the user selects `参考文档`, clicks the Link button, enters `example.com`, and presses `Enter` or clicks Confirm
- **THEN** `参考文档` becomes `<a href="https://example.com" target="_blank" rel="noopener noreferrer">参考文档</a>`, zero raw URL text replaces the label, and `Ctrl+Z` cleanly undoes the link

### Requirement: Empty-Memo and Collapsed-Caret Inline Format Activation (`[ISSUE-04]`)
Activating inline formatting (`bold`, `italic`, `underline`, `strike`, `code`, `highlight`) on a collapsed caret—including inside a brand-new empty memo—SHALL preserve the live typing carrier in focused DOM so immediately typed text receives the active format without being erased by empty-content normalization.

#### Scenario: Pressing Ctrl+E or Ctrl+Shift+H in a blank memo and typing
- **WHEN** the user creates a blank memo, presses `Ctrl+E` (or `Ctrl+Shift+H`), and immediately types `pnpm check`
- **THEN** the typed text renders inside `<code>pnpm check</code>` (or `<mark>pnpm check</mark>`) with zero raw Markdown symbols and zero zero-width characters persisted in storage

### Requirement: Lossless Multi-Line Checklist Mode Conversion (`[ISSUE-05]`)
Converting a memo to checklist mode (`convertMemoHtmlChecklistMode`) SHALL preserve 100% of non-empty top-level logical lines—including bare leading inline content preceding sibling `<div>` blocks—while keeping inline formatting intact.

#### Scenario: Converting a newly typed multi-line rich memo to checklist mode
- **WHEN** a memo contains bare first-line content followed by `<div>` lines (e.g. `核心<strong>重点</strong><div>第二行</div>`) and the user clicks `转为勾选清单`
- **THEN** both lines become interactive `[data-memo-todo="false"]` rows with inline formatting preserved and zero lines dropped, and `Ctrl+Z` restores the exact prior HTML

### Requirement: Deterministic Semantic Inline Formatting, Partial Sub-Range Isolation & Unmount Persistence (`[ISSUE-06]`)
All inline format toggles (`bold`, `italic`, `underline`, `strike`, `code`, `highlight`) and `clear` SHALL operate through deterministic semantic DOM Range primitives without relying on `document.execCommand` CSS style spans, SHALL report active toolbar states accurately across full/nested selections, SHALL isolate partial-selection toggle-off and format clearing without stripping adjacent unselected text, and SHALL flush pending debounced memo saves on view unmount.

#### Scenario: Stacking and partially clearing all inline formats
- **WHEN** the user applies Bold, Italic, Underline, Strikethrough, and Highlight to `核心测试重点`, then selects only `测试` and clicks Clear Format (or toggles off Bold)
- **THEN** `核心` and `重点` keep their formatting while `测试` has the targeted formatting cleanly removed, every saved tag survives `sanitizeMemoHtml` losslessly, and toolbar active indicators match all active formats on selection
