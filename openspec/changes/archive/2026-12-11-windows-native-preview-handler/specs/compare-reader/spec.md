## MODIFIED Requirements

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
