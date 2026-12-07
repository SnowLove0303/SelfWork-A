# Change: Multi-List GTD Tasks, Subtasks/Due-Date Accordion & Bidirectional Memo Synergy

## Why
Currently the Tasks & Memos workspace supports only a single flat task list without list separation, inline title editing, subtasks, due-date controls (despite `dueDate` being pre-declared in `TaskItem`), quick-capture syntax, memo checklists, memo search/filtering, or memo-to-task conversion. Benchmarking leading local-first open-source task & memo apps (`Super Productivity`, `Vikunja`, `Planify`, `Tududi`, `KinetikNotes`) shows that multi-list organization, lightweight task expansion, and seamless memo-to-task conversion deliver the largest daily productivity leap while preserving XuanShu's restrained, low-clutter dark obsidian aesthetic.

## What Changes
- **`REQ-01` (Multi-List Organization & Smart Views)**:
  - Add a collapsible, resizable `TaskListsSidebar` on the left of `TasksView` matching the spatial architecture of Launcher categories and MindMap partitions:
    - Smart aggregation views (`今日聚焦`, `全部待办`, `已完成`).
    - Custom multi-lists with default protected `收集箱`, custom naming, L1 semantic color dots, live pending counts, safe deletion (re-homing tasks to default list with zero data loss), and HTML5 drag-and-drop task movement across lists.
- **`REQ-02` (Lightweight Task Accordion: Subtasks, Due Dates, Notes & Inline Title Edit)**:
  - Extract cohesive `TaskItemRow.tsx` keeping collapsed rows single-line with restrained metadata badges (`done/total` subtasks, due/overdue chips, tags, list indicator in smart views).
  - Double-click title for inline editing; toggle accordion tray for subtasks CRUD/completion, quick due-date presets (`今天`/`明天`/`下周`/date picker/clear), list reassignment, and compact notes.
- **`REQ-03` (Keyboard-First Quick-Capture Syntax)**:
  - Extract pure L2 `parseQuickTaskInput` supporting optional whitespace-bounded tokens (`!1`/`!2`/`!3`, `@今天`/`@明天`/`@下周`/`@YYYY-MM-DD`, `#标签`) without corrupting natural text like `C#` or `email@test.com`.
- **`REQ-04` (Memo ↔ Task Synergy, Checklist Mode & Filtering)**:
  - Add one-click `转为待办` on memo cards (extracting unchecked checklist lines or title+notes into the active task list with toast feedback).
  - Support portable Markdown `- [ ]` / `- [x]` interactive checklist mode directly inside `memo.content` (zero SQLite `memos` schema mutation).
  - Add compact memo keyword search and color-theme filter bar.
- **`REQ-05` (Lossless Storage V2 Migration & L2 Geometry Parity)**:
  - Persist `TasksStorageData` under `sw_tasks_storage_v2` in SQLite `app_settings` + `localStorage` with automatic one-time migration of all legacy `tasks` into `收集箱` (zero Rust/SQLite schema break).
  - Wire `scripts/test-tasks-engine.mjs` into `pnpm run test:unit` / `pnpm check`, and guarantee 21/21 `pnpm run verify:geometry` passes across `960x680`..`1600x900`.

## Impact
- **Affected Specs**: `multi-list-tasks-and-memos` (new capability spec).
- **Affected Files** (authorized only after Gate 2 approval):
  - L1 Types & Color Catalog: `src/types/tasks.ts`
  - L2 Pure Engines + Tests: `src/utils/tasksEngine.ts`, `src/utils/memoChecklist.ts`, `scripts/test-tasks-engine.mjs`, `package.json`
  - L3 Persistence ACL: `src/services/db.ts`
  - L4 Views: `src/components/TasksView.tsx`, `src/components/tasks/TaskListsSidebar.tsx`, `src/components/tasks/TaskItemRow.tsx`, `src/components/tasks/TasksPanel.tsx`, `src/components/tasks/MemoBoard.tsx`
- **Data Safety**: Zero Rust/SQLite table drops or incompatible schema mutations; 100% lossless auto-migration of existing tasks and full compatibility with existing memos.
