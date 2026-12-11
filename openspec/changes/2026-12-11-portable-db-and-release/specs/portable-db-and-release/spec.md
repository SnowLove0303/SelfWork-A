## ADDED Requirements

### Requirement: Versioned SQLite Schema and Monotonic Migration Engine
The embedded SQLite persistence kernel SHALL maintain an explicit schema version via `PRAGMA user_version` alongside `schema_migrations` and `db_metadata` tables, and apply idempotent pending migrations sequentially when opening any database file.

#### Scenario: Legacy v0 database upgrades safely with pre-migration backup
- **WHEN** an existing pre-versioned (`user_version = 0`) SelfWork SQLite file is opened or mounted
- **THEN** the engine creates a timestamped `.bak` copy alongside the file if non-empty, executes pending migrations `v1` and `v2` inside transactions without losing existing rows or `mindmap_doc_links`, and updates `PRAGMA user_version` to the current schema version

#### Scenario: Incompatible future database schema is rejected non-destructively
- **WHEN** a user attempts to switch to or inspect a SQLite file whose `user_version` exceeds the running application's supported schema version
- **THEN** the engine refuses to open or overwrite it and returns an explicit `DB_SCHEMA_TOO_NEW` error while leaving the active database untouched

### Requirement: Configurable Active Database Pointer and Runtime Synchronization
The desktop backend and local HTTP API bridge SHALL resolve the active SQLite database path dynamically so users can switch between `.db` files anywhere on disk without breaking MindMap-Doc links or MCP connectivity.

#### Scenario: Switching active database updates pointer, runtime descriptor, and active documents
- **WHEN** the user switches to another valid `.db` file (or creates a new empty `.db` at a chosen path)
- **THEN** the backend persists `activeDbPath` in `%APPDATA%\SelfWork\db-config.json`, updates `%APPDATA%\SelfWork\api-runtime.json` (`dbPath` and `revision`), clears stale WebView `localStorage` domain caches, and triggers a full workspace reload so every view reflects the newly mounted database immediately

### Requirement: Self-Contained Export and Dual-Mode Database Import
The application SHALL provide lossless single-file `.db` export and validated import (`replace` and `merge` modes) inside Settings -> `常规与数据`.

#### Scenario: Exporting portable snapshot flushes WAL into a single self-contained file
- **WHEN** the user triggers **导出备份 (.db)** and picks a destination path
- **THEN** the backend uses SQLite `VACUUM INTO` to produce a standalone compacted `.db` containing all committed WAL transactions, MindMaps, document pages, blocks, collections, `mindmap_doc_links`, tasks, and memos

#### Scenario: Importing an external database in merge mode preserves MindMap-Doc synergy without overwriting active data blindly
- **WHEN** the user selects an external `.db` file and chooses **合并导入**
- **THEN** the backend first inspects the candidate file, writes an automatic `.pre-merge.bak` backup of the active DB, merges relational tables (`doc_partitions`, `doc_pages`, `doc_blocks`, `db_collections`, `db_collection_rows`, `tasks`, `memos`, `mindmap_doc_links`) and serialized workspace stores (`sw_mindmap_storage_v2`, `sw_tasks_storage_v2`, `sw_launcher_storage_v2`) transactionally, and reloads the workspace

### Requirement: Multi-User Data Isolation, Repo Protection, and Neutral First-Run State
The repository and packaged release SHALL enforce strict separation between generic engine/UI layers and user runtime data.

#### Scenario: Clean install and repository hygiene contain zero developer personal data
- **WHEN** the application starts on a clean device with no prior database or local user data
- **THEN** default tasks and memos initialize empty (`[]`), personal machine paths and private app lists are absent from codebase and initial storage, and `.gitignore` prevents `.db`, `.sqlite*`, `.bak`, and local runtime descriptors from ever being tracked in Git
