# Design: Discoverable List Context Menu & Dynamic Fallback-List Invariant

## 1. Root Cause Trace (`[ISSUE-01]` & `REQ-01`)
1. `TaskListsSidebar.tsx` hid edit/delete icons behind `hidden group-hover:flex` on custom rows only, with zero `onContextMenu` handler and zero `⋮` indicator on active rows.
2. `tasksEngine.ts` previously hardcoded `DEFAULT_TASK_LIST_ID` (`'list-inbox'`) as undeletable and resurrected it inside `normalizeTasksStorage` whenever absent.

## 2. Three-Way Architecture Separation & Class A–D Classification
| Layer | Role | Artifact | Boundary Rule |
| --- | --- | --- | --- |
| **L1 (Color Catalog)** | 6 semantic list colors (`TASK_LIST_COLOR_SPECS`) | `src/types/tasks.ts` (unchanged!) | Reused directly as 1-click popover swatches |
| **L2 (Pure Domain Engine)** | Dynamic fallback resolver (`resolveFallbackListId`), flexible `deleteTaskListSafely` (`lists.length >= 2`), direct `setTaskListColorInStorage`, non-resurrecting `normalizeTasksStorage` | `src/utils/tasksEngine.ts`, `scripts/test-tasks-engine.mjs` | **Class D** — replaces hardcoded `'list-inbox'` dependency with the true cardinality invariant `lists.length >= 1` |
| **L4 (Interactive Menus & Undo)** | Fixed viewport-clamped context/`⋮` popover in `TaskListsSidebar.tsx`, dynamic fallback resolution in `TasksPanel.tsx` / `TaskItemRow.tsx` / `TasksView.tsx`, 5-second Undo toast | `TaskListsSidebar.tsx`, `TasksPanel.tsx`, `TaskItemRow.tsx`, `TasksView.tsx` | Zero overflow clipping inside scrollable sidebar (`fixed` popover with viewport clamping) |

## 3. Axiom 85 Four-Dimensional Universality Justification
1. **Context Stripping**: Maintaining a non-empty list set (`lists.length >= 1`) with automatic fallback inheritance when the active fallback entity is removed is a pure collection invariant independent of list names or IDs.
2. **Non-Externalizability**: Enforcing task re-homing, fallback promotion, and reload non-resurrection across arbitrary list IDs requires deterministic L2 state-transition logic.
3. **Universal Invariants**:
   - `lists.length >= 1` after every state transition and normalization.
   - Exactly one list holds `isDefault === true` after normalization/deletion.
   - `totalTasksAfter === totalTasksBefore` across every list deletion.
   - `undo(delete(S))` restores `S` with 100% fidelity.
4. **>= 2 Orthogonal Verification Scenarios**:
   - Scenario 1: Deleting a custom list (tasks move to default list) vs deleting the original default list (tasks move to remaining list, remaining list promoted to default, reload does NOT resurrect deleted list) vs blocking deletion of the sole last list.
   - Scenario 2: Live browser verification of right-click context menu, active-row `⋮` menu, direct color swatch selection, renaming the default list, deleting a list, clicking `撤销`, and verifying `pnpm run verify:geometry` 21/21 pass.

## 4. Concrete Input / Determination / Output Examples (Axiom 92)
- **Positive Example (Delete Original `收集箱` When `项目推进` Exists)**:
  - Input: `lists = [收集箱(default, 2 tasks), 项目推进(1 task)]`; user right-clicks `收集箱` -> clicks `删除清单`.
  - Determination: `lists.length === 2 >= 2` -> allowed; `项目推进` inherits `isDefault = true`, 2 tasks move to `项目推进`, snapshot saved for 5s Undo.
  - Output: `收集箱` disappears cleanly (does NOT resurrect on reload), `项目推进` shows 3 tasks, bottom toast displays `已删除「收集箱」，2 项任务已迁至「项目推进」 [撤销]`.
- **Orthogonal Example (Click `撤销` Within 5 Seconds)**:
  - Input: User clicks `[撤销]` in the toast banner.
  - Determination: Restores `previousStorage` snapshot atomically to state + `localStorage` + SQLite.
  - Output: `收集箱` and its original 2 tasks are restored cleanly.
- **Boundary / Counter-Example (Only 1 List Left)**:
  - Input: `lists = [项目推进]`; user opens `⋮` or right-click menu.
  - Determination: `lists.length <= 1` -> `canDelete = false`.
  - Output: `删除清单` renders disabled with tooltip `至少保留一个清单`, protecting against empty state.
