# Tasks

## Gate 2

- [x] **G1** RTM and issue ledger for [ISSUE-MM-01..05] (`rtm-gate1.md`).
- [x] **G2** Proposal, design, spec and this task list; record change/keep lists.
- [x] **G3** User approval of Gate 2 (received 2026-12-19: `执行`).

## Implementation (one focus at a time)

- [x] **M1** [ISSUE-MM-01] Enforce same-width line derivation in `getNodeDimensions` and raise default natural max width through injected L1 policy (800); remove the `truncate` display path in `MindMapNodeCard.tsx` so titles always wrap.
- [x] **M2** [ISSUE-MM-02] Add `Shift+Enter` hint to the inline editor (title/placeholder, minimal text); confirm manual breaks persist and render in display state.
- [x] **M3** [ISSUE-MM-03] Make editing height follow the draft's real wrapped line count at the editor's actual width, including mid-edit rewrap when fixed width applies; verify no draft text is clipped by `overflow-hidden`.
- [x] **M4** [ISSUE-MM-04] Add selected-node width drag handle(s) in `MindMapNodeCard.tsx` (right edge / bottom-right corner), drag preview local, commit on release by patching existing `style.fixedWidth` through the canvas; clamp via the same L1 policy. `MindMapCanvas.tsx` gets prop wiring only.
- [x] **M5** [ISSUE-MM-05] Derive expanded-note height from note content in layout; card preview shows full note text (or an explicit expand affordance that reveals it in place); note popover editor/preview grow with content and stay manually resizable.
- [x] **M6** Add `getNodeDimensions` fixtures (long text, explicit breaks, fixed widths, note height) to `scripts/test-mindmap-engines.mjs`; run mindmap + docs-ai harness tests, `pnpm check`, `openspec validate --strict`.
- [x] **M7** Closure: per-issue verification table, `git diff --check`, commit. In-app visual acceptance (CDP/editor richness gate) remains a manual/reviewer step and is recorded as such, not claimed by unit tests.

## Change list (authorized, pending G3)

- `src/components/mindmap/styleEngine.ts`: width policy constants/clamp moved to a single L1 policy definition consumed by layout and canvas (bounds values only; no new persisted shape).
- `src/components/mindmap/layout.ts`: `getNodeDimensions` consumes injected bounds + note policy; same-width line derivation for natural/edit/fixed widths.
- `src/components/mindmap/MindMapNodeCard.tsx`: display-state wrapping (remove `truncate` path), editor hint, selected-node width handle, full-note preview slot.
- `src/components/mindmap/MindMapCanvas.tsx`: pass policy and `onPatchNodeFixedWidth`-style callback down to `NodeCardItem` (wiring only).
- `src/components/mindmap/MindMapPopovers.tsx`: note editor/preview grow with content.
- `scripts/test-mindmap-engines.mjs`: new dimension fixtures.

## Keep-as-is list

- Existing `style.fixedWidth` field and style-panel numeric entry (still available; panel keeps working with the new clamp).
- `Enter` commit / `Shift+Enter` newline semantics, IME composition guards, `trim()` save behavior.
- Zone, callout, summary, boundary resize behavior (untouched).
- Outliner single-line `<input>` (deferred to a separate change).
- Docs AI harness (Phase A) and all non-mindmap modules.
