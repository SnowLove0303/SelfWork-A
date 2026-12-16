# mindmap-hierarchy-reparent-and-precision-edit Specification

## Purpose
Provide Xmind-parity hierarchy flexibility (floating-topic-to-branch attachment, branch-to-floating blank-canvas detachment, batch multi-selection reparenting, Outliner/Sidebar row drag-and-drop, cross-parent `Ctrl+X`/`Ctrl+C`/`Ctrl+V` subtree migration, and context-menu target moves) alongside click-isolated precision inline text caret placement without accidental full-title replacement.

## Requirements

### Requirement: Universal Cross-Tree MindMap Reparenting & Floating Topic Attach/Detach
Users MUST be able to freely reorganize MindMap hierarchy across floating topics and branches via canvas drag (`before`/`inside`/`after`), blank-canvas branch detachment, batch multi-select drag, Outliner drag-and-drop, `Ctrl+X`/`Ctrl+C`/`Ctrl+V`, and context-menu target picker while preventing cycles.

#### Scenario: Floating topic attaches under branch and branch detaches to floating
- **WHEN** a floating topic root with children is dragged over a non-descendant branch card in the `inside` zone and released
- **THEN** the floating topic wrapper is removed from `floatingTopics` and its complete subtree is appended as a child of that target branch while keeping the target expanded
- **AND WHEN** a non-root branch is dragged clearly outside its card over blank canvas (`shouldDetachDragToFloating`) and released
- **THEN** the branch is detached from its parent (with summary/boundary indices remapped) and placed into `floatingTopics` at the release coordinates
- **AND WHEN** a user cuts or copies selected subtrees (`Ctrl+X` / `Ctrl+C`) and pastes (`Ctrl+V`) onto another topic, or drags rows in the Outliner/Outline sidebar, or picks a target from context menu `"移动至主题..."`
- **THEN** the subtrees relocate/duplicate cleanly under the chosen target with undo support and cycle protection.

### Requirement: Precision Inline Text Caret & Non-Destructive Edit Click Isolation
Clicking or dragging inside an active MindMap inline node editor MUST never cancel or close edit mode; double-clicking an existing node title MUST preserve or place the caret near the clicked character position when resolvable (falling back cleanly to end-of-text for `F2`/rename), while reserving full-text selection (`select-all`) for explicit new-node creation or `Ctrl+A` so users can insert and append text accurately without accidental whole-title replacement.

#### Scenario: Clicking inside edited title inserts text without closing or wiping
- **WHEN** a user double-clicks or presses `F2` to edit an existing node title such as `组织保障、监理与法规`, then clicks inside the inline `<textarea>` and types additional characters
- **THEN** the card-level selection handler MUST NOT bubble and close editing mode (`editingId` remains active)
- **AND** typed characters insert cleanly at the caret inside the existing title rather than replacing the full title via direct type-to-edit overwrite
- **AND** newly created placeholder topics (`Tab`/`Enter`) explicitly open with `select-all` for rapid naming while existing-node `F2`/double-click edits avoid destructive full selection.
