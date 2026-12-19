# Design: Compare 2D Depth & Sibling Folder Navigation

## 1. L0–L4 Layering & Tri-Partite Allocation

| Layer | File | Responsibility | Forbidden |
| :--- | :--- | :--- | :--- |
| **L2 (Pure Engine)** | `src/utils/folderQueueEngine.ts` | `normalizeDirPathKey`, `resolveSiblingFolders`, `resolveChildDrillTarget` (natural sort, Windows/POSIX path matching, sibling index & prev/next resolution) | DOM, React, Tauri IPC, `localStorage` |
| **L3 / Types** | `src/types/compare.ts` | Optional `siblingDirs?: DirectoryEntryItem[]` & `siblingIndex?: number` on `ExplorerPaneSlotState` | Runtime state |
| **L4 (UI & Orchestration)** | `src/components/CompareView.tsx`, `src/components/compare/CompareExplorerSidebar.tsx`, `src/components/compare/ComparePane.tsx` | Fetch parent listing race-safely on directory navigation, track remembered child per pane on `↑`, render compact `↑ / ↓ / ◀ k/N ▶` controls + sibling quick-jump popover + pane-header sibling steppers | Duplicating path normalization or sorting logic |

## 2. Race-Safety & Pinned-Pane Behavior
- `navigateExplorerDirForPane` uses `explorerNavSeqRef[pane.id]` before and after `listCompareDirectory(res.parentPath)` so stale parent reads never overwrite a newer navigation.
- Parent listing failure (e.g. permission denied on drive root) degrades gracefully to `siblingDirs: [], siblingIndex: -1` without blocking file browsing.
- Pinned panes (`pane.isPinned === true`) keep their pinned document untouched while still allowing left-sidebar sibling exploration (`autoBind: true` already enforces this guard in `navigateExplorerDirForPane`).
