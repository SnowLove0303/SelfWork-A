# Tasks: 2026-12-14-compare-minimal-ui-scroll-resizers

## Ordered Atomic Task Queue
- [x] **T1 (`[ISSUE-03]`, `[ISSUE-04]`): L1 Layout Policy & L2 `splitLayoutEngine.ts` + L3 Migration**
  - Update `formatRegistry.ts` (`双栏 | 三栏 | 四栏`, mapping `'4-cols'` -> `'2x2-grid'`).
  - Create pure L2 `src/utils/splitLayoutEngine.ts` + expand `scripts/test-compare-engines.mjs` with proportional conservation, clamping, keyboard nudge, 2/3/2x2, and 5-pane blind schema tests.
  - Normalize legacy `'4-cols'` cleanly in `src/utils/compareSessionEngine.ts`.
- [x] **T2 (`[ISSUE-02]`): High-Visibility Scrollbars (`"滑动框"`) Across All Document Viewports**
  - Define high-contrast `.vk-compare-scroll` vertical/horizontal scrollbar tokens and track/thumb rules in `src/styles/globals.css` (Dark & Light calibrated).
  - Apply `.vk-compare-scroll` to `ComparePdfView.tsx`, `CompareDocxView.tsx`, `CompareDocumentBody.tsx`, `CompareTabularView.tsx`, and `CompareExplorerSidebar.tsx`, ensuring both axes remain unobstructed when overflowing or zoomed.
- [x] **T3 (`[ISSUE-01]`): Unified Single-Row Pane Header & Zero Extra Horizontal Bars**
  - Refactor `ComparePane.tsx` into a single aligned `38px` header bar, folding path input / folder picker / pinned-recent dirs / subdirs toggle cleanly into the clickable Path Popover (keeping direct input card inside empty panes).
  - Remove redundant horizontal sub-bars inside `ComparePdfView.tsx` and `CompareDocumentBody.tsx` (lifting PDF page stepper + mode selector into the pane header / popover controls) so mixed-format panes align cleanly.
- [x] **T4 (`[ISSUE-03]`): Multi-Axis Boundary Dragging (`2-cols`, `3-cols`, `2x2-grid`, Explorer) & Native HWND Drag Safety**
  - Extend `PanelResizeHandle.tsx` with `orientation?: 'vertical' | 'horizontal'`.
  - Wire full proportional boundary splitters across `2-cols`, `3-cols`, and `2x2-grid` (col + row + center handles, double-click reset, keyboard adjust) in `CompareView.tsx`, persisting split weights cleanly and hooking active drag state into `nativeSuspended`.
- [x] **T5 (Full Gate Verification, Archive & Release Sync)**
  - Run `pnpm check`, `cargo test --quiet`, `pnpm build`, `node scripts/verify-compare.mjs`, `pnpm run verify:geometry`, `check-ui-slop.mjs`, and `/ortho-audit`, inspect visual screenshots, update `CHANGELOG.md`, archive OpenSpec, rebuild NSIS & portable EXEs, push git & update Release `v1.0.0`.
