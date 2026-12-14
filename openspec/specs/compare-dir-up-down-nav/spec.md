# compare-dir-up-down-nav Specification

## Purpose
Enable quick single-click parent directory (`↑`), clickable ancestor path breadcrumbs, and child subfolder switching inside each `ComparePane` header popover (`< dirLabel pos/total >` and `📁`) as well as multi-level ancestor breadcrumb jumping inside `CompareExplorerSidebar`, preserving per-pane folder isolation and `h-9` header symmetry.

## Requirements

### Requirement: Parent, Breadcrumb, and Subfolder Navigation in Compare Pane Header Popovers
In `ComparePane`, opening either the folder carousel popover (`< dirLabel pos/total >`) or the directory path popover (`📁`) MUST provide direct navigation to the parent directory (`↑`), clickable ancestor path breadcrumbs, and selectable child subfolders scoped exclusively to that clicked pane.

#### Scenario: Stepping up to parent directory and entering a subfolder from a pane header affects only that pane
- **WHEN** a user opens the queue popover (`< dirLabel pos/total >`) or directory popover (`📁`) in Pane 2 and clicks `↑` (or an ancestor breadcrumb) followed by a child subfolder
- **THEN** only Pane 2 binds to the chosen directory, auto-loads the 1st matching document (or displays the subfolder overview when 0 direct files match), and refreshes its queue count
- **AND** Pane 1 and other panes keep their existing bound folders and active files unchanged

#### Scenario: Root directories disable parent step cleanly without error
- **WHEN** the active directory is a filesystem or virtual root (`F:\`, `/`, `\\host\share`, or `browser://root`)
- **THEN** `resolveParentDirectoryPath` returns `null` and the `↑` parent button in both the pane popovers and Explorer sidebar is disabled

### Requirement: Multi-Level Ancestor Breadcrumbs in Explorer Sidebar
In `CompareExplorerSidebar`, each explorer slot MUST display clickable ancestor breadcrumbs alongside the single-step `↑` button so users can jump up two or more directory levels in one click without altering the pane header row height or layout symmetry.

#### Scenario: Clicking an ancestor segment in Explorer breadcrumbs navigates directly to that ancestor folder
- **WHEN** the Explorer slot is viewing a nested path such as `F:\Workspace\Projects\PU-202B` and the user clicks the `Workspace` breadcrumb segment
- **THEN** the Explorer slot navigates directly to `F:\Workspace` and lists its subfolders and matching documents without overflowing the sidebar width
