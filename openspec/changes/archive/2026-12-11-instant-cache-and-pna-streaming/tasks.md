# Tasks: Zero-Wait Cache, WPS COM Fast Path & HTTP PNA Streaming

- [x] **1.1** Draft & validate OpenSpec change `2026-12-11-instant-cache-and-pna-streaming`.
- [x] **2.1** Add `OPTIONS` CORS/PNA preflight handling in `src-tauri/src/local_api.rs` and prioritize non-destructive WPS/Word COM + atomic LibreOffice staging + `compare_check_cached_office_pdf` / `compare_prewarm_office_pdfs` in `src-tauri/src/compare_fs.rs` & `lib.rs`.
- [x] **3.1** Add 16-entry LRU cache, progressive `.doc` instant fallback + async PDF upgrade, and directory `.doc` background pre-warming across `compareBridge.ts`, `compareDecoders.ts`, and `CompareView.tsx`.
- [x] **4.1** Pass `{ url: streamUrl, rangeChunkSize: 65536 }` in `ComparePdfView.tsx`, verify with `cargo test`, `pnpm check`, `pnpm build`, `verify:compare`, `verify:geometry`, archive OpenSpec, rebuild NSIS/portable EXEs, and publish.
