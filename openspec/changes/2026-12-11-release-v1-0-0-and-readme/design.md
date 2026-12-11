# Design: 玄枢 (SelfWork) v1.0.0 Release & Repository Documentation Overhaul

## 1. Three-Way Accounting & Layering (Axiom 84 / 85)
- **L1 (Declarative Manifests & Documentation)**: `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json` hold canonical version `"1.0.0"`; `README.md` and `CHANGELOG.md` serve as public, neutral, device-agnostic project documentation containing zero developer machine paths or private data.
- **L2 / L3 / L4 Version SSOT**: `src/App.tsx` and `src/components/settings/GeneralSettingsSection.tsx` resolve fallback UI version strings cleanly from `package.json` (`version` field) rather than duplicating hardcoded `'0.1.0'` strings, so future version bumps propagate automatically.
- **Release Packaging Isolation**: Bundling builds from `dist/` and `src-tauri/` static assets only (never `%APPDATA%\SelfWork\`), while ensuring `%APPDATA%\SelfWork\selfwork.db` remains untouched during packaging and intact afterwards.

## 2. Concrete Verification Examples (Axiom 92)
- **Positive Example (Manifest & UI Version Parity)**: Updating `package.json`, `Cargo.toml`, and `tauri.conf.json` to `1.0.0` produces `玄枢_1.0.0_x64-setup.exe`, sets `workbench_ping` `version` to `"1.0.0"`, and renders `Version 1.0.0` / `1.0.0-web` in Settings.
- **Orthogonal Example (Public Onboarding via New README)**: A new user reading GitHub `README.md` gets clear download links (Setup Wizard vs Portable EXE), multi-device `.db` export/switch/merge instructions, MindMap-Doc synergy workflow, and local dev commands with zero exposure to author-only scripts or paths.
- **Boundary Example (User Data Non-Leakage)**: Verifying `git ls-files` and inspecting installer payload list confirms zero `.db`, `.bak`, or personal documents in Git or NSIS bundle while `%APPDATA%\SelfWork\selfwork.db` retains exact pre-release row counts.

## 3. Planned Change & Invariant Preservation Dual List

### Planned Change List (with Causal Roles)
1. `package.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json` (`[L1 Canonical Version]`): Update product version from `0.1.0` to `1.0.0`.
2. `src/App.tsx`, `src/components/settings/GeneralSettingsSection.tsx` (`[L4 Version SSOT]`): Read fallback version string from `package.json` (`import pkg from '../package.json'`) so UI fallback always tracks canonical version (`1.0.0-web` / `1.0.0`).
3. `README.md` & `CHANGELOG.md` (`[L1 Documentation]`): Complete rewrite of `README.md` for **玄枢 (SelfWork) v1.0.0** (architecture, feature matrix across Launcher / Tasks+Memos / MindMap+MCP / BlockDocs+Collections / MindMap-Doc Synergy / Portable SQLite DB, download/install & DB migration guide, clean repo layout) + add `[1.0.0] - 2026-12-11` milestone to `CHANGELOG.md`.
4. Git Tag `v1.0.0` + `SelfWork-Setup.exe` / `玄枢_1.0.0_x64-setup.exe` / `SelfWork.exe` / `玄枢.exe` + GitHub Release `v1.0.0` (`[Release Publishing]`): Full test gates -> `pnpm tauri build --bundles nsis` -> commit & push `main` + `v1.0.0` -> `gh release create v1.0.0` with Setup & Portable EXEs + SHA-256 notes.

### Invariant Preservation List
- Zero changes to core Rust/TypeScript database logic, MindMap engines, MindMap-Doc synergy, or UI layout tokens.
- Zero writes or deletions to `%APPDATA%\SelfWork\selfwork.db` or Desktop backup `SelfWork-UserData-Backup-20261211`.
