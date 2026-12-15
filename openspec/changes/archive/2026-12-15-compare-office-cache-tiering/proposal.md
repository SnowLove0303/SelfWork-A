# Change: Tiered Office PDF Cache & Serialized COM Conversion (`[ISSUE-04]`)

## Why
Opening legacy `.doc` files (such as `PU-1001 msds_CN 冠志.doc`) in `多栏阅览` can display garbled overlapping Chinese text, missing table borders, and inflated page counts (`12` pages instead of `7` pages) while still claiming `"已命中本地印刷级 PDF 缓存（秒开）"`. Investigation proved two root causes:
1. **Unversioned / Untiered Cache Poisoning**: `cache_artifact_path_for` in `src-tauri/src/compare_fs.rs` hashes only source path, modified timestamp, size, and target extension into `doc_{key}.pdf`. Once a lower-fidelity fallback converter (`LibreOffice`) generates a mangled PDF, every subsequent `probe_cached_office_pdf_sync` / `convert_office_to_pdf_sync` blindly treats it as `"Cache"` forever — even when high-fidelity native Office COM (`KWPS.Application` / `Word.Application`, verified to render `7` clean pages) is installed.
2. **Unserialized COM Races & Fallback Gap**: `LIBREOFFICE_CONVERT_LOCK` only guarded LibreOffice, leaving `try_windows_com_batch_convert` unprotected when `prewarm_office_pdfs_sync` and single-pane open ran concurrently (causing COM `$app.Quit()` collisions, silent failures, and unintended fallback to LibreOffice). Furthermore, `handleEnsureFallbackView` in `CompareView.tsx` omitted background `.doc -> .pdf` upgrade after native Shell preview fallback.

## What Changes
- **L1/L2 Cache Tiering & Validation (`src-tauri/src/compare_fs.rs`)**:
  - Introduce `OfficeCacheTier` (`NativeCom` -> `doc_v2com_{key}.{ext}`, `FallbackConverter` -> `doc_v2fb_{key}.{ext}`), ignoring legacy unversioned `doc_{key}.pdf` artifacts.
  - Add pure L2 resolution primitive `resolve_preferred_office_cache` and header validator `is_valid_cached_artifact` (`%PDF-` / `PK\x03\x04` signature + minimum byte threshold) so a fallback LibreOffice cache is never served when native Office COM is installed.
- **L3 Serialized & Atomic COM Host (`src-tauri/src/compare_fs.rs`)**:
  - Add `OFFICE_COM_CONVERT_LOCK: Mutex<()>` with double-checked cache re-read inside the lock, cached `OnceLock<bool>` Windows Registry availability probe (`KWPS.Application` / `WPS.Application` / `Word.Application`), transient COM retry + `ReleaseComObject` cleanup, and atomic temp-file staging (`.tmp_{pid}`).
- **L4 Honest Provenance & Unified Fallback Upgrade (`src/services/compareDecoders.ts`, `src/components/CompareView.tsx`)**:
  - Surface honest converter warnings distinguishing high-fidelity native Office cache from LibreOffice fallback cache.
  - Extract a shared `scheduleLegacyDocUpgrade` helper in `CompareView.tsx` invoked by both `loadFileIntoPane` and `handleEnsureFallbackView`.
- **Verification**:
  - Add Rust unit tests in `src-tauri/src/compare_fs.rs` covering `resolve_preferred_office_cache` truth table, invalid/corrupt header rejection, legacy unversioned cache exclusion, and tier path isolation.
