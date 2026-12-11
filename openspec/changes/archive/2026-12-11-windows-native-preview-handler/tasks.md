# Tasks: Windows Shell Native `IPreviewHandler` Integration

- [x] **1.1** Draft & validate OpenSpec `2026-12-11-windows-native-preview-handler`.
- [x] **2.1** Create `src-tauri/src/native_preview.rs` (Registry CLSID resolver, Win32 child `host_hwnd` lifecycle, COM `IPreviewHandler` + `IInitializeWithFile` / `IInitializeWithStream` host, unit tests), register commands in `src-tauri/src/lib.rs`, and filter OLE2 metadata tokens in `compare_fs.rs` & `compareBridge.ts`.
- [x] **3.1** Build `CompareNativePreviewSlot.tsx`, wire native-first preview + `原生视图 / 内置检索` toggle in `CompareDocumentBody.tsx`, `CompareView.tsx`, and `compareDecoders.ts`, and auto-hide native HWNDs during Radix overlays / Diff / module leave.
- [x] **4.1** Verify `cargo test`, `pnpm check`, `pnpm build`, `verify:compare`, `verify:geometry`, scoped `check-ui-slop`, archive OpenSpec, rebuild NSIS/portable EXEs, sync root EXEs, push & update GitHub Release `v1.0.0`.
