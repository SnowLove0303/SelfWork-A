# Tasks: 玄枢 (SelfWork) v1.0.0 Official Release & README Overhaul

- [x] 1.1 Bump version to `1.0.0` in `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, and wire `package.json` version SSOT into `src/App.tsx` and `src/components/settings/GeneralSettingsSection.tsx`.
- [x] 1.2 Rewrite `README.md` cleanly for **玄枢 (SelfWork) v1.0.0** and add the `[1.0.0] - 2026-12-11` release entry to `CHANGELOG.md`.
- [x] 1.3 Run full verification (`cargo test`, `pnpm run check`, `pnpm build`, 24-probe `verify:mindmap`, 21-probe `verify:geometry`, static guards, `openspec validate --strict`), build `1.0.0` NSIS Setup Installer + synced `.exe` executables (`pnpm tauri build --bundles nsis`), verify local `%APPDATA%\SelfWork\selfwork.db` remains untouched, commit, push `main` + annotated tag `v1.0.0`, and publish GitHub Release `v1.0.0` (`Latest`) with both Setup and Portable EXEs + SHA-256 checksums.
