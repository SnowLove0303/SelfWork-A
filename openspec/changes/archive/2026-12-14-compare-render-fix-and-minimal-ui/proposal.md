# Change: Fix PDF/Native Preview Blank Screen & Minimalist 2-Row Compare UI (`compare`)

## Why
User testing on `玄枢.exe` revealed two severe issues:
1. Opening `.pdf` files via Windows Shell `Preview Handler Class` (`IPreviewHandler`) produces a blank white/black pane (`PU-6033 tds_CN 冠志.pdf`), and reusing single-use `IPreviewHandler` COM proxies / stale `host_hwnd` containers across file switches risks stale blank/black paint states.
2. Stacked horizontal bars (CompareToolbar + Pane Row 1 + Pane Row 2 + `CompareDocumentBody` native sub-bar = 4 bars above content, plus 5 stacked control bars inside the `248px` Explorer sidebar) create severe vertical crowding and fragmented UX.

## What Changes
- **Fix Blank/Black Preview Rendering**:
  - Route `.pdf` exclusively through official Mozilla `PDFViewer` streaming `/api/compare/raw` (with automatic `readCompareFileBytes` fallback if HTTP stream fails), avoiding flaky third-party Windows `Preview Handler Class` PDF COM plugins by default.
  - Dispose previous COM `IPreviewHandler` + `host_hwnd` cleanly whenever switching files in `native_preview.rs`, call `SetRect` after `DoPreview()`, and guard `CompareNativePreviewSlot` against unmeasured `1x1` attach bounds.
  - Add an async sequence guard (`loadSeqRef`) in `CompareView.loadFileIntoPane` to eliminate race overwrites on rapid stepping.
- **Minimalist Streamlined UI**:
  - Remove the redundant 4th horizontal sub-bar inside `CompareDocumentBody`; integrate the `原生 / 内置` toggle cleanly into `ComparePane` Row 1.
  - Streamline `ComparePane` Row 1 (`栏号`, `Pin`, readable filename, compact `< 1/N ▾ >` carousel, `原生/内置`, `···` More Popover, Maximize/Close) and Row 2 (`[选文件夹] [路径] [最近▾] [子目录]`), consolidating secondary zoom/excerpt/note actions inside `···`.
  - Streamline `CompareExplorerSidebar` from 5 stacked sections down to 2 clean strips (`[栏 1 | 栏 2] [双树] [选文件夹] [同步] [折叠]` + `[↑] [路径] [Pin] [刷新]` + `[格式筛选] [搜索]`), removing the redundant `"绑至 栏 1 栏 2"` row now superseded by auto-bind tabs.

## Impact
- Affected layers: `L3` (`src-tauri/src/native_preview.rs`, `src/services/compareDecoders.ts`), `L4` (`CompareView.tsx`, `ComparePane.tsx`, `CompareDocumentBody.tsx`, `CompareExplorerSidebar.tsx`, `CompareNativePreviewSlot.tsx`, `ComparePdfView.tsx`), `Verification` (`scripts/verify-compare.mjs`, `CHANGELOG.md`).
