# Change: Responsive Toolbar Breathing Space & Container-Aware Density Conservation

## Why
When the desktop workbench window is shrunk (or when resizable left/right sidebars are widened), the main stage top toolbar currently overflows horizontally into its right padding area. Specifically:
1. In the Quick Launcher top toolbar, adding controls pushed full-text toolbar demand to `~860–900px`, while the single binary compact threshold remained hardcoded at `< 740px` and the search input used viewport-based `md:w-44` (`176px`, always active since window `minWidth` is `960px`) inside a `shrink-0` action wrapper. Between `740px` and `900px` of stage width, the right action bar physically overflows across the right padding so the primary CTA (`+ 新建项`) sits nearly flush (`~2–4px`) against the right window edge while crushing the left category heading to a single truncated character.
2. Auditing the other three modules (`Tasks`, `MindMap`, `Docs / Table`) reveals the same structural vulnerability under narrow stage widths or dragged split panels (`shrink-0` groups exceeding `minRemainingWidth` / `minLeftPx`, fixed search widths, or missing `min-w-0` flex constraints).

## What Changes
- **REQ-01 / `[ISSUE-01]` (Right Breathing Space Conservation & Progressive Density Degradation)**:
  - Introduce a unified L1 horizontal stage breathing gutter (`--stage-gutter-x: 24px` for primary stages, `20px` for compact split panes) so the rightmost toolbar control always preserves clear, consistent breathing space aligned with the content canvas below.
  - Extract a generic, content-agnostic L2 pure layout utility (`src/utils/toolbarDensity.ts`) with declarative L1 density policy tables (`resolveToolbarDensity` + `computeElasticSlotWidth`) driven strictly by each stage container's measured `ResizeObserver` width (`useElementWidth`), replacing viewport-based search widths and outdated hardcoded binary thresholds.
  - Upgrade the Quick Launcher toolbar to 3 progressive container-aware density tiers (`comfortable` -> `compact` -> `tight` with an overflow tools popover below extreme thresholds), plus narrow-safe compaction for multi-select mode so `+ 新建项` (and exit/action controls) never invade right breathing space and the left category title stays legible.
- **`PROP-01` (Cross-Module Breathing Space Consistency)**:
  - Harmonize right breathing gutters and container-aware flex shrinking across `TasksPanel`, `MemoBoard`, `MindMapPartitionView`, `DocsView`, and `TableDatabaseView` so all four modules guarantee zero horizontal overflow (`scrollWidth <= clientWidth`) and preserved right breathing space across `960px`, `1100px`, `1280px`, `1600px`, and sidebar-dragged states.

## Impact
- **Affected Specs**: `responsive-toolbar-layout` (new capability spec).
- **Affected Code** (authorized only after Gate 2 approval):
  - L1 Tokens: `src/styles/globals.css`
  - L2 Engine + Unit Tests: `src/utils/toolbarDensity.ts`, `scripts/test-toolbar-density.mjs`
  - L4 Views: `src/components/LauncherDashboard.tsx`, `src/components/tasks/TasksPanel.tsx`, `src/components/tasks/MemoBoard.tsx`, `src/components/mindmap/MindMapPartitionView.tsx`, `src/components/DocsView.tsx`, `src/components/docs/database/TableDatabaseView.tsx`
- **Data Safety**: Zero changes to SQLite schemas, `tauri.conf.json` identifier, or user storage formats.
