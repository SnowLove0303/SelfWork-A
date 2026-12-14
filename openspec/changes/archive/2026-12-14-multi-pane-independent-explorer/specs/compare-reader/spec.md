# compare-reader Specification Delta

## MODIFIED Requirements

### Requirement: Integrated Folder Explorer & Path-Bound Pane Carousel
The module SHALL embed a collapsible folder Explorer with per-pane independent directory memory (`栏 1`..`栏 N` slots), optional dual-split directory tree mode (`拆分双树`), direct path navigation, pinned/recent directories, format filtering, explicit per-pane independent folder assignment, and a visible per-pane inline directory path bar inside each pane header, while each pane supports `< Prev / Next >` sequential file stepping across its own bound directory.

#### Scenario: Stepping through a 3-document folder inside Pane 2
- **WHEN** a user binds a directory containing 3 supported documents (e.g., `feedback_a.docx`, `spec_b.pdf`, `bom_c.xlsx`) to Pane 2 while ignoring Office lock files (`~$*.docx`)
- **THEN** Pane 2 SHALL display `folder / (1 / 3)` with the first file rendered, and clicking `Next >` twice SHALL transition deterministically to `2 / 3` and `3 / 3` while keeping Pane 1 unchanged.

#### Scenario: Empty or invalid directory boundary handling
- **WHEN** a user enters a nonexistent path or binds a directory containing zero supported documents
- **THEN** the Explorer and pane state SHALL emit a structured non-fatal diagnostic message without crashing or discarding previously valid pinned panes, offering filter relaxation or directory re-selection.

#### Scenario: Independent multi-folder binding across Pane 1 and Pane 2
- **WHEN** a user binds Folder A (`dirA` containing 2 files) to Pane 1 and binds a distinct Folder B (`dirB` containing 3 files) to Pane 2—either via Explorer per-pane target pills, pane header folder picker, or pane folder path bar
- **THEN** Pane 1 SHALL display `dirA 1/2`, Pane 2 SHALL display `dirB 1/3`, and stepping `Next >` in Pane 2 SHALL advance only Pane 2 (`2/3`) without altering Pane 1's bound directory or active file.

#### Scenario: Unified empty-pane folder binding flow
- **WHEN** the user clicks "绑定文件夹切换" inside an empty `ComparePane`
- **THEN** it SHALL invoke the unified `onBindFolderToPane(pane.id)` handler (native directory dialog on Tauri desktop, or browser directory import fallback in Web Preview) consistently with the pane header folder icon.

#### Scenario: Per-pane Explorer directory memory tabs & dual-split browsing
- **WHEN** Pane 1 Explorer slot is navigated to `dirA` and the user switches Explorer tab to `栏 2` (or toggles `拆分双树` split view) and navigates `栏 2` to a distinct `dirB`
- **THEN** `栏 1` SHALL retain `dirA` and its cached directory entries independently without being overwritten by `dirB`
- **AND** toggling back to `栏 1` or inspecting both panels in `拆分双树` SHALL show `dirA` in `栏 1` and `dirB` in `栏 2` simultaneously, while each pane header renders an inline path input (`pane-inline-path-input-<id>`) capable of switching that pane's bound folder in place.

### Requirement: Compare Session Persistence (**P2**), File Change Detection (**P3**), and Workbench Synergy
The module SHALL persist active layout, pinned states, bound directories, per-pane Explorer directories (`paneExplorerDirs`), and named session presets in SQLite (`P2`), detect external file modifications on loaded local files (`P3`), and allow sending selected excerpts into SelfWork `待办清单` or `文档表格`.

#### Scenario: Session persistence round-trip and external change detection
- **WHEN** workspace state is normalized after reload or a bound local file's `modifiedMs` / `size` changes on disk
- **THEN** normalized layout panes restore their bound directory, per-pane Explorer remembered paths (falling back gracefully to `boundFolderDir` / `lastDirectory` for legacy snapshots), and queue positions cleanly, and the stale pane surfaces a non-destructive external-update indicator allowing one-click reload and diff refresh.
