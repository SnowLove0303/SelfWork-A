# Change: True WYSIWYG Rich Memo Editor & Deterministic Multi-Step Undo/Redo (`[ISSUE-01]`, `[ISSUE-02]`)

## Why
User testing uncovered two critical usability defects in the previous plain-textarea Markdown memo editor:
1. **`[ISSUE-01]` Formatting tools fail or expose raw `*` / `==` / `~~` symbols**: Clicking Bold / Italic / Strike / Highlight / Code (or pressing `Ctrl+B` with empty selection) inserted literal Markdown delimiters into a plain `<textarea>` instead of applying live visual formatting like the Docs module; cross-line selections, leading/trailing spaces, and layered formats (`***bold-italic***`, `**==bold-highlight==**`) also failed to render even after leaving edit mode.
2. **`[ISSUE-02]` `Ctrl+Z` undo completely fails after using formatting tools**: Controlled React state updates overwrote `<textarea>.value`, wiping Chromium/WebView2's native undo stack on every toolbar click, keyboard shortcut, smart Enter continuation, or checklist conversion.

## What Changes
- **L2 Pure Rich-Content Bridge & HTML Sanitizer (`src/utils/memoRichContent.ts`)**:
  - Convert legacy Markdown/plain-text memos losslessly into strictly sanitized WYSIWYG HTML (supporting headings H1–H3, interactive checklist rows, bullets, numbered lists, quotes, dividers, syntax-highlighted code blocks, and **recursive nested inline formatting**).
  - Strictly sanitize rich HTML via tag/attribute allowlist and `http/https`-only link validation (100% XSS-safe).
  - Provide lossless `memoHtmlToPlainText`, `extractMemoChecklistItems`, `toggleMemoChecklistRowAt`, and `convertMemoHtmlChecklistMode` so search (`filterMemos`), plain-text copy, and memo-to-task extraction (`extractTasksFromMemo`) remain 100% compatible with both legacy Markdown and WYSIWYG rich memos.
- **L2 Pure Multi-Step Undo/Redo History Engine (`src/utils/memoHistory.ts`)**:
  - Per-memo bounded undo/redo stack supporting coalesced typing snapshots and discrete checkpoints for every toolbar action, keyboard shortcut, paste, smart Enter, checkbox toggle, and checklist conversion (`Ctrl+Z` undo, `Ctrl+Y` / `Ctrl+Shift+Z` redo).
- **True WYSIWYG Memo Editor (`src/components/tasks/MemoWysiwygEditor.tsx`) & Upgraded Toolbar (`MemoFloatingFormatToolbar.tsx`, `MemoBoard.tsx`, `globals.css`)**:
  - Replace the plain `<textarea>` + read/edit flip with a live `contentEditable` WYSIWYG surface matching Docs' direct-formatting feel: Bold, Italic, Underline, Strikethrough, Inline Code, Amber Highlight, Safe Link, and Clear Format apply visually in place with active-state button indicators, working on selected ranges, multi-line ranges, layered combinations, AND collapsed-caret typing (`Ctrl+B` then type -> bold immediately with zero `*` signs).
  - Preserve interactive checkboxes, code block one-click copy, clean plain-text paste sanitization, and live Markdown typing shortcuts (`# `, `- [ ] `, `- `, `1. `, `> ` + Space).
  - Keep persistent per-memo undo/redo history in `MemoBoard` across blurs and card actions, plus subtle header Undo button when history is available.

## Impact
- Affected specs: `memo-wysiwyg-and-undo` (added)
- Affected code:
  - New: `src/utils/memoRichContent.ts`, `src/utils/memoHistory.ts`, `scripts/test-memo-rich-editor.mjs`, `src/components/tasks/MemoWysiwygEditor.tsx`
  - Modified: `src/components/tasks/MemoFloatingFormatToolbar.tsx`, `src/components/tasks/MemoBoard.tsx`, `src/utils/memoChecklist.ts`, `src/utils/tasksEngine.ts`, `src/styles/globals.css`, `package.json`
  - Removed/Replaced: `src/components/tasks/MemoRichView.tsx` (superseded by live WYSIWYG `MemoWysiwygEditor.tsx`)
- Unchanged: SQLite schema / `src/services/db.ts`, `src/types/tasks.ts`, `src/components/docs/` (`codeHighlight.ts` reused read-only as SSOT), `TasksView.tsx`, `TasksPanel.tsx`, `TaskListsSidebar.tsx`, `TaskItemRow.tsx`.
