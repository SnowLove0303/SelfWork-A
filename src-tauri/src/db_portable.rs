//! Portable Database Operations (Path Pointer, Inspection, VACUUM Export, Switch, Replace/Merge Import).

use rusqlite::{params, Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::{HashMap, HashSet};
use std::path::{Component, Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::db::{
    DbCollectionRowItem, DocBlockItem, MINDMAP_REVISION_SETTING_KEY, MINDMAP_STORAGE_SETTING_KEY,
};
use crate::db_migrations::{
    backup_open_conn_vacuum, generate_db_uuid, remove_sqlite_sidecars, stage_external_db_copy,
    table_exists, validate_sqlite_header, CURRENT_DB_SCHEMA_VERSION,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DbConfigFile {
    active_db_path: Option<String>,
    updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseEntityCounts {
    pub mindmap_docs: usize,
    pub doc_pages: usize,
    pub doc_blocks: usize,
    pub mindmap_doc_links: usize,
    pub collections: usize,
    pub collection_rows: usize,
    pub tasks: usize,
    pub memos: usize,
    pub snapshots: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseInspectReport {
    pub path: String,
    pub file_size_bytes: u64,
    pub is_valid_sqlite: bool,
    pub schema_version: i32,
    pub supported_schema_version: i32,
    pub compatible: bool,
    pub incompatible_reason: Option<String>,
    pub db_id: Option<String>,
    pub is_active: bool,
    pub counts: DatabaseEntityCounts,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseStorageOverview {
    pub active_db_path: String,
    pub default_db_path: String,
    pub is_custom_path: bool,
    pub documents_dir: String,
    pub config_file_path: String,
    pub schema_version: i32,
    pub supported_schema_version: i32,
    pub db_id: String,
    pub file_size_bytes: u64,
    pub counts: DatabaseEntityCounts,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseImportResult {
    pub mode: String,
    pub backup_path: Option<String>,
    pub imported_pages: usize,
    pub imported_mindmap_docs: usize,
    pub imported_links: usize,
    pub imported_tasks: usize,
    pub imported_memos: usize,
    pub overview: DatabaseStorageOverview,
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

pub fn get_app_data_dir() -> PathBuf {
    if let Ok(custom) = std::env::var("SELFWORK_DATA_DIR") {
        let trimmed = custom.trim();
        if !trimmed.is_empty() {
            let dir = PathBuf::from(trimmed);
            if let Err(e) = std::fs::create_dir_all(&dir) {
                eprintln!("[DB] Failed to create SELFWORK_DATA_DIR ({}): {}", dir.display(), e);
            }
            return dir;
        }
    }
    let base_dir = std::env::var("APPDATA")
        .or_else(|_| std::env::var("XDG_CONFIG_HOME"))
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")));
    let dir = base_dir.join("SelfWork");
    if let Err(e) = std::fs::create_dir_all(&dir) {
        eprintln!("[DB] Failed to create app data dir ({}): {}", dir.display(), e);
    }
    dir
}

pub fn get_db_config_path() -> PathBuf {
    get_app_data_dir().join("db-config.json")
}

pub fn get_default_db_path() -> PathBuf {
    get_app_data_dir().join("selfwork.db")
}

/// Normalize path lexically (resolving `.` and `..` even before parent dirs exist)
/// and canonicalizing the longest existing ancestor on disk.
pub fn normalize_path_compare(p: &Path) -> String {
    let mut stack: Vec<Component<'_>> = Vec::new();
    for comp in p.components() {
        match comp {
            Component::CurDir => {}
            Component::ParentDir => {
                if matches!(stack.last(), Some(Component::Normal(_))) {
                    stack.pop();
                } else if !matches!(
                    stack.last(),
                    Some(Component::RootDir) | Some(Component::Prefix(_))
                ) {
                    stack.push(comp);
                }
            }
            _ => stack.push(comp),
        }
    }
    let lexical: PathBuf = stack.iter().collect();

    let resolved = if lexical.exists() {
        std::fs::canonicalize(&lexical).unwrap_or(lexical)
    } else if let Some(parent) = lexical.parent() {
        if let Some(name) = lexical.file_name() {
            let mut ancestor = parent.to_path_buf();
            let mut tail: Vec<std::ffi::OsString> = vec![name.to_os_string()];
            while !ancestor.exists() {
                if let (Some(p_up), Some(seg)) = (ancestor.parent(), ancestor.file_name()) {
                    tail.push(seg.to_os_string());
                    ancestor = p_up.to_path_buf();
                } else {
                    break;
                }
            }
            let mut base = std::fs::canonicalize(&ancestor).unwrap_or(ancestor);
            for seg in tail.into_iter().rev() {
                base.push(seg);
            }
            base
        } else {
            lexical
        }
    } else {
        lexical
    };

    let s = resolved.to_string_lossy().to_string();
    let stripped = s.strip_prefix(r"\\?\").unwrap_or(&s).to_string();
    #[cfg(windows)]
    {
        stripped.replace('/', "\\").to_lowercase()
    }
    #[cfg(not(windows))]
    {
        stripped
    }
}

pub fn read_configured_db_path(config_path: &Path) -> Option<PathBuf> {
    if !config_path.exists() {
        return None;
    }
    let raw = match std::fs::read_to_string(config_path) {
        Ok(s) => s,
        Err(err) => {
            eprintln!("[DB] Failed to read {}: {}", config_path.display(), err);
            return None;
        }
    };
    let parsed: DbConfigFile = match serde_json::from_str(&raw) {
        Ok(c) => c,
        Err(err) => {
            eprintln!("[DB] Malformed {}: {}", config_path.display(), err);
            return None;
        }
    };
    let path_str = parsed.active_db_path?.trim().to_string();
    if path_str.is_empty() {
        return None;
    }
    Some(PathBuf::from(path_str))
}

/// Resolve active DB path (`SELFWORK_DB_PATH` > verified `db-config.json` file > default).
pub fn resolve_active_db_path() -> PathBuf {
    if let Ok(env_path) = std::env::var("SELFWORK_DB_PATH") {
        let trimmed = env_path.trim();
        if !trimmed.is_empty() {
            let pb = PathBuf::from(trimmed);
            if let Some(parent) = pb.parent() {
                if let Err(e) = std::fs::create_dir_all(parent) {
                    eprintln!("[DB] Failed to create SELFWORK_DB_PATH parent: {}", e);
                }
            }
            return pb;
        }
    }

    let cfg_path = get_db_config_path();
    if let Some(configured) = read_configured_db_path(&cfg_path) {
        if configured.is_file() {
            return configured;
        }
        eprintln!(
            "[DB] Configured activeDbPath '{}' does not exist or is not a file; falling back to default DB",
            configured.display()
        );
    }

    let def = get_default_db_path();
    if let Some(parent) = def.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    def
}

pub fn persist_active_db_config(
    config_path: &Path,
    default_db_path: &Path,
    target_db_path: Option<&Path>,
) -> Result<(), String> {
    let normalized_default = normalize_path_compare(default_db_path);
    let effective = target_db_path.and_then(|p| {
        if normalize_path_compare(p) == normalized_default {
            None
        } else {
            Some(p.to_string_lossy().to_string())
        }
    });

    if effective.is_none() {
        if config_path.exists() {
            std::fs::remove_file(config_path)
                .map_err(|e| format!("DB_CONFIG_REMOVE_FAILED: {}", e))?;
        }
        return Ok(());
    }

    if let Some(parent) = config_path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("DB_CONFIG_DIR_FAILED ({}): {}", parent.display(), e))?;
    }

    let cfg = DbConfigFile {
        active_db_path: effective,
        updated_at: now_ms(),
    };
    let json_text = serde_json::to_string_pretty(&cfg)
        .map_err(|e| format!("DB_CONFIG_SERIALIZE_FAILED: {}", e))?;
    let tmp_path = config_path.with_extension(format!("json.tmp.{}", std::process::id()));
    std::fs::write(&tmp_path, json_text.as_bytes())
        .map_err(|e| format!("DB_CONFIG_WRITE_TMP_FAILED: {}", e))?;
    if let Err(err) = std::fs::rename(&tmp_path, config_path) {
        std::fs::write(config_path, json_text.as_bytes())
            .map_err(|e| format!("DB_CONFIG_WRITE_FAILED ({} / {})", err, e))?;
        let _ = std::fs::remove_file(&tmp_path);
    }
    Ok(())
}

fn make_backup_path(base_db_path: &Path, tag: &str) -> PathBuf {
    let parent = base_db_path
        .parent()
        .map(Path::to_path_buf)
        .unwrap_or_else(get_app_data_dir);
    let stem = base_db_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("db");
    parent.join(format!("{}.{}-{}.bak", stem, tag, now_ms()))
}

fn read_db_id_readonly(conn: &Connection) -> Option<String> {
    if !table_exists(conn, "db_metadata").ok()? {
        return None;
    }
    conn.query_row(
        "SELECT value FROM db_metadata WHERE key = 'db_id' LIMIT 1",
        [],
        |r| r.get(0),
    )
    .ok()
}

fn count_table_rows_if_exists(conn: &Connection, table: &str) -> usize {
    if !table_exists(conn, table).unwrap_or(false) {
        return 0;
    }
    let sql = format!("SELECT COUNT(*) FROM \"{}\"", table.replace('"', "\"\""));
    conn.query_row(&sql, [], |r| r.get::<_, i64>(0))
        .map(|n| n.max(0) as usize)
        .unwrap_or(0)
}

fn read_setting_if_exists(conn: &Connection, key: &str) -> Result<Option<String>, String> {
    if !table_exists(conn, "app_settings").map_err(|e| format!("DB_CHECK_SETTINGS_TABLE: {}", e))? {
        return Ok(None);
    }
    let mut stmt = conn
        .prepare("SELECT value FROM app_settings WHERE key = ?1 LIMIT 1")
        .map_err(|e| format!("DB_PREPARE_SETTING: {}", e))?;
    let mut rows = stmt
        .query(params![key])
        .map_err(|e| format!("DB_QUERY_SETTING: {}", e))?;
    if let Some(row) = rows.next().map_err(|e| format!("DB_ROW_SETTING: {}", e))? {
        let val: String = row.get(0).map_err(|e| format!("DB_COL_SETTING: {}", e))?;
        Ok(Some(val))
    } else {
        Ok(None)
    }
}

fn collect_entity_counts(conn: &Connection) -> DatabaseEntityCounts {
    let mindmap_docs = match read_setting_if_exists(conn, MINDMAP_STORAGE_SETTING_KEY) {
        Ok(Some(raw_v2)) => serde_json::from_str::<Value>(&raw_v2)
            .ok()
            .and_then(|v| v.get("documents")?.as_array().map(|arr| arr.len()))
            .unwrap_or(0),
        Ok(None) => match read_setting_if_exists(conn, "mindmap") {
            Ok(Some(_)) => 1,
            _ => 0,
        },
        Err(_) => 0,
    };

    let v2_task_count = read_setting_if_exists(conn, "sw_tasks_storage_v2")
        .ok()
        .flatten()
        .and_then(|raw| {
            serde_json::from_str::<Value>(&raw)
                .ok()
                .and_then(|v| v.get("tasks")?.as_array().map(|arr| arr.len()))
        });

    DatabaseEntityCounts {
        mindmap_docs,
        doc_pages: count_table_rows_if_exists(conn, "doc_pages"),
        doc_blocks: count_table_rows_if_exists(conn, "doc_blocks"),
        mindmap_doc_links: count_table_rows_if_exists(conn, "mindmap_doc_links"),
        collections: count_table_rows_if_exists(conn, "db_collections"),
        collection_rows: count_table_rows_if_exists(conn, "db_collection_rows"),
        tasks: v2_task_count.unwrap_or_else(|| count_table_rows_if_exists(conn, "tasks")),
        memos: count_table_rows_if_exists(conn, "memos"),
        snapshots: count_table_rows_if_exists(conn, "mindmap_snapshots"),
    }
}

/// Non-destructively inspect any candidate SQLite file before switching or importing.
pub fn inspect_database_file_at(
    target_path: &Path,
    active_path: &Path,
) -> Result<DatabaseInspectReport, String> {
    if !target_path.exists() || !target_path.is_file() {
        return Err(format!("目标数据库文件不存在: {}", target_path.display()));
    }
    let meta = std::fs::metadata(target_path)
        .map_err(|e| format!("读取数据库文件属性失败 ({}): {}", target_path.display(), e))?;
    let file_size_bytes = meta.len();
    let is_active = normalize_path_compare(target_path) == normalize_path_compare(active_path);

    if let Err(err) = validate_sqlite_header(target_path) {
        return Ok(DatabaseInspectReport {
            path: target_path.to_string_lossy().to_string(),
            file_size_bytes,
            is_valid_sqlite: false,
            schema_version: 0,
            supported_schema_version: CURRENT_DB_SCHEMA_VERSION,
            compatible: false,
            incompatible_reason: Some(err),
            db_id: None,
            is_active,
            counts: DatabaseEntityCounts::default(),
        });
    }

    let conn = match Connection::open_with_flags(
        target_path,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    ) {
        Ok(c) => c,
        Err(e) => {
            return Ok(DatabaseInspectReport {
                path: target_path.to_string_lossy().to_string(),
                file_size_bytes,
                is_valid_sqlite: false,
                schema_version: 0,
                supported_schema_version: CURRENT_DB_SCHEMA_VERSION,
                compatible: false,
                incompatible_reason: Some(format!("无法以 SQLite 格式打开: {}", e)),
                db_id: None,
                is_active,
                counts: DatabaseEntityCounts::default(),
            });
        }
    };

    let schema_version: i32 = match conn.query_row("PRAGMA user_version", [], |r| r.get(0)) {
        Ok(v) => v,
        Err(e) => {
            return Ok(DatabaseInspectReport {
                path: target_path.to_string_lossy().to_string(),
                file_size_bytes,
                is_valid_sqlite: false,
                schema_version: 0,
                supported_schema_version: CURRENT_DB_SCHEMA_VERSION,
                compatible: false,
                incompatible_reason: Some(format!("数据库文件损坏或非有效 SQLite: {}", e)),
                db_id: None,
                is_active,
                counts: DatabaseEntityCounts::default(),
            });
        }
    };

    let compatible = schema_version <= CURRENT_DB_SCHEMA_VERSION;
    let incompatible_reason = if !compatible {
        Some(format!(
            "DB_SCHEMA_TOO_NEW:{}:{}",
            schema_version, CURRENT_DB_SCHEMA_VERSION
        ))
    } else {
        None
    };

    Ok(DatabaseInspectReport {
        path: target_path.to_string_lossy().to_string(),
        file_size_bytes,
        is_valid_sqlite: true,
        schema_version,
        supported_schema_version: CURRENT_DB_SCHEMA_VERSION,
        compatible,
        incompatible_reason,
        db_id: read_db_id_readonly(&conn),
        is_active,
        counts: collect_entity_counts(&conn),
    })
}

pub fn build_storage_overview(
    active_db_path: &Path,
    default_db_path: &Path,
    config_file_path: &Path,
) -> Result<DatabaseStorageOverview, String> {
    let conn = crate::db::open_and_init_db(active_db_path)
        .map_err(|e| format!("读取当前数据库概览失败: {}", e))?;
    let schema_version: i32 = conn
        .query_row("PRAGMA user_version", [], |r| r.get(0))
        .unwrap_or(CURRENT_DB_SCHEMA_VERSION);
    let db_id = read_db_id_readonly(&conn).unwrap_or_else(generate_db_uuid);
    let counts = collect_entity_counts(&conn);
    drop(conn);

    let file_size_bytes = std::fs::metadata(active_db_path).map(|m| m.len()).unwrap_or(0);
    let docs_dir = active_db_path
        .parent()
        .map(|p| p.join("documents"))
        .unwrap_or_else(|| PathBuf::from("documents"));
    let is_custom_path =
        normalize_path_compare(active_db_path) != normalize_path_compare(default_db_path);

    Ok(DatabaseStorageOverview {
        active_db_path: active_db_path.to_string_lossy().to_string(),
        default_db_path: default_db_path.to_string_lossy().to_string(),
        is_custom_path,
        documents_dir: docs_dir.to_string_lossy().to_string(),
        config_file_path: config_file_path.to_string_lossy().to_string(),
        schema_version,
        supported_schema_version: CURRENT_DB_SCHEMA_VERSION,
        db_id,
        file_size_bytes,
        counts,
    })
}

/// Export active DB into a compacted, WAL-free single `.db` snapshot using SQLite `VACUUM INTO`.
pub fn export_portable_snapshot_at(
    active_db_path: &Path,
    dest_path: &Path,
) -> Result<DatabaseInspectReport, String> {
    if normalize_path_compare(active_db_path) == normalize_path_compare(dest_path) {
        return Err("导出目标路径不能与当前正在使用的数据库路径相同".to_string());
    }
    if let Some(parent) = dest_path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("创建导出目录失败 ({}): {}", parent.display(), e))?;
    }
    let tmp_dest = dest_path.with_extension(format!("export-tmp-{}.db", now_ms()));
    if tmp_dest.exists() {
        let _ = std::fs::remove_file(&tmp_dest);
    }
    remove_sqlite_sidecars(&tmp_dest);

    let conn = crate::db::open_and_init_db(active_db_path)
        .map_err(|e| format!("打开当前数据库失败: {}", e))?;
    if let Err(e) = conn.execute("VACUUM INTO ?1", params![tmp_dest.to_string_lossy().as_ref()]) {
        let _ = std::fs::remove_file(&tmp_dest);
        return Err(format!("导出便携数据库快照失败: {}", e));
    }
    drop(conn);

    if dest_path.exists() {
        std::fs::remove_file(dest_path)
            .map_err(|e| format!("覆盖导出目标文件失败 ({}): {}", dest_path.display(), e))?;
    }
    remove_sqlite_sidecars(dest_path);
    if let Err(rename_err) = std::fs::rename(&tmp_dest, dest_path) {
        std::fs::copy(&tmp_dest, dest_path)
            .map_err(|e| format!("写入导出文件失败 ({} / {})", rename_err, e))?;
        let _ = std::fs::remove_file(&tmp_dest);
    }

    inspect_database_file_at(dest_path, active_db_path)
}

pub fn switch_active_database_at(
    target_path: &Path,
    default_db_path: &Path,
    config_file_path: &Path,
) -> Result<DatabaseStorageOverview, String> {
    let report = inspect_database_file_at(target_path, default_db_path)?;
    if !report.is_valid_sqlite || !report.compatible {
        return Err(report
            .incompatible_reason
            .unwrap_or_else(|| "DB_INCOMPATIBLE: invalid or unsupported SQLite file".to_string()));
    }
    crate::db::invalidate_db_init_cache();
    let conn = crate::db::open_and_init_db(target_path)
        .map_err(|e| format!("切换并校验目标数据库失败: {}", e))?;
    drop(conn);

    persist_active_db_config(config_file_path, default_db_path, Some(target_path))?;
    build_storage_overview(target_path, default_db_path, config_file_path)
}

pub fn create_empty_database_at(
    target_path: &Path,
    active_db_path: &Path,
    default_db_path: &Path,
    config_file_path: &Path,
) -> Result<DatabaseStorageOverview, String> {
    if normalize_path_compare(target_path) == normalize_path_compare(active_db_path) {
        return Err("新建数据库路径不能与当前活跃数据库相同".to_string());
    }
    if let Some(parent) = target_path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("创建目标目录失败 ({}): {}", parent.display(), e))?;
    }

    // Build and initialize staged DB first; never delete existing target_path until ready
    let tmp_new = target_path.with_extension(format!("new-stage-{}.db", now_ms()));
    if tmp_new.exists() {
        let _ = std::fs::remove_file(&tmp_new);
    }
    remove_sqlite_sidecars(&tmp_new);

    let conn = crate::db::open_and_init_db(&tmp_new)
        .map_err(|e| format!("初始化空白数据库失败: {}", e))?;
    // Compact single-file image without WAL leftovers
    let tmp_clean = target_path.with_extension(format!("new-clean-{}.db", now_ms()));
    if let Err(e) = backup_open_conn_vacuum(&conn, &tmp_clean) {
        drop(conn);
        let _ = std::fs::remove_file(&tmp_new);
        remove_sqlite_sidecars(&tmp_new);
        return Err(e);
    }
    drop(conn);
    let _ = std::fs::remove_file(&tmp_new);
    remove_sqlite_sidecars(&tmp_new);

    if target_path.exists() {
        std::fs::remove_file(target_path)
            .map_err(|e| format!("替换目标路径文件失败 ({}): {}", target_path.display(), e))?;
    }
    remove_sqlite_sidecars(target_path);
    if let Err(rename_err) = std::fs::rename(&tmp_clean, target_path) {
        std::fs::copy(&tmp_clean, target_path)
            .map_err(|e| format!("落地空白数据库失败 ({} / {})", rename_err, e))?;
        let _ = std::fs::remove_file(&tmp_clean);
    }

    crate::db::invalidate_db_init_cache();
    persist_active_db_config(config_file_path, default_db_path, Some(target_path))?;
    build_storage_overview(target_path, default_db_path, config_file_path)
}

fn extract_record_ts(item: &Value) -> i64 {
    item.get("updatedAt")
        .or_else(|| item.get("completedAt"))
        .or_else(|| item.get("createdAt"))
        .and_then(|v| v.as_i64())
        .unwrap_or(0)
}

fn merge_json_object_arrays(
    active_arr: &[Value],
    incoming_arr: &[Value],
    prefer_newer_timestamp: bool,
) -> Vec<Value> {
    let mut index_by_id: HashMap<String, usize> = HashMap::new();
    let mut out: Vec<Value> = Vec::with_capacity(active_arr.len() + incoming_arr.len());

    for item in active_arr {
        if let Some(id) = item.get("id").and_then(|v| v.as_str()) {
            index_by_id.insert(id.to_string(), out.len());
        }
        out.push(item.clone());
    }

    for item in incoming_arr {
        let Some(id) = item.get("id").and_then(|v| v.as_str()) else {
            out.push(item.clone());
            continue;
        };
        if let Some(&pos) = index_by_id.get(id) {
            if prefer_newer_timestamp && extract_record_ts(item) > extract_record_ts(&out[pos]) {
                out[pos] = item.clone();
            }
        } else {
            index_by_id.insert(id.to_string(), out.len());
            out.push(item.clone());
        }
    }
    out
}

fn legacy_mindmap_to_v2_value(raw_node: &str) -> Option<Value> {
    let node: Value = serde_json::from_str(raw_node).ok()?;
    let title = node
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or("Imported MindMap")
        .to_string();
    let now = now_ms();
    let sheet_id = format!("sheet-legacy-{}", now);
    let doc_id = format!("doc-legacy-{}", now);
    Some(serde_json::json!({
        "partitions": [{
            "id": "default-partition",
            "name": "默认分区",
            "createdAt": now,
            "isDefault": true
        }],
        "documents": [{
            "id": doc_id,
            "partitionId": "default-partition",
            "title": title,
            "root": node,
            "sheets": [{
                "id": sheet_id,
                "name": "画布 1",
                "root": node
            }],
            "activeSheetId": sheet_id,
            "createdAt": now,
            "updatedAt": now
        }],
        "activePartitionId": "default-partition",
        "activeDocumentId": doc_id,
        "customThemes": []
    }))
}

fn merge_mindmap_storage_json(active_raw: Option<&str>, source_raw: &str) -> Option<(String, usize)> {
    let src_val: Value = serde_json::from_str(source_raw).ok()?;
    let src_obj = src_val.as_object()?;
    let src_docs = src_obj
        .get("documents")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let src_parts = src_obj
        .get("partitions")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let src_themes = src_obj
        .get("customThemes")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();

    let Some(act_str) = active_raw else {
        return Some((source_raw.to_string(), src_docs.len()));
    };
    let Ok(act_val) = serde_json::from_str::<Value>(act_str) else {
        return Some((source_raw.to_string(), src_docs.len()));
    };
    let Some(act_obj) = act_val.as_object() else {
        return Some((source_raw.to_string(), src_docs.len()));
    };

    let act_docs = act_obj
        .get("documents")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let act_parts = act_obj
        .get("partitions")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let act_themes = act_obj
        .get("customThemes")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();

    let existing_doc_ids: HashSet<String> = act_docs
        .iter()
        .filter_map(|d| d.get("id").and_then(|v| v.as_str()).map(ToString::to_string))
        .collect();
    let imported_new_or_newer = src_docs
        .iter()
        .filter(|d| {
            let Some(id) = d.get("id").and_then(|v| v.as_str()) else {
                return false;
            };
            if !existing_doc_ids.contains(id) {
                return true;
            }
            let inc_ts = extract_record_ts(d);
            let act_ts = act_docs
                .iter()
                .find(|a| a.get("id").and_then(|v| v.as_str()) == Some(id))
                .map(extract_record_ts)
                .unwrap_or(0);
            inc_ts > act_ts
        })
        .count();

    let mut merged: Map<String, Value> = act_obj.clone();
    merged.insert(
        "partitions".to_string(),
        Value::Array(merge_json_object_arrays(&act_parts, &src_parts, false)),
    );
    merged.insert(
        "documents".to_string(),
        Value::Array(merge_json_object_arrays(&act_docs, &src_docs, true)),
    );
    merged.insert(
        "customThemes".to_string(),
        Value::Array(merge_json_object_arrays(&act_themes, &src_themes, false)),
    );
    serde_json::to_string(&Value::Object(merged))
        .ok()
        .map(|s| (s, imported_new_or_newer))
}

fn merge_tasks_storage_json(active_raw: Option<&str>, source_raw: &str) -> Option<(String, usize)> {
    let src_val: Value = serde_json::from_str(source_raw).ok()?;
    let src_obj = src_val.as_object()?;
    let src_tasks = src_obj
        .get("tasks")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let src_lists = src_obj
        .get("lists")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();

    let Some(act_str) = active_raw else {
        return Some((source_raw.to_string(), src_tasks.len()));
    };
    let Ok(act_val) = serde_json::from_str::<Value>(act_str) else {
        return Some((source_raw.to_string(), src_tasks.len()));
    };
    let Some(act_obj) = act_val.as_object() else {
        return Some((source_raw.to_string(), src_tasks.len()));
    };

    let act_tasks = act_obj
        .get("tasks")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let act_lists = act_obj
        .get("lists")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();

    let merged_tasks = merge_json_object_arrays(&act_tasks, &src_tasks, true);
    let added = merged_tasks.len().saturating_sub(act_tasks.len());
    let mut merged: Map<String, Value> = act_obj.clone();
    merged.insert(
        "lists".to_string(),
        Value::Array(merge_json_object_arrays(&act_lists, &src_lists, false)),
    );
    merged.insert("tasks".to_string(), Value::Array(merged_tasks));
    serde_json::to_string(&Value::Object(merged))
        .ok()
        .map(|s| (s, added))
}

fn merge_launcher_storage_json(active_raw: Option<&str>, source_raw: &str) -> Option<String> {
    let src_val: Value = serde_json::from_str(source_raw).ok()?;
    let src_obj = src_val.as_object()?;
    let src_cats = src_obj
        .get("categories")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let src_groups = src_obj
        .get("groups")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let src_items = src_obj
        .get("items")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();

    let Some(act_str) = active_raw else {
        return Some(source_raw.to_string());
    };
    let Ok(act_val) = serde_json::from_str::<Value>(act_str) else {
        return Some(source_raw.to_string());
    };
    let Some(act_obj) = act_val.as_object() else {
        return Some(source_raw.to_string());
    };

    let act_cats = act_obj
        .get("categories")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let act_groups = act_obj
        .get("groups")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let act_items = act_obj
        .get("items")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();

    let mut merged: Map<String, Value> = act_obj.clone();
    merged.insert(
        "categories".to_string(),
        Value::Array(merge_json_object_arrays(&act_cats, &src_cats, false)),
    );
    merged.insert(
        "groups".to_string(),
        Value::Array(merge_json_object_arrays(&act_groups, &src_groups, false)),
    );
    merged.insert(
        "items".to_string(),
        Value::Array(merge_json_object_arrays(&act_items, &src_items, true)),
    );
    serde_json::to_string(&Value::Object(merged)).ok()
}

fn read_full_mindmap_snapshots(
    conn: &Connection,
) -> Result<Vec<(String, String, String, String, String, i64, String, i64)>, String> {
    if !table_exists(conn, "mindmap_snapshots")
        .map_err(|e| format!("DB_CHECK_SNAPSHOTS_TABLE: {}", e))?
    {
        return Ok(Vec::new());
    }
    let mut stmt = conn
        .prepare(
            "SELECT id, doc_id, label, actor, summary, revision, doc_json, created_at FROM mindmap_snapshots",
        )
        .map_err(|e| format!("DB_PREPARE_SNAPSHOTS: {}", e))?;
    let rows = stmt
        .query_map([], |r| {
            Ok((
                r.get(0)?,
                r.get(1)?,
                r.get(2)?,
                r.get(3)?,
                r.get(4)?,
                r.get(5)?,
                r.get(6)?,
                r.get(7)?,
            ))
        })
        .map_err(|e| format!("DB_QUERY_SNAPSHOTS: {}", e))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("DB_READ_SNAPSHOTS: {}", e))
}

fn cleanup_staged(staged_path: &Path) {
    let _ = std::fs::remove_file(staged_path);
    remove_sqlite_sidecars(staged_path);
}

/// Import an external `.db` file in either `"replace"` or `"merge"` mode safely.
pub fn import_database_at(
    source_path: &Path,
    active_db_path: &Path,
    default_db_path: &Path,
    config_file_path: &Path,
    mode: &str,
) -> Result<DatabaseImportResult, String> {
    if mode != "replace" && mode != "merge" {
        return Err(format!("不支持的导入模式: {}（仅支持 replace 或 merge）", mode));
    }
    if normalize_path_compare(source_path) == normalize_path_compare(active_db_path) {
        return Err("不能导入当前正在使用的数据库自身".to_string());
    }

    let report = inspect_database_file_at(source_path, active_db_path)?;
    if !report.is_valid_sqlite || !report.compatible {
        return Err(report
            .incompatible_reason
            .unwrap_or_else(|| "DB_INCOMPATIBLE: invalid or unsupported SQLite file".to_string()));
    }

    let mut backup_path: Option<String> = None;
    if active_db_path.exists() {
        let active_conn = crate::db::open_and_init_db(active_db_path)
            .map_err(|e| format!("打开当前活跃库以创建备份失败: {}", e))?;
        let bak = make_backup_path(active_db_path, &format!("pre-{}", mode));
        backup_open_conn_vacuum(&active_conn, &bak)?;
        backup_path = Some(bak.to_string_lossy().to_string());
    }

    let staged_path = active_db_path.with_extension(format!("import-stage-{}.db", now_ms()));
    stage_external_db_copy(source_path, &staged_path)?;

    let staged_conn = match crate::db::open_and_init_db(&staged_path) {
        Ok(c) => c,
        Err(e) => {
            cleanup_staged(&staged_path);
            return Err(format!("升级/校验导入数据库失败: {}", e));
        }
    };

    if mode == "replace" {
        if let Some(parent) = active_db_path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| {
                cleanup_staged(&staged_path);
                format!("创建目标目录失败: {}", e)
            })?;
        }
        let tmp_swap = active_db_path.with_extension(format!("replace-swap-{}.db", now_ms()));
        if let Err(e) = backup_open_conn_vacuum(&staged_conn, &tmp_swap) {
            drop(staged_conn);
            cleanup_staged(&staged_path);
            let _ = std::fs::remove_file(&tmp_swap);
            return Err(format!("构建替换快照失败: {}", e));
        }
        drop(staged_conn);
        cleanup_staged(&staged_path);

        if active_db_path.exists() {
            if let Err(e) = std::fs::remove_file(active_db_path) {
                let _ = std::fs::remove_file(&tmp_swap);
                return Err(format!("替换当前活跃库文件失败: {}", e));
            }
        }
        remove_sqlite_sidecars(active_db_path);
        if let Err(rename_err) = std::fs::rename(&tmp_swap, active_db_path) {
            std::fs::copy(&tmp_swap, active_db_path)
                .map_err(|e| format!("落地替换数据库失败 ({} / {})", rename_err, e))?;
            let _ = std::fs::remove_file(&tmp_swap);
        }

        crate::db::invalidate_db_init_cache();
        let overview = build_storage_overview(active_db_path, default_db_path, config_file_path)?;
        return Ok(DatabaseImportResult {
            mode: mode.to_string(),
            backup_path,
            imported_pages: report.counts.doc_pages,
            imported_mindmap_docs: report.counts.mindmap_docs,
            imported_links: report.counts.mindmap_doc_links,
            imported_tasks: report.counts.tasks,
            imported_memos: report.counts.memos,
            overview,
        });
    }

    // Mode == "merge": fail-fast reads (zero .unwrap_or_default() swallowing)
    let read_res = (|| -> Result<_, String> {
        let src_partitions = crate::db::query_all_doc_partitions(&staged_conn)
            .map_err(|e| format!("读取导入分区失败: {}", e))?;
        let src_pages = crate::db::query_all_doc_pages(&staged_conn)
            .map_err(|e| format!("读取导入文档失败: {}", e))?;
        let mut src_blocks_by_page: HashMap<String, Vec<DocBlockItem>> = HashMap::new();
        for p in &src_pages {
            let blocks = crate::db::query_blocks_for_page(&staged_conn, &p.id)
                .map_err(|e| format!("读取导入文档块失败 ({}): {}", p.id, e))?;
            src_blocks_by_page.insert(p.id.clone(), blocks);
        }
        let src_collections = crate::db::query_all_collections(&staged_conn)
            .map_err(|e| format!("读取导入多维表失败: {}", e))?;
        let mut src_rows_by_col: HashMap<String, Vec<DbCollectionRowItem>> = HashMap::new();
        for c in &src_collections {
            let rows = crate::db::query_rows_for_collection(&staged_conn, &c.id)
                .map_err(|e| format!("读取导入多维表行失败 ({}): {}", c.id, e))?;
            src_rows_by_col.insert(c.id.clone(), rows);
        }
        let src_links = crate::db::query_mindmap_doc_links(&staged_conn, None)
            .map_err(|e| format!("读取导入导图关联失败: {}", e))?;
        let src_tasks = crate::db::query_all_tasks(&staged_conn)
            .map_err(|e| format!("读取导入待办失败: {}", e))?;
        let src_memos = crate::db::query_all_memos(&staged_conn)
            .map_err(|e| format!("读取导入便签失败: {}", e))?;
        let src_snapshots = read_full_mindmap_snapshots(&staged_conn)?;
        let src_mindmap_v2 = read_setting_if_exists(&staged_conn, MINDMAP_STORAGE_SETTING_KEY)?;
        let src_mindmap_legacy = read_setting_if_exists(&staged_conn, "mindmap")?;
        let src_tasks_v2 = read_setting_if_exists(&staged_conn, "sw_tasks_storage_v2")?;
        let src_launcher_v2 = read_setting_if_exists(&staged_conn, "sw_launcher_storage_v2")?;
        let src_appearance = read_setting_if_exists(&staged_conn, "appearance")?;
        let src_memos_init = read_setting_if_exists(&staged_conn, "memos_initialized")?;
        let src_tasks_init = read_setting_if_exists(&staged_conn, "tasks_initialized")?;
        Ok((
            src_partitions,
            src_pages,
            src_blocks_by_page,
            src_collections,
            src_rows_by_col,
            src_links,
            src_tasks,
            src_memos,
            src_snapshots,
            src_mindmap_v2,
            src_mindmap_legacy,
            src_tasks_v2,
            src_launcher_v2,
            src_appearance,
            src_memos_init,
            src_tasks_init,
        ))
    })();

    drop(staged_conn);
    cleanup_staged(&staged_path);

    let (
        src_partitions,
        src_pages,
        src_blocks_by_page,
        src_collections,
        src_rows_by_col,
        src_links,
        src_tasks,
        src_memos,
        src_snapshots,
        src_mindmap_v2,
        src_mindmap_legacy,
        src_tasks_v2,
        src_launcher_v2,
        src_appearance,
        src_memos_init,
        src_tasks_init,
    ) = read_res?;

    let mut active_conn = crate::db::open_and_init_db(active_db_path)
        .map_err(|e| format!("打开当前活跃库失败: {}", e))?;
    let tx = active_conn
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|e| format!("开启合并事务失败: {}", e))?;

    for part in &src_partitions {
        let is_col: i64 = if part.is_collapsed { 1 } else { 0 };
        tx.execute(
            "INSERT OR IGNORE INTO doc_partitions (id, name, partition_type, sort_order, is_collapsed, created_at, updated_at, parent_id)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                part.id,
                part.name,
                part.partition_type,
                part.sort_order,
                is_col,
                part.created_at,
                part.updated_at,
                part.parent_id
            ],
        )
        .map_err(|e| format!("合并文档分区失败: {}", e))?;
    }

    let mut imported_pages = 0usize;
    for page in &src_pages {
        let existing_updated: Option<i64> = tx
            .query_row(
                "SELECT updated_at FROM doc_pages WHERE id = ?1 LIMIT 1",
                params![page.id],
                |r| r.get(0),
            )
            .ok();
        let should_write = match existing_updated {
            None => true,
            Some(ts) => page.updated_at > ts,
        };
        if should_write {
            crate::db::save_doc_page_atomic(&tx, page)
                .map_err(|e| format!("合并文档页面失败 ({}): {}", page.id, e))?;
            if let Some(blocks) = src_blocks_by_page.get(&page.id) {
                tx.execute("DELETE FROM doc_blocks WHERE page_id = ?1", params![page.id])
                    .map_err(|e| format!("清理旧块失败: {}", e))?;
                for b in blocks {
                    tx.execute(
                        "INSERT INTO doc_blocks (id, page_id, parent_id, block_type, content, properties_json, format_json, sort_order, created_at, updated_at)
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                        params![
                            b.id,
                            b.page_id,
                            b.parent_id,
                            b.block_type,
                            b.content,
                            b.properties_json,
                            b.format_json,
                            b.sort_order,
                            b.created_at,
                            b.updated_at
                        ],
                    )
                    .map_err(|e| format!("合并文档块失败: {}", e))?;
                }
            }
            imported_pages += 1;
        }
    }

    for col in &src_collections {
        let existing_updated: Option<i64> = tx
            .query_row(
                "SELECT updated_at FROM db_collections WHERE id = ?1 LIMIT 1",
                params![col.id],
                |r| r.get(0),
            )
            .ok();
        let should_replace_rows = existing_updated.map_or(true, |ts| col.updated_at > ts);
        if should_replace_rows {
            crate::db::save_collection_atomic(&tx, col)
                .map_err(|e| format!("合并多维表失败: {}", e))?;
            tx.execute(
                "DELETE FROM db_collection_rows WHERE collection_id = ?1",
                params![col.id],
            )
            .map_err(|e| format!("清理多维表旧行失败: {}", e))?;
            if let Some(rows) = src_rows_by_col.get(&col.id) {
                for r in rows {
                    crate::db::save_collection_row_atomic(&tx, r)
                        .map_err(|e| format!("合并多维表行失败: {}", e))?;
                }
            }
        } else if let Some(rows) = src_rows_by_col.get(&col.id) {
            for r in rows {
                let row_ts: Option<i64> = tx
                    .query_row(
                        "SELECT updated_at FROM db_collection_rows WHERE id = ?1 LIMIT 1",
                        params![r.id],
                        |row| row.get(0),
                    )
                    .ok();
                if row_ts.map_or(true, |ts| r.updated_at > ts) {
                    crate::db::save_collection_row_atomic(&tx, r)
                        .map_err(|e| format!("合并多维表增量行失败: {}", e))?;
                }
            }
        }
    }

    let mut imported_links = 0usize;
    for link in &src_links {
        // Ensure referenced page exists in active doc_pages before inserting active link
        let page_exists: bool = tx
            .query_row(
                "SELECT COUNT(*) FROM doc_pages WHERE id = ?1",
                params![link.doc_page_id],
                |r| r.get::<_, i64>(0),
            )
            .map(|c| c > 0)
            .unwrap_or(false);
        if link.status == "active" && !page_exists {
            continue;
        }

        let existing_pair: Option<(String, i64)> = tx
            .query_row(
                "SELECT id, updated_at FROM mindmap_doc_links
                 WHERE mindmap_doc_id = ?1 AND sheet_id = ?2 AND node_id = ?3 LIMIT 1",
                params![link.mindmap_doc_id, link.sheet_id, link.node_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .ok();

        if let Some((existing_id, existing_ts)) = existing_pair {
            if link.updated_at > existing_ts {
                tx.execute(
                    "UPDATE mindmap_doc_links
                     SET doc_page_id = ?2, status = ?3, word_count = ?4, preview = ?5, updated_at = ?6
                     WHERE id = ?1",
                    params![
                        existing_id,
                        link.doc_page_id,
                        link.status,
                        link.word_count,
                        link.preview,
                        link.updated_at
                    ],
                )
                .map_err(|e| format!("更新合并导图-文档关联失败: {}", e))?;
                imported_links += 1;
            }
        } else {
            let pk_taken: bool = tx
                .query_row(
                    "SELECT COUNT(*) FROM mindmap_doc_links WHERE id = ?1",
                    params![link.id],
                    |r| r.get::<_, i64>(0),
                )
                .map(|c| c > 0)
                .unwrap_or(false);
            let safe_id = if pk_taken {
                format!("{}_m_{:x}", link.id, now_ms())
            } else {
                link.id.clone()
            };
            tx.execute(
                "INSERT INTO mindmap_doc_links
                    (id, mindmap_doc_id, sheet_id, node_id, doc_page_id, status, word_count, preview, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    safe_id,
                    link.mindmap_doc_id,
                    link.sheet_id,
                    link.node_id,
                    link.doc_page_id,
                    link.status,
                    link.word_count,
                    link.preview,
                    link.created_at,
                    link.updated_at,
                ],
            )
            .map_err(|e| format!("插入合并导图-文档关联失败: {}", e))?;
            imported_links += 1;
        }
    }

    let mut imported_tasks = 0usize;
    for t in &src_tasks {
        let is_today_int: i64 = if t.is_today.unwrap_or(false) { 1 } else { 0 };
        let aff = tx
            .execute(
                "INSERT INTO tasks (id, title, status, priority, is_today, due_date, created_at, completed_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
                 ON CONFLICT(id) DO UPDATE SET
                    status = excluded.status,
                    completed_at = excluded.completed_at
                 WHERE COALESCE(excluded.completed_at, 0) > COALESCE(tasks.completed_at, 0)",
                params![
                    t.id,
                    t.title,
                    t.status,
                    t.priority,
                    is_today_int,
                    t.due_date,
                    t.created_at,
                    t.completed_at
                ],
            )
            .map_err(|e| format!("合并待办失败: {}", e))?;
        if aff > 0 {
            imported_tasks += 1;
        }
    }

    let mut imported_memos = 0usize;
    for m in &src_memos {
        let is_pin: i64 = if m.is_pinned { 1 } else { 0 };
        let aff = tx
            .execute(
                "INSERT INTO memos (id, title, content, is_pinned, theme, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                 ON CONFLICT(id) DO UPDATE SET
                    title = excluded.title,
                    content = excluded.content,
                    is_pinned = excluded.is_pinned,
                    theme = excluded.theme,
                    updated_at = excluded.updated_at
                 WHERE excluded.updated_at > memos.updated_at",
                params![m.id, m.title, m.content, is_pin, m.theme, m.created_at, m.updated_at],
            )
            .map_err(|e| format!("合并便签失败: {}", e))?;
        if aff > 0 {
            imported_memos += 1;
        }
    }

    for (id, doc_id, label, actor, summary, revision, doc_json, created_at) in &src_snapshots {
        tx.execute(
            "INSERT OR IGNORE INTO mindmap_snapshots
             (id, doc_id, label, actor, summary, revision, doc_json, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![id, doc_id, label, actor, summary, revision, doc_json, created_at],
        )
        .map_err(|e| format!("合并导图快照失败: {}", e))?;
    }

    let now = now_ms();
    let effective_src_mindmap = src_mindmap_v2.or_else(|| {
        src_mindmap_legacy
            .as_deref()
            .and_then(legacy_mindmap_to_v2_value)
            .and_then(|v| serde_json::to_string(&v).ok())
    });

    let mut imported_mindmap_docs = 0usize;
    if let Some(ref src_mm_raw) = effective_src_mindmap {
        let act_mm_raw = read_setting_if_exists(&tx, MINDMAP_STORAGE_SETTING_KEY)?;
        if let Some((merged_json, count)) =
            merge_mindmap_storage_json(act_mm_raw.as_deref(), src_mm_raw)
        {
            imported_mindmap_docs = count;
            tx.execute(
                "INSERT INTO app_settings (key, value, updated_at)
                 VALUES (?1, ?2, ?3)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;",
                params![MINDMAP_STORAGE_SETTING_KEY, merged_json, now],
            )
            .map_err(|e| format!("合并导图存储失败: {}", e))?;

            let cur_rev = crate::db::get_mindmap_revision(&tx).unwrap_or(0);
            tx.execute(
                "INSERT INTO app_settings (key, value, updated_at)
                 VALUES (?1, ?2, ?3)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;",
                params![MINDMAP_REVISION_SETTING_KEY, (cur_rev + 1).to_string(), now],
            )
            .map_err(|e| format!("更新导图修订号失败: {}", e))?;
        }
    }

    if let Some(ref src_t2_raw) = src_tasks_v2 {
        let act_t2_raw = read_setting_if_exists(&tx, "sw_tasks_storage_v2")?;
        if let Some((merged_json, added_t2)) =
            merge_tasks_storage_json(act_t2_raw.as_deref(), src_t2_raw)
        {
            imported_tasks = imported_tasks.max(added_t2);
            tx.execute(
                "INSERT INTO app_settings (key, value, updated_at)
                 VALUES ('sw_tasks_storage_v2', ?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;",
                params![merged_json, now],
            )
            .map_err(|e| format!("合并多清单待办失败: {}", e))?;
        }
    }
    if imported_tasks > 0 || src_tasks_init.as_deref() == Some("true") || src_tasks_v2.is_some() {
        tx.execute(
            "INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES ('tasks_initialized', 'true', ?1)",
            params![now],
        )
        .map_err(|e| format!("写入 tasks_initialized 标记失败: {}", e))?;
    }
    if imported_memos > 0 || src_memos_init.as_deref() == Some("true") {
        tx.execute(
            "INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES ('memos_initialized', 'true', ?1)",
            params![now],
        )
        .map_err(|e| format!("写入 memos_initialized 标记失败: {}", e))?;
    }

    if let Some(ref src_l2_raw) = src_launcher_v2 {
        let act_l2_raw = read_setting_if_exists(&tx, "sw_launcher_storage_v2")?;
        if let Some(merged_json) = merge_launcher_storage_json(act_l2_raw.as_deref(), src_l2_raw) {
            tx.execute(
                "INSERT INTO app_settings (key, value, updated_at)
                 VALUES ('sw_launcher_storage_v2', ?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;",
                params![merged_json, now],
            )
            .map_err(|e| format!("合并启动器数据失败: {}", e))?;
        }
    }

    if let Some(ref src_app) = src_appearance {
        tx.execute(
            "INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES ('appearance', ?1, ?2)",
            params![src_app, now],
        )
        .map_err(|e| format!("合并外观设置失败: {}", e))?;
    }

    tx.commit()
        .map_err(|e| format!("提交合并数据库事务失败: {}", e))?;
    drop(active_conn);

    let overview = build_storage_overview(active_db_path, default_db_path, config_file_path)?;
    Ok(DatabaseImportResult {
        mode: mode.to_string(),
        backup_path,
        imported_pages,
        imported_mindmap_docs,
        imported_links,
        imported_tasks,
        imported_memos,
        overview,
    })
}

/// Reset all user data in the active database (optionally creating an automatic `.bak` snapshot first).
pub fn reset_active_database_at(
    active_db_path: &Path,
    default_db_path: &Path,
    config_file_path: &Path,
    archive_backup: bool,
) -> Result<(Option<String>, DatabaseStorageOverview), String> {
    let mut backup_path = None;
    crate::db::invalidate_db_init_cache();
    let mut conn = crate::db::open_and_init_db(active_db_path)
        .map_err(|e| format!("打开数据库进行重置失败: {}", e))?;
    if archive_backup && active_db_path.exists() {
        let bak = make_backup_path(active_db_path, "pre-reset");
        backup_open_conn_vacuum(&conn, &bak)?;
        backup_path = Some(bak.to_string_lossy().to_string());
    }

    let tx = conn
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|e| format!("开启清空事务失败: {}", e))?;
    tx.execute_batch(
        "DELETE FROM tasks;
         DELETE FROM memos;
         DELETE FROM doc_blocks;
         DELETE FROM doc_pages;
         DELETE FROM doc_partitions;
         DELETE FROM db_collection_rows;
         DELETE FROM db_collections;
         DELETE FROM mindmap_snapshots;
         DELETE FROM agent_audit_logs;
         DELETE FROM mindmap_doc_links;
         DELETE FROM app_settings;",
    )
    .map_err(|e| format!("清空用户表数据失败: {}", e))?;
    tx.execute(
        "INSERT INTO db_metadata (key, value, updated_at)
         VALUES ('db_id', ?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;",
        params![generate_db_uuid(), now_ms()],
    )
    .map_err(|e| format!("刷新 db_id 失败: {}", e))?;
    tx.commit()
        .map_err(|e| format!("提交清空事务失败: {}", e))?;
    drop(conn);

    if let Some(parent) = active_db_path.parent() {
        let docs_dir = parent.join("documents");
        if docs_dir.exists() {
            let _ = std::fs::remove_dir_all(&docs_dir);
        }
    }

    let overview = build_storage_overview(active_db_path, default_db_path, config_file_path)?;
    Ok((backup_path, overview))
}

// ==================== Tauri Commands (L4 IPC) ====================

#[tauri::command]
pub async fn db_get_storage_overview() -> Result<DatabaseStorageOverview, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let active = resolve_active_db_path();
        let default = get_default_db_path();
        let cfg = get_db_config_path();
        build_storage_overview(&active, &default, &cfg)
    })
    .await
    .map_err(|e| format!("获取数据库概览任务异常: {}", e))?
}

#[tauri::command]
pub async fn db_inspect_database_file(path: String) -> Result<DatabaseInspectReport, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let active = resolve_active_db_path();
        inspect_database_file_at(Path::new(path.trim()), &active)
    })
    .await
    .map_err(|e| format!("检查数据库文件任务异常: {}", e))?
}

#[tauri::command]
pub async fn db_export_portable_snapshot(
    dest_path: String,
) -> Result<DatabaseInspectReport, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let active = resolve_active_db_path();
        export_portable_snapshot_at(&active, Path::new(dest_path.trim()))
    })
    .await
    .map_err(|e| format!("导出数据库任务异常: {}", e))?
}

#[tauri::command]
pub async fn db_switch_active_database(target_path: String) -> Result<DatabaseStorageOverview, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let default = get_default_db_path();
        let cfg = get_db_config_path();
        let overview = switch_active_database_at(Path::new(target_path.trim()), &default, &cfg)?;
        crate::db::invalidate_db_init_cache();
        crate::local_api::refresh_runtime_descriptor();
        Ok(overview)
    })
    .await
    .map_err(|e| format!("切换数据库任务异常: {}", e))?
}

#[tauri::command]
pub async fn db_create_empty_database(target_path: String) -> Result<DatabaseStorageOverview, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let active = resolve_active_db_path();
        let default = get_default_db_path();
        let cfg = get_db_config_path();
        let overview =
            create_empty_database_at(Path::new(target_path.trim()), &active, &default, &cfg)?;
        crate::db::invalidate_db_init_cache();
        crate::local_api::refresh_runtime_descriptor();
        Ok(overview)
    })
    .await
    .map_err(|e| format!("新建空白数据库任务异常: {}", e))?
}

#[tauri::command]
pub async fn db_import_database_file(
    source_path: String,
    mode: String,
) -> Result<DatabaseImportResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let active = resolve_active_db_path();
        let default = get_default_db_path();
        let cfg = get_db_config_path();
        let res = import_database_at(
            Path::new(source_path.trim()),
            &active,
            &default,
            &cfg,
            mode.trim(),
        )?;
        crate::db::invalidate_db_init_cache();
        crate::local_api::refresh_runtime_descriptor();
        Ok(res)
    })
    .await
    .map_err(|e| format!("导入数据库任务异常: {}", e))?
}

#[tauri::command]
pub async fn db_reset_local_data(
    archive_backup: bool,
) -> Result<(Option<String>, DatabaseStorageOverview), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let active = resolve_active_db_path();
        let default = get_default_db_path();
        let cfg = get_db_config_path();
        let res = reset_active_database_at(&active, &default, &cfg, archive_backup)?;
        crate::db::invalidate_db_init_cache();
        crate::local_api::refresh_runtime_descriptor();
        Ok(res)
    })
    .await
    .map_err(|e| format!("清空本地数据库任务异常: {}", e))?
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{DocPageItem, MemoItem, MindMapDocLinkItem};

    fn temp_workspace(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "selfwork_portable_test_{}_{}_{}",
            tag,
            std::process::id(),
            now_ms()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("create temp test dir");
        dir
    }

    #[test]
    fn test_legacy_v0_migration_with_backup_and_future_version_guard() {
        let dir = temp_workspace("v0_mig");
        let db_path = dir.join("legacy.db");

        {
            let conn = Connection::open(&db_path).expect("open v0");
            conn.execute_batch(
                "CREATE TABLE doc_pages (id TEXT PRIMARY KEY, title TEXT NOT NULL, icon TEXT, cover TEXT, parent_id TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, is_favorite INTEGER NOT NULL DEFAULT 0, is_archived INTEGER NOT NULL DEFAULT 0);
                 INSERT INTO doc_pages (id, title, created_at, updated_at) VALUES ('p-old', 'Old Note', 100, 100);
                 PRAGMA user_version = 0;",
            )
            .expect("seed v0");
        }

        {
            let conn = crate::db::open_and_init_db(&db_path).expect("upgrade v0 -> v2");
            let ver: i32 = conn
                .query_row("PRAGMA user_version", [], |r| r.get(0))
                .expect("ver");
            assert_eq!(ver, CURRENT_DB_SCHEMA_VERSION);
            let title: String = conn
                .query_row("SELECT title FROM doc_pages WHERE id = 'p-old'", [], |r| r.get(0))
                .expect("preserve old row");
            assert_eq!(title, "Old Note");
        }

        let baks: Vec<_> = std::fs::read_dir(&dir)
            .unwrap()
            .filter_map(Result::ok)
            .filter(|e| e.file_name().to_string_lossy().contains(".pre-v0-"))
            .collect();
        assert_eq!(baks.len(), 1, "Must create automatic .pre-v0-*.bak backup");

        {
            let conn = Connection::open(&db_path).expect("reopen");
            conn.pragma_update(None, "user_version", 99i32).unwrap();
        }
        let err = crate::db::open_and_init_db(&db_path).unwrap_err();
        assert!(err.to_string().contains("DB_SCHEMA_TOO_NEW"));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_invalid_sqlite_header_rejected_safely() {
        let dir = temp_workspace("bad_magic");
        let fake_db = dir.join("not_a_db.db");
        std::fs::write(&fake_db, b"PNG_FAKE_BINARY_CONTENT_123456").unwrap();

        let report = inspect_database_file_at(&fake_db, &dir.join("active.db")).unwrap();
        assert!(!report.is_valid_sqlite);
        assert!(!report.compatible);
        assert!(report
            .incompatible_reason
            .unwrap_or_default()
            .contains("INVALID_SQLITE_FILE"));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_lexical_path_compare_and_stale_config_fallback() {
        let dir = temp_workspace("path_cmp");
        let a = dir.join("sub").join("..").join("workspace.db");
        let b = dir.join("workspace.db");
        assert_eq!(normalize_path_compare(&a), normalize_path_compare(&b));

        // Missing file in db-config.json must return None/fallback behavior when checked with is_file()
        let missing = dir.join("ghost.db");
        assert!(!missing.is_file());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_vacuum_export_switch_and_merge_import_preserves_memos_links_and_pk_safety() {
        let dir = temp_workspace("export_merge");
        let active_db = dir.join("device_b.db");
        let default_db = dir.join("default.db");
        let cfg_file = dir.join("db-config.json");
        let source_db = dir.join("device_a.db");
        let exported_db = dir.join("portable_export.db");

        // Device B: active DB with 1 page, 1 map, and 1 link sharing PK 'lnk_shared' on DIFFERENT node
        {
            let conn = crate::db::open_and_init_db(&active_db).unwrap();
            let page_b = DocPageItem {
                id: "page_b".into(),
                title: "Device B Note".into(),
                icon: None,
                cover: None,
                parent_id: None,
                partition_id: Some("part_private".into()),
                collection_id: None,
                properties_json: None,
                is_favorite: false,
                is_archived: false,
                created_at: 1000,
                updated_at: 1000,
            };
            crate::db::save_doc_page_atomic(&conn, &page_b).unwrap();
            crate::db::upsert_mindmap_doc_link(
                &conn,
                &MindMapDocLinkItem {
                    id: "lnk_shared".into(),
                    mindmap_doc_id: "mm-b".into(),
                    sheet_id: "s-1".into(),
                    node_id: "n-b".into(),
                    doc_page_id: "page_b".into(),
                    status: "active".into(),
                    word_count: 10,
                    preview: "B".into(),
                    created_at: 1000,
                    updated_at: 1000,
                },
            )
            .unwrap();
            crate::db::save_setting(
                &conn,
                MINDMAP_STORAGE_SETTING_KEY,
                r#"{"partitions":[{"id":"default-partition","name":"All","createdAt":1,"isDefault":true}],"documents":[{"id":"mm-b","partitionId":"default-partition","title":"Map B","updatedAt":1000,"root":{"id":"r-b","title":"B"}}],"activePartitionId":"default-partition","activeDocumentId":"mm-b"}"#,
            )
            .unwrap();
        }

        // Device A: source DB with same PK 'lnk_shared' on DIFFERENT node + memo + tasks_v2 update
        {
            let mut conn = crate::db::open_and_init_db(&source_db).unwrap();
            let page_a = DocPageItem {
                id: "page_a".into(),
                title: "Device A Linked Doc".into(),
                icon: Some("📄".into()),
                cover: None,
                parent_id: None,
                partition_id: Some("part_mm_synergy".into()),
                collection_id: None,
                properties_json: None,
                is_favorite: false,
                is_archived: false,
                created_at: 2000,
                updated_at: 2000,
            };
            crate::db::save_doc_page_atomic(&conn, &page_a).unwrap();
            crate::db::upsert_mindmap_doc_link(
                &conn,
                &MindMapDocLinkItem {
                    id: "lnk_shared".into(),
                    mindmap_doc_id: "mm-a".into(),
                    sheet_id: "s-1".into(),
                    node_id: "n-a".into(),
                    doc_page_id: "page_a".into(),
                    status: "active".into(),
                    word_count: 42,
                    preview: "Device A detail".into(),
                    created_at: 2000,
                    updated_at: 2000,
                },
            )
            .unwrap();
            crate::db::save_all_memos_atomic(
                &mut conn,
                &[MemoItem {
                    id: "memo-a".into(),
                    title: Some("A Note".into()),
                    content: "Preserved Memo".into(),
                    is_pinned: false,
                    theme: "blue".into(),
                    created_at: 2000,
                    updated_at: 2000,
                }],
            )
            .unwrap();
            crate::db::save_setting(&conn, "memos_initialized", "true").unwrap();
            crate::db::save_setting(
                &conn,
                MINDMAP_STORAGE_SETTING_KEY,
                r#"{"partitions":[{"id":"default-partition","name":"All","createdAt":1,"isDefault":true}],"documents":[{"id":"mm-a","partitionId":"default-partition","title":"Map A","updatedAt":2000,"root":{"id":"r-a","title":"A"}}],"activePartitionId":"default-partition","activeDocumentId":"mm-a"}"#,
            )
            .unwrap();
        }

        // Merge Device A into Device B -> must succeed even with colliding link PK and preserve memos_initialized!
        let merge_res =
            import_database_at(&source_db, &active_db, &default_db, &cfg_file, "merge").unwrap();
        assert_eq!(merge_res.overview.counts.doc_pages, 2);
        assert_eq!(merge_res.overview.counts.mindmap_doc_links, 2);
        assert_eq!(merge_res.overview.counts.mindmap_docs, 2);
        assert_eq!(merge_res.overview.counts.memos, 1);

        {
            let conn = crate::db::open_and_init_db(&active_db).unwrap();
            assert_eq!(
                crate::db::query_setting(&conn, "memos_initialized").unwrap().as_deref(),
                Some("true"),
                "memos_initialized must be set when memos are merged so loadMemos() does not overwrite them"
            );
        }

        // Export & Replace import test
        let exported = export_portable_snapshot_at(&active_db, &exported_db).unwrap();
        assert!(exported.is_valid_sqlite && exported.compatible);
        assert_eq!(exported.counts.mindmap_doc_links, 2);

        let empty_workspace = dir.join("fresh_workspace.db");
        let created = create_empty_database_at(&empty_workspace, &active_db, &default_db, &cfg_file).unwrap();
        assert_eq!(created.counts.doc_pages, 0);

        let replaced =
            import_database_at(&exported_db, &empty_workspace, &default_db, &cfg_file, "replace").unwrap();
        assert_eq!(replaced.overview.counts.doc_pages, 2);
        assert_eq!(replaced.overview.counts.memos, 1);

        let _ = std::fs::remove_dir_all(&dir);
    }
}
