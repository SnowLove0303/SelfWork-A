## MODIFIED Requirements

### Requirement: Multi-Format Decoders & L3 Legacy `.doc` Bridge
All supported file types (`.md`, `.txt`, `.docx`, `.pdf`, `.xlsx`, `.xls`, `.csv`, legacy `.doc`, and internal SelfWork documents) SHALL be dispatched via a declarative L1 format registry to non-blocking instant viewers paired with lazy background Search/Diff indexing, loopback HTTP `Range` streaming, in-memory LRU caching, and progressive `.doc` PDF conversion:
- Loopback HTTP `/api/compare/raw` MUST handle `OPTIONS` preflight with `Access-Control-Allow-Private-Network: true` and `Access-Control-Allow-Origin: *` so `http://tauri.localhost` WebView2 streams PDFs via HTTP `Range` chunks directly into `pdfjsLib.getDocument({ url })` without full-file Base64 IPC fallback.
- Legacy `.doc` conversion MUST prioritize fast isolated COM (`KWPS.Application` / `WPS.Application` / `Word.Application`, never quitting shared instances that already host open user documents) before LibreOffice fallback, using atomic per-job staging directories in `%TEMP%/selfwork-compare-cache`.
- Opening an uncached `.doc` MUST immediately render cached `.pdf` if present, or present fast extracted readable text immediately while background `.doc -> .pdf` conversion runs and upgrades the pane seamlessly upon completion; binding or browsing a folder on Desktop MUST opportunistically pre-warm `.doc` files in the background without blocking UI.
- Previously opened documents with matching `(path, modifiedMs, sizeBytes)` MUST hit an in-memory LRU cache (`compareDecoders.ts`) on carousel `< Prev / Next >` stepping.
- `.docx` MUST mount `docx-preview` immediately without running `mammoth` or `DOMParser` before first paint (with optional cached Office PDF toggle on Desktop); `.xlsx`/`.xls`/`.csv` MUST mount `@js-preview/excel` without eagerly parsing 5,000-row SheetJS matrices; `.md` / internal workspace docs MUST render via `markdown-it` + `highlight.js` + `DOMPurify`.

#### Scenario: Instant non-blocking PDF and `.docx` / `.xlsx` open
- **WHEN** the user opens a `.pdf`, `.docx`, `.xlsx`, or `.md` file in any Compare pane
- **THEN** the pane mounts its `PDFViewer` (via HTTP Range URL or Blob) / `docx-preview` / `@js-preview/excel` / `markdown-it` viewer directly without running upfront full-document text or SheetJS extraction, and hits the in-memory LRU cache on subsequent revisits
- **AND** lazy indexing populates `textBlocks` / `sheets` seamlessly only when the user invokes Global Search, `检索定位表`, or Text/Tabular Diff

#### Scenario: Legacy `.doc` renders via direct cached `.pdf` conversion
- **WHEN** the user opens a `.doc` file on a Windows desktop
- **THEN** if its cached `.pdf` exists in `%TEMP%/selfwork-compare-cache`, it streams immediately via `127.0.0.1` HTTP; otherwise readable fallback text opens without blocking while background COM/LibreOffice conversion generates the `.pdf` cache and seamlessly upgrades the pane
- **AND** subsequent opens or pre-warmed folder steps hit the `.pdf` cache immediately

#### Scenario: Scanned image-only PDF and unavailable `.doc` converter fallback
- **WHEN** a PDF contains zero extractable text characters OR a legacy `.doc` is opened on a host without Word/WPS/LibreOffice
- **THEN** the PDF viewer SHALL render pages visually while disabling character-level Diff with an explicit scan notice on lazy indexing, and the `.doc` viewer SHALL present a structured fallback view with extracted readable text snippets (if any) and an action to reveal/open via the OS shell rather than failing silently.

#### Scenario: Faithful `.docx`, `.xlsx`, and `.pdf` TextLayer rendering
- **WHEN** a user opens a `.docx`, `.xlsx`/`.xls`/`.csv`, or `.pdf` file in any pane under default View mode
- **THEN** `.docx` SHALL render immediately via `docx-preview` (with optional cached Office PDF view on Desktop); `.xlsx`/`.xls`/`.csv` SHALL render immediately via `@js-preview/excel`; and `.pdf` SHALL render via official Mozilla `pdfjs-dist/web/pdf_viewer.mjs` (`PDFViewer`) supporting virtualized rendering, text selection, and search highlight marks.
