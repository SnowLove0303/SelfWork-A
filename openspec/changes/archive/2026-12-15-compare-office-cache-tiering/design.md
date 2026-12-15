# Design: Tiered Office PDF Cache & Serialized COM Conversion (`2026-12-15-compare-office-cache-tiering`)

## 1. Engine / Schema / Fixture Triad Split & Class A–D Boundary

| Layer | Role | Target Files | Class Boundary |
|---|---|---|---|
| **L1 Pluggable Schema** | Declarative tier tags (`v2com` / `v2fb`), header signatures (`b"%PDF-"`, `b"PK\x03\x04"`), minimum size thresholds (`256` / `128`), COM ProgID candidate list | `src-tauri/src/compare_fs.rs` (constants/tables), `src/services/compareDecoders.ts` (provenance label table) | Class B Policy externalized from selection logic |
| **L2 Engine Primitives** | Pure `resolve_preferred_office_cache(v2com_valid, v2fb_valid, native_com_available)` and `validate_artifact_bytes(ext, head_bytes, total_len)` | `src-tauri/src/compare_fs.rs` | **Class D** — zero filesystem side effects, zero file-path/vendor literals inside selection math |
| **L3 ACL / Host Adapter** | `OFFICE_COM_CONVERT_LOCK` mutex serialization, double-checked cache lookup, `OnceLock<bool>` registry probe (`has_native_office_com`), COM retry + `ReleaseComObject` + atomic `.tmp` staging | `src-tauri/src/compare_fs.rs` | Class C/D OS host isolation |
| **L4 Presentation** | Truthful fallback provenance warning + unified `scheduleLegacyDocUpgrade` across `loadFileIntoPane` and `handleEnsureFallbackView` | `src/services/compareDecoders.ts`, `src/components/CompareView.tsx` | Pure UI orchestration |
| **Sample Fixtures / Tests** | Unit & blind tier-resolution tests in `cargo test` + existing frontend & CDP verification suites | `src-tauri/src/compare_fs.rs` (`mod tests`), `scripts/test-compare-engines.mjs` | Non-production verification |

- **Schema-Swap Blind Test Criterion**: `resolve_preferred_office_cache` and `validate_artifact_bytes` operate purely on generic booleans and injected `(ext_magic, min_bytes)` parameters, passing arbitrary synthetic tier/format assertions in `cargo test` without changing any L2 code.

---

## 2. Axiom 85 Four-Dimensional Universality Proof (`L2: resolve_preferred_office_cache`)

1. **Context Stripping**: Removing WPS, Word, LibreOffice, `.doc`, and `SelfWork` leaves `resolve_preferred_office_cache(primary_valid, fallback_valid, primary_engine_available)` 100% meaningful as a generic two-tier cache upgrade state machine.
2. **Non-Externalizability**: The decision invariant (preferring valid primary cache unconditionally, permitting fallback cache ONLY when no primary engine exists on the host, and returning `None` to trigger lazy upgrade when only fallback exists on a primary-capable host) is pure transition logic.
3. **Universal Invariant**:
   - `primary_valid == true` $\implies$ `Some(Primary)` regardless of host capabilities.
   - `primary_valid == false && fallback_valid == true && !primary_available` $\implies$ `Some(Fallback)`.
   - `primary_valid == false && fallback_valid == true && primary_available` $\implies$ `None` (invalidates stale low-fidelity fallback so the caller upgrades to primary).
4. **$\ge 2$ Orthogonal Scenarios**:
   - Scenario A: Compare `.doc`/`.docx` -> `.pdf` / `.docx` cache tiering (`NativeCom` vs `FallbackConverter`).
   - Scenario B (Blind Test): Generic two-tier media transcoder (`HardwareGpu` vs `SoftwareCpu`) where stale CPU cache auto-upgrades whenever GPU encoder is present.

---

## 3. Concrete Input / Decision / Output Examples (Axiom 92)

- **Example 1 (Stale Legacy / LibreOffice Cache on WPS-Equipped Host)**:
  - Input: User opens `PU-1001 msds_CN 冠志.doc` while legacy `doc_52cf7d60c26a9658.pdf` (from LibreOffice) or `doc_v2fb_{key}.pdf` exists on disk, and `KWPS.Application` / `Word.Application` is installed (`native_com_available = true`).
  - Decision: `probe_cached_office_pdf_sync` checks `doc_v2com_{key}.pdf` (missing), sees `native_com_available = true`, refuses fallback cache (`resolve_preferred_office_cache(false, true, true) == None`), and triggers `convert_office_to_pdf_sync`. Under `OFFICE_COM_CONVERT_LOCK`, `KWPS.Application` stages `.tmp` and atomically writes `doc_v2com_{key}.pdf`.
  - Output: Pane upgrades to crisp `7`-page PDF matching `PU-1001 msds_CN 冠志.pdf` with zero table/text overlap.
- **Example 2 (Concurrent Prewarm + User Click)**:
  - Input: Opening `PU-1001` triggers `prewarm_office_pdfs_sync` (`Thread A`) and clicking the `.doc` triggers `convert_office_to_pdf_sync` (`Thread B`) concurrently.
  - Decision: `Thread A` acquires `OFFICE_COM_CONVERT_LOCK` and converts via `KWPS.Application`; `Thread B` waits cleanly on the mutex, then hits double-checked `is_valid_cached_artifact("pdf", &v2com_path) == true` and returns immediately without spawning a conflicting COM instance or falling back to LibreOffice.
  - Output: Zero COM contention and zero accidental LibreOffice downgrade.
- **Example 3 (Host Without WPS/Word — LibreOffice-Only Environment)**:
  - Input: Host lacks `KWPS.Application`, `WPS.Application`, and `Word.Application` (`native_com_available = false`), only LibreOffice is present, and `doc_v2fb_{key}.pdf` exists.
  - Decision: `resolve_preferred_office_cache(false, true, false)` returns `Some(FallbackConverter)`.
  - Output: Immediate fast load of `doc_v2fb_{key}.pdf` with truthful banner indicating LibreOffice fallback rendering.

---

## 4. `[ISSUE-04]` Atomic Causal Fix Plan

1. **Versioned Tiered Cache & Pure Resolution (`src-tauri/src/compare_fs.rs`)**:
   - Add `OfficeCacheTier` (`NativeCom` -> `doc_v2com_{key}.{ext}`, `FallbackConverter` -> `doc_v2fb_{key}.{ext}`), `validate_artifact_bytes`, `is_valid_cached_artifact`, and `resolve_preferred_office_cache`.
   - Update `probe_cached_office_pdf_sync`, `convert_office_to_pdf_sync`, `convert_doc_to_docx_sync`, and `prewarm_office_pdfs_sync` to respect tier isolation and reject invalid/legacy unversioned cache files.
2. **COM Mutex Serialization & Retry Staging (`src-tauri/src/compare_fs.rs`)**:
   - Add `OFFICE_COM_CONVERT_LOCK: Mutex<()>` + `has_native_office_com()` (`OnceLock<bool>` Windows registry probe) + atomic `.tmp` staging and transient COM retry inside `try_windows_com_batch_convert`.
3. **Frontend Provenance & Unified Fallback Upgrade (`src/services/compareDecoders.ts`, `src/components/CompareView.tsx`)**:
   - Distinguish `LibreOffice` / `LibreOffice-Cache` notices from `NativeCom` cache notices.
   - Extract `scheduleLegacyDocUpgrade` in `CompareView.tsx` so both direct opens and native-preview fallbacks upgrade cleanly.
4. **Verification**:
   - Rust `cargo test compare_fs`: test tier cache isolation, corrupt header rejection, `resolve_preferred_office_cache` truth table, and blind two-tier assertions.
   - Frontend `pnpm run check`, `pnpm run build`, `verify:compare`, `verify:compare:stress`, `verify:geometry`, and independent `/ortho-audit`.
