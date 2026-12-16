# Tasks: Release v1.1.0 & Publish to GitHub

- [x] 1.1 Update version `1.1.0` across `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `README.md`, and add `## [1.1.0]` release notes in `CHANGELOG.md`
- [x] 1.2 Verify zero tracked user database files and run `pnpm run check` + `cargo test --manifest-path src-tauri/Cargo.toml`
- [x] 1.3 Run `pnpm tauri build --bundles nsis`, sync root binaries (`SelfWork-Setup.exe`, `玄枢.exe`, `SelfWork.exe`, `selfwork-desktop.exe`), compute SHA-256 hashes, and re-verify `verify:mindmap` + `verify:geometry` against final build
- [x] 1.4 Archive OpenSpec, commit on `main`, create & push tag `v1.1.0` to `origin`, and create GitHub Release `v1.1.0` with `SelfWork-Xuanshu-v1.1.0-x64-setup.exe` and `SelfWork-Xuanshu-v1.1.0-x64-portable.exe`
