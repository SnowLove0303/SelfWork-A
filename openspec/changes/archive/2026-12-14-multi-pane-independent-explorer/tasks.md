## 1. Specification & L1/L2 Engine
- [x] 1.1 Validate OpenSpec delta strictly with `openspec validate 2026-12-14-multi-pane-independent-explorer --strict`
- [x] 1.2 Extend `src/types/compare.ts` with `ExplorerPaneSlotState` and backward-compatible P2 persistence fields (`paneExplorerDirs`, `explorerDualMode`)
- [x] 1.3 Add pure per-pane Explorer slot management and P2 normalization helpers in `src/utils/compareSessionEngine.ts` and cover them in `scripts/test-compare-engines.mjs`

## 2. Multi-Pane Independent Explorer & Pane Inline Address Bar
- [x] 2.1 Refactor `CompareView.tsx` from single `explorerDir` state to per-pane `explorerSlotsByPaneId`, guarded async `navigateExplorerDirForPane(paneIdx, dirPath)`, and `syncExplorerDirToAllPanes(dirPath)`
- [x] 2.2 Upgrade `CompareExplorerSidebar.tsx` with `栏 1..栏 N` directory tabs, `拆分双树` split mode toggle, `同步全栏` action, and single reusable `ExplorerSlotPanel` component
- [x] 2.3 Upgrade `ComparePane.tsx` Row 2 with an always-visible inline editable path input (`pane-inline-path-input-<id>`) + folder picker button alongside `< 1/N >` while preserving existing `data-testid`s and narrow-width overflow safety

## 3. Verification, Audit & Release
- [x] 3.1 Extend `scripts/verify-compare.mjs` to test `栏 1` vs `栏 2` independent directories, `拆分双树`, inline pane path input, and P2 reload persistence
- [x] 3.2 Run unit tests, `pnpm check`, `cargo test --quiet`, `pnpm build`, `node scripts/verify-compare.mjs`, `pnpm run verify:geometry`, scoped `check-ui-slop.mjs`, and visual screenshot + live `browser` verification
- [x] 3.3 Archive OpenSpec change, rebuild Windows NSIS + portable `.exe`, sync root `玄枢.exe`/`SelfWork.exe`/`SelfWork-Setup.exe` & `output/release/`, push `main` + `v1.0.0`, and update GitHub Release
