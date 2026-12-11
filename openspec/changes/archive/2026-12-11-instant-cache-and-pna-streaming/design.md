# Design: Instant PNA Streaming, Fast COM Pre-Warm & Progressive `.doc` Upgrade

- **Loopback HTTP CORS/PNA (`local_api.rs`)**: `OPTIONS` requests are answered before Bearer/token enforcement with `204 No Content` and `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Private-Network: true`, `Access-Control-Allow-Headers: Range, Authorization, Content-Type`.
- **Converter Ordering & Batch Pre-Warm (`compare_fs.rs`)**:
  - `KWPS.Application` / `WPS.Application` / `Word.Application` COM runs in ~0.8s (vs ~10.5s cold LibreOffice CLI) and guards user sessions by recording `$initCount = $app.Documents.Count` and only invoking `$app.Quit()` when `$initCount -eq 0 -and $app.Documents.Count -eq 0`.
  - LibreOffice fallback writes into per-job `_tmp_<hash>/` subdir before atomic `fs::rename` to `pdf_<hash>.pdf`.
  - `compare_check_cached_office_pdf` checks cache hit + returns quick fallback text (`extract_doc_fallback_text`) in <5ms; `compare_prewarm_office_pdfs` batches uncached `.doc` files from bound directories cleanly in background.
- **Frontend Speed & Progressive UX (`compareDecoders.ts`, `ComparePdfView.tsx`, `CompareView.tsx`)**:
  - 16-slot LRU cache in `compareDecoders.ts` skips re-reading/re-parsing when stepping back/forward in folders.
  - `ComparePdfView` feeds `{ url: streamUrl, rangeChunkSize: 65536 }` to `pdfjsLib.getDocument` on Desktop HTTP streams.
  - `CompareView` invokes non-blocking background pre-warm on directory bind and seamlessly upgrades progressive `.doc` panes when PDF conversion resolves.
