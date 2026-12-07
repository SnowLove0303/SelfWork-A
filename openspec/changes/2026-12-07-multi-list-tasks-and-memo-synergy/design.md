# Design: Multi-List Tasks, Lightweight Details & Memo Synergy

## 1. Persistence Strategy & Zero-Loss Migration
Reading `src-tauri/src/db.rs` confirmed that the legacy `tasks` table stores 8 flat columns while `app_settings` (`db_get_setting` / `db_set_setting`) already serves as the canonical structured JSON store for MindMap V2 (`sw_mindmap_storage_v2`) and Launcher V2 (`sw_launcher_storage_v2`).
- **Tasks V2 Store**: Persist `TasksStorageData` (`{ lists, activeScope, tasks }`) under SQLite `app_settings["sw_tasks_storage_v2"]` + `localStorage["selfwork_tasks_storage_v2"]`.
  - First-time load reads `sw_tasks_storage_v2`; if absent, loads legacy tasks via `loadTasks()`, wraps them into protected default list `list-inbox` (`收集箱`), and writes V2 atomically. Zero Rust schema migrations, zero data loss!
- **Portable Memo Checklists**: Store checklist items as standard Markdown task lines (`- [ ] ...` / `- [x] ...`) directly inside `MemoItem.content`. Zero changes needed to SQLite `memos` table, 100% readable when copied or exported.

## 2. Three-Way Architecture Separation & Class A–D Classification
| Layer | Role | Artifact | Boundary Rule |
| --- | --- | --- | --- |
| **L1 (Declarative Schema & Color Catalog)** | Extended `TaskItem`, `TaskList`, `TaskSubtask`, `TasksStorageData`, `TASK_LIST_COLOR_SPECS` | `src/types/tasks.ts` | Semantic list colors & smart view definitions live strictly as L1 data |
| **L2 (Pure Domain Engines)** | Quick-capture parser, list CRUD & safe dissolution, smart-view filtering, due-date classifier, memo-to-task extractor, Markdown checklist parser/toggler, memo filter | `src/utils/tasksEngine.ts`, `src/utils/memoChecklist.ts`, `scripts/test-tasks-engine.mjs` | **Class D** — pure functions, zero DOM/React/DB imports, zero business/user-specific literals, unit-tested in `pnpm check` |
| **L3 (Storage ACL)** | V2 hydration, legacy-to-V2 lossless migration, debounced + atomic persistence | `src/services/db.ts` | Applies `normalizeTasksStorage` on load/save |
| **L4 (Cohesive UI Views)** | Collapsible/resizable `TaskListsSidebar`, accordion `TaskItemRow`, `TasksPanel`, enhanced `MemoBoard`, 3-pane `TasksView` | `src/components/TasksView.tsx`, `src/components/tasks/*.tsx` | Strict Radical Text Economy, zero monolith stacking, full L2 CDP geometry parity |

- **Schema-Swap Blind-Test Invariant**: Adding new list colors in `TASK_LIST_COLOR_SPECS` or custom lists requires `git diff == 0` in `tasksEngine.ts`.

## 3. Axiom 85 Four-Dimensional Universality Justification
1. **Context Stripping**: `parseQuickTaskInput`, `deleteTaskListSafely`, `filterTasksForScope`, `getDueDateState`, `extractTasksFromMemo`, and `toggleMemoLineCheckbox` hold identically for any task/note domain with zero user-specific literals.
2. **Non-Externalizability**: Whitespace-bounded quick-capture parsing (avoiding false positives on `C#` / `email@test.com`), cross-list orphan healing on deletion, overdue date classification, and line-preserving Markdown checkbox toggling are algorithmic invariants that must live in pure tested L2 code.
3. **Universal Invariants**:
   - Default list `list-inbox` can never be deleted; dissolving any custom list preserves `totalTasksAfter === totalTasksBefore`.
   - `parseQuickTaskInput` never returns an empty title for non-blank input and never strips tokens embedded inside words.
   - `toggleMemoLineCheckbox` mutates ONLY the target line's `[ ]`/`[x]` marker, preserving all other lines byte-for-byte.
   - All 5 viewports (`960x680`..`1600x900`) maintain `scrollWidth <= clientWidth` and `rightGapPx >= 20px` in `TasksView`.
4. **>= 2 Orthogonal Verification Scenarios**:
   - Scenario 1: Automated unit suite (`test-tasks-engine.mjs`) covering positive, negative, legacy migration, safe list dissolution, syntax edge cases (`C#`, `email@test.com`), overdue classification, and checklist round-trips.
   - Scenario 2: Live multi-viewport geometry regression (`pnpm run verify:geometry` 21/21) + interactive browser E2E audit across multi-list creation, drag/move, subtask accordion, quick-capture syntax, memo checklist, and memo-to-task conversion.

## 4. Layout Width Conservation Proof (`960px` Minimum Window)
- At `960x680` (workspace sidebar auto-collapsed `54px`), `TasksView` receives `906px`:
  - `TaskListsSidebar` auto-collapses below `1020px` container width (toggleable anytime via header button, `minWidth: 152, defaultWidth: 180, maxWidth: 256, minRemainingWidth: 620`).
  - When collapsed (`0px`): `TasksPanel` (`~525px`) + `MemoBoard` (`~381px`) = `906px` -> generous width, zero overflow.
  - When expanded at `1280x840` (`1118px` available): `TaskListsSidebar` (`180px`) + `TasksPanel` (`~544px`) + `MemoBoard` (`~394px`) = `1118px` -> harmonious 3-pane desktop workbench!
  - Even if user manually expands `TaskListsSidebar` at `960x680` (`152px` clamped): `TasksPanel` (`437px >= 340px`) + `MemoBoard` (`317px >= 260px`) = `754px` -> STILL zero overflow, full `20px` right gutter!
