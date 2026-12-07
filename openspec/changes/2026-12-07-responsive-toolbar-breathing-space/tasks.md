## 1. `[ISSUE-01]` L1 Tokens & L2 Generic Toolbar Density Primitive
- [x] 1.1 Define unified stage breathing-gutter tokens (`--stage-gutter-x: 24px`, `--split-gutter-x: 20px`) in `src/styles/globals.css`.
- [x] 1.2 Create pure L2 layout solver `src/utils/toolbarDensity.ts` (`resolveToolbarDensity`, `computeElasticSlotWidth`) with zero business literals, and verify with deterministic unit tests in `scripts/test-toolbar-density.mjs`.

## 2. `[ISSUE-01]` Quick Launcher Progressive Toolbar & Breathing Space Fix
- [x] 2.1 Replace outdated `< 740` binary flag and viewport `md:w-44` search input in `src/components/LauncherDashboard.tsx` with declarative L1 density policy (`comfortable` / `compact` / `tight`), container-computed elastic search width, `tight`-tier overflow tools popover (`更多工具`), narrow-safe multi-select bar, and unified `px-6` right breathing space across header and card canvas.

## 3. `PROP-01` Cross-Module Right Breathing Space Parity
- [x] 3.1 Upgrade `src/components/tasks/TasksPanel.tsx` and `src/components/tasks/MemoBoard.tsx` with container-aware compact header tier and unified `px-5` right breathing gutter (zero overflow down to `340px` / `260px`).
- [x] 3.2 Upgrade `src/components/mindmap/MindMapPartitionView.tsx` with container-aware elastic search width, truncating partition title, and unified `px-6` right breathing gutter (zero overflow down to `460px`).
- [x] 3.3 Upgrade `src/components/DocsView.tsx` and `src/components/docs/database/TableDatabaseView.tsx` with flex-safe `min-w-0` breadcrumbs/tabs, container-aware action compaction, and unified `px-6` right breathing gutter.

## 4. Verification, Visual Audit & Desktop Build
- [x] 4.1 Run `node scripts/test-toolbar-density.mjs`, `node scripts/test-launcher-grouping.mjs`, `pnpm check`, `pnpm build`, `check-ui-slop.mjs`, `check-anti-hardcoding.mjs`, and `openspec validate 2026-12-07-responsive-toolbar-breathing-space --strict`.
- [x] 4.2 Run live browser visual & geometry verification across `960x720`, `1120x720`, `1280x840`, and `1600x900` viewports (checking all 4 modules for `scrollWidth <= clientWidth` and measured right breathing space `>= 20px`/`24px`).
- [x] 4.3 Commit verified changes, rebuild Tauri release executable (`pnpm tauri build --no-bundle`), sync `玄枢.exe` and `SelfWork.exe` (or notify if running lock exists), and deliver 1:1 verification ledger.
