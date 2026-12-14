# Change: Seamless Multi-Pane Folder Binding, Modern Win32 Folder Picker & Auto-Bind Explorer UX (`compare`)

## Why
Users reported two critical real-world issues after using the initial Multi-Pane Independent Explorer in `玄枢.exe`:
1. **"绑定好像无效啊"**:
   - `compare_pick_directory` spawned an external `powershell.exe` WinForms `FolderBrowserDialog` without owner `HWND` parenting or suspending Win32 `IPreviewHandler` child windows, causing slow/hidden dialogs or occlusion behind WPS/Office previews.
   - Binding a parent folder that contains only subfolders (0 direct root files), pasting a single file path (`"F:\...\file.docx"`), or triggering transient WebView toasts while an `IPreviewHandler` HWND was mounted left the target pane visually unchanged on old content or empty state, looking as if binding did nothing.
2. **"还是很不方便啊"**:
   - Left Explorer navigation (`栏 2` tab) and binding to Pane 2 required separate clicks (`浏览目录` vs `绑至 栏 2` / `绑本栏`), and right `ComparePane` stacked 3 header rows (title row + carousel row + inline address row) with duplicate folder Popover icons.

## What Changes
- **Modern Win32 COM `IFileOpenDialog` (`FOS_PICKFOLDERS`) & Dialog Suspension**:
  - Replace PowerShell `FolderBrowserDialog` in `compare_pick_directory` with owner-parented (`owner_hwnd`) native Win32 COM `IFileOpenDialog` (`FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_NOCHANGEDIR`) on a dedicated STA thread (with graceful fallback), and suspend Win32 `IPreviewHandler` HWNDs cleanly while any native file/folder picker dialog is open.
- **Zero-Dead-End Smart Binding & In-Pane Subfolder Navigator**:
  - In `bindDirectoryToPane`: strip outer quotes on all inputs; if user pastes a valid local file path (`read_local_file_sync`), automatically open that file AND bind its `parentDir` queue centered on it; capture direct subfolders (`subFolders`) on `BoundFolderQueue` (`includeSubdirs` toggle supported); if a bound folder has 0 direct matching documents, replace the empty placeholder cleanly with an interactive in-pane **Subfolder & Scan Card** (direct subfolder navigation, recursive scan toggle `"扫描全部子目录文档"`, format filter reset `"显示全部文件"`), plus clear in-pane diagnostics never obscured by Win32 child HWNDs.
- **Unified Streamlined UI ("所选即所绑" + 2-Row Pane Console)**:
  - Left Explorer (`CompareExplorerSidebar`): clicking a subfolder containing supported documents, choosing via picker, submitting the slot path bar, or clicking pinned/recent directory shortcuts under `栏 i` automatically binds and previews into unlocked `栏 i` (`autoBindExplorer`), while preserving programmatic pure-navigation test hooks and explicit `[1]..[N]` / `绑至 [栏 1] [栏 2]` cross-pane routing and highlighting the active file per pane.
  - Right Pane (`ComparePane`): streamline header into 2 compact rows—Row 1 holds pane badge, Pin Lock, format badge, filename, `< dir pos/total ▾ >` folder carousel, and window actions; Row 2 gives full width to `[选文件夹] [独立地址框] [历史目录▾] [含子目录]` alongside compact zoom/excerpt controls, eliminating the redundant Row 1 folder Popover.

## Impact
- Affected layers: `L1` (`src/types/compare.ts`), `L2` (`src/utils/folderQueueEngine.ts`, `scripts/test-compare-engines.mjs`), `L3` (`src-tauri/src/compare_fs.rs`, `src/services/compareBridge.ts`), `L4` (`src/components/CompareView.tsx`, `src/components/compare/CompareExplorerSidebar.tsx`, `src/components/compare/ComparePane.tsx`), `Verification` (`scripts/verify-compare.mjs`, `CHANGELOG.md`).
