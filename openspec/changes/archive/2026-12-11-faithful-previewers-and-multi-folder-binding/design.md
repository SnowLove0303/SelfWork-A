# Design: Faithful Previewers & Independent Per-Pane Multi-Folder Binding

## 1. Issue Triage & L0–L4 Layering
- **`[ISSUE-01]` Faithful Open-Source Previewers (Class D L3 Decoder + L4 Viewer upgrade)**:
  - **L1 Schema (`src/types/compare.ts`)**: `DecodedCompareDocument` retains `binaryData?: Uint8Array` (and optional `convertedDocxBytes?: Uint8Array` for converted `.doc`, `normalizedXlsxBytes?: Uint8Array` for `.xls`/`.csv` fed into `@js-preview/excel`) alongside `plainText` / `textBlocks` / `sheets` so search, text Diff, and Key-Column Diff continue working identically with zero L2 changes!
  - **L3 Decoders (`src/services/compareDecoders.ts`)**:
    - `.docx`: Keep `binaryData` raw bytes for `docx-preview`, use `mammoth.extractRawText` (or XML text extraction) + heading detection cleanly for background `textBlocks` & search index.
    - `.doc`: When Tauri returns `converted` `.docx` bytes, populate `convertedDocxBytes` so `docx-preview` renders converted legacy `.doc` faithfully!
    - `.xlsx` / `.xls` / `.csv`: Parse workbook with `xlsx` for `CompareTabularSheet[]` (search & Key-Column Diff). For `.xlsx`, pass raw `binaryData` straight to `@js-preview/excel`; for `.xls` / `.csv`, normalize workbook buffer via `XLSX.write(workbook, { type: 'array', bookType: 'xlsx' })` into `normalizedXlsxBytes` so `@js-preview/excel` renders ALL spreadsheet formats faithfully inside one unified open-source Excel grid!
  - **L4 Viewers (`src/components/compare/`)**:
    - `CompareDocxView.tsx`: Mounts `docx-preview` (`renderAsync`) into an isolated theme-safe light-paper canvas wrapper with zoom scaling + search highlight traversal across rendered `.docx-wrapper` text nodes!
    - `CompareExcelView.tsx`: Mounts `@js-preview/excel` (`jsPreviewExcel.init(container).preview(buffer)`) inside a crisp container with ResizeObserver fit + graceful fallback to `CompareTabularView` if initialization fails in constrained DOM mocks!
    - `ComparePdfView.tsx`: Renders both `<canvas>` AND `new pdfjsLib.TextLayer({ textContentSource: page.streamTextContent(), container, viewport }).render()` per page with `--scale-factor` CSS variable + live search term highlight spans inside `.textLayer`!
- **`[ISSUE-02]` Per-Pane Independent Folder Binding (Class D L4 Explorer & Pane UX)**:
  - Fix empty-pane button `绑定文件夹切换` in `ComparePane.tsx` to invoke `onBindFolderToPane(pane.id)` (unified desktop picker + web directory fallback).
  - In `CompareExplorerSidebar.tsx`, replace single-target `"绑定目录队列 → 栏 X"` with explicit multi-pane selector row (`绑定到： [栏1] [栏2] ... [栏N]`) showing active/bound status per pane.
  - In `ComparePane.tsx` Row 2, add an inline folder badge/edit trigger so users can paste or pick a folder path *directly per pane* (`D:\dirA` on Pane 1, `E:\dirB` on Pane 2) without leaving the pane.

## 2. Axiom 85 Four-Dimensional Universality Proof
1. **Context Stripping**: Both `CompareDocxView`, `CompareExcelView`, `ComparePdfView`, and per-pane `boundFolder` routing accept arbitrary binary buffers and arbitrary directory paths with zero instance/template literals.
2. **Non-Externalizable Core**: Faithful binary OOXML/XLSX/PDF rendering (`docx-preview`, `@js-preview/excel`, `pdfjs-dist` `TextLayer`) and DOM TextLayer/canvas lifecycle management require stateful imperative DOM/worker orchestration.
3. **Universal Invariants**:
   - Every pane `pane-1..pane-4` maintains completely independent `boundFolder` state; mutating `pane-k.boundFolder` never mutates `pane-j.boundFolder` ($k \neq j$).
   - Dual-representation invariant: visual faithful viewer (`binaryData`) and analytical extraction (`textBlocks` / `sheets`) stay synchronized on the same `fileRef` revision without drifting across search or Diff.
4. **Orthogonal Verification ($\ge 2$ scenarios)**:
   - Homogeneous `.docx` rendered by `docx-preview` with real paper `.docx-wrapper` DOM + Table styles;
   - `.xlsx` + `.csv` rendered via `@js-preview/excel` with real workbook grid + SheetJS fallback safety;
   - `.pdf` rendered with `<canvas>` + aligned `.textLayer span` selectable text + search highlight;
   - Two completely separate directories (`browser://dir_alpha` on Pane 1 and `browser://dir_beta` on Pane 2) bound and stepped independently without interfering.

## 3. Dual Checklists
### Planned Changes
- `package.json`, `pnpm-lock.yaml`: add `docx-preview`, `@js-preview/excel`.
- `src/types/compare.ts`: add `normalizedXlsxBytes?: Uint8Array` / explicit `binaryData` retention on `DecodedCompareDocument`.
- `src/services/compareDecoders.ts`: preserve `binaryData` for `.docx`/converted `.doc`/`.xlsx`, normalize `.xls`/`.csv` to `normalizedXlsxBytes`.
- `src/components/compare/CompareDocxView.tsx`, `CompareExcelView.tsx`, `ComparePdfView.tsx`, `CompareDocumentBody.tsx`, `ComparePane.tsx`, `CompareExplorerSidebar.tsx`, `CompareView.tsx`, `src/styles/globals.css`.
- `scripts/verify-compare.mjs`: verify real `docx-preview` `.docx-wrapper` DOM, real `@js-preview/excel` container, real `.pdf` `.textLayer`, AND independent two-folder binding across Pane 1 (`dirA`) vs Pane 2 (`dirB`).

### Preservation Commitments
- Existing L2 pure engines (`folderQueueEngine.ts`, `compareSessionEngine.ts`, `compareDiffEngine.ts`, `compareSearchEngine.ts`) and `src-tauri/src/` require ZERO breaking changes; all existing unit tests & CDP gates stay 100% green.
- `check-ui-slop.mjs` scoped check remains at `0` violations across all `compare` UI components.
