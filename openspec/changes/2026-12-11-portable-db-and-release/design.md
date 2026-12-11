# Design: Portable Database Architecture, Clean Neutral Release & Data Migration

## 1. L0–L4 Layering & Three-Way Accounting (Engine / Schema / Fixtures)

| Layer | Category | Scope & Responsibilities |
| :--- | :--- | :--- |
| **L0** | Protocol Invariants | SQLite file magic header (`SQLite format 3\0`), SQLite `PRAGMA user_version`, `VACUUM INTO` atomic snapshot semantics, UTF-8 / JSON invariants. |
| **L1** | Pluggable Schema & Data | `SCHEMA_MIGRATIONS` declarative table (`version`, `name`, `up`), `%APPDATA%\SelfWork\db-config.json` pointer schema, relational tables (`schema_migrations`, `db_metadata`, `mindmap_doc_links`, `doc_pages`, `doc_blocks`, etc.), neutral blank initial seeds (`INITIAL_TASKS = []`, `INITIAL_MEMOS = []`), `.gitignore` ignore patterns. |
| **L2** | Engine Primitives | Pure generic algorithms decoupled from UI/personal fixtures:<br>1. `src/utils/portableDbEngine.ts`: `mergeCollectionById`, `mergeMindMapStoragePayloads`, `mergeTasksStoragePayloads`, `mergeLauncherStoragePayloads`, `listStorageCacheKeysToReset` (pure, parameterized, schema-agnostic ID/timestamp merging).<br>2. `src-tauri/src/db.rs` core engine: `apply_pending_migrations`, `inspect_sqlite_file`, `export_sqlite_snapshot_vacuum`, `merge_sqlite_databases` (reads table schemas dynamically and resolves conflicts deterministically by ID + `updated_at`). |
| **L3** | ACL Boundary | 1. Dynamic DB path resolver (`SELFWORK_DB_PATH` > `db-config.json` > default `%APPDATA%\SelfWork\selfwork.db`).<br>2. `local_api::refresh_runtime_descriptor()` keeps `api-runtime.json` aligned after DB switch/import/reset; `mcp-server/bridge.ts` honors `db-config.json` offline as well.<br>3. Frontend storage ACL (`src/services/db.ts`, `src/services/docsDb.ts`): **Desktop SQLite SSOT invariant** — when Tauri IPC succeeds and returns `[]`, do NOT read stale `localStorage` from a previous DB! Only use `localStorage` fallback when Tauri IPC is unavailable (browser/headless preview). |
| **L4** | Presentation UI | 1. `src/components/settings/GeneralSettingsSection.tsx`: `数据库与迁移` management card (active path, stats, Export `.db`, Switch/Create `.db`, Import `.db` preview modal with Merge vs Replace, Reset to blank).<br>2. `src/App.tsx`: `dbEpoch` workspace remount key + `selfwork:db-reloaded` listener so MindMap, Docs, Tasks, and Appearance reload cleanly from the active DB. |

---

## 2. Axiom 85 Four-Dimensional Universality Justification (Mandatory for L2 Edits)

All new `L2` code in `src/utils/portableDbEngine.ts` and `src-tauri/src/db.rs` passes all 4 dimensions:
1. **Scenario Stripping**: Zero references to `SelfWork`, `玄枢`, user titles, local paths, or specific document IDs appear inside L2 merge/migration primitives; `apply_pending_migrations` and `mergeCollectionById` accept arbitrary tables, arrays, and version numbers.
2. **Non-Externalizability**: Monotonic schema migration ordering, SQLite magic-byte + schema-version guards, WAL-safe `VACUUM INTO` export, and deterministic `(id, updatedAt)` record-set merging are algorithmic engine invariants that cannot reside solely in static JSON config.
3. **Universal Invariants**:
   - **Monotonic Schema Safety**: `open_and_init_db` never silently drops tables or ignores incompatible future versions (`db_ver > CURRENT_DB_SCHEMA_VERSION => Err(DB_SCHEMA_TOO_NEW)`).
   - **Associative / Idempotent Set Union**: `mergeCollectionById(A, mergeCollectionById(A, B))` equals `mergeCollectionById(A, B)`; merging a DB with itself is strictly a no-op with zero duplicate rows/documents.
   - **SSOT Consistency Across DB Switch**: Switching or replacing active DB invalidates stale WebView cache keys before workspace remount.
4. **>= 2 Orthogonal Verification Scenarios (plus Schema-Swap Blind Test)**:
   - Scenario A: MindMap + `mindmap_doc_links` + DocPages/DocBlocks cross-device merge between two independent databases (`docA` + `docB`, sharing one overlapping partition `part_private` and conflicting page timestamp).
   - Scenario B: TasksStorage (`lists` + `tasks`) & custom heterogeneous keyed records `{ id, updatedAt, label }` (Schema-Swap Blind Test using a synthetic custom record shape with zero edits to `portableDbEngine.ts`).

---

## 3. Concrete Behavioral Examples (Axiom 92)

### Example 1 (Positive — Multi-Device MindMap-Doc Migration)
- **Input**: Device A exports `work-2026.db` (`VACUUM INTO`, `user_version = 2`) containing MindMap `mm-1` (2 linked node docs `page_mm_1`, `page_mm_2`). Device B already has personal MindMap `mm-local` + `page_local`. User opens Settings -> `常规与数据` -> `导入数据库` -> selects `work-2026.db` -> clicks `合并导入`.
- **Decision**: Backend verifies `SQLite format 3`, inspects counts, saves `*.pre-merge-<ts>.bak`, merges tables & `sw_mindmap_storage_v2` by `id`/`updated_at`, preserves both `mm-local` and `mm-1` along with `mindmap_doc_links`, and emits workspace reload.
- **Output**: Both MindMaps, their node-bound Docs, badges, and standalone Docs appear immediately on Device B with zero overwritten data.

### Example 2 (Orthogonal — Workspace Database Switching without Cache Bleed)
- **Input**: Active DB (`personal.db`, 6 pages) -> user clicks `新建或切换库` and mounts a brand-new empty DB `work-clean.db` (0 pages, 0 tasks).
- **Decision**: Rust sets `db-config.json -> activeDbPath = work-clean.db`, runs `init_db_schema`, updates `api-runtime.json`, and frontend executes `clearWorkbenchLocalStorageCache()` before incrementing `dbEpoch`.
- **Output**: Docs sidebar renders 0 pages (does NOT resurrect `personal.db`'s 6 pages from `localStorage`), MindMap shows a clean default canvas, MCP connects automatically to `work-clean.db`.

### Example 3 (Negative / Boundary — Corrupt or Future-Version File Rejection)
- **Input**: User tries to switch to a renamed PNG image or a SQLite file stamped `PRAGMA user_version = 99`.
- **Decision**: `inspect_sqlite_file` checks SQLite header magic bytes + `PRAGMA integrity_check` + `user_version <= CURRENT_DB_SCHEMA_VERSION`.
- **Output**: Operation fails cleanly with structured error (`INVALID_SQLITE_FILE` or `DB_SCHEMA_TOO_NEW`); active DB, `db-config.json`, and UI state remain 100% untouched.

---

## 4. Planned Change & Invariant Preservation Dual List

### Planned Change List (with Causal Roles)
1. `.gitignore` (`[L1 Repo Hygiene]`): Add explicit rules for `*.db`, `*.sqlite`, `*.sqlite3`, `*.bak`, `db-config.json`, `api-runtime.json`.
2. `src/components/launcher/launcherData.ts` (delete unused file) & `src/components/tasks/initialData.ts`, `src-tauri/src/lib.rs` (`[L1 Neutralization]`): Set `INITIAL_TASKS = []`, `INITIAL_MEMOS = []`; remove unused personal launcher catalog & legacy `D:\...` script path; replace personal fixture paths in unit tests with neutral sample strings.
3. `src-tauri/src/db.rs` & `src-tauri/src/local_api.rs` & `src-tauri/src/lib.rs` (`[L1/L2/L3 Engine & ACL]`):
   - Add `db-config.json` + `SELFWORK_DB_PATH` resolution (`resolve_active_db_path`), synced with `api-runtime.json`.
   - Upgrade `init_db_schema` to monotonic `PRAGMA user_version = 2` with `schema_migrations`, `db_metadata`, safe `PRAGMA table_info` column checks, and automatic `.pre-v*.bak` upgrade backups.
   - Implement `inspect_sqlite_file`, `export_portable_snapshot` (`VACUUM INTO`), `switch_active_database`, `create_empty_database`, `import_database_file` (`replace` / `merge`), `reset_local_database`, and register Tauri IPC commands (`db_get_storage_overview`, `db_export_portable_snapshot`, `db_inspect_database_file`, `db_switch_active_database`, `db_create_empty_database`, `db_import_database_file`, `db_reset_local_data`).
4. `mcp-server/bridge.ts` (`[L3 ACL]`): Resolve offline SQLite path via `db-config.json` (`activeDbPath`) after `SELFWORK_DB_PATH` / live `api-runtime.json`.
5. `src/utils/portableDbEngine.ts` (`[L2 Pure Engine]`) & `src/services/db.ts`, `src/services/docsDb.ts` (`[L3 ACL]`):
   - Fix Desktop SSOT behavior (do not fall back to `localStorage` when Tauri SQLite IPC returns empty `[]`!).
   - Expose typed DB management IPC wrappers, `clearWorkbenchLocalStorageCache()`, and pure merge helpers.
6. `src/components/settings/GeneralSettingsSection.tsx` & `src/App.tsx` (`[L4 Presentation]`):
   - Add `数据库与迁移` management UI (live overview, export, switch/new, inspect + merge/replace import, clear/reset) and `dbEpoch` live workspace reload.
7. `src-tauri/tauri.conf.json` (`[L4 Packaging]`): Configure Windows NSIS installer metadata (`SimpChinese` + `English`) for clean multi-user installer packaging (`玄枢_0.1.0_x64-setup.exe` + `SelfWork-Setup.exe` + synced binaries).
8. `scripts/test-portable-db.mjs` & `scripts/verify-toolbar-geometry.mjs` (`[Tests]`): Add unit & schema-swap blind tests for `portableDbEngine.ts`, extend Rust `cargo test` for v0->v2 migration / `VACUUM INTO` / Replace / Merge / forward-version rejection, and run full verification gates.

### Invariant Preservation List (Keep Untouched)
- All MindMap layout/rendering/drag/numbering/context-menu/MCP tool semantics remain unchanged (`mindmap_snapshots`, `agent_audit_logs`, optimistic revision lock preserved).
- All MindMap-Document Synergy semantics (`mindmap_doc_links`, lazy virtual draft materialization, `DocsView` MindMap group folding, `BlockContextMenu`/`DocEditorContextMenu` templates) remain unchanged and work identically on any switched or merged `.db`.
- Top-level sidebar navigation tabs (`settingsCatalog.ts`), responsive toolbar geometry contracts, and Tailwind v3 theme tokens remain preserved.
