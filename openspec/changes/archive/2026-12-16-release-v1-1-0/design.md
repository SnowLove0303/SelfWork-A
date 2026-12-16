# Design: Release v1.1.0 Packaging & Publication Pipeline

## 1. L0–L4 Layering & Three-Way Ledger (三元分账)
- **L1 (Release Metadata & Governance)**: `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `README.md`, `CHANGELOG.md`, `openspec/changes/release-v1-1-0/*`.
- **L2 (Pure Engines)**: `git diff == 0` across all frontend/Rust L2 engines (`treeOps.ts`, `canvasTools.ts`, `splitLayoutEngine.ts`, `db_portable.rs`, etc.).
- **L4 (Build Artifacts & Distribution)**: Locally generated gitignored binaries (`src-tauri/target/release/bundle/nsis/玄枢_1.1.0_x64-setup.exe`, `src-tauri/target/release/selfwork-desktop.exe`, root copies) + remote GitHub Release assets (`SelfWork-Xuanshu-v1.1.0-x64-setup.exe`, `SelfWork-Xuanshu-v1.1.0-x64-portable.exe`).

## 2. Class A–D Classification & Axiom 85 4D Proof
- **Classification**: **Class B / L1 Release Configuration & Distribution** — zero L2 logic edits (`git diff == 0` in all L2 code).
- **Axiom 85 4D Universality Proof**:
  1. *Scenario Stripping*: Build and release verification checks (`git ls-files` zero-PII audit, version consistency across Node/Tauri/Cargo, SHA-256 manifest verification) apply generically to any release tag `vX.Y.Z`.
  2. *Non-Externalizable*: Package manifests (`package.json`, `tauri.conf.json`, `Cargo.toml`) must carry exact SemVer literals consumed by `cargo` and `tauri build`.
  3. *Universal Invariants*:
     - Privacy invariant: Zero `*.db*` / `*.sqlite*` / `db-config.json` tracked in Git or bundled in Tauri resources.
     - Manifest parity invariant: `package.json.version === tauri.conf.json.version === Cargo.toml.version === '1.1.0'`.
     - Artifact integrity invariant: Both uploaded Release executables match exact local SHA-256 digests after build.
  4. *>= 2 Orthogonal Artifacts*: Produces and verifies both NSIS user-mode installer (`*-x64-setup.exe`) and standalone portable executable (`*-x64-portable.exe`), plus clean source tree + tag push.
