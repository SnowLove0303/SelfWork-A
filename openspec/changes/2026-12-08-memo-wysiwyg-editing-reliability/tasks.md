## 1. `[ISSUE-06]` & `[ISSUE-04]` L2 Cohesive Semantic Inline Range Engine
- [x] 1.1 `[ISSUE-06]` `[ISSUE-04]` Create `src/utils/memoInlineRange.ts` implementing deterministic semantic inline format toggling (`strong`, `em`, `u`, `s`, `code`, `mark`), partial sub-range boundary splitting for toggle-off and `clearAllInlineFormattingInRange`, intersecting-text-node `queryActiveFormatsInRange`, and `applyLinkToSelectionRange`.

## 2. `[ISSUE-05]` & `[ISSUE-06]` L2 Lossless Multi-Line Checklist Segmentation & Sanitizer Cleanup
- [x] 2.1 `[ISSUE-05]` Upgrade `convertMemoHtmlChecklistMode` in `src/utils/memoRichContent.ts` with top-level logical block segmentation (conserving bare leading/interstitial inline lines + block elements) and strip redundant `\u200B` in `sanitizeMemoHtml`.
- [x] 2.2 `[ISSUE-05]` `[ISSUE-06]` Expand `scripts/test-memo-rich-editor.mjs` with unit tests verifying bare-first-line + `<div>` checklist conversion conservation, `\u200B` persistence cleanup, and semantic tag round-trip.

## 3. `[ISSUE-01]` `[ISSUE-02]` `[ISSUE-03]` `[ISSUE-04]` `[ISSUE-06]` L1 Typography & L4 Editor/Card/Persistence Fixes
- [x] 3.1 `[ISSUE-02]` `[ISSUE-06]` Update `.vk-memo-editor` styles in `src/styles/globals.css` with `font-synthesis: style weight;` and crisp simultaneous underline + strikethrough / stacked inline styling.
- [x] 3.2 `[ISSUE-01]` Update `src/components/tasks/MemoBoard.tsx` to arm `draggable` strictly from the top drag grip handle (`[data-memo-drag-handle]`) and restore `cursor-default` on non-handle card surface.
- [x] 3.3 `[ISSUE-01]` `[ISSUE-03]` `[ISSUE-04]` `[ISSUE-06]` Update `src/components/tasks/MemoWysiwygEditor.tsx` to: (a) wire document-level `mouseup` + `onDoubleClick` toolbar sync; (b) clone saved range before `el.focus()` with `isRestoringRangeRef` guard for race-free link insertion; (c) preserve focused live typing carriers in empty memos; and (d) delegate all inline formatting, active-state inspection, partial clear, and link wrapping to `src/utils/memoInlineRange.ts`.
- [x] 3.4 `[ISSUE-06]` Flush pending debounced `saveMemos` on unmount in `src/components/TasksView.tsx`.

## 4. Automated Gates, Real-Mouse Live Browser Audit & Release Build
- [x] 4.1 Run `pnpm check`, `pnpm build`, `pnpm run verify:geometry`, `check-ui-slop.mjs`, `check-anti-hardcoding.mjs`, and `openspec validate 2026-12-08-memo-wysiwyg-editing-reliability --strict`.
- [x] 4.2 Run live browser interactive & visual audit verifying ALL 6 issues (`[ISSUE-01]`..`[ISSUE-06]`) using real `page.mouse` drag-selection (including releasing over card padding), computed Italic slant, real `插入链接` popover confirm, empty-memo `Ctrl+E`/`Ctrl+Shift+H` typing, `转为勾选清单` zero line-1 loss, partial-selection `清除格式`/toggle-off + multi-step `Ctrl+Z`/`Ctrl+Y`, and direct screenshot inspection.
- [x] 4.3 Commit verified changes, run `pnpm tauri build --no-bundle`, safely check running `玄枢.exe` (NEVER force-kill running process!) and sync unlocked `.exe`, and deliver 1:1核销表 + 问题清单逐项审计对照确认表.
