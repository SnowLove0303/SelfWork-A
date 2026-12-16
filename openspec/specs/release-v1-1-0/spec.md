# release-v1-1-0 Specification

## Purpose
Synchronize application release version `1.1.0` across all package manifests and documentation, verify zero user database leakage, build Windows NSIS installer and standalone portable executables, push `main` and `v1.1.0` tag, and publish the GitHub Release with dual installers and SHA-256 verification.

## Requirements

### Requirement: Clean Versioned Release Packaging & Dual-Asset GitHub Publication (v1.1.0)
The release pipeline MUST synchronize application version `1.1.0` across workspace manifests and documentation, confirm zero tracked user database/runtime files in Git, build both the Windows NSIS installer and standalone portable binary via `pnpm tauri build --bundles nsis`, push `main` and annotated tag `v1.1.0` to `origin`, and publish a GitHub Release with both verified binaries and SHA-256 checksums.

#### Scenario: Clean v1.1.0 release build, local root sync, and GitHub Release publication
- **WHEN** `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `README.md`, and `CHANGELOG.md` are updated to `1.1.0` and verified clean
- **THEN** `pnpm tauri build --bundles nsis` succeeds with exit code 0, root `SelfWork-Setup.exe` and `玄枢.exe` match the built artifacts, Git tag `v1.1.0` and `main` are pushed to `origin`, and `gh release view v1.1.0` confirms both `SelfWork-Xuanshu-v1.1.0-x64-setup.exe` and `SelfWork-Xuanshu-v1.1.0-x64-portable.exe` are published.
