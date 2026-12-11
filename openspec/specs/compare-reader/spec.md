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
The module SHALL embed a collapsible folder Explorer with direct path navigation, pinned/recent directories, format filtering, and explicit per-pane independent folder assignment (`栏1`..`栏N` each capable of binding a distinct directory path), while each pane supports `< Prev / Next >` sequential file stepping across its own bound directory.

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

### Requirement: Multi-Format Decoders & L3 Legacy `.doc` Bridge
All supported file types (`.md`, `.txt`, `.docx`, `.pdf`, `.xlsx`, `.xls`, `.csv`, legacy `.doc`, and internal SelfWork documents) SHALL be dispatched via a declarative L1 format registry to non-blocking instant viewers paired with lazy background Search/Diff indexing:
- `.pdf` and Office-converted PDF documents MUST mount immediately via streaming URL (`http://127.0.0.1:<port>/api/compare/raw` on Desktop or `Blob` URL in Browser) into official Mozilla `pdfjs-dist/web/pdf_viewer.mjs` (`PDFViewer` + `PDFFindController` + `EventBus`) by default for crisp in-DOM virtualized rendering, sync scroll, and search highlight parity, with a toggleable native Chrome/Edge PDFium (`<iframe>`) mode.
- `.docx` MUST mount `docx-preview` immediately without running `mammoth` or `DOMParser` before first paint, and desktop users with local Office/LibreOffice MAY switch a `.docx` pane to cached print-fidelity PDF view with one click.
- Legacy `.doc` MUST convert directly to print-exact cached `.pdf` via local LibreOffice (`-env:UserInstallation=... --headless --convert-to pdf`) or Word/WPS COM, falling back to plain-text fragment preview or OS open when no converter exists.
- `.xlsx` / `.xls` / `.csv` MUST mount `@js-preview/excel` without eagerly parsing up to 5,000 rows via SheetJS before mount; SheetJS parsing MUST run lazily only on Search, `检索定位表`, or Diff activation.
- `.md` / `.markdown` / internal workspace docs MUST render via `markdown-it` + `highlight.js` + `DOMPurify` instead of bespoke regex parsing.
- Full-text Search and Diff indexing MUST run lazily on demand when Search or Diff is activated, never blocking initial document preview mount.

#### Scenario: Instant non-blocking PDF and `.docx` / `.xlsx` open
- **WHEN** the user opens a `.pdf`, `.docx`, `.xlsx`, or `.md` file in any Compare pane
- **THEN** the pane mounts its native PDFium / `PDFViewer` / `docx-preview` / `@js-preview/excel` / `markdown-it` viewer directly without running upfront full-document text or SheetJS extraction
- **AND** lazy indexing populates `textBlocks` / `sheets` seamlessly only when the user invokes Global Search, `检索定位表`, or Text/Tabular Diff

#### Scenario: Legacy `.doc` renders via direct cached `.pdf` conversion
- **WHEN** the user opens a `.doc` file on a Windows desktop where LibreOffice, Word, or WPS is installed
- **THEN** the Tauri backend converts `.doc` directly to a cached `.pdf` in `%TEMP%/selfwork-compare-cache` (bypassing `.doc -> .docx -> docx-preview` layout drift) and streams it over `127.0.0.1` HTTP into the native PDF viewer
- **AND** subsequent opens of the unchanged `.doc` hit the `.pdf` cache immediately

#### Scenario: Scanned image-only PDF and unavailable `.doc` converter fallback
- **WHEN** a PDF contains zero extractable text characters OR a legacy `.doc` is opened on a host without Word/WPS/LibreOffice
- **THEN** the PDF viewer SHALL render pages visually while disabling character-level Diff with an explicit scan notice on lazy indexing, and the `.doc` viewer SHALL present a structured fallback view with extracted readable text snippets (if any) and an action to reveal/open via the OS shell rather than failing silently.

#### Scenario: Faithful `.docx`, `.xlsx`, and `.pdf` TextLayer rendering
- **WHEN** a user opens a `.docx`, `.xlsx`/`.xls`/`.csv`, or `.pdf` file in any pane under default View mode
- **THEN** `.docx` SHALL render immediately via `docx-preview` (with optional cached Office PDF view on Desktop); `.xlsx`/`.xls`/`.csv` SHALL render immediately via `@js-preview/excel`; and `.pdf` SHALL render via native PDFium or official Mozilla `pdfjs-dist/web/pdf_viewer.mjs` (`PDFViewer`) supporting text selection and search highlight marks.

### Requirement: Cross-Pane Search, Sync Scroll, Text Diff, and Tabular Key-Column Diff
The compare workbench SHALL support unified cross-pane keyword search with per-pane match counts and jumping, optional proportional sync scroll, cross-format plain-text Diff with automatic recalculation on folder stepping (**P1**), and spreadsheet key-column row/cell Diff.

#### Scenario: Cross-format search and P1 auto-re-diff across folder queue steps
- **WHEN** Pane 1 (`baseline.docx`) and Pane 2 (`reviews/`, holding multiple files) have Text Diff active and the user steps Pane 2 via `Next >` to the next file (`review_2.pdf`)
- **THEN** the Diff engine SHALL automatically recompute paragraph/line differences between `baseline.docx` and the extracted text of `review_2.pdf`, and global search SHALL highlight matches with exact per-pane hit counts across both formats.

#### Scenario: Spreadsheet Key-Column Diff classification
- **WHEN** two tabular workbooks are compared with a chosen key column (e.g. `PartNo`)
- **THEN** `diffTabularSheetsByKey` SHALL classify rows as `added`, `removed`, `modified` (recording changed column names), or `unchanged` deterministically regardless of input row order.

### Requirement: Compare Session Persistence (**P2**), File Change Detection (**P3**), and Workbench Synergy
The module SHALL persist active layout, pinned states, bound directories, and named session presets in SQLite (`P2`), detect external file modifications on loaded local files (`P3`), and allow sending selected excerpts into SelfWork `待办清单` or `文档表格`.

#### Scenario: Session persistence round-trip and external change detection
- **WHEN** workspace state is normalized after reload or a bound local file's `modifiedMs` / `size` changes on disk
- **THEN** normalized layout panes restore their bound directory and queue positions cleanly, and the stale pane surfaces a non-destructive external-update indicator allowing one-click reload and diff refresh.
