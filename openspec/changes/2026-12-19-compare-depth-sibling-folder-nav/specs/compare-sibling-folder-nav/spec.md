# Specification: Compare 2D Depth & Sibling Folder Navigation

## ADDED Requirements

### Requirement: Vertical Depth Navigation (`↑` Parent / `↓` Child) (`REQ-CMP-NAV-01`)
The Compare Explorer SHALL provide `↑` (parent) and `↓` (child) depth controls so users can climb up to parent categories and drill back down into child folders without manual list hunting.

#### Scenario: Climbing up remembers child and drilling down restores or picks first child
- **WHEN** a user in `1-1/PU-2401` clicks `↑`, `CompareView` navigates to `1-1` and remembers `1-1/PU-2401`.
- **WHEN** the user immediately clicks `↓` while in `1-1`, `resolveChildDrillTarget` selects `1-1/PU-2401`.
- **WHEN** the user instead switches sibling to `1-2` and then clicks `↓`, `resolveChildDrillTarget` sees the remembered path is not a child of `1-2` and selects the first natural-sorted subfolder of `1-2`.

### Requirement: Horizontal Sibling Folder Stepping (`◀` / `▶` & Quick-Jump List) (`REQ-CMP-NAV-02`)
The Compare Explorer and bound Compare Pane header SHALL allow stepping directly between sibling folders at the current directory depth.

#### Scenario: Stepping to next sibling folder at leaf model level
- **WHEN** a user is previewing files inside `1-1/PU-2401` and clicks `▶` (next sibling folder)
- **THEN** `resolveSiblingFolders` resolves `1-1/PU-2402`, navigates the active explorer slot to `1-1/PU-2402`, updates `k/N` sibling position, and auto-binds/previews the first matching file in `1-1/PU-2402` (unless the pane is pinned).

#### Scenario: Windows/POSIX path separator & natural sort equivalence
- **WHEN** `resolveSiblingFolders` compares `F:\Cat\PU-10` against `F:/Cat/pu-10/` alongside `PU-2` and `PU-1`
- **THEN** siblings SHALL sort naturally (`PU-1`, `PU-2`, `PU-10`) and match the current directory across slash/case differences.
