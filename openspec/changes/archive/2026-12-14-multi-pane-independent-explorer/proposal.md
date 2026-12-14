# Change: Multi-Pane Independent Folder Explorer & Inline Pane Directory Bar (`compare`)

## Why
Currently `CompareView` tracks a single global Explorer directory state (`explorerDir`, `explorerParentDir`, `explorerEntries`, `explorerFilterGroup`), and `ComparePane` hides folder path selection inside a header icon Popover. When comparing documents from two or more distinct directories (for instance `F:\...\Guanzhi\PU-1001` in Pane 1 and `F:\...\Guocai\PU-1001` in Pane 2), navigating the left Explorer to Folder B overwrites Folder A's listing, forcing constant back-and-forth path switching.

## What Changes
- **Per-Pane Explorer Directory Memory Tabs (`栏 1 .. 栏 N`)**:
  - Track independent Explorer directory state (`ExplorerPaneSlotState`: `currentDir`, `parentDir`, `entries`, `loading`, `error`, `filterGroup`) per visible pane in an L2 pure engine (`compareSessionEngine.ts`).
  - Surface pane switcher tabs (`栏 1`, `栏 2`, ...) at the top of `CompareExplorerSidebar`, showing each pane's remembered folder label. Navigating or filtering in `栏 2` never overwrites `栏 1`'s remembered path or entries.
  - Clicking/focusing a pane (or binding a folder for Pane `N`) switches/updates only that pane's Explorer slot.
- **Dual-Tree Split Mode (`拆分双树`) & Sync All Action (`同步全栏`)**:
  - Add a toggle in `CompareExplorerSidebar` to switch between single-slot tab view and dual-split simultaneous tree view displaying `栏 1` and `栏 2` side-by-side (stacked panes vertically inside the Explorer sidebar), backed by one shared reusable directory panel component (zero duplicated tree JSX).
  - Provide a one-click `同步全栏` action to broadcast the active slot's directory across visible unlocked panes when users intentionally browse a single shared folder.
- **Visible Per-Pane Inline Address Bar in `ComparePane`**:
  - Render an accessible slim inline directory path bar (`pane-inline-path-input-<id>`) + folder picker trigger alongside the `< 1/N >` queue carousel in Row 2 of each pane header (even on empty panes without a file yet), so users can type/paste a folder path and hit Enter or browse directly inside any pane without touching other panes.
- **P2 Persistence Extension**:
  - Persist per-pane Explorer directories (`paneExplorerDirs`) in `PersistedCompareStorage` cleanly with full backward compatibility when loading legacy snapshots.

## Impact
- Affected layers: `L1` (`src/types/compare.ts`), `L2` (`src/utils/compareSessionEngine.ts`, `scripts/test-compare-engines.mjs`), `L4` (`src/components/CompareView.tsx`, `src/components/compare/CompareExplorerSidebar.tsx`, `src/components/compare/ComparePane.tsx`), `Verification` (`scripts/verify-compare.mjs`, `CHANGELOG.md`).
- Zero breaking changes to existing `data-testid` hooks, Windows Shell `IPreviewHandler`, OSS decoders, or Diff/Search engines.
