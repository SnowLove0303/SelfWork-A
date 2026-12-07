# Change: Lightweight Markdown Typography & Selection Formatting for Memos (Option A)

## Why
Currently, `MemoBoard` renders memo bodies as raw plain-text `<textarea>` inputs unless the entire card is switched into a dedicated checkbox view. Compared to the adjacent multi-list `TasksPanel` and the rich `DocsView` block editor, users cannot emphasize key phrases, mix prose with interactive checklists, highlight code/command snippets with one-click copy, or pick card themes directly without blind cycling.

## What Changes
- **L2 Pure Markdown & Formatting Engine (`src/utils/memoMarkdown.ts`)**:
  - Parse portable Markdown into lightweight block ASTs (`heading` H1–H3, interactive `checkbox` preserving original `lineIndex`, `bullet`, `numbered`, `quote`, `divider`, fenced `code`, `paragraph`) and XSS-safe inline ASTs (`bold`, `italic`, `strike`, `code`, `highlight` `==...==`, safe `http/https` `link`).
  - Provide pure selection-formatting transforms (`applyMemoInlineFormat` with toggle-unwrap & format clearing) and smart list continuation on `Enter` (`continueMemoListOnEnter`).
- **Reading-First Rich Rendering + Seamless Inline Editing (`MemoRichView.tsx`, `MemoFloatingFormatToolbar.tsx`, `MemoBoard.tsx`)**:
  - Render memos in crisp formatted reading mode by default (Mode 1): checkboxes toggle inline even when mixed with prose/headings, links open safely without entering edit mode, and fenced code blocks reuse Docs' SSOT `highlightCode` with a dedicated one-click code copy button.
  - Clicking the rendered body enters inline editing with keyboard shortcuts (`Ctrl+B/I/E/K`, `Ctrl+Shift+X/H`, `Esc` to exit), smart `Enter` list continuation, and a portaled floating selection format toolbar (`createPortal(..., document.body)`).
  - Replace blind card theme cycling with a portaled 5-color direct dot picker popover.
- **Zero Storage Migration & 100% Backward Compatibility**:
  - `MemoItem.content` remains pure Markdown strings in SQLite/localStorage; existing memos, `extractTasksFromMemo`, and plain-text copy work seamlessly with zero schema migration.

## Impact
- Affected specs: `memo-formatting` (added)
- Affected code: `src/utils/memoMarkdown.ts` (new), `scripts/test-memo-markdown.mjs` (new), `src/components/tasks/MemoRichView.tsx` (new), `src/components/tasks/MemoFloatingFormatToolbar.tsx` (new), `src/components/tasks/MemoBoard.tsx`, `package.json` (`test:unit` script)
- Unchanged (preserved): SQLite schema / `src/services/db.ts`, `src/types/tasks.ts`, `src/utils/memoChecklist.ts`, `src/utils/tasksEngine.ts`, `src/components/docs/editor/codeHighlight.ts` (reused read-only as SSOT), `TasksPanel.tsx`, `TaskListsSidebar.tsx`, `DocsView.tsx`
