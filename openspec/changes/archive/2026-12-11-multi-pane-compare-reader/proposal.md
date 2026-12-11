# Change: Multi-Pane Compare Reader & Integrated Folder Explorer (`compare`)

## Why
Users frequently compare two or more documents simultaneously across `.docx`, `.doc`, `.md`, `.pdf`, and `.xlsx`/`.xls`/`.csv` formats, alongside internal SelfWork notes. Relying on separate heavyweight external viewers requires opening files one by one, tiling windows manually, flipping back to Windows Explorer for each file in a folder, and scanning visually for differences or shared keywords.

## What Changes
- **Fifth Workbench Module (`compare`)**: Add `多栏阅览` as a first-class pluggable module supporting `2`, `3`, and `4` (`row` or `2x2` grid) resizable panes, single-pane Pin Lock (protecting reference panes from replacement), maximize/restore, and dark/light semantic styling.
- **Integrated Folder Explorer & Path-Bound Pane Carousel**:
  - Collapsible left Explorer sidebar with direct path bar navigation, breadcrumbs, native directory picker (plus Web directory fallback), pinned folders, recent folders, format-family filters, Office temp-file filtering (`~$*`), and drag/click routing to any pane.
  - Per-pane folder binding with `< Prev / Next >` queue carousel controls, `n / total` file switcher dropdown, sorting controls, and `Alt+Left/Right` keyboard navigation without leaving the compare stage.
- **Unified Multi-Format L3 Decoding & L2 Rendering/Diff**:
  - Support `.md` / `.txt`, internal SelfWork DocPages (`swdoc`), `.docx`, `.pdf` (paginated canvas + text extraction + scanned-PDF detection), `.xlsx` / `.xls` / `.csv` (multi-sheet grid + frozen headers), and `.doc` (Tauri Word/WPS/LibreOffice headless conversion bridge with clear fallback card when unavailable).
  - Support Cross-Pane Global Search (simultaneous highlight + per-pane hit count + hit jumping), Proportional Sync Scroll, Cross-Format Text Diff (with automatic re-diff on folder stepping **P1**), and Excel Key-Column Row/Cell Diff.
- **Sessions, External Hot-Reload & Workbench Synergy**:
  - Persist Compare Workspace Sessions (pane layout, pinned state, bound folders, queue indices, saved presets) in SQLite `app_settings` (**P2**).
  - Detect external file timestamp/size updates on open local files with one-click/auto refresh (**P3**) and allow pushing excerpts from any pane into `待办清单` or `文档表格`.

## Impact
- Affected layers: `L1` (`src/types/workbench.ts`, `src/types/compare.ts`, `src/components/compare/formatRegistry.ts`, `scripts/toolbar-layout-contract.json`), `L2` (`src/utils/folderQueueEngine.ts`, `compareSessionEngine.ts`, `compareDiffEngine.ts`, `compareSearchEngine.ts`), `L3` (`src-tauri/src/compare_fs.rs`, `src/services/compareBridge.ts`, `compareDecoders.ts`, `compareSyncBridge.ts`), `L4` (`CompareView.tsx`, `components/compare/*`, `Sidebar.tsx`, `SlotContainer.tsx`, `XuanshuIcons.tsx`).
- Existing modules (`launcher`, `tasks`, `mindmap`, `docs`) remain decoupled and regression-protected.
