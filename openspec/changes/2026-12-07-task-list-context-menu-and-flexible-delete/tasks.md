## 1. `[ISSUE-01]` & `REQ-01` L2 Dynamic Fallback Invariant & Unit Tests
- [x] 1.1 Generalize `src/utils/tasksEngine.ts` (`resolveFallbackListId`, `setTaskListColorInStorage`, non-resurrecting `normalizeTasksStorage`, flexible `deleteTaskListSafely` allowing deletion of any list when `lists.length >= 2`) and expand `scripts/test-tasks-engine.mjs`.

## 2. `[ISSUE-01]` & `REQ-01` Discoverable Context / `⋮` Menu & Lossless Undo
- [x] 2.1 Upgrade `src/components/tasks/TaskListsSidebar.tsx` with right-click context menu (`onContextMenu`), active-row visible `⋮` menu button, direct 6-color dot picker, rename for all lists, and disabled last-list delete guard.
- [x] 2.2 Wire dynamic `resolveFallbackListId`, `onSetListColor`, and 5-second `[撤销]` toast restoration in `src/components/TasksView.tsx`, `src/components/tasks/TasksPanel.tsx`, and `src/components/tasks/TaskItemRow.tsx`.

## 3. Verification, Visual Audit & Desktop Build
- [x] 3.1 Run `pnpm check`, `pnpm build`, `pnpm run verify:geometry` (21/21), `check-ui-slop.mjs`, `check-anti-hardcoding.mjs`, and `openspec validate 2026-12-07-task-list-context-menu-and-flexible-delete --strict`.
- [x] 3.2 Run live browser audit verifying right-click menu, active-row `⋮` menu, renaming original default list, deleting original default list + reload non-resurrection, Undo recovery, and last-list delete disabled guard.
- [x] 3.3 Commit verified changes, rebuild Tauri release binary (`pnpm tauri build --no-bundle`), sync `SelfWork.exe` & `玄枢.exe` (or notify if running), and deliver 1:1 verification ledger.
