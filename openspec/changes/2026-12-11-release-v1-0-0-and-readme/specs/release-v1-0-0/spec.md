## ADDED Requirements

### Requirement: Unified v1.0.0 Version Identification
All application manifests and UI fallback displays SHALL report `1.0.0` consistently from build/manifest single sources without stale `0.1.0` strings.

#### Scenario: Application kernel and fallback displays align at 1.0.0
- **WHEN** the desktop app runs in Tauri runtime OR in Web/headless preview mode
- **THEN** Settings -> `常规与数据` reports version `1.0.0` (or `1.0.0-web`), and built binaries carry `1.0.0` product version metadata

### Requirement: Clean v1.0.0 GitHub Release and Overhauled Repository README
The repository SHALL ship a complete `v1.0.0` GitHub Release (NSIS setup installer + standalone executable + SHA-256 verification) alongside a newly rewritten `README.md` and updated `CHANGELOG.md` while keeping all local user runtime databases excluded and untouched.

#### Scenario: Public release assets install cleanly and exclude personal data
- **WHEN** `v1.0.0` is tagged and published via `gh release create v1.0.0`
- **THEN** both `玄枢_1.0.0_x64-setup.exe` (also synced as `SelfWork-Setup.exe`) and standalone `玄枢.exe` / `SelfWork.exe` are downloadable from GitHub Releases as `Latest`, `git ls-files` contains zero `.db` / `.bak` user data, and local `%APPDATA%\SelfWork\selfwork.db` preserves all existing user records untouched
