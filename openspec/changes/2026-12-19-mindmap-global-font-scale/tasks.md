# Tasks

## Gate 2

- [x] **G1** RTM and issue ledger for [ISSUE-FS-01] (`rtm-gate1.md`), incl. user ruling: display-scale option B (proportional, stored per map, node data untouched).
- [x] **G2** Proposal, design, spec and this task list; record change/keep lists.
- [x] **G3** Gate 2 approved by user (recommended option B, 2026-12-19).

## Implementation (one focus at a time)

- [x] **F1** [ISSUE-FS-01] Schema + policy: `globalFontScale?: number` on `MindMapDocument`/`MindMapSheet`; bounds policy constant + clamp helper beside `DEFAULT_NODE_WIDTH_POLICY` in `styleEngine.ts`.
- [x] **F2** Engine: thread `fontScale` through layout dimension context into `getNodeDimensions` (same path as `expandAllNotes`); card/editor resolve effective size from the same point; fixtures (scale 1 regression, 1.5 growth, clamp, NaN/absent → 1).
- [x] **F3** Host + UI: `updateActiveDocConfig` wiring in `MindMapView.tsx`; canvas control beside zoom (load `ui-ux-design-engineering` skill first per constitution Layer 3.3); mindmap-engines suite + `pnpm check` green.
- [x] **F4** Closure: per-issue verification table, `git diff --check`, geometry/mindmap verify gates if toolbar touched, commit. In-app visual acceptance recorded separately (browser), not claimed by unit tests alone.

## Change list (authorized, pending G3)

- `src/types/mindmap.ts`: `globalFontScale?: number` on document + sheet.
- `src/components/mindmap/styleEngine.ts`: scale policy bounds + clamp helper (SSOT).
- `src/components/mindmap/layout.ts`: `fontScale` in dimension context, applied at font-size resolution.
- `src/components/mindmap/MindMapNodeCard.tsx`: effective size from the same resolution point (incl. editor path).
- `src/components/mindmap/MindMapCanvas.tsx`: prop threading only.
- `src/components/MindMapView.tsx`: read field, pass to both canvas surfaces, persist via `updateActiveDocConfig`; canvas control UI.
- `scripts/test-mindmap-engines.mjs`: scale fixtures.

## Keep-as-is list

- Per-node `fontSize` storage, format-panel font-size presets, depth defaults 16/14/12.
- Canvas zoom/pan behavior and viewport policy.
- Outliner, pitch, gantt views (scale is canvas-only).
- Import/export codecs; boundary/callout/relationship label sizes.
