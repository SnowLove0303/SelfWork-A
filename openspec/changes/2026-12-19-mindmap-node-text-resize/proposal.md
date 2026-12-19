# Change: MindMap Node Text Wrapping and Free Resize

- **Status**: Gate 1 approved by user (2026-12-19, five rulings in `rtm-gate1.md` §8); Gate 2 pending approval.
- **Gate 1 record**: `openspec/changes/2026-12-19-mindmap-node-text-resize/rtm-gate1.md`.
- **Baseline**: `7ee3f78`.
- **Scope**: [ISSUE-MM-01..05] only — long-title display wrapping, discoverable manual line breaks, edit box growth, node width drag-resize, full note visibility. No new width field; reuse existing `style.fixedWidth`.

## Why

Long titles are truncated by a CSS `truncate` path in display state, newlines typed with `Shift+Enter` are saved but invisible under the default single-line layout, and node width can only be changed by typing a number in the style panel. The note has the same shape of problem: a two-line preview clamped on the card and fixed-height fields in the popover. Users experience this as "content cannot be seen, the box cannot stretch, everything is cut off".

## What Changes

- Display titles always wrap (`whitespace-pre-wrap break-words`); the truncation path is removed so a long title is fully visible inside a node whose height is derived from layout.
- The inline editor shows a `Shift+Enter` hint (placeholder/title, minimal text) so manual line breaks are discoverable; editing height is driven by the draft's real line count.
- `getNodeDimensions` receives the fixed-width bounds as injected policy (L1), not hardcoded `480`/`600` literals in layout; default max width is raised to 800 by the policy.
- A selected node shows a drag handle (right edge and/or bottom-right corner, following the existing image-resize handle pattern in `MindMapNodeCard.tsx`); dragging writes back `fixedWidth` clamped by the same policy on release. Height keeps following wrapped line count.
- `expandAllNotes` note preview on the card shows the full note (height derived in layout, not a fixed `line-clamp-2` / `34px` allowance); the note popover editor/preview fields grow with content and remain manually resizable.

## Deliberately Deferred

- Pixel-level Xmind constants (REA runtime route remains blocked; see `rtm-gate1.md` §3). Construction follows Xmind public behavior; constants are backfilled after a later measurement pass.
- Outliner view (`MindMapOutlinerView.tsx`) still uses a single-line `<input>` for titles; converting it to a multiline editor is a separate change unless Gate 2 approval explicitly adds it.
- Per-node height locking (ruled out at Gate 1): height is never stored.
- Zone/callout resize behavior: untouched.
