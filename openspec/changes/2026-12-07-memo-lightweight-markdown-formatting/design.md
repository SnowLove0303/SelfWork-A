## Context
Memo cards live inside the right split pane of `TasksView` (`MemoBoard.tsx`) and persist `MemoItem` records (`title`, `content`, `theme`, `isPinned`) in SQLite and localStorage. Users requested lightweight Docs-like typography and text formatting without bloating memos into a heavy block editor.

## Goals / Non-Goals
- **Goals**:
  - Keep `MemoItem.content` 100% portable plain Markdown (zero DB/schema migration, lossless copy, full compatibility with `extractTasksFromMemo`).
  - Isolate all Markdown AST parsing, inline toggle/unwrap formatting, and smart `Enter` continuation in a pure L2 engine (`src/utils/memoMarkdown.ts`) verified by Node unit tests.
  - Reuse `highlightCode` from `src/components/docs/editor/codeHighlight.ts` as SSOT (zero code duplication).
  - Mount all floating popovers (`MemoFloatingFormatToolbar` and 5-color theme picker) via `createPortal(..., document.body)` to avoid `overflow-hidden` / `backdrop-filter` clipping.
- **Non-Goals**:
  - Do NOT introduce multi-column layouts, tables, Mermaid/KaTeX diagrams, focus modals, or Docs export in Option A.
  - Do NOT mutate `src/services/db.ts`, `src/types/tasks.ts`, or `src/components/docs/`.

## Decisions
1. **L0–L4 Split & Axiom 85 4D Universality**:
   - `L2` (`src/utils/memoMarkdown.ts`): Zero DOM/React dependencies. Implements `parseMemoBlocks`, `parseMemoInline`, `applyMemoInlineFormat`, `continueMemoListOnEnter`, and `isSafeHttpUrl`. No hardcoded business content; passes orthogonal mixed-note, code-snippet, and adversarial XSS/punctuation tests.
   - `L4` (`MemoRichView.tsx`, `MemoFloatingFormatToolbar.tsx`, `MemoBoard.tsx`): Pure UI rendering over L2 ASTs and textarea selection hooks.
2. **XSS Safety & Portal Positioning**:
   - Prose inline tokens render as native React elements (`<strong>`, `<em>`, `<del>`, `<code>`, `<mark>`, `<a>`), never raw HTML injection.
   - Fenced code blocks delegate solely to `highlightCode`, which escapes every character via `escapeHtml` before wrapping semantic `<span>` classes.
   - Floating format toolbar tracks textarea selection + pointer/textarea bounding rect clamped to viewport bounds, mounted into `document.body` via `createPortal`, with `onMouseDown={(e) => e.preventDefault()}` to preserve textarea selection during clicks.
3. **Editing Ergonomics (Mode 1)**:
   - Empty newly created memos auto-enter edit mode immediately.
   - Non-empty memos display `MemoRichView` by default; clicking body enters edit mode (`Edit3` button also toggles raw edit/preview explicitly); pressing `Escape` or blurring outside both textarea and floating toolbar returns to rendered view.

## Risks / Trade-offs
- Clicking inside a rendered memo switches to `<textarea>`, so interactive sub-controls (`checkbox`, `<a>`, code `Copy` button) MUST call `e.stopPropagation()` to avoid accidentally switching to edit mode.
- Clicking link-mode input inside `MemoFloatingFormatToolbar` legitimately focuses the toolbar's URL input; `MemoBoard` must NOT exit card edit mode while focus resides inside `[data-memo-format-toolbar]`.
