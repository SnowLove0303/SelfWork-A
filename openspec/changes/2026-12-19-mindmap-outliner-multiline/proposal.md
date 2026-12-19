# Change: MindMap Outliner Multiline Titles

- **Status**: Gate 1 and Gate 2 approved by user; implemented and browser-verified (2026-12-19, `localhost:1420`, OL-01..04 all PASS; see `closure.md`). Baseline `022f7d8`.
- **Gate 1 record**: `openspec/changes/2026-12-19-mindmap-outliner-multiline/rtm-gate1.md`.
- **Baseline**: `69d0827`.
- **Scope**: [ISSUE-OL-01..04] only — outliner title rows wrap long text, allow manual line breaks, keep cross-view newline consistency, and preserve existing keyboard navigation. No new persisted fields; titles keep storing `\n` as-is.

## Why

The canvas gained wrapping titles and `Shift+Enter` line breaks in `2026-12-19-mindmap-node-text-resize`, but the outliner still edits every title in a single-line `<input>`: long titles are swallowed horizontally, pasted newlines are lost, and `Shift+Enter` means "add child" there while it means "newline" on the canvas. The same user-visible defect therefore survives in the second editing surface.

## What Changes

- Outliner title rows use a multiline-capable inline editor (`<textarea>`) with the existing `.vk-inline-editor` styling, so long titles wrap inside the row and the row grows with content; the list scrolls as a whole.
- `Shift+Enter` inserts a newline in the outliner, matching canvas semantics. The outliner's former "add child" shortcut is removed there; the inline "+" button still adds a child.
- `Tab` / `Shift+Tab` indent/outdent, `Enter` add-next-sibling, and the `pendingFocusId` focus hand-off are preserved.
- Root-title multi-line input is allowed in the row, but the document title derived from it at the host write boundary takes only the first line.

## Deliberately Deferred

- Canvas-side behavior is untouched (its `Shift+Enter` already inserts a newline).
- No change to title storage, import/export codecs, or numbering.
- No drag-reorder or row-height locking work.
