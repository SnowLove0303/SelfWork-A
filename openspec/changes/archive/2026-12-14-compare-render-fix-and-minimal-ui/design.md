# Design: Reliable Rendering & Minimalist 2-Row Compare UI

## 1. Root Fixes for Blank/Black Screens
1. **`.pdf` Direct Mozilla `PDFViewer` Default (`src/services/compareDecoders.ts`)**:
   - Exclude `'pdf'` from `openCompareDocumentFast` Shell `IPreviewHandler` auto-hook so `.pdf` never mounts flaky Windows `Preview Handler Class` COM proxies.
   - Add `readCompareFileBytes` IPC byte fallback inside `ComparePdfView.tsx` if `pdfjsLib.getDocument({ url: streamUrl })` errors.
2. **Fresh Per-File Native COM Proxy & Host HWND (`src-tauri/src/native_preview.rs`)**:
   - Dispose previous `NativeSlot` cleanly whenever `existing.current_file != trimmed` (avoiding single-use `Unload()` + `Initialize()` failures and stale child windows inside `host_hwnd`).
   - Invoke `preview_handler_set_rect(handler_ptr, &local_rect)` after `preview_handler_do_preview` and refresh via `InvalidateRect`.
3. **Measured-Rect Guard & Async Load Sequence (`CompareNativePreviewSlot.tsx`, `CompareView.tsx`)**:
   - Wait 1 `requestAnimationFrame` if `measurePhysicalRect(el)` reports `< 16px` before attaching Win32 `IPreviewHandler`, and track `loadSeqRef` per `paneId` in `CompareView.loadFileIntoPane` so fast queue stepping never overwrites newer files with stale responses.

## 2. Minimalist UI Declutter
- Remove the 4th sub-bar in `CompareDocumentBody.tsx`; lift `nativeEngineOff` state up cleanly to `CompareView` / `ComparePane`.
- Streamline `ComparePane.tsx` into 2 clean rows:
  - Row 1: `栏号`, `Pin`, readable filename, `< pos/total ▾ >`, `[原生 / 内置]` toggle, `[···]` More Popover (zoom, open externally, internal note, push to task/doc, convert PDF), Maximize/Restore, Close.
  - Row 2: `[选文件夹] [路径] [提交] [最近▾] [子目录]`.
- Streamline `CompareExplorerSidebar.tsx` to 2 clean strips (`[栏 1 | 栏 2] [双树] [选文件夹] [同步] [折叠]` + `[↑] [路径] [Pin] [刷新]` + `[格式] [筛选]`).
