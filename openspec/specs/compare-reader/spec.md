# compare-reader Specification

## Purpose
Defines the Multi-Pane Compare Reader (`compare`) workspace module, integrated folder explorer, path-bound pane carousel stepping, multi-format L3 decoders (`.md`, `.docx`, `.doc`, `.pdf`, `.xlsx`/`.xls`/`.csv`, `swdoc`), cross-pane search, diff engines, and session persistence.

## Requirements

### Requirement: Pluggable Multi-Pane Compare Workspace (`compare`)
The workbench SHALL provide a fifth pluggable workspace module (`多栏阅览`, `ModuleId = 'compare'`) supporting `2`, `3`, and `4` (`split` or `2x2` grid) resizable panes, single-pane Pin Lock protection, pane maximize/restore, and full compatibility with Dark and Light design tokens and accessible Radix UI primitives.

#### Scenario: Pin-locked reference pane preservation
- **WHEN** Pane 1 holds an open document with Pin Lock enabled and the user opens or steps a folder document targeting an unlocked slot or invokes "Send to Compare"
- **THEN** the pane state machine SHALL keep Pane 1's document, scroll position, and Pin status untouched and route the incoming file or folder queue to the selected unlocked pane.

### Requirement: Integrated Folder Explorer & Path-Bound Pane Carousel
The module SHALL embed a collapsible folder Explorer with per-pane independent directory memory (`栏 1`..`栏 N` slots), optional dual-split directory tree mode (`拆分双树`), direct path navigation, pinned/recent directories, format filtering, explicit per-pane independent folder assignment, and a visible per-pane inline directory path bar inside each pane header, while each pane supports `< Prev / Next >` sequential file stepping across its own bound directory.

#### Scenario: Stepping through a 3-document folder inside Pane 2
- **WHEN** a user binds a directory containing 3 supported documents (e.g., `feedback_a.docx`, `spec_b.pdf`, `bom_c.xlsx`) to Pane 2 while ignoring Office lock files (`~$*.docx`)
- **THEN** Pane 2 SHALL display `folder / (1 / 3)` with the first file rendered, and clicking `Next >` twice SHALL transition deterministically to `2 / 3` and `3 / 3` while keeping Pane 1 unchanged.

#### Scenario: Empty or invalid directory boundary handling
- **WHEN** a user enters a nonexistent path or binds a directory containing zero supported documents
- **THEN** the Explorer and pane state SHALL emit a structured non-fatal diagnostic message without crashing or discarding previously valid pinned panes, offering filter relaxation or directory re-selection.

#### Scenario: Independent multi-folder binding across Pane 1 and Pane 2
- **WHEN** a user binds Folder A (`dirA` containing 2 files) to Pane 1 and binds a distinct Folder B (`dirB` containing 3 files) to Pane 2—either via Explorer per-pane target pills, pane header folder picker, or pane folder path bar
- **THEN** Pane 1 SHALL display `dirA 1/2`, Pane 2 SHALL display `dirB 1/3`, and stepping `Next >` in Pane 2 SHALL advance only Pane 2 (`2/3`) without altering Pane 1's bound directory or active file.

#### Scenario: Unified empty-pane folder binding flow
- **WHEN** the user clicks "绑定文件夹切换" inside an empty `ComparePane`
- **THEN** it SHALL invoke the unified `onBindFolderToPane(pane.id)` handler (native directory dialog on Tauri desktop, or browser directory import fallback in Web Preview) consistently with the pane header folder icon.

#### Scenario: Per-pane Explorer directory memory tabs & dual-split browsing
- **WHEN** Pane 1 Explorer slot is navigated to `dirA` and the user switches Explorer tab to `栏 2` (or toggles `拆分双树` split view) and navigates `栏 2` to a distinct `dirB`
- **THEN** `栏 1` SHALL retain `dirA` and its cached directory entries independently without being overwritten by `dirB`
- **AND** toggling back to `栏 1` or inspecting both panels in `拆分双树` SHALL show `dirA` in `栏 1` and `dirB` in `栏 2` simultaneously, while each pane header renders an inline path input (`pane-inline-path-input-<id>`) capable of switching that pane's bound folder in place.

### Requirement: Multi-Format Decoders & L3 Legacy `.doc` Bridge
All supported file types (`.md`, `.txt`, `.docx`, `.pdf`, `.xlsx`, `.xls`, `.csv`, legacy `.doc`, and internal SelfWork documents) SHALL support Windows Shell native `IPreviewHandler` embedding on Desktop when registered for the file extension, alongside non-blocking OSS viewers and lazy Search/Diff indexing:
- On Windows Desktop, for any local file whose extension has a registered `IPreviewHandler` CLSID in `HKCR` (`.doc`, `.docx`, `.xlsx`, `.xls`, `.pdf`, etc.), the Compare pane MUST default to embedding that native OS handler directly inside a clipped child host window (`原生 WPS/Office 预览`), switching files in place without format conversion overhead and hiding automatically when overlays, Diff mode, or other modules become active.
- Users MAY toggle any natively previewed pane cleanly to `内置视图` (Mozilla `PDFViewer`, `docx-preview`, `@js-preview/excel`, `markdown-it`) at any time, and hosts without a Shell `IPreviewHandler` (or Web Preview / browser uploads) MUST seamlessly use the non-blocking OSS viewers.
- Loopback HTTP `/api/compare/raw` MUST support `OPTIONS` PNA preflight and `Range` chunked streaming; `.docx`/`tabular`/`.pdf` fallback viewers MUST continue using lazy Search/Diff indexing without upfront full-document blocking; and `.doc` fallback text extraction MUST filter raw OLE2 internal stream metadata tokens.

#### Scenario: Instant non-blocking PDF and `.docx` / `.xlsx` open
- **WHEN** the user opens a `.pdf`, `.docx`, `.xlsx`, or `.md` file in `内置视图` (or when no OS Shell preview handler exists)
- **THEN** the pane mounts Mozilla `PDFViewer` / `docx-preview` / `@js-preview/excel` / `markdown-it` directly without running upfront full-document text or SheetJS extraction, and hits the in-memory LRU cache on subsequent revisits
- **AND** lazy indexing populates `textBlocks` / `sheets` seamlessly when Global Search, `检索定位表`, or Text/Tabular Diff is invoked

#### Scenario: Legacy `.doc` renders via direct cached `.pdf` conversion
- **WHEN** the user opens a `.doc` file in fallback PDF/web mode on a Windows desktop where WPS/Word/LibreOffice is available
- **THEN** the Tauri backend converts `.doc` directly to a cached `.pdf` in `%TEMP%/selfwork-compare-cache` and streams it over `127.0.0.1` HTTP

#### Scenario: Windows Desktop embeds native Shell `IPreviewHandler` directly
- **WHEN** a Windows user opens a `.doc`, `.docx`, `.xlsx`, `.xls`, or `.pdf` local file in a Compare pane on a host with registered Shell preview handlers (such as WPS Office or Microsoft Office)
- **THEN** the Tauri backend resolves the handler CLSID dynamically from `HKCR`, attaches it inside the pane's DPR-scaled child window rectangle, and renders exact native application output without converting the file
- **AND** opening Radix Popovers/Dialogs, switching to Diff mode, or navigating away from `多栏阅览` hides or unloads the native child windows cleanly with zero occlusion

#### Scenario: Scanned image-only PDF and unavailable `.doc` converter fallback
- **WHEN** a PDF contains zero extractable text characters OR a legacy `.doc` is opened on a host without Word/WPS/LibreOffice or Shell PreviewHandler
- **THEN** the PDF viewer SHALL render pages visually while disabling character-level Diff on lazy indexing, and the `.doc` viewer SHALL present a structured fallback view filtering raw OLE2 internal metadata tokens alongside an action to reveal/open via OS shell.

#### Scenario: Faithful `.docx`, `.xlsx`, and `.pdf` TextLayer rendering
- **WHEN** a user views `.docx`, `.xlsx`/`.xls`/`.csv`, or `.pdf` in `内置视图`
- **THEN** `.docx` SHALL render via `docx-preview`; `.xlsx`/`.xls`/`.csv` SHALL render via `@js-preview/excel`; and `.pdf` SHALL render via official Mozilla `pdfjs-dist/web/pdf_viewer.mjs` (`PDFViewer`) supporting virtualized rendering, text selection, and search highlight marks.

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
