## MODIFIED Requirements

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
