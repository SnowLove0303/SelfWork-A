# Tasks: Instant Mature Compare Viewers & Lazy Indexing

## 1. Dependencies & OpenSpec Baseline
- [x] **1.1** Install `markdown-it`, `highlight.js`, `dompurify` (and `@types/markdown-it`, `@types/dompurify`) via `pnpm add` and validate OpenSpec change.

## 2. L3 Rust Zero-Copy Stream & Print-Exact Office-to-PDF Cache
- [x] **2.1** Add `convert_office_to_pdf_sync` (`compare_convert_office_to_pdf`, LibreOffice isolated `-env:UserInstallation` + COM fallback, cached in `%TEMP%/selfwork-compare-cache/pdf_<hash>.pdf`) in `src-tauri/src/compare_fs.rs`, add unit tests, and register in `src-tauri/src/lib.rs`.
- [x] **2.2** Add `GET /api/compare/raw` (token-authenticated `127.0.0.1` loopback-only streaming with MIME types & HTTP `Range` support) in `src-tauri/src/local_api.rs`.

## 3. L2/L3 Non-Blocking Open + Lazy Indexing & OSS Markdown
- [x] **3.1** Refactor `src/types/compare.ts`, `src/services/compareBridge.ts`, and `src/services/compareDecoders.ts`:
  - Replace hand-rolled `renderMarkdownToSafeHtml` with `markdown-it` + `highlight.js` + `DOMPurify`.
  - Split `openCompareDocumentFast` (zero blocking `mammoth`, zero full-PDF text loop, zero upfront `XLSX.read`, direct stream URL on Desktop) from `ensureCompareDocumentIndexed` (lazy Search/Diff indexing).
- [x] **3.2** Wire `CompareView.tsx` lazy indexing trigger when `searchQuery` becomes non-empty or `diffMode !== 'none'`.

## 4. L4 Mature PDFium + Official `pdfjs-dist/web` `PDFViewer` + Word PDF Option
- [x] **4.1** Rewrite `ComparePdfView.tsx` using official Mozilla `pdfjs-dist/web/pdf_viewer.mjs` (`PDFViewer` + `PDFFindController` + `PDFLinkService` + `EventBus`) primary virtualized mode + Chrome/Edge Native PDFium `<iframe>` toggle.
- [x] **4.2** Upgrade `CompareDocxView.tsx` & `CompareDocumentBody.tsx` & `src/styles/globals.css`: remove `.docx` left-clipping (`overflow-x: auto` safe margins), support instant `docx-preview` open + Desktop `"Office 印刷 PDF"` toggle, and route `CompareExcelView.tsx` lazy SheetJS indexing cleanly when toggling `检索定位表`.

## 5. Verification, Live Chrome Check, Rebuild & Publish
- [x] **5.1** Update `scripts/verify-compare.mjs`, run `pnpm check`, `cargo test`, `pnpm build`, `verify:compare`, `verify:geometry`, `verify:memo`, `verify:mindmap`, scoped `check-ui-slop`, `browser` subagent live Chrome check, archive OpenSpec, rebuild NSIS/portable EXEs, push & update GitHub Release `v1.0.0`.
