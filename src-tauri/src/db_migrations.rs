//! Versioned SQLite Schema & Monotonic Migration Engine (L0–L2 Pure Persistence Primitives).
//! Zero UI / product brand prose; communicates errors via structured machine-readable codes.

use rusqlite::{params, Connection};
use std::fs::File;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// Current SQLite schema version persisted in `PRAGMA user_version`.
pub const CURRENT_DB_SCHEMA_VERSION: i32 = 3;

/// L0 SQLite 3 binary file header magic bytes.
const SQLITE_HEADER_MAGIC: &[u8; 16] = b"SQLite format 3\0";

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

pub fn generate_db_uuid() -> String {
    let ms = now_ms();
    let pid = std::process::id();
    format!("swdb_{:x}_{:x}", ms, pid)
}

pub fn remove_sqlite_sidecars(db_path: &Path) {
    let wal_sidecar = PathBuf::from(format!("{}-wal", db_path.display()));
    let shm_sidecar = PathBuf::from(format!("{}-shm", db_path.display()));
    let _ = std::fs::remove_file(&wal_sidecar);
    let _ = std::fs::remove_file(&shm_sidecar);
}

/// Validate magic header when file exists & is non-empty.
pub fn validate_sqlite_header(path: &Path) -> Result<bool, String> {
    if !path.exists() {
        return Ok(false);
    }
    let meta = std::fs::metadata(path)
        .map_err(|e| format!("DB_STAT_FAILED: {} ({})", path.display(), e))?;
    if meta.len() == 0 {
        return Ok(true);
    }
    if meta.len() < 16 {
        return Err("INVALID_SQLITE_FILE: header too short (< 16 bytes)".to_string());
    }
    let mut f = File::open(path).map_err(|e| format!("DB_OPEN_FAILED: {}", e))?;
    let mut header = [0u8; 16];
    f.read_exact(&mut header)
        .map_err(|e| format!("DB_READ_HEADER_FAILED: {}", e))?;
    if &header != SQLITE_HEADER_MAGIC {
        return Err("INVALID_SQLITE_FILE: SQLite 3 header magic mismatch".to_string());
    }
    Ok(true)
}

pub fn table_exists(conn: &Connection, table_name: &str) -> Result<bool, rusqlite::Error> {
    let count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?1",
        params![table_name],
        |r| r.get(0),
    )?;
    Ok(count > 0)
}

fn count_user_tables(conn: &Connection) -> Result<i64, rusqlite::Error> {
    conn.query_row(
        "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
        [],
        |r| r.get(0),
    )
}

fn ensure_column_exists(
    conn: &Connection,
    table: &str,
    column: &str,
    column_def: &str,
) -> Result<(), rusqlite::Error> {
    let pragma_sql = format!("PRAGMA table_info(\"{}\")", table.replace('"', "\"\""));
    let mut stmt = conn.prepare(&pragma_sql)?;
    let mut rows = stmt.query([])?;
    let mut found = false;
    while let Some(row) = rows.next()? {
        let col_name: String = row.get(1)?;
        if col_name.eq_ignore_ascii_case(column) {
            found = true;
            break;
        }
    }
    if !found {
        let alter_sql = format!(
            "ALTER TABLE \"{}\" ADD COLUMN \"{}\" {};",
            table.replace('"', "\"\""),
            column.replace('"', "\"\""),
            column_def
        );
        conn.execute(&alter_sql, [])?;
    }
    Ok(())
}

/// Atomically copy an open SQLite connection into `backup_path` via `VACUUM INTO` (flushes WAL).
pub fn backup_open_conn_vacuum(conn: &Connection, backup_path: &Path) -> Result<(), String> {
    if let Some(parent) = backup_path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("DB_BACKUP_DIR_FAILED: {} ({})", parent.display(), e))?;
    }
    if backup_path.exists() {
        std::fs::remove_file(backup_path)
            .map_err(|e| format!("DB_BACKUP_CLEAN_FAILED: {}", e))?;
    }
    remove_sqlite_sidecars(backup_path);
    conn.execute("VACUUM INTO ?1", params![backup_path.to_string_lossy().as_ref()])
        .map_err(|e| format!("DB_BACKUP_VACUUM_FAILED: {}", e))?;
    Ok(())
}

/// Copy an external source `.db` (plus optional `-wal`/`-shm` sidecars) to `staged_path` strictly read-only on source.
pub fn stage_external_db_copy(source_path: &Path, staged_path: &Path) -> Result<(), String> {
    if !source_path.exists() || !source_path.is_file() {
        return Err(format!("DB_SOURCE_NOT_FOUND: {}", source_path.display()));
    }
    validate_sqlite_header(source_path)?;
    if let Some(parent) = staged_path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("DB_STAGE_DIR_FAILED: {}", e))?;
    }
    if staged_path.exists() {
        std::fs::remove_file(staged_path).map_err(|e| format!("DB_STAGE_CLEAN_FAILED: {}", e))?;
    }
    remove_sqlite_sidecars(staged_path);

    std::fs::copy(source_path, staged_path)
        .map_err(|e| format!("DB_STAGE_COPY_FAILED: {}", e))?;
    let src_wal = PathBuf::from(format!("{}-wal", source_path.display()));
    if src_wal.exists() {
        let dst_wal = PathBuf::from(format!("{}-wal", staged_path.display()));
        std::fs::copy(&src_wal, &dst_wal)
            .map_err(|e| format!("DB_STAGE_WAL_COPY_FAILED: {}", e))?;
    }
    let src_shm = PathBuf::from(format!("{}-shm", source_path.display()));
    if src_shm.exists() {
        let dst_shm = PathBuf::from(format!("{}-shm", staged_path.display()));
        std::fs::copy(&src_shm, &dst_shm)
            .map_err(|e| format!("DB_STAGE_SHM_COPY_FAILED: {}", e))?;
    }
    Ok(())
}

fn migrate_v0_to_v1(conn: &Connection) -> Result<(), String> {
    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("DB_MIGRATION_V1_TX_FAILED: {}", e))?;
    tx.execute_batch(
        "CREATE TABLE IF NOT EXISTS tasks (
             id TEXT PRIMARY KEY,
             title TEXT NOT NULL,
             status TEXT NOT NULL,
             priority TEXT NOT NULL,
             is_today INTEGER NOT NULL DEFAULT 0,
             due_date TEXT,
             created_at INTEGER NOT NULL,
             completed_at INTEGER
         );
         CREATE TABLE IF NOT EXISTS memos (
             id TEXT PRIMARY KEY,
             title TEXT,
             content TEXT NOT NULL,
             is_pinned INTEGER NOT NULL DEFAULT 0,
             theme TEXT NOT NULL DEFAULT 'neutral',
             created_at INTEGER NOT NULL,
             updated_at INTEGER NOT NULL
         );
         CREATE TABLE IF NOT EXISTS app_settings (
             key TEXT PRIMARY KEY,
             value TEXT NOT NULL,
             updated_at INTEGER NOT NULL
         );
         CREATE TABLE IF NOT EXISTS doc_partitions (
             id TEXT PRIMARY KEY,
             name TEXT NOT NULL,
             partition_type TEXT NOT NULL,
             parent_id TEXT,
             sort_order REAL NOT NULL,
             is_collapsed INTEGER NOT NULL DEFAULT 0,
             created_at INTEGER NOT NULL,
             updated_at INTEGER NOT NULL
         );
         CREATE TABLE IF NOT EXISTS doc_pages (
             id TEXT PRIMARY KEY,
             title TEXT NOT NULL,
             icon TEXT,
             cover TEXT,
             parent_id TEXT,
             partition_id TEXT DEFAULT 'private',
             collection_id TEXT,
             properties_json TEXT,
             created_at INTEGER NOT NULL,
             updated_at INTEGER NOT NULL,
             is_favorite INTEGER NOT NULL DEFAULT 0,
             is_archived INTEGER NOT NULL DEFAULT 0
         );
         CREATE TABLE IF NOT EXISTS doc_blocks (
             id TEXT PRIMARY KEY,
             page_id TEXT NOT NULL,
             parent_id TEXT,
             block_type TEXT NOT NULL,
             content TEXT NOT NULL,
             properties_json TEXT,
             format_json TEXT,
             sort_order REAL NOT NULL,
             created_at INTEGER NOT NULL,
             updated_at INTEGER NOT NULL
         );
         CREATE TABLE IF NOT EXISTS db_collections (
             id TEXT PRIMARY KEY,
             page_id TEXT,
             partition_id TEXT DEFAULT 'private',
             name TEXT NOT NULL,
             description TEXT,
             schema_json TEXT NOT NULL,
             format_json TEXT,
             is_favorite INTEGER NOT NULL DEFAULT 0,
             created_at INTEGER NOT NULL,
             updated_at INTEGER NOT NULL
         );
         CREATE TABLE IF NOT EXISTS db_collection_rows (
             id TEXT PRIMARY KEY,
             collection_id TEXT NOT NULL,
             cells_json TEXT NOT NULL,
             sort_order REAL NOT NULL,
             created_at INTEGER NOT NULL,
             updated_at INTEGER NOT NULL
         );
         CREATE TABLE IF NOT EXISTS mindmap_snapshots (
             id TEXT PRIMARY KEY,
             doc_id TEXT NOT NULL,
             label TEXT NOT NULL,
             actor TEXT NOT NULL,
             summary TEXT NOT NULL,
             revision INTEGER NOT NULL,
             doc_json TEXT NOT NULL,
             created_at INTEGER NOT NULL
         );
         CREATE INDEX IF NOT EXISTS idx_mindmap_snapshots_doc_created
             ON mindmap_snapshots (doc_id, created_at DESC);
         CREATE TABLE IF NOT EXISTS agent_audit_logs (
             id TEXT PRIMARY KEY,
             actor TEXT NOT NULL,
             tool TEXT NOT NULL,
             doc_id TEXT,
             op_count INTEGER NOT NULL DEFAULT 0,
             summary TEXT NOT NULL,
             revision INTEGER NOT NULL DEFAULT 0,
             created_at INTEGER NOT NULL
         );
         CREATE INDEX IF NOT EXISTS idx_agent_audit_created
             ON agent_audit_logs (created_at DESC);
         CREATE TABLE IF NOT EXISTS mindmap_doc_links (
             id TEXT PRIMARY KEY,
             mindmap_doc_id TEXT NOT NULL,
             sheet_id TEXT NOT NULL,
             node_id TEXT NOT NULL,
             doc_page_id TEXT NOT NULL,
             status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'orphaned')),
             word_count INTEGER NOT NULL DEFAULT 0,
             preview TEXT NOT NULL DEFAULT '',
             created_at INTEGER NOT NULL,
             updated_at INTEGER NOT NULL
         );
         CREATE UNIQUE INDEX IF NOT EXISTS uk_mindmap_doc_links_node
             ON mindmap_doc_links (mindmap_doc_id, sheet_id, node_id);
         CREATE INDEX IF NOT EXISTS idx_mindmap_doc_links_doc
             ON mindmap_doc_links (mindmap_doc_id, status);
         CREATE INDEX IF NOT EXISTS idx_mindmap_doc_links_page
             ON mindmap_doc_links (doc_page_id);
         CREATE TABLE IF NOT EXISTS schema_migrations (
             version INTEGER PRIMARY KEY,
             name TEXT NOT NULL,
             applied_at INTEGER NOT NULL
         );",
    )
    .map_err(|e| format!("DB_MIGRATION_V1_DDL_FAILED: {}", e))?;

    ensure_column_exists(&tx, "doc_pages", "partition_id", "TEXT DEFAULT 'private'")
        .map_err(|e| format!("DB_MIGRATION_V1_COL_FAILED: {}", e))?;
    ensure_column_exists(&tx, "doc_pages", "collection_id", "TEXT")
        .map_err(|e| format!("DB_MIGRATION_V1_COL_FAILED: {}", e))?;
    ensure_column_exists(&tx, "doc_pages", "properties_json", "TEXT")
        .map_err(|e| format!("DB_MIGRATION_V1_COL_FAILED: {}", e))?;
    ensure_column_exists(&tx, "db_collections", "partition_id", "TEXT DEFAULT 'private'")
        .map_err(|e| format!("DB_MIGRATION_V1_COL_FAILED: {}", e))?;
    ensure_column_exists(&tx, "doc_partitions", "parent_id", "TEXT")
        .map_err(|e| format!("DB_MIGRATION_V1_COL_FAILED: {}", e))?;
    ensure_column_exists(&tx, "db_collections", "is_favorite", "INTEGER NOT NULL DEFAULT 0")
        .map_err(|e| format!("DB_MIGRATION_V1_COL_FAILED: {}", e))?;

    tx.execute(
        "INSERT OR IGNORE INTO schema_migrations (version, name, applied_at) VALUES (1, 'baseline_core_schema', ?1)",
        params![now_ms()],
    )
    .map_err(|e| format!("DB_MIGRATION_V1_LOG_FAILED: {}", e))?;
    tx.pragma_update(None, "user_version", 1i32)
        .map_err(|e| format!("DB_MIGRATION_V1_VER_FAILED: {}", e))?;
    tx.commit()
        .map_err(|e| format!("DB_MIGRATION_V1_COMMIT_FAILED: {}", e))?;
    Ok(())
}

fn migrate_v1_to_v2(conn: &Connection) -> Result<(), String> {
    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("DB_MIGRATION_V2_TX_FAILED: {}", e))?;
    let ts = now_ms();
    tx.execute_batch(
        "CREATE TABLE IF NOT EXISTS db_metadata (
             key TEXT PRIMARY KEY,
             value TEXT NOT NULL,
             updated_at INTEGER NOT NULL
         );
         CREATE INDEX IF NOT EXISTS idx_doc_blocks_page_sort
             ON doc_blocks (page_id, sort_order);
         CREATE INDEX IF NOT EXISTS idx_doc_pages_partition_updated
             ON doc_pages (partition_id, updated_at DESC);",
    )
    .map_err(|e| format!("DB_MIGRATION_V2_DDL_FAILED: {}", e))?;

    let existing_db_id: Option<String> = tx
        .query_row(
            "SELECT value FROM db_metadata WHERE key = 'db_id' LIMIT 1",
            [],
            |r| r.get(0),
        )
        .ok();
    let db_id = existing_db_id.unwrap_or_else(generate_db_uuid);
    let metadata_entries = [
        ("db_id", db_id),
        ("schema_version", CURRENT_DB_SCHEMA_VERSION.to_string()),
        ("last_migrated_at", ts.to_string()),
    ];
    for (k, v) in metadata_entries {
        tx.execute(
            "INSERT INTO db_metadata (key, value, updated_at)
             VALUES (?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;",
            params![k, v, ts],
        )
        .map_err(|e| format!("DB_MIGRATION_V2_META_FAILED: {}", e))?;
    }

    tx.execute(
        "INSERT OR IGNORE INTO schema_migrations (version, name, applied_at) VALUES (2, 'portable_metadata_and_indexes', ?1)",
        params![ts],
    )
    .map_err(|e| format!("DB_MIGRATION_V2_LOG_FAILED: {}", e))?;
    tx.pragma_update(None, "user_version", CURRENT_DB_SCHEMA_VERSION)
        .map_err(|e| format!("DB_MIGRATION_V2_VER_FAILED: {}", e))?;
    tx.commit()
        .map_err(|e| format!("DB_MIGRATION_V2_COMMIT_FAILED: {}", e))?;
    Ok(())
}

fn migrate_v2_to_v3(conn: &Connection) -> Result<(), String> {
    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("DB_MIGRATION_V3_TX_FAILED: {}", e))?;
    let ts = now_ms();
    tx.execute_batch(
        "CREATE TABLE IF NOT EXISTS docs_ai_proposals (
             id TEXT PRIMARY KEY,
             payload_json TEXT NOT NULL,
             status TEXT NOT NULL,
             created_at INTEGER NOT NULL,
             updated_at INTEGER NOT NULL
         );
         CREATE INDEX IF NOT EXISTS idx_docs_ai_proposals_status
             ON docs_ai_proposals (status, updated_at DESC);
         CREATE TABLE IF NOT EXISTS docs_ai_state (
             kind TEXT NOT NULL,
             id TEXT NOT NULL,
             payload_json TEXT NOT NULL,
             updated_at INTEGER NOT NULL,
             PRIMARY KEY (kind, id)
         );
         CREATE INDEX IF NOT EXISTS idx_docs_ai_state_kind
             ON docs_ai_state (kind, updated_at DESC);",
    )
    .map_err(|e| format!("DB_MIGRATION_V3_DDL_FAILED: {}", e))?;

    tx.execute(
        "INSERT OR IGNORE INTO schema_migrations (version, name, applied_at) VALUES (3, 'docs_ai_harness_persistence', ?1)",
        params![ts],
    )
    .map_err(|e| format!("DB_MIGRATION_V3_LOG_FAILED: {}", e))?;
    tx.pragma_update(None, "user_version", CURRENT_DB_SCHEMA_VERSION)
        .map_err(|e| format!("DB_MIGRATION_V3_VER_FAILED: {}", e))?;
    if table_exists(&tx, "db_metadata").unwrap_or(false) {
        tx.execute(
            "INSERT INTO db_metadata (key, value, updated_at) VALUES ('schema_version', ?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;",
            params![CURRENT_DB_SCHEMA_VERSION.to_string(), ts],
        )
        .map_err(|e| format!("DB_MIGRATION_V3_META_FAILED: {}", e))?;
    }
    tx.commit()
        .map_err(|e| format!("DB_MIGRATION_V3_COMMIT_FAILED: {}", e))?;
    Ok(())
}

type MigrationFn = fn(&Connection) -> Result<(), String>;

const SCHEMA_MIGRATIONS: &[(i32, MigrationFn)] = &[
    (1, migrate_v0_to_v1),
    (2, migrate_v1_to_v2),
    (3, migrate_v2_to_v3),
];

/// Apply pending versioned migrations idempotently with forward-version guard and pre-upgrade backup.
pub fn apply_pending_migrations(
    conn: &Connection,
    disk_path: Option<&Path>,
) -> Result<i32, String> {
    conn.execute_batch(
        "PRAGMA journal_mode=WAL;
         PRAGMA synchronous=NORMAL;
         PRAGMA busy_timeout=5000;",
    )
    .map_err(|e| format!("DB_WAL_CONFIG_FAILED: {}", e))?;

    let mut current_ver: i32 = conn
        .query_row("PRAGMA user_version", [], |r| r.get(0))
        .map_err(|e| format!("DB_READ_VERSION_FAILED: {}", e))?;

    if current_ver > CURRENT_DB_SCHEMA_VERSION {
        return Err(format!(
            "DB_SCHEMA_TOO_NEW:{}:{}",
            current_ver, CURRENT_DB_SCHEMA_VERSION
        ));
    }

    if current_ver < CURRENT_DB_SCHEMA_VERSION {
        if let Some(path) = disk_path {
            let existing_tables = count_user_tables(conn).unwrap_or(0);
            if existing_tables > 0 && path.exists() {
                let parent = path.parent().unwrap_or_else(|| Path::new("."));
                let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("db");
                let bak_path = parent.join(format!("{}.pre-v{}-{}.bak", stem, current_ver, now_ms()));
                backup_open_conn_vacuum(conn, &bak_path)?;
            }
        }

        for &(target_ver, migration_fn) in SCHEMA_MIGRATIONS {
            if current_ver < target_ver {
                migration_fn(conn)?;
                current_ver = target_ver;
            }
        }
    } else if table_exists(conn, "db_metadata").unwrap_or(false) {
        let has_id: bool = conn
            .query_row(
                "SELECT COUNT(*) FROM db_metadata WHERE key = 'db_id'",
                [],
                |r| r.get::<_, i64>(0),
            )
            .map(|c| c > 0)
            .unwrap_or(false);
        if !has_id {
            conn.execute(
                "INSERT OR IGNORE INTO db_metadata (key, value, updated_at) VALUES ('db_id', ?1, ?2)",
                params![generate_db_uuid(), now_ms()],
            )
            .map_err(|e| format!("DB_SEED_ID_FAILED: {}", e))?;
        }
    }

    Ok(current_ver)
}
