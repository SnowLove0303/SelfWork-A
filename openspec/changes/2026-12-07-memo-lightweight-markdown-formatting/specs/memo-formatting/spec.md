## ADDED Requirements

### Requirement: Portable Lightweight Markdown Rendering in Memo Cards
Memo cards SHALL render portable Markdown content cleanly in default reading mode without migrating existing storage schemas, supporting headings (`#`–`###`), mixed interactive checklists (`- [ ]` / `- [x]`), bullet and numbered lists, blockquotes, horizontal dividers, syntax-highlighted fenced code blocks with one-click code copy, and XSS-safe inline formatting (`**bold**`, `*italic*`, `~~strike~~`, `` `code` ``, `==highlight==`, and `http/https` links).

#### Scenario: Mixed prose, inline emphasis, interactive checkbox, and fenced code block render together
- **WHEN** a memo contains a heading, bold/highlighted text, a `- [ ]` checklist line, and a fenced `powershell` code block
- **THEN** the reading view renders each block and inline format distinctly without exposing raw Markdown delimiters
- **AND** clicking the checkbox toggles only that line's `- [ ]`/`- [x]` state without entering raw edit mode
- **AND** clicking the code block's copy button copies only the code snippet cleanly without entering edit mode
- **AND** unsafe link schemes such as `javascript:` are never rendered as clickable links.

### Requirement: Selection Floating Format Toolbar, Shortcuts, and Smart List Continuation
Clicking a rendered memo body SHALL enter inline editing mode with keyboard formatting shortcuts, smart `Enter` list continuation, and a viewport-safe portaled floating format toolbar whenever text is selected inside the memo editor.

#### Scenario: User formats selected text via portaled floating toolbar or keyboard shortcut
- **WHEN** the user enters edit mode on a memo, selects a phrase, and clicks `加粗` / `高亮` / `行内代码` / `链接` on the floating toolbar (or presses `Ctrl+B` / `Ctrl+I` / `Ctrl+E`)
- **THEN** the floating toolbar renders via `document.body` portal without clipping inside the memo panel
- **AND** the selected text wraps/unwraps cleanly with the corresponding Markdown syntax while preserving focus
- **AND** pressing `Enter` on a non-empty list/checklist line continues the list marker on the next line, while pressing `Enter` on an empty marker exits list mode.

### Requirement: Direct 5-Color Theme Picker on Memo Cards
Clicking the theme palette button on a memo card SHALL open a portaled 5-color dot picker allowing 1-click direct theme selection rather than blind cycling.

#### Scenario: User selects a memo card color directly in one click
- **WHEN** the user clicks the palette button on a memo card and chooses `星紫`
- **THEN** the portaled color picker renders unclipped inside the viewport, updates the card theme directly to `purple`, and closes automatically.
