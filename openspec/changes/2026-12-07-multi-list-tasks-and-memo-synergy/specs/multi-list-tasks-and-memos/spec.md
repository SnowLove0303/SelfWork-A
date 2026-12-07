## ADDED Requirements

### Requirement: Multi-List Task Organization with Smart Views and Lossless Migration
The Tasks workspace SHALL support multiple user-managed task lists alongside cross-list smart views (`今日聚焦`, `全部待办`, `已完成`), automatically migrating legacy flat task records into the protected default list (`收集箱`) with zero data loss.

#### Scenario: Creating, renaming, coloring, and safely deleting custom task lists
- **WHEN** a user creates a custom task list, assigns tasks to it (via quick-add, list selector, or drag-and-drop onto the sidebar list item), and later deletes that non-default list
- **THEN** all tasks belonging to the deleted list are automatically reassigned to the default list (`收集箱`) with zero task deletion
- **AND** deleting the default list is forbidden.

#### Scenario: Smart views aggregate tasks across all lists accurately
- **WHEN** tasks exist across multiple custom lists with mixed `isToday`, `dueDate`, and `status` states
- **THEN** selecting `今日聚焦` displays all incomplete tasks marked `isToday` or due today/overdue across all lists, showing each task's source list badge
- **AND** selecting `全部待办` or `已完成` reflects global counts accurately.

### Requirement: Collapsible Task Accordion for Subtasks, Due Dates, Notes, and Inline Title Editing
Each task row SHALL stay visually compact (single line with concise metadata pills) while allowing inline title editing on double-click and expanding an accordion detail tray for subtasks, due-date management, list reassignment, and short notes.

#### Scenario: Subtask progress and overdue status update deterministically
- **WHEN** a user adds subtasks, toggles completion, sets a past due date, edits the title inline, or enters notes
- **THEN** the collapsed row reflects accurate `done/total` subtask progress and highlights overdue dates cleanly
- **AND** all edits persist across reloads in `sw_tasks_storage_v2`.

### Requirement: Boundary-Safe Quick-Capture Inline Syntax Parsing
The quick-add task input SHALL parse optional whitespace-bounded inline tokens (`!1`/`!2`/`!3`, `@今天`/`@明天`/`@下周`/`@YYYY-MM-DD`, `#tag`) while leaving natural prose containing inline punctuation (`C#`, `email@test.com`) completely uncorrupted.

#### Scenario: Mixed quick-capture tokens parse into structured fields without corrupting natural text
- **WHEN** a user submits `提交月报 !1 @今天 #汇报`
- **THEN** the created task has title `提交月报`, priority `p1`, `isToday = true`, today's `dueDate`, and tag `汇报`
- **AND** submitting `检查 C# 语法与 email@test.com` keeps the full title intact with default priority and zero spurious tags.

### Requirement: Bidirectional Memo-to-Task Synergy, Checklist Mode, and Search/Color Filtering
The MemoBoard SHALL support one-click conversion of memo content into tasks in the currently active task list, interactive Markdown `- [ ]` / `- [x]` checklist toggling inside `memo.content`, and instant keyword + theme-color filtering.

#### Scenario: Converting a memo to tasks populates the active task list cleanly
- **WHEN** a user clicks `转为待办` on a memo card containing unchecked `- [ ]` checklist lines (or plain title/content)
- **THEN** unchecked checklist lines (or the card's title + body notes) are created immediately in the active task list with toast confirmation.

#### Scenario: Multi-viewport layout geometry preserves zero overflow
- **WHEN** `pnpm run verify:geometry` runs across `960x680`..`1600x900` viewports
- **THEN** the Tasks workspace maintains `scrollWidth <= clientWidth` and `rightGapPx >= 20px` across all split headers.
