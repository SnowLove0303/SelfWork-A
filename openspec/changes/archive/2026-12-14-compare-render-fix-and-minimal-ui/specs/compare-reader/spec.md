# compare-reader Specification Delta

## MODIFIED Requirements

### Requirement: Multi-Format Decoders & L3 Legacy `.doc` Bridge
All supported file types (`.md`, `.txt`, `.docx`, `.pdf`, `.xlsx`, `.xls`, `.csv`, legacy `.doc`, and internal SelfWork documents) SHALL support reliable zero-blank rendering on Desktop and Web Preview:
- On Windows Desktop, Office/WPS document formats whose extensions have a registered `IPreviewHandler` CLSID in `HKCR` (`.doc`, `.docx`, `.xlsx`, `.xls`) SHALL embed that native OS handler cleanly inside a freshly constructed DPR-scaled child `HWND` per file switch (disposing previous single-use COM proxies cleanly and applying `SetRect` after `DoPreview()`), hiding automatically when overlays, Diff mode, or other modules become active.
- `.pdf` local and browser files SHALL default directly to official Mozilla `pdfjs-dist/web/pdf_viewer.mjs` (`PDFViewer` + `PDFFindController`) streaming via `/api/compare/raw` (with automatic `readCompareFileBytes` fallback on HTTP fetch error) so PDFs render crisply without third-party Shell `Preview Handler Class` blank-canvas failures.
- Users MAY toggle any natively previewed pane cleanly between `原生` and `内置` view directly from the pane header (`compare-switch-oss-view-<paneId>`) without rendering an extra horizontal sub-bar above the document viewport.
- Loopback HTTP `/api/compare/raw` MUST support `OPTIONS` PNA preflight and `Range` chunked streaming; `.docx`/`tabular`/`.pdf` fallback viewers MUST continue using lazy Search/Diff indexing without upfront full-document blocking; and `.doc` fallback text extraction MUST filter raw OLE2 internal stream metadata tokens.

#### Scenario: Instant non-blocking PDF and `.docx` / `.xlsx` open
- **WHEN** the user opens a `.pdf` file on Windows Desktop OR opens `.docx` / `.xlsx` / `.md` in `内置` view
- **THEN** `.pdf` SHALL mount Mozilla `PDFViewer` directly over `127.0.0.1` HTTP `Range` stream (falling back to IPC byte decode if loopback stream fails) with zero blank white/black screens
- **AND** lazy indexing populates `textBlocks` / `sheets` seamlessly when Global Search, `检索定位表`, or Text/Tabular Diff is invoked.

#### Scenario: Legacy `.doc` renders via direct cached `.pdf` conversion
- **WHEN** the user opens a `.doc` file in fallback PDF/web mode on a Windows desktop where WPS/Word/LibreOffice is available
- **THEN** the Tauri backend converts `.doc` directly to a cached `.pdf` in `%TEMP%/selfwork-compare-cache` and streams it over `127.0.0.1` HTTP.

#### Scenario: Windows Desktop embeds native Shell `IPreviewHandler` directly
- **WHEN** a Windows user opens a `.doc`, `.docx`, `.xlsx`, or `.xls` local file in a Compare pane on a host with registered Shell preview handlers (such as WPS Office or Microsoft Office)
- **THEN** the Tauri backend resolves the handler CLSID dynamically from `HKCR`, constructs a fresh child host window cleanly on file switch, calls `SetRect` after `DoPreview`, and renders exact native application output
- **AND** opening Radix Popovers/Dialogs, switching to Diff mode, or navigating away from `多栏阅览` hides or unloads the native child windows cleanly with zero occlusion.

#### Scenario: Scanned image-only PDF and unavailable `.doc` converter fallback
- **WHEN** a PDF contains zero extractable text characters OR a legacy `.doc` is opened on a host without Word/WPS/LibreOffice or Shell PreviewHandler
- **THEN** the PDF viewer SHALL render pages visually while disabling character-level Diff on lazy indexing, and the `.doc` viewer SHALL present a structured fallback view filtering raw OLE2 internal metadata tokens alongside an action to reveal/open via OS shell.

#### Scenario: Faithful `.docx`, `.xlsx`, and `.pdf` TextLayer rendering
- **WHEN** a user views `.docx`, `.xlsx`/`.xls`/`.csv`, or `.pdf` in `内置` view
- **THEN** `.docx` SHALL render via `docx-preview`; `.xlsx`/`.xls`/`.csv` SHALL render via `@js-preview/excel`; and `.pdf` SHALL render via official Mozilla `pdfjs-dist/web/pdf_viewer.mjs` (`PDFViewer`) supporting virtualized rendering, text selection, and search highlight marks.
