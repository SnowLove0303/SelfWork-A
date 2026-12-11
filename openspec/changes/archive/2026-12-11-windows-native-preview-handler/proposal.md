# Change: Windows Shell Native `IPreviewHandler` Host for Exact WPS/Office/PDF Pane Embedding

## Why
User testing on real Chinese `.doc` files (`PU-1001_msds_CN 冠志.doc`) showed that:
1. Showing extracted fallback text while converting in the background exposed raw OLE2 metadata (`SummaryInformation`, `WpsCustomData`, `0Table`) and felt broken instead of showing a genuine visual preview.
2. Even WPS COM PDF conversion + Web JS layout still introduces conversion indirection, whereas the host Windows machine has native Shell Preview Handlers registered (`WPS文字 预览器` for `.doc`/`.docx`, `WPS表格 预览器` for `.xlsx`/`.xls`, `KWPS PDF` / Office / Acrobat on other Windows hosts) that initialize in ~0.5s cold and switch documents in **15 ms** with 100% native application fidelity.

## What Changes
- **Generic Registry-Driven Win32 `IPreviewHandler` Host (`src-tauri/src/native_preview.rs`, `src-tauri/src/lib.rs`)**:
  - Dynamically query Windows Registry (`HKCR\.<ext>\ShellEx\{8895b1c6-b41f-4c1c-a562-0d564250836f}` -> fallback `HKCR\<ProgID>\ShellEx\{8895b1c6-b41f-4c1c-a562-0d564250836f}` -> `Wow6432Node`) without hardcoding any vendor CLSID.
  - Pool/reuse active `IPreviewHandler` COM servers per `(pane_id, clsid)` on Tauri's Windows UI thread (`main_hwnd` sibling `WS_CHILD | WS_CLIPSIBLINGS | WS_CLIPCHILDREN` raised to `HWND_TOP`, ensuring `WS_CLIPCHILDREN` on `main_hwnd` and `WS_CLIPSIBLINGS` on WebView2 child window).
  - Initialize handlers via `IInitializeWithFile` with automatic `IInitializeWithStream` (`SHCreateStreamOnFileEx`) fallback, attach via `SetWindow`, resize via `SetRect`/`SetWindowPos`, and hide/destroy cleanly on overlay/module change (`ShowWindow(SW_HIDE)` / `Unload`).
  - Expose Tauri commands: `compare_native_preview_supported`, `compare_native_preview_attach`, `compare_native_preview_resize`, `compare_native_preview_set_visible`, `compare_native_preview_hide_all`, `compare_native_preview_detach`.
- **Clean OLE2 Noise Filter (`compare_fs.rs` / `compareBridge.ts`)**:
  - Strip OLE2 compound storage header/section tokens (`SummaryInformation`, `DocumentSummaryInformation`, `WpsCustomData`, `0Table`, `1Table`, `WordDocument`, `Root Entry`) from any plain-text extraction fallback.
- **L4 Frontend Integration (`CompareNativePreviewSlot.tsx`, `CompareDocumentBody.tsx`, `ComparePane.tsx`, `CompareView.tsx`)**:
  - On Windows Desktop for local files whose extension has a registered Shell `IPreviewHandler`, attach the real native WPS/Office preview pane directly into the pane viewport by default (`原生预览`), tracking DPR-scaled client coordinates via `ResizeObserver` and auto-hiding cleanly whenever Diff mode, modal dialogs, Radix popovers/selects, or other modules are active.
  - Retain 1-click toggle to `内置视图` (`docx-preview` / `@js-preview/excel` / Mozilla `PDFViewer`) when cross-pane inline search highlighting or fallback is desired.
