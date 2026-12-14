# compare-reader Specification

## Purpose
Defines the Multi-Pane Compare Reader (`compare`) workspace module, integrated folder explorer, path-bound pane carousel stepping, multi-format L3 decoders (`.md`, `.docx`, `.doc`, `.pdf`, `.xlsx`/`.xls`/`.csv`, `swdoc`), cross-pane search, diff engines, and session persistence.

## Requirements

### Requirement: Pluggable Multi-Pane Compare Workspace (`compare`)
The workbench SHALL provide a fifth pluggable workspace module (`多栏阅览`, `ModuleId = 'compare'`) supporting `双栏` (`2-cols`), `三栏` (`3-cols`), and `四栏` (`2x2-grid` top-bottom/left-right grid as the default 4-pane layout, transparently migrating any legacy `'4-cols'` state to `'2x2-grid'`), single-pane Pin Lock protection, proportional boundary dragging across all visible column boundaries, row boundaries in `2x2-grid`, and Explorer sidebar boundary under strictly conserved container dimensions (double-click to restore equal ratios and automatically suspending Win32 native `HWND` overlays while dragging), pane maximize/restore, and full compatibility with Dark and Light design tokens and accessible Radix UI primitives.

#### Scenario: Pin-locked reference pane preservation
- **WHEN** Pane 1 holds an open document with Pin Lock enabled and the user opens or steps a folder document targeting an unlocked slot or invokes "Send to Compare"
- **THEN** the pane state machine SHALL keep Pane 1's document, scroll position, and Pin status untouched and route the incoming file or folder queue to the selected unlocked pane.

#### Scenario: Dragging pane boundaries under fixed workspace bounds
- **WHEN** the user views `双栏`, `三栏`, or `四栏` (`2x2-grid`) and drags any column divider, the `2x2-grid` horizontal row divider, or the Explorer sidebar divider
- **THEN** adjacent panes resize proportionally (`newA + newB === prevA + prevB`) without overflowing total viewport width/height, native Win32 preview windows yield pointer events cleanly during drag and re-sync upon release, and double-clicking any divider restores equal proportions.

### Requirement: Integrated Folder Explorer & Path-Bound Pane Carousel
The module SHALL embed a collapsible folder Explorer with per-pane independent directory memory (`栏 1`..`栏 N` slots) whose top bar aligns strictly in height with the stage toolbar (`h-header`), minimal top controls (`栏` tabs, optional `拆分双树` split view, and collapse), a clean Directory Selector Popover (`[↑] [目录名 ▾]` combining path pasting, native folder picking, pin/unpin, sync-to-all, and recent/pinned quick-pick without cluttering the sidebar with truncated full-width path inputs or multi-row chip walls), a compact filter+search row, and a 100% symmetrical minimal pane header (`[栏i · Pin · 文件名]` + `[< 队列 ▾ > · 📁 · ··· · ⤢ · ×]`) across all file formats.

#### Scenario: Stepping through a 3-document folder inside Pane 2
- **WHEN** a user binds a directory containing 3 supported documents (e.g., `feedback_a.docx`, `spec_b.pdf`, `bom_c.xlsx`) to Pane 2 while ignoring Office lock files (`~$*.docx`)
- **THEN** Pane 2 SHALL display `folder / (1 / 3)` with the first file rendered, and clicking `Next >` twice SHALL transition deterministically to `2 / 3` and `3 / 3` while keeping Pane 1 unchanged.

#### Scenario: Empty or invalid directory boundary handling
- **WHEN** a user enters a nonexistent path or binds a directory containing zero supported documents
- **THEN** the Explorer and pane state SHALL emit a structured non-fatal diagnostic message without crashing or discarding previously valid pinned panes, offering filter relaxation or directory re-selection.

#### Scenario: Parent-subfolder or file-path smart binding fallback
- **WHEN** a user binds a parent directory containing only subfolders OR pastes a specific local document path into a pane path control
- **THEN** a parent directory with zero direct root files SHALL clear stale content cleanly and present interactive subfolder shortcuts plus a recursive `扫描全部子目录文档` toggle inside that pane, and pasting a local file path SHALL automatically open that file while binding its parent folder queue centered on it.

#### Scenario: Independent multi-folder binding across Pane 1 and Pane 2
- **WHEN** a user binds Folder A (`dirA` containing 2 files) to Pane 1 and binds a distinct Folder B (`dirB` containing 3 files) to Pane 2—either via Explorer per-pane tabs/auto-bind, pane path popover, or modern native folder picker
- **THEN** Pane 1 SHALL display `dirA 1/2`, Pane 2 SHALL display `dirB 1/3`, and stepping `Next >` in Pane 2 SHALL advance only Pane 2 (`2/3`) without altering Pane 1's bound directory or active file.

#### Scenario: Unified empty-pane folder binding flow
- **WHEN** the user clicks folder selection inside an empty `ComparePane` or uses the pane header path popover
- **THEN** it SHALL suspend active Win32 native preview child HWNDs and invoke the owner-parented modern Windows `IFileOpenDialog` (`FOS_PICKFOLDERS`) on Tauri desktop (or browser directory import fallback in Web Preview) consistently.

#### Scenario: Per-pane Explorer directory memory tabs & dual-split browsing
- **WHEN** Pane 1 Explorer slot is navigated to `dirA` and the user switches Explorer tab to `栏 2` (or toggles `拆分双树` split view) and navigates `栏 2` to a distinct `dirB`
- **THEN** `栏 1` SHALL retain `dirA` and its cached directory entries independently without being overwritten by `dirB`
- **AND** toggling back to `栏 1` or inspecting both panels in `拆分双树` SHALL show `dirA` in `栏 1` and `dirB` in `栏 2` simultaneously, while interactive navigation into a folder with supported documents under unlocked `栏 i` immediately binds `栏 i` without requiring a secondary click.

#### Scenario: Uniform single-row header alignment across mixed formats
- **WHEN** Pane 1 displays a Word document and Pane 2 displays a PDF document
- **THEN** both pane headers SHALL render identical aligned horizontal controls (`[栏i · Pin · 文件名]` and `[< 队列 ▾ > · 📁 · ··· · ⤢ · ×]`) without asymmetric format-specific button pileups, while placing Explorer's path/recent controls cleanly inside `[目录名 ▾]` and format view switches inside `···`.

### Requirement: Multi-Format Decoders & L3 Legacy `.doc` Bridge
All supported file types (`.md`, `.txt`, `.docx`, `.pdf`, `.xlsx`, `.xls`, `.csv`, legacy `.doc`, and internal SelfWork documents) SHALL support reliable zero-blank rendering on Desktop and Web Preview:
- On Windows Desktop, Office/WPS document formats whose extensions have a registered `IPreviewHandler` CLSID in `HKCR` (`.doc`, `.docx`, `.xlsx`, `.xls`) SHALL embed that native OS handler cleanly inside a freshly constructed DPR-scaled child `HWND` per file switch (disposing previous single-use COM proxies cleanly and applying `SetRect` after `DoPreview()`), hiding automatically when overlays, splitter drags, Diff mode, or other modules become active.
- `.pdf` local and browser files SHALL default directly to official Mozilla `pdfjs-dist/web/pdf_viewer.mjs` (`PDFViewer` + `PDFFindController`) streaming via `/api/compare/raw` (with automatic `readCompareFileBytes` fallback on HTTP fetch error), defaulting to responsive `'page-width'` fit with symmetrical stage margins and smooth ResizeObserver refitting, free of harsh jet-black page gaps.
- All built-in scrollable document viewers (PDF, DOCX, Excel fallback, Markdown/Text, and Explorer lists) SHALL render high-contrast, unmistakable vertical and horizontal scrollbars (`"滑动框"`) whenever content exceeds the pane viewport.
- Users MAY switch views (`原生` / `内置` for Office native handlers; `开源 PDF.js` / `原生极速` / `抽取文本` for PDF; `原生工作簿` / `检索定位表` for spreadsheets) cleanly from the pane's unified `···` popover without cluttering the header or adding extra sub-bars.
- Loopback HTTP `/api/compare/raw` MUST support `OPTIONS` PNA preflight and `Range` chunked streaming; `.docx`/`tabular`/`.pdf` fallback viewers MUST continue using lazy Search/Diff indexing without upfront full-document blocking; and `.doc` fallback text extraction MUST filter raw OLE2 internal stream metadata tokens.

#### Scenario: Instant non-blocking PDF and `.docx` / `.xlsx` open
- **WHEN** the user opens a `.pdf` file on Windows Desktop OR opens `.docx` / `.xlsx` / `.md` in `内置` view
- **THEN** `.pdf` SHALL mount Mozilla `PDFViewer` in comfortable `'page-width'` fit over `127.0.0.1` HTTP `Range` stream (falling back to IPC byte decode if loopback stream fails) with clean margins and zero blank white/black screens
- **AND** lazy indexing populates `textBlocks` / `sheets` seamlessly when Global Search, `检索定位表`, or Text/Tabular Diff is invoked.

#### Scenario: Legacy `.doc` renders via direct cached `.pdf` conversion
- **WHEN** the user opens a `.doc` file in fallback PDF/web mode on a Windows desktop where WPS/Word/LibreOffice is available
- **THEN** the Tauri backend converts `.doc` directly to a cached `.pdf` in `%TEMP%/selfwork-compare-cache` and streams it over `127.0.0.1` HTTP.

#### Scenario: Windows Desktop embeds native Shell `IPreviewHandler` directly
- **WHEN** a Windows user opens a `.doc`, `.docx`, `.xlsx`, or `.xls` local file in a Compare pane on a host with registered Shell preview handlers (such as WPS Office or Microsoft Office)
- **THEN** the Tauri backend resolves the handler CLSID dynamically from `HKCR`, constructs a fresh child host window cleanly on file switch, calls `SetRect` after `DoPreview`, and renders exact native application output
- **AND** opening Radix Popovers/Dialogs, dragging pane splitters, switching to Diff mode, or navigating away from `多栏阅览` hides or unloads the native child windows cleanly with zero occlusion.

#### Scenario: Scanned image-only PDF and unavailable `.doc` converter fallback
- **WHEN** a PDF contains zero extractable text characters OR a legacy `.doc` is opened on a host without Word/WPS/LibreOffice or Shell PreviewHandler
- **THEN** the PDF viewer SHALL render pages visually while disabling character-level Diff on lazy indexing, and the `.doc` viewer SHALL present a structured fallback view filtering raw OLE2 internal metadata tokens alongside an action to reveal/open via OS shell.

#### Scenario: Faithful `.docx`, `.xlsx`, and `.pdf` TextLayer rendering
- **WHEN** a user views `.docx`, `.xlsx`/`.xls`/`.csv`, or `.pdf` in `内置` view
- **THEN** `.docx` SHALL render via `docx-preview`; `.xlsx`/`.xls`/`.csv` SHALL render via `@js-preview/excel`; and `.pdf` SHALL render via official Mozilla `pdfjs-dist/web/pdf_viewer.mjs` (`PDFViewer`) supporting virtualized rendering, text selection, responsive page-width fitting, and search highlight marks alongside unmistakable high-contrast scrollbars.

### Requirement: Cross-Pane Search, Sync Scroll, Text Diff, and Tabular Key-Column Diff
The compare workbench SHALL support unified cross-pane keyword search with per-pane match counts and jumping, optional proportional sync scroll, cross-format plain-text Diff with automatic recalculation on folder stepping (**P1**), and spreadsheet key-column row/cell Diff.

#### Scenario: Cross-format search and P1 auto-re-diff across folder queue steps
- **WHEN** Pane 1 (`baseline.docx`) and Pane 2 (`reviews/`, holding multiple files) have Text Diff active and the user steps Pane 2 via `Next >` to the next file (`review_2.pdf`)
- **THEN** the Diff engine SHALL automatically recompute paragraph/line differences between `baseline.docx` and the extracted text of `review_2.pdf`, and global search SHALL highlight matches with exact per-pane hit counts across both formats.

#### Scenario: Spreadsheet Key-Column Diff classification
- **WHEN** two tabular workbooks are compared with a chosen key column (e.g. `PartNo`)
- **THEN** `diffTabularSheetsByKey` SHALL classify rows as `added`, `removed`, `modified` (recording changed column names), or `unchanged` deterministically regardless of input row order.

### Requirement: Compare Session Persistence (**P2**), File Change Detection (**P3**), and Workbench Synergy
The module SHALL persist active layout, pinned states, bound directories, per-pane Explorer directories (`paneExplorerDirs`), and named session presets in SQLite (`P2`), detect external file modifications on loaded local files (`P3`), and allow sending selected excerpts into SelfWork `待办清单` or `文档表格`.

#### Scenario: Session persistence round-trip and external change detection
- **WHEN** workspace state is normalized after reload or a bound local file's `modifiedMs` / `size` changes on disk
- **THEN** normalized layout panes restore their bound directory, per-pane Explorer remembered paths (falling back gracefully to `boundFolderDir` / `lastDirectory` for legacy snapshots), and queue positions cleanly, and the stale pane surfaces a non-destructive external-update indicator allowing one-click reload and diff refresh.
