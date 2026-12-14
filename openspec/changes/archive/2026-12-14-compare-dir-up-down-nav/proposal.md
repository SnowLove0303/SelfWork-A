# Change: Parent & Subfolder Navigation Inside Compare Panes and Explorer Breadcrumbs

## Why
In `多栏阅览` (`CompareView`), users comparing documents across multiple independent panes frequently finish inspecting files in one folder (e.g., `PU-202B`) and want to step up to the parent directory or enter a sibling/child subfolder directly from that pane's header controls—without expanding or diverting the left Explorer sidebar. Currently:
1. The pane header queue popover (`< dirLabel pos/total >` in `ComparePane.tsx`) only lists direct files in the current directory and shows the full path as non-interactive text, offering no "Up to Parent" button, no clickable ancestor breadcrumbs, and no child subfolder picker.
2. The pane header directory popover (`📁`) similarly lacks quick parent/child folder navigation, and `BoundFolderQueue` does not carry `parentDir`.
3. `CompareExplorerSidebar.tsx` only offers a single-step `↑` parent button without clickable multi-level ancestor breadcrumbs.

## What Changes
- **L2 Pure Path Navigation Primitives (`src/utils/folderQueueEngine.ts`) & Types (`src/types/compare.ts`)**:
  - Add pure cross-platform `parseDirectoryBreadcrumbs(dirPath)` and `resolveParentDirectoryPath(dirPath)` (supporting Windows drive paths, UNC paths, POSIX paths, and `browser://` virtual directories).
  - Add `parentDir?: string | null` to `BoundFolderQueue` and populate it in `buildBoundFolderQueue` / `applyResolvedDirectoryToPane`.
- **L3 Virtual Browser Directory Tree Support (`src/services/compareBridge.ts`)**:
  - Update `registerBrowserFiles`, `registerSyntheticVirtualDirectory`, and `listCompareDirectory` so `browser://` virtual directories automatically compute `parentPath` and expose direct child `isDir` subfolder entries (achieving parity with Tauri desktop `compare_list_directory`).
- **L4 Shared Compact Navigation UI (`src/components/compare/CompareDirectoryBreadcrumbs.tsx`, `ComparePane.tsx`, `CompareExplorerSidebar.tsx`, `CompareView.tsx`)**:
  - Extract a reusable `CompareDirectoryBreadcrumbs` component (`↑` parent button + horizontally scrollable/wrapped clickable ancestor segments).
  - Inside `ComparePane`'s `< dirLabel pos/total >` queue popover: embed `CompareDirectoryBreadcrumbs` (`↑` parent + ancestor jumps) at the top, compact clickable child `subFolders` list in the middle, and existing direct file list below. Selecting a parent or child folder binds **only that pane** via `onBindFolderPathToPane`, auto-loading the 1st matching file (or showing the empty-queue subfolder overview when `entries.length === 0`), while preserving `isPinned` protection on other panes.
  - Inside `ComparePane`'s `📁` path popover: embed `CompareDirectoryBreadcrumbs` + quick `subFolders` chips alongside existing `子目录` toggle, path input, `浏览...`, and recent/pinned dirs.
  - Inside `CompareExplorerSidebar`: add compact `CompareDirectoryBreadcrumbs` above/below the directory header so users can jump up 2+ ancestor levels in one click.
- **L1/L2 Tests & CDP Verification**:
  - Add unit tests in `scripts/test-compare-engines.mjs` for `parseDirectoryBreadcrumbs` & `resolveParentDirectoryPath` (Windows, UNC, POSIX, `browser://`, root/empty/quote edge cases).
  - Extend `scripts/verify-compare.mjs` to test pane-header `↑` parent navigation, breadcrumb multi-level jump, and child subfolder switching across multi-pane layouts with zero console/network errors.

## Impact
- Affected specs: `compare-dir-up-down-nav`
- Affected code:
  - `src/types/compare.ts`, `src/utils/folderQueueEngine.ts`, `src/services/compareBridge.ts`
  - `src/components/compare/CompareDirectoryBreadcrumbs.tsx` (new reusable L4 component)
  - `src/components/compare/ComparePane.tsx`, `src/components/compare/CompareExplorerSidebar.tsx`, `src/components/CompareView.tsx`
  - `scripts/test-compare-engines.mjs`, `scripts/verify-compare.mjs`
