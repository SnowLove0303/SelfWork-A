## ADDED Requirements

### Requirement: True WYSIWYG Inline & Block Formatting Without Exposed Markdown Symbols
Memo cards SHALL provide a live WYSIWYG rich-text editing surface aligned with the Docs module where Bold, Italic, Underline, Strikethrough, Inline Code, Highlight, Safe Link, and Clear Format apply visually in place without ever inserting raw `*`, `==`, or `~~` delimiters.

#### Scenario: Single, layered, cross-line, and empty-caret formatting apply visually with zero raw symbols
- **WHEN** a user selects text (single-line or multi-line) and clicks `加粗`, `斜体`, `下划线`, `删除线`, `行内代码`, `荧光高亮`, or `链接` on the portaled floating toolbar (or presses `Ctrl+B/I/U/E/K`)
- **THEN** the text immediately renders with the applied visual format(s) with zero literal `*`, `==`, or `~~` characters inserted
- **AND** stacking multiple formats (such as Bold + Highlight + Italic) renders all combined styles cleanly, and `清除格式` strips them back to plain text
- **AND** pressing `Ctrl+B` with a collapsed caret enables live bold typing without inserting `****`
- **AND** legacy Markdown memos (`**bold**`, `==highlight==`, `- [ ]`, fenced code blocks) load losslessly into the WYSIWYG view with zero data migration.

### Requirement: Deterministic Multi-Step Ctrl+Z Undo and Ctrl+Y / Ctrl+Shift+Z Redo
Every memo mutation — including typing, floating toolbar formatting, keyboard formatting shortcuts, paste, smart Enter list continuation, checkbox toggling, and checklist mode conversion — SHALL record checkpoints in a persistent per-memo undo/redo history stack.

#### Scenario: User undoes and redoes formatting and checklist actions reliably via Ctrl+Z / Ctrl+Y
- **WHEN** a user types text, applies Bold, applies Highlight, and toggles checklist mode on a memo card
- **THEN** pressing `Ctrl+Z` repeatedly steps cleanly backward through each discrete change without losing undo history
- **AND** pressing `Ctrl+Y` or `Ctrl+Shift+Z` redoes the undone steps cleanly
- **AND** blurring and refocusing the memo card does NOT erase its undo history.

### Requirement: Seamless Plain-Text Search, Copy, and Memo-to-Task Synergy for Rich Memos
Rich HTML memo content SHALL remain 100% compatible with keyword filtering, clean plain-text copying, interactive checkbox toggling, and one-click conversion of unchecked checklist rows into Tasks without leaking HTML tags.

#### Scenario: Rich memo with formatted checklist converts to clean plain-text tasks and filters accurately
- **WHEN** a WYSIWYG memo contains unchecked checklist item `<strong>核对</strong> 构建哈希`
- **THEN** searching for `strong` does NOT falsely match the memo while searching `核对` matches it
- **AND** clicking `一键转为待办` creates a clean task titled `核对 构建哈希` without raw HTML tags.
