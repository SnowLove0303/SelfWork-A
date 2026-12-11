# Tasks: Faithful Open-Source Previewers & Independent Per-Pane Multi-Folder Binding

## 1. Dependencies & L1/L3 Binary Retention
- [x] **1.1** Install `docx-preview` and `@js-preview/excel`, extend `DecodedCompareDocument` in `src/types/compare.ts`, and update `src/services/compareDecoders.ts` to preserve `binaryData` (`.docx` / converted `.doc` / `.xlsx`) and `normalizedXlsxBytes` (`.xls` / `.csv`).

## 2. L4 Faithful Viewers & Per-Pane Multi-Folder UX
- [x] **2.1** Create `CompareDocxView.tsx` (`docx-preview` + search highlighting + clean paper styling) and `CompareExcelView.tsx` (`@js-preview/excel` + graceful fallback), upgrade `ComparePdfView.tsx` with `pdfjs-dist` `TextLayer` + in-page text selection/search highlights, and wire them cleanly in `CompareDocumentBody.tsx` + `src/styles/globals.css`.
- [x] **2.2** Fix empty-pane folder binding in `ComparePane.tsx` (`onBindFolderToPane`), add per-pane direct path binder in `ComparePane.tsx` & explicit multi-pane `栏1..栏N` folder bind pills in `CompareExplorerSidebar.tsx`, and support web directory fallback cleanly in `CompareView.tsx`.

## 3. End-to-End Verification, Live Chrome Check, Rebuild & Publish
- [x] **3.1** Update `scripts/verify-compare.mjs` to probe faithful `docx-preview`, `@js-preview/excel`, `.pdf` `TextLayer`, and dual independent folder binding (`baseline_dir` vs `review_folder`), run `pnpm check`, `pnpm build`, scoped `check-ui-slop`, `verify:geometry`, `verify:compare`, and `browser` subagent live check.
- [x] **3.2** Archive OpenSpec change cleanly, rebuild Tauri NSIS installer (`玄枢_1.0.0_x64-setup.exe`), sync root `玄枢.exe` / `SelfWork.exe` / `SelfWork-Setup.exe`, commit, push `main` + `v1.0.0`, and update GitHub Release `v1.0.0`.
