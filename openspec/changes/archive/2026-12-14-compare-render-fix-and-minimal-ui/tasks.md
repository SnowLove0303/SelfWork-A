## 1. OpenSpec & Rendering Fixes
- [x] 1.1 Validate OpenSpec delta strictly with `openspec validate 2026-12-14-compare-render-fix-and-minimal-ui --strict`
- [x] 1.2 Route `.pdf` directly through Mozilla `PDFViewer` (with IPC byte fallback), dispose stale COM proxies per file switch + re-apply `SetRect` after `DoPreview()` in `native_preview.rs`, and guard `CompareNativePreviewSlot` & `loadFileIntoPane` against race/unmeasured attach

## 2. Minimalist UI Streamlining
- [x] 2.1 Remove 4th native/oss sub-bar from `CompareDocumentBody.tsx`; move `原生/内置` toggle + `···` secondary actions into streamlined 2-row `ComparePane.tsx`
- [x] 2.2 Streamline `CompareExplorerSidebar.tsx` from 5 stacked sections down to 2 crisp strips (removing redundant `绑至 栏 1 栏 2` row and desktop-only clutter)

## 3. Verification & Release
- [x] 3.1 Update `scripts/verify-compare.mjs` & run `pnpm check`, `cargo test --quiet`, `pnpm build`, `node scripts/verify-compare.mjs`, `pnpm run verify:geometry`, scoped `check-ui-slop.mjs`, and independent `/ortho-audit`
- [x] 3.2 Archive OpenSpec, update `CHANGELOG.md`, rebuild NSIS/portable EXEs, sync `玄枢.exe`/`SelfWork.exe`/`SelfWork-Setup.exe`, push `main` + `v1.0.0`, and update GitHub Release
