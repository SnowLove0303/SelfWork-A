# Proposal: Portable Multi-User Database Architecture, Data Hygiene & Installer Release

## 1. Context & User Request (100% Verbatim)
> 「关于思维导图-文档 协作问题，你要看下数据库设计 是否符合通用程序设计法则，核心是：1.是否做了通用层和用户数据的分层，便于给他人使用；2.不要把当前的用户数据推送到仓库；3.先清除当前本地玄枢中的用户数据；4.基于通用性原则设计好库，一是要求 数据迁移是否方便，换库是否方便，二是需要重新打包一份发行版|（用户在其他设备上可以快速安装并使用自己的数据，以及便利的数据迁移（如换db、导入有数据的db等）」

Confirmed Gate 1 & Gate 2 Policy Rulings (`1A 2A 3A 4A` + post-release local DB restore):
- **1A + Restore**: Archive a complete WAL-checkpointed backup of current local user data to Desktop before wiping local `%APPDATA%\SelfWork\` user data and WebView2 cache cleanly for clean-room verification & release packaging; after release packaging passes all gates, restore the user's backed-up `.db` & `documents/` back into local `%APPDATA%\SelfWork\` (keeping the Desktop backup untouched).
- **2A**: Neutral blank-slate out-of-the-box experience for new users (zero personal developer paths, private apps/ports, or developer tasks/memos in default bundles).
- **3A**: Complete DB portability suite in Settings (`常规与数据`): **Export single-file `.db` (WAL checkpointed via `VACUUM INTO`)**, **Switch / Create New active `.db`**, and **Import `.db` with preflight inspection (both Replace-with-auto-backup and Transactional Merge)**.
- **4A**: Build both updated **Windows NSIS Setup Installer** and synchronized **standalone `.exe`** binaries.

---

## 2. 1:1 Requirements Traceability Matrix (RTM)

| REQ ID | Original Requirement | Architecture Contract | Measured Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **REQ-DB-01** | General engine vs. user-data L0–L4 layering for third-party users | Pure `L0` protocol invariants, `L1` declarative migrations & neutral blank defaults, `L2` domain-agnostic merge/migration primitives, `L3` Tauri/SQLite ACL, `L4` UI controls | Zero personal paths/apps/memos in source; `check-anti-hardcoding.mjs` exits 0; cold launch shows neutral clean workspace |
| **REQ-DB-02** | Never push local user data to Git | `.gitignore` blocks all SQLite DB/WAL/SHM/backup files & local runtime artifacts; zero user DB/docs tracked in git | `git status` & `git ls-files` contain zero user `.db`/`.bak`/runtime docs; synthetic `.db`/`.sqlite`/`.bak` ignored by Git |
| **REQ-DB-03** | Backup then purge current local user data (`1A`) | Archive existing `%APPDATA%\SelfWork\` & WebView2 snapshot to Desktop timestamped folder, then wipe local DB/docs/backups/cache cleanly | Backup verified intact on Desktop; local `%APPDATA%\SelfWork\selfwork.db` wiped/reinitialized with 0 user records |
| **REQ-DB-04** | Versioned DB schema + seamless switch / export / import (`3A`) | `PRAGMA user_version` monotonic migrations + `db-config.json` active path pointer + `VACUUM INTO` export + inspected Replace/Merge import + `localStorage` SSOT cache reset | `cargo test` passes migration, WAL export, switch, replace & transactional merge tests; TS unit tests pass >=2 orthogonal schemas; switching/importing in UI updates MindMap+Docs+Links cleanly without stale cache bleed |
| **REQ-DB-05** | Build clean universal installer + portable `.exe` (`4A`) | NSIS setup installer + standalone executable built after full green gate | `pnpm tauri build` succeeds exit 0; NSIS `.exe` installer + 3 synced `.exe` files verified with identical SHA-256 |

---

## 3. Problem Ledger Atomic Blocks (`[ISSUE-01]` .. `[ISSUE-07]`)

### `[ISSUE-01]` Personal/Author Artifacts in Source Seeds & Legacy Fixtures
- **Why**: Early personal workbench prototypes left developer-specific tasks/memos (`initialData.ts`), unused personal launcher presets (`launcherData.ts`), and machine-specific paths (`lib.rs` legacy command + test paths).
- **Resolution**: Neutralize `INITIAL_TASKS = []` and `INITIAL_MEMOS = []`, remove unused personal `launcherData.ts` and hardcoded legacy disk script fallback (`D:\...`), and replace machine-specific paths in unit tests with neutral fixtures.

### `[ISSUE-02]` Incomplete `.gitignore` Coverage for Database & Backup Files
- **Why**: `.gitignore` ignored `*.sqlite-wal`, `*.sqlite-shm`, and `*.exe` but omitted `*.db`, `*.sqlite`, `*.sqlite3`, `*.bak`, `api-runtime.json`, `db-config.json`.
- **Resolution**: Add explicit ignore patterns in `.gitignore` so no local DB or backup can ever be staged accidentally.

### `[ISSUE-03]` Local User Data Presence in `%APPDATA%\SelfWork\` & WebView2 Cache
- **Why**: Local `selfwork.db` (~1.14 MB, 6 docs, 1480 blocks, MindMap + links) and `.bak`/`documents/`/`EBWebView` LocalStorage hold existing user data.
- **Resolution**: Export a verified timestamped backup archive (including WAL-checkpointed copy) to `C:\Users\Administrator\Desktop\SelfWork-UserData-Backup-20261211`, then purge `%APPDATA%\SelfWork\` and WebView2 Local Storage before rebuilding & validating clean-room startup.

### `[ISSUE-04]` Hardcoded Single Database Path (`get_db_path()`)
- **Why**: `src-tauri/src/db.rs::get_db_path()` hardcoded `%APPDATA%\SelfWork\selfwork.db`, preventing custom locations or multi-workspace `.db` switching and locking MCP to one fixed file.
- **Resolution**: Resolve active DB path via `SELFWORK_DB_PATH` env > `%APPDATA%\SelfWork\db-config.json` (`activeDbPath`) > default `%APPDATA%\SelfWork\selfwork.db`; keep `local_api` `api-runtime.json` & `mcp-server/bridge.ts` synchronized automatically.

### `[ISSUE-05]` Missing Formal Schema Versioning (`PRAGMA user_version = 0`)
- **Why**: Schema upgrades used ad-hoc ignored `ALTER TABLE` statements with `user_version = 0`, lacking upgrade tracking, pre-upgrade backups, and forward-version guards.
- **Resolution**: Introduce declarative `SCHEMA_MIGRATIONS` (`v1`, `v2`), `PRAGMA user_version` tracking, `schema_migrations` + `db_metadata` tables, automatic `.pre-v*.bak` safety backups before migration, and `DB_SCHEMA_TOO_NEW` protection.

### `[ISSUE-06]` Missing DB Export/Switch/Import Workflow & Dual-Write Cache Split-Brain
- **Why**: `docsDb.ts` and `db.ts` fall back to stale `localStorage` when SQLite tables return `[]`; raw file copy risks missing WAL commits; no UI/IPC exists to export, switch, or merge `.db` files cleanly.
- **Resolution**:
  1. Remove false fallback to `localStorage` when Tauri SQLite IPC succeeds (SQLite is SSOT on Desktop, even when empty `[]`); add `clearWorkbenchLocalStorageCache()` + workspace remount epoch (`dbEpoch` + `selfwork:db-reloaded`).
  2. Implement Rust IPC commands (`db_get_storage_overview`, `db_export_portable_snapshot` via `VACUUM INTO`, `db_inspect_database`, `db_switch_active_database`, `db_create_empty_database`, `db_import_database` [replace|merge], `db_reset_local_data`) plus pure L2 TS `portableDbEngine.ts` helpers.
  3. Add **数据库与迁移** card to `GeneralSettingsSection.tsx`.

### `[ISSUE-07]` Outdated Setup Installer Bundle
- **Why**: Recent updates only built `--no-bundle` binaries; existing `bundle/nsis/` and `bundle/msi/` installers date back to November before MindMap-Doc synergy and portable DB upgrades.
- **Resolution**: Configure clean NSIS installer options in `tauri.conf.json` and run full `pnpm tauri build` to produce up-to-date setup installer + standalone synced `.exe` deliverables.
