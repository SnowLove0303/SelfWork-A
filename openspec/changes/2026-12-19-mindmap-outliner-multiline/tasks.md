# Tasks

## Gate 2

- [x] **G1** RTM and issue ledger for [ISSUE-OL-01..04] (`rtm-gate1.md`).
- [x] **G2** Proposal, design, spec and this task list; record change/keep lists.
- [ ] **G3** User approval of Gate 2 (required before any source edit). Note: the user's `执行` authorized Gate 1 filing plus real-machine acceptance; Gate 2 source edits still await explicit approval unless the user confirms construction here.

## Implementation (one focus at a time)

- [ ] **O1** [ISSUE-OL-01/02] Replace the outliner title `<input>` with an auto-growing `<textarea>` (`.vk-inline-editor`, wrapping classes); row container aligns to top; `Shift+Enter` inserts newline instead of adding a child; keep `Tab`/`Shift+Tab`/`Enter` semantics and `pendingFocusId` focus; add IME-composition guard on Enter handling.
- [ ] **O2** [ISSUE-OL-03] At the host write boundary, derive the document title from the root title's first line only; node titles keep their breaks.
- [ ] **O3** [ISSUE-OL-04] Run outliner-relevant suites (`scripts/test-mindmap-engines.mjs`, `pnpm check`), `openspec validate --strict`; verify no regression in indent/add-next/focus paths by browser acceptance if available.
- [ ] **O4** Closure: per-issue verification table, `git diff --check`, commit. In-app visual acceptance recorded separately (browser subagent), not claimed by unit tests alone.

## Change list (authorized, pending G3)

- `src/components/mindmap/MindMapOutlinerView.tsx`: textarea row editor, top-aligned rows, `Shift+Enter` newline, IME guard, ref type update.
- `src/components/MindMapView.tsx`: first-line derivation for document title at `handleUpdateTitle` (`updatedTitle` site only).

## Keep-as-is list

- Canvas editor and layout (`layout.ts`, `MindMapNodeCard.tsx`, `MindMapCanvas.tsx`) — untouched by this change.
- Title storage format and import/export codecs.
- Outliner toolbar, search filter, drag reorder, badges, and popover entry points.
- `Enter` add-next-sibling and `Tab` indent semantics.
