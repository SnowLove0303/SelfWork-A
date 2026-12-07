# Change: Task List Context Menu, Visible Active Actions, Flexible Rename/Delete & Undo

## Why
User feedback («清单分区没有删除功能吗») exposed two concrete usability & flexibility flaws (`[ISSUE-01]` & `REQ-01`):
1. **Low-Discoverability Hover-Only Actions (`[ISSUE-01]`)**: Delete and rename icons on custom task lists were hidden behind hover-only 12px glyphs with no right-click context menu and no visible `⋮` button on the active list row, making deletion appear missing.
2. **Rigid Default-List Lock (`REQ-01`)**: The initial `收集箱` list blocked renaming and deletion even when multiple custom lists existed, and `normalizeTasksStorage` hardcoded `DEFAULT_TASK_LIST_ID` resurrection.

## What Changes
- **Option A — High-Discoverability Context & `⋮` Menu + Lossless Undo (`[ISSUE-01]`)**:
  - Add right-click context menu (`onContextMenu`) AND an always-visible `⋮` menu button on the active list row (hover-revealed on inactive rows) in `TaskListsSidebar.tsx`.
  - Provide direct 1-click actions inside the popover menu: `重命名`, direct 6-dot semantic color picker (replacing blind cycling), and `删除清单` (disabled with tooltip only when `lists.length <= 1`).
  - Add a 5-second `撤销` button inside the bottom toast banner in `TasksView.tsx` restoring the exact prior `TasksStorageData` snapshot on click.
- **Option B — Rename Any List & Delete Any List While `lists.length >= 2` (`REQ-01`)**:
  - Generalize L2 `src/utils/tasksEngine.ts` (`resolveFallbackListId`, `normalizeTasksStorage`, `deleteTaskListSafely`, `setTaskListColorInStorage`) so the true structural invariant is `lists.length >= 1` with dynamic fallback inheritance (deleting the current fallback list promotes the first remaining list to `isDefault: true` and migrates all member tasks cleanly without resurrecting deleted lists on reload).
  - Update `TasksPanel.tsx`, `TaskItemRow.tsx`, and `TasksView.tsx` to resolve fallback list IDs dynamically via `resolveFallbackListId(lists)`.
  - Expand `scripts/test-tasks-engine.mjs` to test renaming/deleting the original default list, dynamic fallback inheritance, reload non-resurrection, and last-list deletion guard.

## Impact
- **Affected Specs**: `task-list-management` (new delta capability spec).
- **Affected Files** (authorized only after Gate 2 approval):
  - L2 Engine + Unit Tests: `src/utils/tasksEngine.ts`, `scripts/test-tasks-engine.mjs`
  - L4 Views: `src/components/tasks/TaskListsSidebar.tsx`, `src/components/tasks/TasksPanel.tsx`, `src/components/tasks/TaskItemRow.tsx`, `src/components/TasksView.tsx`
- **Data Safety**: 100% backward-compatible with `sw_tasks_storage_v2`; zero data loss on list deletion + instant 1-click Undo.
