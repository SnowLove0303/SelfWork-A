## ADDED Requirements

### Requirement: Discoverable Task List Context Menu and Active-Row Action Button
Every task list row in `TaskListsSidebar` SHALL expose list management actions (`重命名`, direct color selection, and `删除清单`) via BOTH right-click context menu (`onContextMenu`) and an explicit `⋮` (`更多操作`) button softly visible on the active list row (and on hover for inactive rows).

#### Scenario: User opens list actions via right-click or active-row menu button
- **WHEN** a user right-clicks any task list row or clicks its `⋮` action button
- **THEN** an unclipped popover menu appears displaying `重命名`, a 6-color semantic dot picker, and `删除清单`
- **AND** pressing `Escape` or clicking outside dismisses the menu cleanly.

### Requirement: Universal List Rename, Flexible Multi-List Deletion, and Lossless Undo
Users SHALL be able to rename any task list (including the initial default list) and delete any task list whenever at least 2 lists exist, automatically migrating its tasks and fallback role to the first remaining list with zero zombie resurrection on reload and an instant Undo action in the toast notification.

#### Scenario: Deleting the initial default list promotes the next list without resurrection on reload
- **WHEN** two lists exist (`list-inbox` and `list-custom`) and the user deletes `list-inbox`
- **THEN** all tasks belonging to `list-inbox` are reassigned to `list-custom`, `list-custom` inherits `isDefault = true`, and `activeScope` switches to `list-custom`
- **AND** normalizing/reloading persisted storage does NOT resurrect `list-inbox`
- **AND** clicking `撤销` in the toast restores both lists and original task assignments identically.

#### Scenario: Deleting the sole remaining list is blocked safely
- **WHEN** only 1 task list remains (`lists.length === 1`)
- **THEN** `deleteTaskListSafely` is a no-op and the `删除清单` menu button renders disabled (`至少保留一个清单`).
