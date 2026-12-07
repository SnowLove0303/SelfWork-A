## 1. L1 Types & L2 Pure Task / Memo Engines
- [x] 1.1 Extend `src/types/tasks.ts` with backward-compatible `TaskList`, `TaskSubtask`, `TaskSmartViewId`, `TasksStorageData`, optional `TaskItem` fields (`listId`, `notes`, `subtasks`, `tags`), and L1 `TASK_LIST_COLOR_SPECS`.
- [x] 1.2 Create pure L2 engines `src/utils/tasksEngine.ts` and `src/utils/memoChecklist.ts` with deterministic unit tests in `scripts/test-tasks-engine.mjs`, and wire `test-tasks-engine.mjs` into `package.json` `test:unit`.
- [x] 1.3 Add lossless V2 storage ACL (`loadTasksStorage`, `saveTasksStorage`, automatic legacy `tasks` migration) in `src/services/db.ts`.

## 2. L4 Cohesive Multi-List & Memo Synergy UI
- [x] 2.1 Create `src/components/tasks/TaskListsSidebar.tsx` (smart views `今日聚焦` / `全部待办` / `已完成`, custom lists CRUD, semantic colors, live counts, HTML5 task drop-to-move, collapse toggle).
- [x] 2.2 Create `src/components/tasks/TaskItemRow.tsx` (single-line collapsed tile with concise metadata chips, double-click inline title edit, expandable accordion for subtasks CRUD, due-date presets/picker, list switcher, and notes).
- [x] 2.3 Upgrade `src/components/tasks/TasksPanel.tsx` (collapsible sidebar toggle, current list/smart-view header, quick-capture inline syntax parsing with subtle active token chips, drag-out for both reorder and cross-list drop).
- [x] 2.4 Upgrade `src/components/tasks/MemoBoard.tsx` (one-click `转为待办`, portable Markdown `- [ ]` interactive checklist mode toggle, compact search & theme-color filter strip) and orchestrate full 3-pane layout + toast feedback in `src/components/TasksView.tsx`.

## 3. Verification, Visual Audit & Desktop Build
- [x] 3.1 Run `pnpm check` (including `test-tasks-engine.mjs`), `pnpm build`, `pnpm run verify:geometry` (21/21), `check-ui-slop.mjs`, `check-anti-hardcoding.mjs`, and `openspec validate 2026-12-07-multi-list-tasks-and-memo-synergy --strict`.
- [x] 3.2 Run live browser interactive & visual audit verifying multi-list CRUD, quick-capture syntax, subtask accordion + due dates, memo checklist + memo-to-task conversion, and reload persistence, then inspect final screenshots directly.
- [x] 3.3 Commit verified changes, rebuild Tauri release executable (`pnpm tauri build --no-bundle`), sync `SelfWork.exe` & `玄枢.exe` (or notify if running lock exists), and deliver 1:1 verification ledger.
