# Change: Memo WYSIWYG Editing Reliability, Real-Mouse Selection & Deterministic Semantic Formatting

## Why
Real desktop usage of `玄枢.exe` revealed that multiple memo editing actions silently fail or show no visible effect despite unit tests passing:
- **`[ISSUE-01]`**: Placing `draggable="true"` on the entire memo card container interferes with mouse drag-selection inside `contentEditable`, and listening for `mouseup` only on the inner editor div prevents the floating format toolbar from appearing whenever the pointer releases over card padding or outside the text bounds.
- **`[ISSUE-02]`**: Global `body { font-synthesis: none; }` combined with upright-only bundled fonts (`HarmonyOS Sans` & default `Inter Variable`) prevents `<i>`/`<em>` from rendering any visual slant on both Chinese and English text, making the Italic tool appear completely ineffective.
- **`[ISSUE-03]`**: Confirming a URL in the `插入链接` popover calls `editor.focus()` before reading `savedRangeRef.current`, triggering a synchronous `selectionchange` event that overwrites the saved range with a collapsed caret and drops the link target selection.
- **`[ISSUE-04]`**: Activating `行内代码` (`Ctrl+E`), `荧光高亮` (`Ctrl+Shift+H`), or other inline formats on a collapsed caret in an empty memo inserts a zero-width typing carrier (`\u200B`) that `normalizeEditorHtmlForStorage` immediately erases as empty text.
- **`[ISSUE-05]`**: Clicking `转为勾选清单` on a newly typed multi-line memo (`bareFirstLine<div>secondLine</div>`) silently drops the entire first line because `convertMemoHtmlChecklistMode` only matches wrapped block tags (`<div>`/`<p>`/`<h1..3>`/`<li>`).
- **`[ISSUE-06]`**: Relying on browser `document.execCommand('bold'|'italic'|'underline'|'strikeThrough')` can emit inline `<span style="...">` attributes stripped by the XSS sanitizer; `queryActiveFormats` only inspects `sel.anchorNode` (reporting false when range wraps outer tags); and partial unwrapping inside existing `<mark>`/`<code>`/`<strong>` removes formatting outside the selected slice.

## What Changes
- **Handle-scoped card dragging & document-level mouseup toolbar sync** (`[ISSUE-01]`): Arm HTML5 card dragging exclusively from the card drag grip handle, and sync the floating format toolbar on document `mouseup` (when pointer-down originated in the editor) and `dblclick`.
- **Synthesized italic typography for bundled fonts** (`[ISSUE-02]`): Enable `font-synthesis: style weight;` on `.vk-memo-editor` so `<em>`/`<i>` and `<blockquote>` render unmistakable slant on both Chinese and English glyphs.
- **Race-free selection restoration for link insertion** (`[ISSUE-03]`): Clone the saved range prior to calling `el.focus()` and guard `selectionchange` with `isRestoringRangeRef` so link confirmation reliably wraps the selected text.
- **Focused typing carrier preservation** (`[ISSUE-04]`): Keep active inline typing carriers (`<code>\u200B</code>`, `<mark>\u200B</mark>`, etc.) intact in focused DOM while returning empty storage HTML until real text is typed, and strip redundant `\u200B` once non-empty.
- **Lossless top-level block segmentation for checklist conversion** (`[ISSUE-05]`): Segment both leading/interstitial bare inline lines and block tags in `convertMemoHtmlChecklistMode` so zero lines are dropped.
- **Cohesive L2 semantic Range formatting engine (`src/utils/memoInlineRange.ts`)** (`[ISSUE-06]`): Replace `execCommand` formatting calls with deterministic semantic DOM Range wrapping, partial-selection boundary splitting (for both toggle-off and `清除格式`), and intersecting-text-node active format detection; also flush debounced memo saves on view unmount.

## Impact
- Affected specs: `memo-editing-reliability` (ADDED)
- Affected code (planned for Gate 2 approval):
  - `src/utils/memoInlineRange.ts` (new cohesive L2 DOM Range formatting primitive)
  - `src/utils/memoRichContent.ts`
  - `src/styles/globals.css`
  - `src/components/tasks/MemoWysiwygEditor.tsx`
  - `src/components/tasks/MemoBoard.tsx`
  - `src/components/TasksView.tsx`
  - `scripts/test-memo-rich-editor.mjs`
