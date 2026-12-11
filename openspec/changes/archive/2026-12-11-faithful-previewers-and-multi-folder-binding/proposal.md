# Change: Faithful Open-Source Document Previewers & Independent Per-Pane Multi-Folder Binding (`compare`)

## Why
1. **`[ISSUE-01]` Authentic Native-Grade Previews**: The initial `compare` implementation rendered `.docx` via `mammoth` semantic HTML and `.xlsx` via plain unstyled `<table>` grids, losing original Word page layouts, fonts, margins, borders, headers/footers, Excel merged cells, column widths, and cell styling; additionally `.pdf` canvas pages lacked an interactive `TextLayer` for native text selection and in-page search highlights.
2. **`[ISSUE-02]` Per-Pane Independent Folder Binding UX**: While the underlying `BoundFolderQueue` state stored per-pane folders independently, the empty-state "绑定文件夹切换" button wired to browser `<input webkitdirectory>` instead of `onBindFolderToPane`, and Explorer/Pane chrome lacked explicit per-pane path inputs & multi-pane folder assignment buttons, making it look like panes could only bind a single Explorer directory.

## What Changes
- **Faithful Open-Source Previewers (`[ISSUE-01]`)**:
  - **`.docx` & converted `.doc`**: Upgrade primary viewer to MIT-licensed `docx-preview` (`renderAsync`) rendering real paper pages, margins, typography, inline images, shading, tables, headers, and footers. Retain extracted text blocks in the background strictly for cross-pane search & text Diff.
  - **`.xlsx` / `.xls` / `.csv`**: Upgrade primary viewer to open-source `@js-preview/excel` (normalizing legacy `.xls`/`.csv` to `.xlsx` workbook buffers via `xlsx` when needed), preserving merged cells, column widths, row heights, colors, borders, alignments, and multi-sheet tabs. Keep parsed `CompareTabularSheet[]` in memory for cross-pane search & Key-Column Diff.
  - **`.pdf`**: Add Mozilla `pdfjs-dist` `TextLayer` overlay per page (`render()` + scaled CSS), enabling native drag-selection/copy and in-page highlight spans directly over crisp vector/canvas PDF pages.
- **Explicit Per-Pane Independent Folder Binding (`[ISSUE-02]`)**:
  - Fix empty-state "绑定文件夹切换" to route through `onBindFolderToPane(pane.id)` (Tauri native directory picker on desktop, directory upload fallback in web preview).
  - Add per-pane compact inline folder path quick-binder / indicator in `ComparePane` (allowing Pane 1, Pane 2, Pane 3, Pane 4 to each bind completely independent folders such as `D:\Baseline\` vs `E:\CustomerA\` vs `F:\Reports\`) and explicit `绑定当前目录 → 栏1 / 栏2 / 栏3 / 栏4` selector pills in `CompareExplorerSidebar`.
