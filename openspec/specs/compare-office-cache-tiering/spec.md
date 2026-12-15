# compare-office-cache-tiering Specification

## Purpose
Isolate high-fidelity native Office COM conversion caches from fallback converter artifacts with serialized COM execution, corrupt-cache purging, and automatic low-fidelity cache upgrade.

## Requirements

### Requirement: Tiered Office Conversion Cache With Automatic Low-Fidelity Exclusion
Cached converted PDF/DOCX artifacts for legacy `.doc` and Office documents MUST isolate high-fidelity native Office COM outputs (`NativeCom` tier) from fallback converter outputs (`FallbackConverter` tier / LibreOffice) and MUST ignore legacy untiered cache files. When a native Office COM provider (`KWPS.Application`, `WPS.Application`, or `Word.Application`) is installed on the host, cached fallback artifacts MUST NOT satisfy cache probes as final output and MUST trigger conversion into the `NativeCom` tier.

#### Scenario: Legacy or LibreOffice fallback cache is bypassed when native WPS/Word COM is available
- **WHEN** a legacy `.doc` file (e.g. `PU-1001 msds_CN 冠志.doc`) has an older untiered `doc_{hash}.pdf` or a fallback `doc_v2fb_{hash}.pdf` on disk while `has_native_office_com()` is `true`
- **THEN** `probe_cached_office_pdf_sync` MUST NOT serve the legacy or fallback file as `"Cache"`
- **AND** `convert_office_to_pdf_sync` converts the `.doc` through serialized native COM into `doc_v2com_{hash}.pdf`, validating a non-empty `%PDF-` payload before caching

#### Scenario: LibreOffice-only hosts still reuse valid `FallbackConverter` cache fast
- **WHEN** `has_native_office_com()` is `false` and a valid `doc_v2fb_{hash}.pdf` exists on disk
- **THEN** `probe_cached_office_pdf_sync` returns it with `"LibreOffice-Cache"` provenance and the UI labels it accurately as LibreOffice fallback rather than native print-grade cache

---

### Requirement: Serialized Office COM Conversion Mutex & Fallback Upgrade Path
Concurrent Office COM conversions (`prewarm_office_pdfs_sync`, `convert_office_to_pdf_sync`, `convert_doc_to_docx_sync`) MUST serialize through a shared process mutex with double-checked cache lookup and atomic staging, and frontend `.doc` native-preview fallback MUST schedule asynchronous PDF upgrade identically to direct `.doc` opens.

#### Scenario: Simultaneous directory prewarm and user click never race on Office COM
- **WHEN** directory prewarming and an explicit pane open request conversion of the same `.doc` concurrently
- **THEN** both acquire `OFFICE_COM_CONVERT_LOCK` sequentially and the second caller immediately reuses the validated `doc_v2com_{hash}.pdf` cache without launching duplicate COM shutdowns or falling back to LibreOffice
