# Design: Zero-Copy Streaming, Lazy Indexing, and Native/OSS Viewers

## 1. L0-L4 Layering & Data Flow
- **L3 Rust HTTP Streaming (`local_api.rs` + `compare_fs.rs`)**:
  - Reuse the existing per-session 256-bit CSPRNG token and `127.0.0.1:<port>` listener in `local_api.rs` (zero new open ports).
  - Add `GET /api/compare/raw?path=<encoded>&token=<token>` supporting `Range` byte requests, strict canonical file checks, 64 MB cap, and `Access-Control-Allow-Origin: *` for loopback localhost/tauri origins.
  - Replace `.doc -> .docx` conversion in `compare_fs.rs` with `convert_office_to_pdf_sync` (`soffice.exe -env:UserInstallation=file:///.../lo-compare-profile --headless --norestore --convert-to pdf` + Word/WPS COM `ExportAsFixedFormat` 17), returning `{ status, converterName, pdfPath, fallbackText, reason }`.
- **L2/L3 Instant Open + Lazy Indexing (`compareDecoders.ts`)**:
  - `openCompareDocumentFast(fileRef)` performs zero heavy parsing:
    - `.pdf`: resolves `streamUrl` (Desktop HTTP raw endpoint) or `Blob` bytes (Browser) immediately; zero per-page `getTextContent` loop.
    - `.docx`: reads bytes only and feeds `CompareDocxView` (`docx-preview`) immediately; zero `mammoth` upfront.
    - `.doc`: converts once to cached `.pdf` via Tauri command and sets `streamUrl` directly to `/api/compare/raw?path=<pdfPath>&token=<token>`.
    - `.xlsx`: feeds bytes straight to `CompareExcelView` (`@js-preview/excel`) with zero `XLSX.read`.
    - `.md` / `.swdoc`: renders via shared `markdown-it` + `highlight.js` + `DOMPurify` singleton helper.
  - `ensureCompareDocumentIndexed(doc)` lazily runs `pdfjs` page text extraction, `mammoth`, or `XLSX.read` at most once per `doc` (keyed by promise cache) when Search, `检索定位表`, or Diff requests it.
- **L4 Mature Viewers**:
  - `ComparePdfView.tsx`: Dual-engine PDF viewer with **Native PDFium `<iframe>`** default (0ms hardware render, native toolbar/search/outline) and **Mozilla Official `pdfjs-dist/web/pdf_viewer.mjs` (`PDFViewer`, `PDFLinkService`, `PDFFindController`, `EventBus`)** mode for cross-pane keyword highlighting and zoom/page sync, with automatic safe detection for `pdfViewerEnabled` or user toggle.
  - `CompareDocxView.tsx`: Instant `docx-preview` paper surface + Desktop optional `"Office PDF"` conversion toggle for complex Chinese tables + safe horizontal scrolling inside wrapper so hanging indents never clip.
