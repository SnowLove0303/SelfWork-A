## 1. `REQ-01` L2 Pure Markdown AST & Formatting Engine + Unit Tests
- [x] 1.1 Implement `src/utils/memoMarkdown.ts` (`parseMemoBlocks`, `parseMemoInline`, `applyMemoInlineFormat`, `continueMemoListOnEnter`, safe `http/https` link guard) and add comprehensive unit tests in `scripts/test-memo-markdown.mjs`, wired into `package.json` `test:unit`.

## 2. `REQ-01` Rich Reading View, Portaled Floating Format Toolbar & 5-Color Picker
- [x] 2.1 Create `src/components/tasks/MemoRichView.tsx` rendering mixed headings, interactive checkboxes, lists, quotes, dividers, syntax-highlighted fenced code blocks (reusing `highlightCode` SSOT) with one-click copy, and XSS-safe inline formatting.
- [x] 2.2 Create `src/components/tasks/MemoFloatingFormatToolbar.tsx` portaled to `document.body` (bold, italic, strike, inline code, highlight, inline link editor, clear formatting) with focus-safe click handling.
- [x] 2.3 Upgrade `src/components/tasks/MemoBoard.tsx` for Mode 1 reading/editing flow, keyboard formatting shortcuts, smart `Enter` list continuation, and a portaled 5-color direct theme picker.

## 3. Verification, Live Browser Audit & Desktop Build
- [x] 3.1 Run `pnpm check`, `pnpm build`, `pnpm run verify:geometry` (21/21), `check-ui-slop.mjs`, `check-anti-hardcoding.mjs`, and `openspec validate 2026-12-07-memo-lightweight-markdown-formatting --strict`.
- [x] 3.2 Run live browser interactive & visual audit verifying mixed Markdown rendering, inline checkbox toggle without entering edit mode, code block syntax highlight + copy, clicking body -> selecting text -> portaled floating toolbar formatting & shortcuts, smart `Enter` continuation, and 5-color direct theme picker; inspect final screenshot directly.
- [x] 3.3 Commit verified changes, rebuild Tauri release binary (`pnpm tauri build --no-bundle`), sync `SelfWork.exe` & `玄枢.exe` (or notify if running without force-kill), and deliver 1:1 verification ledger.
