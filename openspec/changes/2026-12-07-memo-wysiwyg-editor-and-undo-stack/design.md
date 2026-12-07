## Context
Memos persist `MemoItem.content` as a single string column in SQLite (`memos.content`) and localStorage (`selfwork_memos_data`). Route 1 upgrades memos from raw Markdown `<textarea>` to a live `contentEditable` WYSIWYG editor aligned with `DocsView`'s `BlockItem`, while keeping existing Markdown memos 100% backward-compatible and fixing `Ctrl+Z` undo loss.

## Goals / Non-Goals
- **Goals**:
  - Eliminate all exposed Markdown delimiters (`*`, `**`, `==`, `~~`) during formatting, including layered formats, multi-line selections, and empty-caret bold/italic/underline typing.
  - Provide deterministic per-memo multi-step `Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z` undo/redo in L2 (`src/utils/memoHistory.ts`) surviving toolbar edits, checklist toggles, and card blur/refocus.
  - Sanitize all HTML strictly via an explicit tag & attribute allowlist + `http/https` URL guard (XSS-safe).
  - Preserve full synergy with `filterMemos`, `handleCopy`, `extractTasksFromMemo`, and `highlightCode` SSOT.
- **Non-Goals**:
  - Do NOT alter SQLite schema (`src-tauri/`) or `src/services/db.ts`.
  - Do NOT introduce heavy Docs features (tables, multi-column blocks, Mermaid, KaTeX, comments).

## Decisions
1. **L0–L4 Split & Axiom 85 4D Universality**:
   - `L2` (`src/utils/memoRichContent.ts`): Pure, DOM-free converter (`memoContentToRichHtml`, `sanitizeMemoHtml`, `memoHtmlToPlainText`, `extractMemoChecklistItems`, `convertMemoHtmlChecklistMode`) with recursive nested inline Markdown support (`**==bold highlight==**`, `***bold italic***`). Zero hardcoded business content; reusable across any lightweight rich note surface.
   - `L2` (`src/utils/memoHistory.ts`): Pure bounded undo/redo stack state machine with coalesced typing vs discrete structural/format checkpoints.
   - `L4` (`src/components/tasks/MemoWysiwygEditor.tsx`, `MemoFloatingFormatToolbar.tsx`, `MemoBoard.tsx`): Uncontrolled-DOM imperative sync (`lastSyncedHtmlRef`) preventing caret jumps and IME disruption; range-preserving text-node walker for multi-line `<mark>` / `<code>` wrap & unwrap without destroying nested `<strong>`/`<em>`.
2. **Active Format Reflection & Empty-Caret Support**:
   - Floating toolbar queries live selection state (`queryCommandState('bold'|'italic'|'underline'|'strikeThrough')` + ancestor `code`/`mark`/`a` inspection) and renders sapphire active state on active format buttons.
   - `Ctrl+B` / `Ctrl+I` / `Ctrl+U` on collapsed caret use native `document.execCommand` live typing flags so newly typed text renders bold/italic/underlined immediately with zero `*` signs.
3. **Plain-Text Paste & Safe Links**:
   - `onPaste` intercepts HTML clipboard payloads and inserts clean plain text after pushing an undo checkpoint, preventing external website styles from polluting dark obsidian cards.
   - Clicking `<a>` opens verified `http/https` URLs cleanly (`@tauri-apps/plugin-shell` in Tauri, `_blank` in web).
4. **Atomic Issue Mapping**:
   - `[ISSUE-01]` -> Resolved by Tasks `1.1`, `2.1`, `2.2`, `2.3`.
   - `[ISSUE-02]` -> Resolved by Tasks `1.2`, `2.1`, `2.3`.

## Risks / Trade-offs
- `contentEditable` differs subtly on `Enter` inside checklist `<div>` rows across browsers; explicitly intercepting `Enter` inside `[data-memo-todo]` rows guarantees deterministic continuation & empty-row exit matching our tested contract.
- Old `MemoRichView.tsx` becomes dead code once `MemoWysiwygEditor.tsx` replaces it and will be removed cleanly to keep codebase lean.
