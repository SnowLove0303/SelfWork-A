# Tasks: Compare 2D Depth & Sibling Folder Navigation (`2026-12-19-compare-depth-sibling-folder-nav`)

> Single-focus lock: only one task may be `[-]` at a time. Awaiting Gate 2 approval before starting T1. Baseline HEAD `66c6458`.

- [x] **T1** [REQ-CMP-NAV-01/02]: Add `normalizeDirPathKey`, `resolveSiblingFolders`, and `resolveChildDrillTarget` in `src/utils/folderQueueEngine.ts`, and extend `ExplorerPaneSlotState` in `src/types/compare.ts`. Verify: `pnpm exec tsc --noEmit`.
- [x] **T2** [REQ-CMP-NAV-01/02]: Wire parent-sibling resolution, remembered child drill-down (`↑` / `↓`), and sibling folder stepping (`◀` / `▶` / jump) in `src/components/CompareView.tsx` (race-safe via `explorerNavSeqRef`). Verify: `pnpm exec tsc --noEmit`.
- [x] **T3** [REQ-CMP-NAV-01/02]: Add compact `↑ / ↓ / ◀ k/N ▶` 2D depth+sibling controls & sibling jump popover in `src/components/compare/CompareExplorerSidebar.tsx` and compact sibling steppers in `src/components/compare/ComparePane.tsx`. Verify: `pnpm check && pnpm build`.
- [x] **T4** [REQ-CMP-NAV-01/02]: Add unit tests in `scripts/test-compare-engines.mjs` and live CDP E2E probe in `scripts/verify-compare.mjs`; run `pnpm check`, `pnpm build`, `pnpm run verify:compare`, `pnpm run verify:geometry`, and independent `/ortho-audit`. Verify: reviewer APPROVED + all gates exit 0.
- [x] **T5** [REQ-CMP-NAV-01/02]: Write `closure-report.md` and run `openspec validate 2026-12-19-compare-depth-sibling-folder-nav --strict` exit 0; confirm delivery/packaging next steps with user.
