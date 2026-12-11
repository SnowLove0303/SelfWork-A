# Change: Instant Zero-Pre-Decode Compare Pipeline & Mature Open-Source/Native Viewers

## Why
User testing on real Chinese MSDS/TDS documents (`PU-1001_msds_CN 冠志.doc`) and comparison with the previous implementation identified two systemic bottlenecks:
1. **Slow open latency caused by synchronous pre-decoding**: `loadFileIntoPane` currently blocks rendering until `decodeCompareDocument()` runs heavy full-document parsing (`mammoth.convertToHtml` + `DOMParser`, looping every PDF page for `getTextContent()`, `XLSX.read` across 5,000 rows per sheet) and Base64 IPC serialization, even before displaying page 1.
2. **Hand-rolled/approximated viewers**:
   - Legacy `.doc` was converted to `.docx` and fed into JS `docx-preview`, causing negative hanging-indent overflow (`0.1 产品名称：`) on Chinese multi-column tables and double-decoding overhead.
   - Markdown used a hand-rolled regex scanner instead of `markdown-it` + `highlight.js` + `DOMPurify`.
   - PDF used a hand-rolled `PdfCanvasPage` canvas/textLayer wrapper instead of Chrome/Edge WebView2's native C++ PDFium viewer and Mozilla's official `pdfjs-dist/web/pdf_viewer.mjs` (`PDFViewer` + `PDFFindController`).

## What Changes
- **Zero-Copy Local HTTP Stream + Print-Fidelity Office-to-PDF Cache (`L3` Rust)**:
  - Add token-authenticated loopback-only routes on `local_api.rs` (`/api/compare/raw`) streaming local files and cached PDFs with HTTP `Range` support (`Content-Type`, zero Base64 IPC).
  - Upgrade `compare_fs.rs` Office conversion to emit print-exact **`.pdf`** (`soffice.exe -env:UserInstallation=... --headless --convert-to pdf` / COM `ExportAsFixedFormat` 17) cached in `%TEMP%/selfwork-compare-cache/` keyed by `(path, mtime, size)`.
- **Zero-Pre-Decode Fast Open + On-Demand Lazy Indexing (`L2`/`L3` TS)**:
  - Split `decodeCompareDocument` into `openCompareDocumentFast` (instant stream URL / raw bytes / Markdown HTML with zero `mammoth`, zero full-PDF text loop, and zero upfront `XLSX.read`) and `ensureCompareDocumentIndexed` (on-demand lazy extraction triggered only when Search or Diff runs).
- **Mature Open-Source / Native Viewers Only (`L4`)**:
  - **PDF & Converted `.doc` / Print-Fidelity `.docx`**: Primary native **WebView2 / Chrome PDFium `<iframe>`** for instant 0-JS hardware rendering, paired with an optional/synced toggle backed by official Mozilla **`pdfjs-dist/web/pdf_viewer.mjs`** (`PDFViewer`, `PDFFindController`, `PDFLinkService`, `EventBus`) for cross-pane keyword highlighting and synchronized scrolling—eliminating hand-rolled `PdfCanvasPage`.
  - **Markdown**: Replace hand-rolled regex HTML generator completely with **`markdown-it` + `highlight.js` + `DOMPurify`**.
  - **Excel / `.docx`**: Open `@js-preview/excel` and `docx-preview` immediately with zero upfront SheetJS/mammoth blocking, plus optional desktop `"Office 原貌PDF"` switch for complex `.docx` tables and relaxed horizontal overflow containment for `.docx` paper margins.

## Impact
- **Affected Specs**: `openspec/specs/compare-reader/spec.md`
- **Affected Code**: `src-tauri/src/local_api.rs`, `src-tauri/src/compare_fs.rs`, `src-tauri/src/lib.rs`, `src/types/compare.ts`, `src/services/compareBridge.ts`, `src/services/compareDecoders.ts`, `src/components/CompareView.tsx`, `src/components/compare/ComparePdfView.tsx`, `src/components/compare/CompareDocxView.tsx`, `src/components/compare/CompareDocumentBody.tsx`, `src/components/compare/ComparePane.tsx`, `src/styles/globals.css`, `scripts/verify-compare.mjs`.
