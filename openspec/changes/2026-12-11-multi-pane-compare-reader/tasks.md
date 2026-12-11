# Tasks: Multi-Pane Compare Reader & Integrated Folder Explorer

## 1. Dependencies, Rust Tauri FS/Doc Bridge & L1 Contracts
- [x] **1.1** Install parsing/diff dependencies (`pdfjs-dist`, `mammoth`, `xlsx`, `diff`, `@types/diff`) and update `src/types/workbench.ts` + `src/types/compare.ts` + `src/components/compare/formatRegistry.ts` + `src/services/db.ts` cache key.
- [x] **1.2** Implement `src-tauri/src/compare_fs.rs` (`compare_list_directory`, `compare_read_local_file`, `compare_pick_directory`, `compare_pick_files`, `compare_stat_files`, `compare_convert_doc_to_docx` + unit tests) and register in `src-tauri/src/lib.rs`, verifying with `cargo test`.

## 2. L2 Pure Engines & L3 Decoders / Bridges
- [x] **2.1** Implement L2 pure engines (`src/utils/folderQueueEngine.ts`, `compareSessionEngine.ts`, `compareDiffEngine.ts`, `compareSearchEngine.ts`) and full unit test suite `scripts/test-compare-engines.mjs` (including negative cases and blind schema-swap tests), wired into `package.json` `test:unit`.
- [x] **2.2** Implement L3 adapters (`src/services/compareBridge.ts`, `src/services/compareDecoders.ts`, `src/services/compareSyncBridge.ts`) covering `.md`/`.txt`, `swdoc`, `.docx`, `.doc`, `.pdf`, `.xlsx`/`.xls`/`.csv`, session persistence, and Push-to-Task / Push-to-Doc actions.

## 3. L4 Multi-Pane Reader & Explorer UI + Shell Integration
- [x] **3.1** Add `XuanshuCompareIcon` in `src/components/ui/XuanshuIcons.tsx`, register `compare` (`多栏阅览`) in `Sidebar.tsx` and `SlotContainer.tsx`, and register `module-4` in `scripts/toolbar-layout-contract.json` plus "送入多栏对比" trigger in `DocsView.tsx`.
- [x] **3.2** Build `CompareView.tsx` and cohesive modular components under `src/components/compare/` (`CompareExplorerSidebar`, `CompareToolbar`, `ComparePane`, `CompareDocumentBody`, `ComparePdfView`, `CompareTabularView`, `CompareDiffView`, `CompareInternalDocModal`, `CompareSessionPopover`) strictly complying with dual theme tokens, Radix primitives, and zero AI-slop.

## 4. End-to-End Verification, Live Browser Audit & OpenSpec Closure
- [x] **4.1** Run `pnpm check` (`tsc --noEmit`, unit tests, `check:graph`, `check:layout`, `check:opacity`), `cargo test`, `check-anti-hardcoding.mjs`, `check-universal-portability.mjs`, and scoped `check-ui-slop.mjs` (0 violations).
- [x] **4.2** Build (`pnpm build`) and run CDP suites (`verify:geometry`, `verify:memo`, `verify:mindmap`, `verify-dual-theme-and-primitives.mjs`) plus new `scripts/verify-compare.mjs` probing real `.md`/`.docx`/`.pdf`/`.xlsx` fixtures, folder `< Prev / Next >` queue switching, Pin protection, Cross-Pane Search, Sync Scroll, P1 Auto-Re-Diff, Tabular Key-Column Diff, P2 Session persistence, and `.doc` unavailable fallback.
- [x] **4.3** Run `browser` subagent live Chrome verification on `多栏阅览` (`1440×900` & `1280×800`, Dark & Light themes, `consoleErrors === 0`, `networkFailures === 0`), generate `output/ui-acceptance/compare-acceptance-report.json`, validate `--acceptance-report` and `openspec validate 2026-12-11-multi-pane-compare-reader --strict`, and commit cleanly.
