# Design: Seamless Multi-Pane Folder Binding, Modern Native Picker & Unified 2-Row UI

## 1. Architecture Alignment (L1–L4)
- **L1 (`src/types/compare.ts`)**:
  - Extend `BoundFolderQueue` with optional `subFolders?: DirectoryEntryItem[]` and `includeSubdirs?: boolean` so L2/L4 inspect child folders and recursive scanning uniformly without ad-hoc local state maps.
- **L2 (`src/utils/folderQueueEngine.ts`)**:
  - Update `buildBoundFolderQueue` to retain sorted direct child directories (`entries.filter((e) => e.isDir)`) on `subFolders` and record `includeSubdirs: Boolean(params.includeSubdirs)`.
  - Add pure `stripOuterPathQuotes(rawPath: string): string` utility for uniform Windows/POSIX quote normalization (`L3`/`L4` reuse SSOT).
  - **Q3 Universality Check**: Zero hardcoded folder names, product codes, or OS paths; subfolder retention and quote stripping apply generically to any local/POSIX/virtual filesystem.
- **L3 (`src-tauri/src/compare_fs.rs`, `src/services/compareBridge.ts`)**:
  - `compare_pick_directory(window: tauri::Window, title: Option<String>)`: Implement Win32 COM `IFileOpenDialog` (`CLSID_FileOpenDialog`, `FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_NOCHANGEDIR`) parented via `window.hwnd()` on a clean STA thread, using `CoTaskMemFree` cleanup and graceful fallback if COM fails.
  - `compareBridge.ts`: Add `resolveComparePathTarget(rawPath)` / `readCompareLocalFile(filePath)` clean wrapper so pasting a quoted file path seamlessly resolves to `{ kind: 'file', fileRef }` vs `{ kind: 'dir', listing }` without leaking Tauri internals into L4.
- **L4 (`CompareView.tsx`, `CompareExplorerSidebar.tsx`, `ComparePane.tsx`)**:
  - `CompareView.tsx`: Track `nativePickerOpen` in `nativeSuspended` so Win32 `IPreviewHandler` HWNDs never occlude OS pickers; implement `bindDirectoryToPane(rawPath, paneIdx, preferredFilePath?, includeSubdirs?)` handling file paths, subfolders-only folders (clearing stale doc/error cleanly so in-pane subfolder navigator displays), and inline `pane.loadError` feedback; make Explorer UI folder navigation under `栏 i` auto-bind unlocked `栏 i` when matching files exist (`navigateAndAutoBindForPane`), while preserving `hooks.navigateExplorer` for non-binding exploration tests.
  - `ComparePane.tsx`: Collapse 3 header rows into a sleek 2-row header (Row 1: identity + `< dir pos/total >` carousel + actions; Row 2: `[选文件夹 (pane-bind-folder-btn-*)] [pane-inline-path-input-*] [历史目录▾] [含子目录]` + zoom/excerpt tools) + in-pane Subfolder & Scan Card when `queue.entries.length === 0`.
  - `CompareExplorerSidebar.tsx`: Simplify per-slot tree by highlighting active pane file, keeping `绑至 [栏 1]..`, and removing redundant micro-buttons.

## 2. Scope & Invariant Dual-List (Gate 2)

| Decision | Target File / Symbol | Cause / Rationale |
|---|---|---|
| Modify (L1 Types) | `F:\App Location\SelfWork\src\types\compare.ts` | Add optional `subFolders`, `includeSubdirs` on `BoundFolderQueue` |
| Modify (L2 Queue Engine) | `F:\App Location\SelfWork\src\utils\folderQueueEngine.ts` | Record `subFolders` / `includeSubdirs` in `buildBoundFolderQueue` and export `stripOuterPathQuotes` |
| Modify (L3 Rust Picker) | `F:\App Location\SelfWork\src-tauri\src\compare_fs.rs` | Upgrade `compare_pick_directory` to owner-parented Win32 COM `IFileOpenDialog` (`FOS_PICKFOLDERS`) |
| Modify (L3 TS Bridge) | `F:\App Location\SelfWork\src\services\compareBridge.ts` | Export `readCompareLocalFileInfo` and normalize paths cleanly |
| Modify (L4 UI & State) | `CompareView.tsx`, `CompareExplorerSidebar.tsx`, `ComparePane.tsx` | Native picker suspension, auto-bind Explorer UX, 2-row `ComparePane` console, and in-pane subfolder/diagnostic card |
| Modify (Tests) | `test-compare-engines.mjs`, `verify-compare.mjs`, `CHANGELOG.md` | Test `subFolders`, `includeSubdirs`, quote stripping, subfolder card drill-down, and auto-bind tab UX |
| **Keep Unchanged** | `native_preview.rs`, `compareDecoders.ts`, `compareDiffEngine.ts`, `compareSearchEngine.ts`, `toolbar-layout-contract.json` | PreviewHandler host internals, decoders, diff/search engines, and top-toolbar contract unchanged |
