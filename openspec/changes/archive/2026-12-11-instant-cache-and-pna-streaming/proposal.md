# Change: Zero-Wait Office Pre-Warm, WPS COM Fast Path, HTTP PNA Preflight & Decoder LRU

## Why
Live desktop profiling on Windows after `c8485b8` uncovered four concrete latency causes behind "打开文档还是好慢啊":
1. **HTTP Loopback PNA Preflight Rejection (`401`)**: Tauri WebView2 (`http://tauri.localhost`) sends an `OPTIONS` preflight (`Access-Control-Request-Private-Network: true`) to `http://127.0.0.1:<port>/api/compare/raw`, which lacked an `OPTIONS` handler and returned `401`, forcing silent fallback to slow Base64 IPC.
2. **10.5s Cold LibreOffice First-Choice**: `convert_office_to_pdf_sync` ran LibreOffice CLI first (`10,571 ms` benchmarked on host) before trying `KWPS.Application` / `Word.Application` COM (`848 ms` benchmarked on host — >12x faster), and lacked atomic per-job staging + folder batch pre-warming.
3. **Full-File `.pdf` Buffering Before Open**: `ComparePdfView` fetched `streamUrl` into an entire `Uint8Array` before calling `pdfjsLib.getDocument`, instead of passing `{ url: streamUrl, rangeChunkSize: 65536 }` for immediate Page-1 HTTP `Range` rendering.
4. **Blocking Spinner on Cold `.doc` + Missing Memory LRU**: Opening an uncached `.doc` showed a blank spinner instead of instant text preview + background PDF upgrade, and stepping back/forth in a folder re-decoded previously opened documents.

## What Changes
- **Rust `local_api.rs`**: Support `OPTIONS` preflight with `Access-Control-Allow-Origin: *` and `Access-Control-Allow-Private-Network: true`, plus `Access-Control-Allow-Private-Network: true` on `/api/compare/raw` responses.
- **Rust `compare_fs.rs` + `lib.rs`**:
  - Prioritize non-destructive COM (`KWPS.Application` / `WPS.Application` / `Word.Application`, quitting only if `initialCount == 0 && afterCount == 0`) before LibreOffice fallback (`_tmp_<hash>` atomic output directory rename).
  - Add `compare_check_cached_office_pdf` (instant cache probe + fast fallback text on miss) and `compare_prewarm_office_pdfs` (batch single-COM background warming for folder `.doc` queues).
- **Frontend `compareBridge.ts`, `compareDecoders.ts`, `ComparePdfView.tsx`, `CompareView.tsx`**:
  - Add in-memory LRU decoded document cache (`16` entries keyed by `path + modifiedMs + sizeBytes`) for instant `< Prev / Next >` switching.
  - Progressive `.doc` open: immediate cached `.pdf` hit OR instant fallback-text open upgraded asynchronously in place when background PDF conversion completes.
  - Trigger non-blocking folder `.doc` pre-warming when navigating Explorer or binding a directory queue.
  - Pass `{ url: streamUrl, rangeChunkSize: 65536 }` to `pdfjsLib.getDocument` in `ComparePdfView.tsx` for true Range chunked Page-1 streaming.
