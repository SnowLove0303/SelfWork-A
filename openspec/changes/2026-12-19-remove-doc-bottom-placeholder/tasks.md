# Tasks

## Gate 2

- [x] **G1** RTM and issue ledger for [ISSUE-DOC-01] (`rtm-gate1.md`), incl. user ruling: full removal (not a transparent click area).
- [x] **G2** Proposal, design, spec and this task list; record change/keep lists.
- [x] **G3** Gate 2 approved by user (recommended option, 2026-12-19).

## Implementation (one focus at a time)

- [x] **D1** [ISSUE-DOC-01] Delete the bottom placeholder `<button>` in `src/components/docs/editor/BlockEditor.tsx` (incl. the `py-10 mt-6` footprint and its comment); keep `BacklinksPanel` and the `!loading` guard.
- [x] **D2** Run docs-relevant suites (`pnpm check`, incl. Docs AI harness regression), `openspec validate --strict`; source-scan confirms the placeholder text is gone and `handleInsertBelow` still has callers.
- [x] **D3** Closure: per-issue verification table, `git diff --check`, commit. In-app visual acceptance recorded separately (browser), not claimed by unit tests alone.

## Change list (authorized, pending G3)

- `src/components/docs/editor/BlockEditor.tsx`: delete the bottom placeholder button element only.

## Keep-as-is list

- `BacklinksPanel` rendering and its `!loading` hide rule.
- `handleInsertBelow` logic and all block-level insertion paths (Enter, block menu, slash menu).
- Empty-document first-line hint.
- All other views and editors.
