# Design: Parent & Subfolder Navigation Inside Compare Panes and Explorer Breadcrumbs

## 1. Three-Way Split & Class A–D Boundary
- **Engine Primitives (`L2`)**:
  - `src/utils/folderQueueEngine.ts`: `parseDirectoryBreadcrumbs(dirPath)` and `resolveParentDirectoryPath(dirPath)` operate solely on path syntax rules (drive letter `C:\`, UNC `\\host\share`, POSIX `/`, URI scheme `browser://`) with zero workspace/product/folder literals and zero DOM/FS calls.
  - `buildBoundFolderQueue` accepts optional `parentDir?: string | null` and falls back cleanly to `resolveParentDirectoryPath(params.dirPath)`.
- **Pluggable Schema / L1 Policy**:
  - Existing `COMPARE_FILTER_GROUPS`, `COMPARE_FORMAT_SPECS`, and `COMPARE_IGNORED_FILE_PREFIXES` continue to govern which files/subfolders appear; root boundaries are structural path syntax rules (L0).
- **Sample Fixtures (`L1` Tests)**:
  - Orthogonal path fixtures in `scripts/test-compare-engines.mjs` + hierarchical virtual directory tree (`browser://root/brand/model-a`, `model-b`) in `scripts/verify-compare.mjs`.
- **Class Classification**: **Class D (Missing Universal Navigation Primitives & Per-Pane UI Controls)**. Zero business literals in L2.

## 2. Axiom 85 Four-Part Universality Proof
1. **Situational Detachment**: Deleting any user path (e.g., `PU-202B` or `Guanzhi Tong`) leaves `parseDirectoryBreadcrumbs`, `resolveParentDirectoryPath`, `BoundFolderQueue.parentDir`, and `CompareDirectoryBreadcrumbs` intact for any filesystem or virtual URI hierarchy.
2. **Non-Externalizable Rationale**: Path ancestor tokenization (handling mixed `/` vs `\`, Windows drives, UNC shares, and URI schemes) and interactive popover/sidebar tree navigation are structural UI/path mechanics rather than static JSON rules.
3. **Universal Invariants Declared**:
   - **Root Boundary Safety**: Root segments (`F:\`, `/`, `\\server\share`, `browser://root`, `""`) ALWAYS resolve `resolveParentDirectoryPath(...) === null`, disabling the `↑` action cleanly.
   - **Per-Pane Isolation (A3)**: Navigating parent/child folders from Pane `k` header binds `dirPath` exclusively to Pane `k` (`onBindFolderPathToPane(pane.id, ...)`), never altering Pane `j != k`.
   - **Empty-Folder Continuity (A2)**: Entering a folder with `entries.length > 0` auto-opens index `0`; entering a container folder with `entries.length === 0` displays the subfolder overview AND keeps header popovers navigable for drilling deeper or stepping back up.
4. **>= 2 Orthogonal Verification Scenarios**:
   - Pane 1 & Pane 2 independent browsing across nested Windows/virtual directories (stepping up from `model-a` -> `brand`, then drilling into `model-b` while Pane 1 remains untouched);
   - Empty parent container (`0` direct files, `>= 2` subfolders) -> drill into child -> jump back 2 levels via breadcrumbs in both Pane popover and Explorer sidebar, plus negative/root boundary tests (`F:\`, `/`, `\\server\share`, empty/invalid paths).

## 3. Concrete Examples (Axiom 92)
- **Positive Example (Pane 2 Switches Sibling Subfolder Independently)**:
  - Input: Pane 1 is viewing `F:\Docs\PU-202B\PU-202B tds_CN.docx`; Pane 2 is viewing `F:\Docs\PU-202B\PU-202B msds_CN.pdf`. User clicks `< PU-202B 1/3 >` in Pane 2 header.
  - Verdict: Queue popover opens showing breadcrumbs (`F:` > `Docs` > `PU-202B`) + `↑ 上级` (`F:\Docs`), subfolders (if any), and files `1..3`. User clicks `↑ 上级` (`F:\Docs`) inside Pane 2 popover, then selects sibling subfolder `PU-6033`.
  - Output: Pane 2 binds `F:\Docs\PU-6033`, auto-opens its first document (`1/N`), while Pane 1 stays on `PU-202B` undisturbed.
- **Heterogeneous Cross-Scenario Example (Container Folder -> Child Folder + Explorer Breadcrumbs)**:
  - Input: User steps up into a top-level folder `F:\Docs` that contains only subfolders (`PU-1001`, `PU-202B`) and zero direct documents, or uses left Explorer breadcrumbs.
  - Verdict: When `F:\Docs` has `0` direct documents, Pane renders the directory overview with subfolder cards AND the header `< Docs 0/0 >` / `📁` popovers still show breadcrumbs + `PU-1001` / `PU-202B`; clicking an ancestor segment in Explorer breadcrumbs jumps straight up 2+ levels.
  - Output: Zero dead ends at empty container folders and 1-click multi-level ancestor jumps.
- **Boundary / Negative Example (Filesystem Root & Blank Input)**:
  - Input: Current directory is `F:\`, `/`, `\\srv\share`, or `browser://root` (or `""`).
  - Verdict: `resolveParentDirectoryPath(dir)` returns `null`.
  - Output: `↑` parent button renders disabled (`disabled={!parentDir}`), preventing invalid parent calls or crashes.

## 4. UI & Geometry Conformance (`ui-ux-design-engineering` + `toolbar-layout-contract`)
- **Zero Pane Header Bloat**: Pane header height remains `h-9` (`36px`) single-row symmetric across all panes; NO extra icon/button is added directly to the header bar (`< dirLabel pos/total >` and `📁` triggers keep identical outer dimensions).
- **Shared Component (`CompareDirectoryBreadcrumbs.tsx`)**:
  - Compact breadcrumb strip (`vk-btn-ghost`, standard Tailwind spacing & `vk-compare-scroll`) + `↑` button (`aria-label="返回上级目录"`) reused inside `ComparePane` queue popover, `ComparePane` path popover, and `CompareExplorerSidebar`.
  - Verified via `pnpm run check`, `pnpm run verify:geometry` (26/26 viewports), and `pnpm run verify:compare`.
