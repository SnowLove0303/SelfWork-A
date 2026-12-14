# compare-reader Specification Delta

## MODIFIED Requirements

### Requirement: Integrated Folder Explorer & Path-Bound Pane Carousel
The module SHALL embed a collapsible folder Explorer with per-pane independent directory memory (`栏 1`..`栏 N` slots), optional dual-split directory tree mode (`拆分双树`), auto-bind-on-navigate for unlocked pane slots when selecting directories with supported files, direct path navigation, pinned/recent directories, format filtering, explicit per-pane independent folder assignment, and a streamlined 2-row per-pane console combining inline directory input, history dropdown, recursive subfolder scan toggle, modern Win32 `IFileOpenDialog` (`FOS_PICKFOLDERS`) selection (suspending native preview HWNDs cleanly), smart file-path-to-parent-queue resolution, and in-pane subfolder navigation when a bound folder has zero direct documents.

#### Scenario: Stepping through a 3-document folder inside Pane 2
- **WHEN** a user binds a directory containing 3 supported documents (e.g., `feedback_a.docx`, `spec_b.pdf`, `bom_c.xlsx`) to Pane 2 while ignoring Office lock files (`~$*.docx`)
- **THEN** Pane 2 SHALL display `folder / (1 / 3)` with the first file rendered, and clicking `Next >` twice SHALL transition deterministically to `2 / 3` and `3 / 3` while keeping Pane 1 unchanged.

#### Scenario: Empty or invalid directory boundary handling
- **WHEN** a user enters a nonexistent path or binds a directory containing zero supported documents
- **THEN** the Explorer and pane state SHALL emit a structured non-fatal diagnostic message without crashing or discarding previously valid pinned panes, offering filter relaxation or directory re-selection.

#### Scenario: Parent-subfolder or file-path smart binding fallback
- **WHEN** a user binds a parent directory containing only subfolders OR pastes a specific local document path into a pane address bar
- **THEN** a parent directory with zero direct root files SHALL clear stale content cleanly and present interactive subfolder shortcuts plus a recursive `扫描全部子目录文档` toggle inside that pane, and pasting a local file path SHALL automatically open that file while binding its parent folder queue centered on it.

#### Scenario: Independent multi-folder binding across Pane 1 and Pane 2
- **WHEN** a user binds Folder A (`dirA` containing 2 files) to Pane 1 and binds a distinct Folder B (`dirB` containing 3 files) to Pane 2—either via Explorer per-pane tabs/auto-bind, pane inline directory bar, or modern native folder picker
- **THEN** Pane 1 SHALL display `dirA 1/2`, Pane 2 SHALL display `dirB 1/3`, and stepping `Next >` in Pane 2 SHALL advance only Pane 2 (`2/3`) without altering Pane 1's bound directory or active file.

#### Scenario: Unified empty-pane folder binding flow
- **WHEN** the user clicks "绑定文件夹切换" inside an empty `ComparePane` or clicks the pane header folder picker button
- **THEN** it SHALL suspend active Win32 native preview child HWNDs and invoke the owner-parented modern Windows `IFileOpenDialog` (`FOS_PICKFOLDERS`) on Tauri desktop (or browser directory import fallback in Web Preview) consistently.

#### Scenario: Per-pane Explorer directory memory tabs & dual-split browsing
- **WHEN** Pane 1 Explorer slot is navigated to `dirA` and the user switches Explorer tab to `栏 2` (or toggles `拆分双树` split view) and navigates `栏 2` to a distinct `dirB`
- **THEN** `栏 1` SHALL retain `dirA` and its cached directory entries independently without being overwritten by `dirB`
- **AND** toggling back to `栏 1` or inspecting both panels in `拆分双树` SHALL show `dirA` in `栏 1` and `dirB` in `栏 2` simultaneously, while interactive navigation into a folder with supported documents under unlocked `栏 i` immediately binds `栏 i` without requiring a secondary click.
