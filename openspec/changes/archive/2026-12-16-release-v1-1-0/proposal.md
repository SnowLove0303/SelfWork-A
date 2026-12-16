# Proposal: Release 玄枢 (SelfWork) v1.1.0 & Publish to GitHub

## Why
10 new feature, stability, and modular-refactor commits have landed on `main` since `v1.0.0`, including MindMap central-node 100% recentering, Xmind visual polish, topology-aware keyboard navigation, cross-tree floating/branch reparenting & blank-canvas detach & subtree clipboard & outline DnD, precision inline text caret editing, Compare Reader directory/breadcrumb navigation, Office COM STA breaker & cache isolation, fit-width monotonic zoom shrink, crisp 2D pan/drag transforms, and MindMap monolith decomposition. The user requested packaging a new version (`v1.1.0`) and pushing + publishing it to the remote repository (`origin`).

## What Changes
1. **Unify Version SSOT to `1.1.0`**:
   - Bump `package.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml` (plus `Cargo.lock` selfwork-desktop entry) to `1.1.0`.
   - Update `README.md` (`v1.1.0` badge and release download asset names) and prepend `## [1.1.0]` release notes in `CHANGELOG.md`.
2. **Pre-Release Cleanliness & Verification**:
   - Confirm zero `.db`/`.sqlite`/user-data files are tracked (`git ls-files`) and re-run `pnpm run check` + Rust tests + `verify:mindmap` + `verify:geometry`.
3. **Full Production NSIS + Portable Packaging**:
   - Run `pnpm tauri build --bundles nsis` to produce `玄枢_1.1.0_x64-setup.exe` and `selfwork-desktop.exe`.
   - Sync root executables (`SelfWork-Setup.exe`, `玄枢.exe`, `SelfWork.exe`, `selfwork-desktop.exe`) and compute SHA-256 digests for `SelfWork-Xuanshu-v1.1.0-x64-setup.exe` and `SelfWork-Xuanshu-v1.1.0-x64-portable.exe`.
4. **Repository Push & GitHub Release**:
   - Commit version/docs updates + archived OpenSpec on `main`, create annotated tag `v1.1.0`, push `main` and `v1.1.0` to `origin`, and publish GitHub Release `v1.1.0` via `gh release create` with both installers and SHA-256 checksums.
