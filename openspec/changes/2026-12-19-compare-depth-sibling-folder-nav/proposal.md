# Proposal: Compare 2D Depth & Sibling Folder Navigation (`2026-12-19-compare-depth-sibling-folder-nav`)

## Why
In `CompareView` (多栏浏览), users frequently browse nested product hierarchies such as `1-1 / PU-2401 / *.docx|*.pdf`. Currently:
1. Users can step between files *inside* `PU-2401` (`< PU-2401 1/2 >`), or click `↑` to go up to `1-1`.
2. There is no `↓` drill-down button and no `◀` / `▶` sibling-folder switcher at the current directory depth. To inspect the next model folder `PU-2402`, users must repeatedly climb up to `1-1`, locate `PU-2402`, enter it, and pick a file.

## What Changes
- **L2 Pure Engine (`src/utils/folderQueueEngine.ts`)**: Add pure deterministic helpers:
  - `normalizeDirPathKey(dirPath)` (Windows `\`/`/` & trailing-slash normalization)
  - `resolveSiblingFolders({ parentEntries, currentDirPath })` (filters directories, natural-sorts `numeric: true`, computes `siblings`, `currentIndex`, `prevDir`, `nextDir`)
  - `resolveChildDrillTarget({ entries, rememberedChildPath })` (filters directories, natural-sorts, returns `rememberedChildPath` if still a direct child of `currentDir`, otherwise first child)
- **L3/Types (`src/types/compare.ts`)**: Add optional `siblingDirs?: DirectoryEntryItem[]` and `siblingIndex?: number` on `ExplorerPaneSlotState`.
- **L4 UI (`src/components/CompareView.tsx`, `src/components/compare/CompareExplorerSidebar.tsx`, `src/components/compare/ComparePane.tsx`)**:
  - In `CompareView.tsx`: when navigating an explorer pane slot, resolve sibling folders from `parentPath` (race-safe via `explorerNavSeqRef`), remember exited child path on `↑` per pane, and provide `onStepSiblingDir` / `onDrillDownChildDir`.
  - In `CompareExplorerSidebar.tsx`: compact 2D depth+sibling control bar (`↑` parent, `↓` child, `◀` prev sibling, `k/N` sibling jump popover, `▶` next sibling) cleanly fitting the sidebar without overflow.
  - In `ComparePane.tsx`: expose compact `◀/▶` sibling folder step buttons when a folder is bound, respecting pinned panes.
- **Verification**: Add unit tests in `scripts/test-compare-engines.mjs` and live CDP E2E probe in `scripts/verify-compare.mjs`, plus `pnpm check`, `pnpm build`, `verify:geometry`, and independent `/ortho-audit`.

## Impact
- **Isolated to Compare module only**. Zero edits to MindMap, Docs, Tasks, Launcher, SQLite schema, or Rust backend.
