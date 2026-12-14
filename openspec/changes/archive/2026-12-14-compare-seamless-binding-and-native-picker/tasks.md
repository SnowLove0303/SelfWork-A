## 1. Specification & Backend / L1–L2 Foundations
- [x] 1.1 Validate OpenSpec delta strictly with `openspec validate 2026-12-14-compare-seamless-binding-and-native-picker --strict`
- [x] 1.2 Upgrade `compare_pick_directory` in `src-tauri/src/compare_fs.rs` to owner-parented Win32 COM `IFileOpenDialog` (`FOS_PICKFOLDERS`) with graceful fallback + `cargo test --quiet`
- [x] 1.3 Extend `src/types/compare.ts`, `src/utils/folderQueueEngine.ts` (`subFolders`, `includeSubdirs`, `stripOuterPathQuotes`), `src/services/compareBridge.ts`, and cover with `scripts/test-compare-engines.mjs`

## 2. Seamless Auto-Bind Explorer & 2-Row Pane Console UI
- [x] 2.1 Upgrade `CompareView.tsx`: suspend Win32 native HWNDs while pickers open, support quoted file paths + `includeSubdirs`, clear stale doc when binding folder with 0 direct docs, and auto-bind unlocked pane slots on UI directory navigation
- [x] 2.2 Redesign `ComparePane.tsx` into a compact 2-row console (Row 1 with file name + `< dir 1/N >`; Row 2 with `[FolderOpen] [Inline Path Input] [History Popover] [Subdirs Toggle] + Zoom/Push`) and add an in-pane Subfolder / Recursive Scan Card when `entries.length === 0`
- [x] 2.3 Polish `CompareExplorerSidebar.tsx` to highlight the active pane's current document and wire auto-bind navigation smoothly

## 3. Full Verification, OrthoAudit & Release
- [x] 3.1 Extend `scripts/verify-compare.mjs` to cover subfolder-only directory card drill-down, `includeSubdirs` recursive queue scan, and quoted/auto-bind flows
- [x] 3.2 Run `pnpm check`, `cargo test --quiet`, `pnpm build`, `node scripts/verify-compare.mjs`, `pnpm run verify:geometry`, scoped `check-ui-slop.mjs`, independent `/ortho-audit`, and live `browser` verification
- [x] 3.3 Archive OpenSpec change, update `CHANGELOG.md`, rebuild NSIS/portable EXEs, sync `玄枢.exe`/`SelfWork.exe`/`SelfWork-Setup.exe`, push `main` + `v1.0.0`, and update GitHub Release
