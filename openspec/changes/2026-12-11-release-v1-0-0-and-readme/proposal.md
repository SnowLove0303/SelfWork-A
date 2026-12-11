# Proposal: 玄枢 (SelfWork) v1.0.0 Official Release & README Overhaul

## 1. Context & User Request (100% Verbatim)
> 「做release发行包推到仓库，正式定义版本号玄枢V1.0.0」
> 补充裁定：`1A 2A,另外重新做仓库的Readme`

Confirmed Scope:
- **Version Definition (`1.0.0`)**: Promote `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, and frontend fallback displays (`src/App.tsx`, `src/components/settings/GeneralSettingsSection.tsx`) to `1.0.0` (derived from `package.json` SSOT in frontend).
- **1A (GitHub Release `v1.0.0` Assets)**: Build clean-room `1.0.0` NSIS Setup Installer (`玄枢_1.0.0_x64-setup.exe` / `SelfWork-Setup.exe`) and standalone portable executable (`玄枢.exe` / `SelfWork.exe`), create annotated Git tag `v1.0.0`, push `main` + `v1.0.0`, and publish GitHub Release `v1.0.0` marked as `Latest` with SHA-256 verification checksums and structured release notes.
- **2A (`CHANGELOG.md`) + New `README.md`**: Document the `v1.0.0` milestone in `CHANGELOG.md` and rewrite `README.md` from scratch for external/multi-device users of **玄枢 (SelfWork) v1.0.0** (covering Workbench Launcher, Tasks & Memos, Xmind-compatible MindMap + MCP Capability Graph, MindMap-Document Synergy, Portable SQLite Migration/Switch/Export/Import, Global Settings & Shortcuts, Clean Install & Build Instructions).
- **User Data Safety**: Protect the user's restored local `%APPDATA%\SelfWork\selfwork.db` completely untouched throughout build & release (zero personal `.db` inside repo or release assets).

---

## 2. 1:1 Requirements Traceability Matrix (RTM)

| REQ ID | Original Requirement | Architecture & Delivery Contract | Verification Predicate `[Measured]` |
| :--- | :--- | :--- | :--- |
| **REQ-REL-01** | 正式定义版本号玄枢 `V1.0.0` | Synchronize `1.0.0` across `package.json`, `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, and frontend SSOT (`package.json` version read in `App.tsx` / `GeneralSettingsSection.tsx`) | `cargo test`, `pnpm run check`, `pnpm build` exit 0; UI & binary metadata report `1.0.0` |
| **REQ-REL-02** | 做 release 发行包推到仓库（`1A`） | Build clean `玄枢_1.0.0_x64-setup.exe` + `玄枢.exe` (via `pnpm tauri build --bundles nsis` while isolating any local DB), push `v1.0.0` tag, publish GitHub Release `v1.0.0` as `Latest` with both installers & SHA-256 notes | `gh release view v1.0.0` confirms both `.exe` assets downloadable & `isLatest: true`; repo & assets contain zero user data; `%APPDATA%\SelfWork\selfwork.db` intact |
| **REQ-REL-03** | 更新日志 + 重做仓库 `README.md`（`2A` + Readme） | Add `[1.0.0]` release notes to `CHANGELOG.md` and completely rewrite `README.md` matching v1.0.0 architecture, capabilities, DB migration workflow, and quick-start install steps | `README.md` & `CHANGELOG.md` accurately reflect current files, commands, shortcuts, and `v1.0.0` features |
