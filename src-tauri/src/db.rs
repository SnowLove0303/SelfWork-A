use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TaskItem {
    pub id: String,
    pub title: String,
    pub status: String,
    pub priority: String,
    #[serde(default)]
    pub is_today: Option<bool>,
    pub due_date: Option<String>,
    pub created_at: i64,
    pub completed_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DocPartitionItem {
    pub id: String,
    pub name: String,
    pub partition_type: String, // "private" | "favorite" | "recent" | "workspace"
    pub parent_id: Option<String>,
    pub sort_order: f64,
    pub is_collapsed: bool,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DocPageItem {
    pub partition_id: Option<String>,
    pub collection_id: Option<String>,
    pub properties_json: Option<String>,
    pub id: String,
    pub title: String,
    pub icon: Option<String>,
    pub cover: Option<String>,
    pub parent_id: Option<String>,
    pub is_favorite: bool,
    pub is_archived: bool,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DocBlockItem {
    pub id: String,
    pub page_id: String,
    pub parent_id: Option<String>,
    pub block_type: String,
    pub content: String,
    pub properties_json: Option<String>,
    pub format_json: Option<String>,
    pub sort_order: f64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DbCollectionItem {
    pub id: String,
    pub page_id: Option<String>,
    pub partition_id: Option<String>,
    pub name: String,
    pub description: Option<String>,
    pub schema_json: String,
    pub format_json: Option<String>,
    pub is_favorite: bool,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DbCollectionRowItem {
    pub id: String,
    pub collection_id: String,
    pub cells_json: String,
    pub sort_order: f64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MemoItem {
    pub id: String,
    pub title: Option<String>,
    pub content: String,
    pub is_pinned: bool,
    pub theme: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MindMapSnapshotItem {
    pub id: String,
    pub doc_id: String,
    pub label: String,
    pub actor: String,
    pub summary: String,
    pub revision: i64,
    pub created_at: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub doc_json: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AgentAuditLogItem {
    pub id: String,
    pub actor: String,
    pub tool: String,
    pub doc_id: Option<String>,
    pub op_count: i64,
    pub summary: String,
    pub revision: i64,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MindMapDocLinkItem {
    pub id: String,
    pub mindmap_doc_id: String,
    pub sheet_id: String,
    pub node_id: String,
    pub doc_page_id: String,
    pub status: String, // "active" | "orphaned"
    pub word_count: i64,
    pub preview: String,
    pub created_at: i64,
    pub updated_at: i64,
}

/// 解析物理数据库落盘路径：%APPDATA%\SelfWork\selfwork.db
pub fn get_db_path() -> PathBuf {
    let base_dir = std::env::var("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| {
            std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
        });
    let dir = base_dir.join("SelfWork");
    if let Err(e) = std::fs::create_dir_all(&dir) {
        eprintln!("[SelfWork DB] 创建数据目录失败 ({}): {}", dir.display(), e);
    }
    dir.join("selfwork.db")
}

/// 获取文档物理镜像工作目录（%APPDATA%\SelfWork\documents）
pub fn get_documents_dir() -> PathBuf {
    let db_path = get_db_path();
    let docs_dir = db_path
        .parent()
        .map(|p| p.join("documents"))
        .unwrap_or_else(|| PathBuf::from("documents"));
    if let Err(e) = std::fs::create_dir_all(&docs_dir) {
        eprintln!("[SelfWork Docs] 创建文档目录失败 ({}): {}", docs_dir.display(), e);
    }
    docs_dir
}

/// 清洗 Windows 文件名，将非法字符替换为下划线并防止溢出
pub fn sanitize_filename(name: &str) -> String {
    let invalid_chars = ['\\', '/', ':', '*', '?', '"', '<', '>', '|'];
    let cleaned: String = name
        .chars()
        .map(|c| if invalid_chars.contains(&c) || c.is_control() { '_' } else { c })
        .collect();

    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() {
        "untitled_doc".to_string()
    } else {
        let truncated: String = trimmed.chars().take(80).collect();
        truncated.trim().to_string()
    }
}

/// 同步文档 Markdown 物理镜像落盘，返回 Windows 绝对物理路径
pub fn sync_doc_markdown_file(page_id: &str, title: &str, content: &str) -> Result<String, String> {
    let docs_dir = get_documents_dir();
    let safe_title = sanitize_filename(title);
    let filename = if safe_title.is_empty() || safe_title == "untitled_doc" {
        format!("{}.md", page_id)
    } else {
        format!("{}.md", safe_title)
    };
    let file_path = docs_dir.join(filename);

    std::fs::write(&file_path, content.as_bytes())
        .map_err(|e| format!("写入物理 Markdown 文件失败 ({}): {}", file_path.display(), e))?;

    let abs_path = std::fs::canonicalize(&file_path).unwrap_or(file_path);

    let path_str = abs_path.to_string_lossy().to_string();
    let clean_path = if let Some(stripped) = path_str.strip_prefix(r"\\?\") {
        stripped.to_string()
    } else {
        path_str
    };

    Ok(clean_path)
}

/// 获取文档对应的预期本地绝对物理路径
pub fn get_doc_local_path(page_id: &str, title: &str) -> Result<String, String> {
    let docs_dir = get_documents_dir();
    let safe_title = sanitize_filename(title);
    let filename = if safe_title.is_empty() || safe_title == "untitled_doc" {
        format!("{}.md", page_id)
    } else {
        format!("{}.md", safe_title)
    };
    let file_path = docs_dir.join(filename);

    if file_path.exists() {
        let abs_path = std::fs::canonicalize(&file_path).unwrap_or(file_path);
        let path_str = abs_path.to_string_lossy().to_string();
        let clean_path = if let Some(stripped) = path_str.strip_prefix(r"\\?\") {
            stripped.to_string()
        } else {
            path_str
        };
        Ok(clean_path)
    } else {
        Ok(file_path.to_string_lossy().to_string())
    }
}

/// 初始化 SQLite 表结构与 WAL 日志模式
pub fn init_db_schema(conn: &Connection) -> Result<(), rusqlite::Error> {
    conn.execute_batch(
        "PRAGMA journal_mode=WAL;
         PRAGMA synchronous=NORMAL;
         PRAGMA busy_timeout=5000;
         CREATE TABLE IF NOT EXISTS tasks (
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
             ON mindmap_doc_links (doc_page_id);",
    )?;
    // 增量字段迁移兼容
    let _ = conn.execute("ALTER TABLE doc_pages ADD COLUMN partition_id TEXT DEFAULT 'private';", []);
    let _ = conn.execute("ALTER TABLE doc_pages ADD COLUMN collection_id TEXT;", []);
    let _ = conn.execute("ALTER TABLE doc_pages ADD COLUMN properties_json TEXT;", []);
    let _ = conn.execute("ALTER TABLE db_collections ADD COLUMN partition_id TEXT DEFAULT 'private';", []);
    let _ = conn.execute("ALTER TABLE doc_partitions ADD COLUMN parent_id TEXT;", []);
    let _ = conn.execute("ALTER TABLE db_collections ADD COLUMN is_favorite INTEGER NOT NULL DEFAULT 0;", []);
    Ok(())
}

/// 打开指定物理路径的 SQLite 数据库并确保 Schema 最新
pub fn open_and_init_db(path: &Path) -> Result<Connection, rusqlite::Error> {
    let conn = Connection::open(path)?;
    init_db_schema(&conn)?;
    Ok(conn)
}

/// 打开默认落盘路径连接
pub fn get_db_connection() -> Result<Connection, String> {
    let path = get_db_path();
    open_and_init_db(&path).map_err(|e| format!("打开数据库失败 ({}): {}", path.display(), e))
}

// ==================== 待办事项 (Tasks) CRUD ====================

pub fn query_all_tasks(conn: &Connection) -> Result<Vec<TaskItem>, rusqlite::Error> {
    let mut stmt = conn.prepare(
        "SELECT id, title, status, priority, is_today, due_date, created_at, completed_at
         FROM tasks
         ORDER BY rowid ASC",
    )?;

    let task_iter = stmt.query_map([], |row| {
        let is_today_int: i64 = row.get(4)?;
        Ok(TaskItem {
            id: row.get(0)?,
            title: row.get(1)?,
            status: row.get(2)?,
            priority: row.get(3)?,
            is_today: Some(is_today_int != 0),
            due_date: row.get(5)?,
            created_at: row.get(6)?,
            completed_at: row.get(7)?,
        })
    })?;

    let mut tasks = Vec::new();
    for task in task_iter {
        tasks.push(task?);
    }
    Ok(tasks)
}

pub fn save_all_tasks_atomic(
    conn: &mut Connection,
    tasks: &[TaskItem],
) -> Result<(), rusqlite::Error> {
    let tx = conn.transaction()?;
    tx.execute("DELETE FROM tasks;", [])?;
    {
        let mut stmt = tx.prepare(
            "INSERT INTO tasks (id, title, status, priority, is_today, due_date, created_at, completed_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        )?;
        for t in tasks {
            let is_today_int: i64 = if t.is_today.unwrap_or(false) { 1 } else { 0 };
            stmt.execute(params![
                t.id,
                t.title,
                t.status,
                t.priority,
                is_today_int,
                t.due_date,
                t.created_at,
                t.completed_at
            ])?;
        }
    }
    tx.commit()?;
    Ok(())
}

// ==================== 灵感便签 (Memos) CRUD ====================

pub fn query_all_memos(conn: &Connection) -> Result<Vec<MemoItem>, rusqlite::Error> {
    let mut stmt = conn.prepare(
        "SELECT id, title, content, is_pinned, theme, created_at, updated_at
         FROM memos
         ORDER BY rowid ASC",
    )?;

    let memo_iter = stmt.query_map([], |row| {
        let is_pinned_int: i64 = row.get(3)?;
        Ok(MemoItem {
            id: row.get(0)?,
            title: row.get(1)?,
            content: row.get(2)?,
            is_pinned: is_pinned_int != 0,
            theme: row.get(4)?,
            created_at: row.get(5)?,
            updated_at: row.get(6)?,
        })
    })?;

    let mut memos = Vec::new();
    for memo in memo_iter {
        memos.push(memo?);
    }
    Ok(memos)
}

pub fn save_all_memos_atomic(
    conn: &mut Connection,
    memos: &[MemoItem],
) -> Result<(), rusqlite::Error> {
    let tx = conn.transaction()?;
    tx.execute("DELETE FROM memos;", [])?;
    {
        let mut stmt = tx.prepare(
            "INSERT INTO memos (id, title, content, is_pinned, theme, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        )?;
        for m in memos {
            let is_pinned_int: i64 = if m.is_pinned { 1 } else { 0 };
            stmt.execute(params![
                m.id,
                m.title,
                m.content,
                is_pinned_int,
                m.theme,
                m.created_at,
                m.updated_at
            ])?;
        }
    }
    tx.commit()?;
    Ok(())
}

// ==================== 应用全局设置 (Settings) CRUD ====================

pub fn query_setting(conn: &Connection, key: &str) -> Result<Option<String>, rusqlite::Error> {
    let mut stmt = conn.prepare("SELECT value FROM app_settings WHERE key = ?1 LIMIT 1")?;
    let mut rows = stmt.query(params![key])?;
    if let Some(row) = rows.next()? {
        let val: String = row.get(0)?;
        Ok(Some(val))
    } else {
        Ok(None)
    }
}

pub fn save_setting(conn: &Connection, key: &str, value: &str) -> Result<(), rusqlite::Error> {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64;
    if key == MINDMAP_STORAGE_SETTING_KEY {
        conn.execute_batch("BEGIN IMMEDIATE;")?;
        let res: Result<(), rusqlite::Error> = (|| {
            conn.execute(
                "INSERT INTO app_settings (key, value, updated_at)
                 VALUES (?1, ?2, ?3)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;",
                params![key, value, now],
            )?;
            let cur_rev = get_mindmap_revision(conn)?;
            let next_rev = (cur_rev + 1).to_string();
            conn.execute(
                "INSERT INTO app_settings (key, value, updated_at)
                 VALUES (?1, ?2, ?3)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;",
                params![MINDMAP_REVISION_SETTING_KEY, next_rev, now],
            )?;
            Ok(())
        })();
        match res {
            Ok(()) => {
                conn.execute_batch("COMMIT;")?;
                return Ok(());
            }
            Err(err) => {
                let _ = conn.execute_batch("ROLLBACK;");
                return Err(err);
            }
        }
    }
    conn.execute(
        "INSERT INTO app_settings (key, value, updated_at)
         VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;",
        params![key, value, now],
    )?;
    Ok(())
}

// ==================== MindMap Revision, Snapshots & Agent Audit Logs ====================

pub const MINDMAP_STORAGE_SETTING_KEY: &str = "sw_mindmap_storage_v2";
pub const MINDMAP_REVISION_SETTING_KEY: &str = "sw_mindmap_revision";

pub fn get_mindmap_revision(conn: &Connection) -> Result<i64, rusqlite::Error> {
    match query_setting(conn, MINDMAP_REVISION_SETTING_KEY)? {
        Some(raw) => Ok(raw.trim().parse::<i64>().unwrap_or(0)),
        None => Ok(0),
    }
}

pub fn insert_mindmap_snapshot(
    conn: &Connection,
    snap: &MindMapSnapshotItem,
) -> Result<(), rusqlite::Error> {
    let doc_json = snap.doc_json.as_deref().unwrap_or("{}");
    conn.execute(
        "INSERT OR REPLACE INTO mindmap_snapshots
         (id, doc_id, label, actor, summary, revision, doc_json, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8);",
        params![
            snap.id,
            snap.doc_id,
            snap.label,
            snap.actor,
            snap.summary,
            snap.revision,
            doc_json,
            snap.created_at
        ],
    )?;
    Ok(())
}

pub fn list_mindmap_snapshots(
    conn: &Connection,
    doc_id: Option<&str>,
    limit: i64,
) -> Result<Vec<MindMapSnapshotItem>, rusqlite::Error> {
    let safe_limit = limit.clamp(1, 200);
    let mut results = Vec::new();
    if let Some(did) = doc_id {
        let mut stmt = conn.prepare(
            "SELECT id, doc_id, label, actor, summary, revision, created_at
             FROM mindmap_snapshots
             WHERE doc_id = ?1
             ORDER BY created_at DESC
             LIMIT ?2",
        )?;
        let iter = stmt.query_map(params![did, safe_limit], |row| {
            Ok(MindMapSnapshotItem {
                id: row.get(0)?,
                doc_id: row.get(1)?,
                label: row.get(2)?,
                actor: row.get(3)?,
                summary: row.get(4)?,
                revision: row.get(5)?,
                created_at: row.get(6)?,
                doc_json: None,
            })
        })?;
        for r in iter {
            results.push(r?);
        }
    } else {
        let mut stmt = conn.prepare(
            "SELECT id, doc_id, label, actor, summary, revision, created_at
             FROM mindmap_snapshots
             ORDER BY created_at DESC
             LIMIT ?1",
        )?;
        let iter = stmt.query_map(params![safe_limit], |row| {
            Ok(MindMapSnapshotItem {
                id: row.get(0)?,
                doc_id: row.get(1)?,
                label: row.get(2)?,
                actor: row.get(3)?,
                summary: row.get(4)?,
                revision: row.get(5)?,
                created_at: row.get(6)?,
                doc_json: None,
            })
        })?;
        for r in iter {
            results.push(r?);
        }
    }
    Ok(results)
}

pub fn get_mindmap_snapshot_by_id(
    conn: &Connection,
    id: &str,
) -> Result<Option<MindMapSnapshotItem>, rusqlite::Error> {
    let mut stmt = conn.prepare(
        "SELECT id, doc_id, label, actor, summary, revision, created_at, doc_json
         FROM mindmap_snapshots WHERE id = ?1 LIMIT 1",
    )?;
    let mut rows = stmt.query(params![id])?;
    if let Some(row) = rows.next()? {
        Ok(Some(MindMapSnapshotItem {
            id: row.get(0)?,
            doc_id: row.get(1)?,
            label: row.get(2)?,
            actor: row.get(3)?,
            summary: row.get(4)?,
            revision: row.get(5)?,
            created_at: row.get(6)?,
            doc_json: Some(row.get(7)?),
        }))
    } else {
        Ok(None)
    }
}

pub fn delete_mindmap_snapshot(conn: &Connection, id: &str) -> Result<(), rusqlite::Error> {
    conn.execute("DELETE FROM mindmap_snapshots WHERE id = ?1;", params![id])?;
    Ok(())
}

pub fn insert_agent_audit_log(
    conn: &Connection,
    entry: &AgentAuditLogItem,
) -> Result<(), rusqlite::Error> {
    conn.execute(
        "INSERT OR REPLACE INTO agent_audit_logs
         (id, actor, tool, doc_id, op_count, summary, revision, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8);",
        params![
            entry.id,
            entry.actor,
            entry.tool,
            entry.doc_id,
            entry.op_count,
            entry.summary,
            entry.revision,
            entry.created_at
        ],
    )?;
    Ok(())
}

pub fn list_agent_audit_logs(
    conn: &Connection,
    doc_id: Option<&str>,
    limit: i64,
) -> Result<Vec<AgentAuditLogItem>, rusqlite::Error> {
    let safe_limit = limit.clamp(1, 200);
    let mut out = Vec::new();
    if let Some(did) = doc_id {
        let mut stmt = conn.prepare(
            "SELECT id, actor, tool, doc_id, op_count, summary, revision, created_at
             FROM agent_audit_logs
             WHERE doc_id = ?1
             ORDER BY created_at DESC
             LIMIT ?2",
        )?;
        let iter = stmt.query_map(params![did, safe_limit], |row| {
            Ok(AgentAuditLogItem {
                id: row.get(0)?,
                actor: row.get(1)?,
                tool: row.get(2)?,
                doc_id: row.get(3)?,
                op_count: row.get(4)?,
                summary: row.get(5)?,
                revision: row.get(6)?,
                created_at: row.get(7)?,
            })
        })?;
        for item in iter {
            out.push(item?);
        }
    } else {
        let mut stmt = conn.prepare(
            "SELECT id, actor, tool, doc_id, op_count, summary, revision, created_at
             FROM agent_audit_logs
             ORDER BY created_at DESC
             LIMIT ?1",
        )?;
        let iter = stmt.query_map(params![safe_limit], |row| {
            Ok(AgentAuditLogItem {
                id: row.get(0)?,
                actor: row.get(1)?,
                tool: row.get(2)?,
                doc_id: row.get(3)?,
                op_count: row.get(4)?,
                summary: row.get(5)?,
                revision: row.get(6)?,
                created_at: row.get(7)?,
            })
        })?;
        for item in iter {
            out.push(item?);
        }
    }
    Ok(out)
}

pub fn save_mindmap_storage_checked(
    conn: &mut Connection,
    expected_revision: Option<i64>,
    storage_json: &str,
    snapshot: Option<&MindMapSnapshotItem>,
    audit: Option<&AgentAuditLogItem>,
) -> Result<i64, String> {
    let tx = conn
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|e| format!("DB_TX_BEGIN_FAILED: {}", e))?;

    let current_rev = get_mindmap_revision(&tx).unwrap_or(0);
    if let Some(exp) = expected_revision {
        if exp != current_rev {
            return Err(format!("REVISION_CONFLICT:expected={},current={}", exp, current_rev));
        }
    }

    let next_rev = current_rev + 1;
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64;

    if let Some(snap) = snapshot {
        let mut s = snap.clone();
        s.revision = current_rev;
        if s.created_at <= 0 {
            s.created_at = now;
        }
        insert_mindmap_snapshot(&tx, &s).map_err(|e| format!("SNAPSHOT_INSERT_FAILED: {}", e))?;
    }

    tx.execute(
        "INSERT INTO app_settings (key, value, updated_at)
         VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;",
        params![MINDMAP_STORAGE_SETTING_KEY, storage_json, now],
    )
    .map_err(|e| format!("STORAGE_WRITE_FAILED: {}", e))?;

    tx.execute(
        "INSERT INTO app_settings (key, value, updated_at)
         VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;",
        params![MINDMAP_REVISION_SETTING_KEY, next_rev.to_string(), now],
    )
    .map_err(|e| format!("REVISION_WRITE_FAILED: {}", e))?;

    if let Some(entry) = audit {
        let mut a = entry.clone();
        a.revision = next_rev;
        if a.created_at <= 0 {
            a.created_at = now;
        }
        insert_agent_audit_log(&tx, &a).map_err(|e| format!("AUDIT_INSERT_FAILED: {}", e))?;
    }

    tx.commit()
        .map_err(|e| format!("DB_TX_COMMIT_FAILED: {}", e))?;
    Ok(next_rev)
}

// ==================== 分区管理 (Partitions) CRUD ====================

pub fn query_all_doc_partitions(conn: &Connection) -> Result<Vec<DocPartitionItem>, rusqlite::Error> {
    let mut stmt = conn.prepare(
        "SELECT id, name, partition_type, sort_order, is_collapsed, created_at, updated_at, parent_id
         FROM doc_partitions
         ORDER BY sort_order ASC, created_at ASC",
    )?;
    let p_iter = stmt.query_map([], |row| {
        let is_col_int: i64 = row.get(4)?;
        Ok(DocPartitionItem {
            id: row.get(0)?,
            name: row.get(1)?,
            partition_type: row.get(2)?,
            sort_order: row.get(3)?,
            is_collapsed: is_col_int != 0,
            created_at: row.get(5)?,
            updated_at: row.get(6)?,
            parent_id: row.get(7)?,
        })
    })?;
    let mut partitions = Vec::new();
    for p in p_iter {
        partitions.push(p?);
    }
    Ok(partitions)
}

pub fn save_doc_partition_atomic(conn: &Connection, p: &DocPartitionItem) -> Result<(), rusqlite::Error> {
    let is_col: i64 = if p.is_collapsed { 1 } else { 0 };
    conn.execute(
        "INSERT INTO doc_partitions (id, name, partition_type, sort_order, is_collapsed, created_at, updated_at, parent_id)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            partition_type = excluded.partition_type,
            sort_order = excluded.sort_order,
            is_collapsed = excluded.is_collapsed,
            updated_at = excluded.updated_at,
            parent_id = excluded.parent_id;",
        params![p.id, p.name, p.partition_type, p.sort_order, is_col, p.created_at, p.updated_at, p.parent_id],
    )?;
    Ok(())
}

pub fn delete_doc_partition_atomic(conn: &Connection, id: &str) -> Result<(), rusqlite::Error> {
    conn.execute("DELETE FROM doc_partitions WHERE id = ?1;", params![id])?;
    Ok(())
}

// ==================== 文档页面 (DocPages) CRUD ====================

pub fn query_all_doc_pages(conn: &Connection) -> Result<Vec<DocPageItem>, rusqlite::Error> {
    let mut stmt = conn.prepare(
        "SELECT id, title, icon, cover, parent_id, is_favorite, is_archived, created_at, updated_at, partition_id, collection_id, properties_json
         FROM doc_pages
         ORDER BY updated_at DESC",
    )?;
    let page_iter = stmt.query_map([], |row| {
        let is_fav_int: i64 = row.get(5)?;
        let is_arc_int: i64 = row.get(6)?;
        Ok(DocPageItem {
            id: row.get(0)?,
            title: row.get(1)?,
            icon: row.get(2)?,
            cover: row.get(3)?,
            parent_id: row.get(4)?,
            is_favorite: is_fav_int != 0,
            is_archived: is_arc_int != 0,
            created_at: row.get(7)?,
            updated_at: row.get(8)?,
            partition_id: row.get(9)?,
            collection_id: row.get(10)?,
            properties_json: row.get(11)?,
        })
    })?;
    let mut pages = Vec::new();
    for p in page_iter {
        pages.push(p?);
    }
    Ok(pages)
}

pub fn save_doc_page_atomic(conn: &Connection, page: &DocPageItem) -> Result<(), rusqlite::Error> {
    let is_fav: i64 = if page.is_favorite { 1 } else { 0 };
    let is_arc: i64 = if page.is_archived { 1 } else { 0 };
    conn.execute(
        "INSERT INTO doc_pages (id, title, icon, cover, parent_id, is_favorite, is_archived, created_at, updated_at, partition_id, collection_id, properties_json)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
         ON CONFLICT(id) DO UPDATE SET
            title = excluded.title,
            icon = excluded.icon,
            cover = excluded.cover,
            parent_id = excluded.parent_id,
            is_favorite = excluded.is_favorite,
            is_archived = excluded.is_archived,
            updated_at = excluded.updated_at,
            partition_id = excluded.partition_id,
            collection_id = excluded.collection_id,
            properties_json = excluded.properties_json;",
        params![page.id, page.title, page.icon, page.cover, page.parent_id, is_fav, is_arc, page.created_at, page.updated_at, page.partition_id, page.collection_id, page.properties_json],
    )?;
    Ok(())
}

pub fn delete_doc_page_atomic(conn: &Connection, id: &str) -> Result<(), rusqlite::Error> {
    conn.execute("DELETE FROM doc_blocks WHERE page_id = ?1;", params![id])?;
    conn.execute("DELETE FROM doc_pages WHERE id = ?1;", params![id])?;
    Ok(())
}

// ==================== 块级节点 (DocBlocks) CRUD ====================

pub fn query_blocks_for_page(conn: &Connection, page_id: &str) -> Result<Vec<DocBlockItem>, rusqlite::Error> {
    let mut stmt = conn.prepare(
        "SELECT id, page_id, parent_id, block_type, content, properties_json, format_json, sort_order, created_at, updated_at
         FROM doc_blocks
         WHERE page_id = ?1
         ORDER BY sort_order ASC, rowid ASC",
    )?;
    let block_iter = stmt.query_map(params![page_id], |row| {
        Ok(DocBlockItem {
            id: row.get(0)?,
            page_id: row.get(1)?,
            parent_id: row.get(2)?,
            block_type: row.get(3)?,
            content: row.get(4)?,
            properties_json: row.get(5)?,
            format_json: row.get(6)?,
            sort_order: row.get(7)?,
            created_at: row.get(8)?,
            updated_at: row.get(9)?,
        })
    })?;
    let mut blocks = Vec::new();
    for b in block_iter {
        blocks.push(b?);
    }
    Ok(blocks)
}

pub fn save_all_blocks_for_page_atomic(conn: &mut Connection, page_id: &str, blocks: &[DocBlockItem]) -> Result<(), rusqlite::Error> {
    let tx = conn.transaction()?;
    tx.execute("DELETE FROM doc_blocks WHERE page_id = ?1;", params![page_id])?;
    {
        let mut stmt = tx.prepare(
            "INSERT INTO doc_blocks (id, page_id, parent_id, block_type, content, properties_json, format_json, sort_order, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        )?;
        for b in blocks {
            stmt.execute(params![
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
            ])?;
        }
    }
    tx.commit()?;
    Ok(())
}

// ==================== 多维表格集合 (Collections) CRUD ====================

pub fn query_all_collections(conn: &Connection) -> Result<Vec<DbCollectionItem>, rusqlite::Error> {
    let mut stmt = conn.prepare(
        "SELECT id, page_id, name, description, schema_json, format_json, created_at, updated_at, partition_id, is_favorite
         FROM db_collections
         ORDER BY updated_at DESC",
    )?;
    let col_iter = stmt.query_map([], |row| {
        let is_fav_int: i64 = row.get(9).unwrap_or(0);
        Ok(DbCollectionItem {
            id: row.get(0)?,
            page_id: row.get(1)?,
            name: row.get(2)?,
            description: row.get(3)?,
            schema_json: row.get(4)?,
            format_json: row.get(5)?,
            created_at: row.get(6)?,
            updated_at: row.get(7)?,
            partition_id: row.get(8)?,
            is_favorite: is_fav_int != 0,
        })
    })?;
    let mut cols = Vec::new();
    for c in col_iter {
        cols.push(c?);
    }
    Ok(cols)
}

pub fn save_collection_atomic(conn: &Connection, col: &DbCollectionItem) -> Result<(), rusqlite::Error> {
    let is_fav: i64 = if col.is_favorite { 1 } else { 0 };
    conn.execute(
        "INSERT INTO db_collections (id, page_id, name, description, schema_json, format_json, created_at, updated_at, partition_id, is_favorite)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
         ON CONFLICT(id) DO UPDATE SET
            page_id = excluded.page_id,
            name = excluded.name,
            description = excluded.description,
            schema_json = excluded.schema_json,
            format_json = excluded.format_json,
            updated_at = excluded.updated_at,
            partition_id = excluded.partition_id,
            is_favorite = excluded.is_favorite;",
        params![col.id, col.page_id, col.name, col.description, col.schema_json, col.format_json, col.created_at, col.updated_at, col.partition_id, is_fav],
    )?;
    Ok(())
}

pub fn delete_collection_atomic(conn: &Connection, id: &str) -> Result<(), rusqlite::Error> {
    conn.execute("DELETE FROM db_collection_rows WHERE collection_id = ?1;", params![id])?;
    conn.execute("DELETE FROM db_collections WHERE id = ?1;", params![id])?;
    Ok(())
}

// ==================== 多维表格记录行 (Collection Rows) CRUD ====================

pub fn query_rows_for_collection(conn: &Connection, col_id: &str) -> Result<Vec<DbCollectionRowItem>, rusqlite::Error> {
    let mut stmt = conn.prepare(
        "SELECT id, collection_id, cells_json, sort_order, created_at, updated_at
         FROM db_collection_rows
         WHERE collection_id = ?1
         ORDER BY sort_order ASC, rowid ASC",
    )?;
    let row_iter = stmt.query_map(params![col_id], |row| {
        Ok(DbCollectionRowItem {
            id: row.get(0)?,
            collection_id: row.get(1)?,
            cells_json: row.get(2)?,
            sort_order: row.get(3)?,
            created_at: row.get(4)?,
            updated_at: row.get(5)?,
        })
    })?;
    let mut rows = Vec::new();
    for r in row_iter {
        rows.push(r?);
    }
    Ok(rows)
}

pub fn save_collection_row_atomic(conn: &Connection, r: &DbCollectionRowItem) -> Result<(), rusqlite::Error> {
    conn.execute(
        "INSERT INTO db_collection_rows (id, collection_id, cells_json, sort_order, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(id) DO UPDATE SET
            cells_json = excluded.cells_json,
            sort_order = excluded.sort_order,
            updated_at = excluded.updated_at;",
        params![r.id, r.collection_id, r.cells_json, r.sort_order, r.created_at, r.updated_at],
    )?;
    Ok(())
}

pub fn delete_collection_row_atomic(conn: &Connection, id: &str) -> Result<(), rusqlite::Error> {
    conn.execute("DELETE FROM db_collection_rows WHERE id = ?1;", params![id])?;
    Ok(())
}

// ==================== Tauri 异步 IPC 命令封装 ====================

#[tauri::command]
pub async fn db_get_all_tasks() -> Result<Vec<TaskItem>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let conn = get_db_connection()?;
        query_all_tasks(&conn).map_err(|e| format!("查询待办事项失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_save_all_tasks(tasks: Vec<TaskItem>) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut conn = get_db_connection()?;
        save_all_tasks_atomic(&mut conn, &tasks).map_err(|e| format!("持久化待办事项失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_get_all_memos() -> Result<Vec<MemoItem>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let conn = get_db_connection()?;
        query_all_memos(&conn).map_err(|e| format!("查询便签失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_save_all_memos(memos: Vec<MemoItem>) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut conn = get_db_connection()?;
        save_all_memos_atomic(&mut conn, &memos).map_err(|e| format!("持久化便签失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_get_setting(key: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection()?;
        query_setting(&conn, &key).map_err(|e| format!("查询配置项 [{}] 失败: {}", key, e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_set_setting(key: String, value: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection()?;
        save_setting(&conn, &key, &value).map_err(|e| format!("更新配置项 [{}] 失败: {}", key, e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}


#[tauri::command]
pub async fn db_get_all_partitions() -> Result<Vec<DocPartitionItem>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let conn = get_db_connection()?;
        query_all_doc_partitions(&conn).map_err(|e| format!("查询分区失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_save_partition(partition: DocPartitionItem) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection()?;
        save_doc_partition_atomic(&conn, &partition).map_err(|e| format!("保存分区失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_delete_partition(id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection()?;
        delete_doc_partition_atomic(&conn, &id).map_err(|e| format!("删除分区失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_get_all_pages() -> Result<Vec<DocPageItem>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let conn = get_db_connection()?;
        query_all_doc_pages(&conn).map_err(|e| format!("查询文档页面失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_save_page(page: DocPageItem) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection()?;
        save_doc_page_atomic(&conn, &page).map_err(|e| format!("保存文档页面失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_delete_page(id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection()?;
        delete_doc_page_atomic(&conn, &id).map_err(|e| format!("删除文档页面失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_get_blocks_for_page(page_id: String) -> Result<Vec<DocBlockItem>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection()?;
        query_blocks_for_page(&conn, &page_id).map_err(|e| format!("查询块列表失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_save_blocks_for_page(page_id: String, blocks: Vec<DocBlockItem>) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut conn = get_db_connection()?;
        save_all_blocks_for_page_atomic(&mut conn, &page_id, &blocks).map_err(|e| format!("保存块列表失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_get_all_collections() -> Result<Vec<DbCollectionItem>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let conn = get_db_connection()?;
        query_all_collections(&conn).map_err(|e| format!("查询多维表格失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_save_collection(collection: DbCollectionItem) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection()?;
        save_collection_atomic(&conn, &collection).map_err(|e| format!("保存多维表格失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_delete_collection(id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection()?;
        delete_collection_atomic(&conn, &id).map_err(|e| format!("删除多维表格失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_get_collection_rows(collection_id: String) -> Result<Vec<DbCollectionRowItem>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection()?;
        query_rows_for_collection(&conn, &collection_id).map_err(|e| format!("查询记录行失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_save_collection_row(row: DbCollectionRowItem) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection()?;
        save_collection_row_atomic(&conn, &row).map_err(|e| format!("保存记录行失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_delete_collection_row(id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection()?;
        delete_collection_row_atomic(&conn, &id).map_err(|e| format!("删除记录行失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_sync_doc_markdown_file(
    page_id: String,
    title: String,
    content: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        sync_doc_markdown_file(&page_id, &title, &content)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn db_get_doc_local_path(page_id: String, title: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        get_doc_local_path(&page_id, &title)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn db_get_mindmap_revision() -> Result<i64, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection()?;
        get_mindmap_revision(&conn).map_err(|e| format!("查询导图版本号失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_list_mindmap_snapshots(
    doc_id: Option<String>,
    limit: Option<i64>,
) -> Result<Vec<MindMapSnapshotItem>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection()?;
        list_mindmap_snapshots(&conn, doc_id.as_deref(), limit.unwrap_or(50))
            .map_err(|e| format!("查询导图快照失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_create_mindmap_snapshot(snapshot: MindMapSnapshotItem) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection()?;
        insert_mindmap_snapshot(&conn, &snapshot).map_err(|e| format!("保存导图快照失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_get_mindmap_snapshot(id: String) -> Result<Option<MindMapSnapshotItem>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection()?;
        get_mindmap_snapshot_by_id(&conn, &id).map_err(|e| format!("读取导图快照失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_delete_mindmap_snapshot(id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection()?;
        delete_mindmap_snapshot(&conn, &id).map_err(|e| format!("删除导图快照失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_list_agent_audit_logs(
    doc_id: Option<String>,
    limit: Option<i64>,
) -> Result<Vec<AgentAuditLogItem>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection()?;
        list_agent_audit_logs(&conn, doc_id.as_deref(), limit.unwrap_or(50))
            .map_err(|e| format!("查询Agent审计日志失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

// ==================== 导图节点与文档关联 (MindMapDocLinks) CRUD ====================

pub fn query_mindmap_doc_links(
    conn: &Connection,
    mindmap_doc_id: Option<&str>,
) -> Result<Vec<MindMapDocLinkItem>, rusqlite::Error> {
    let map_row = |row: &rusqlite::Row<'_>| -> Result<MindMapDocLinkItem, rusqlite::Error> {
        Ok(MindMapDocLinkItem {
            id: row.get(0)?,
            mindmap_doc_id: row.get(1)?,
            sheet_id: row.get(2)?,
            node_id: row.get(3)?,
            doc_page_id: row.get(4)?,
            status: row.get(5)?,
            word_count: row.get(6)?,
            preview: row.get(7)?,
            created_at: row.get(8)?,
            updated_at: row.get(9)?,
        })
    };

    if let Some(doc_id) = mindmap_doc_id {
        let mut stmt = conn.prepare(
            "SELECT id, mindmap_doc_id, sheet_id, node_id, doc_page_id, status, word_count, preview, created_at, updated_at
             FROM mindmap_doc_links
             WHERE mindmap_doc_id = ?1
             ORDER BY updated_at DESC",
        )?;
        let rows = stmt.query_map(params![doc_id], map_row)?;
        rows.collect()
    } else {
        let mut stmt = conn.prepare(
            "SELECT id, mindmap_doc_id, sheet_id, node_id, doc_page_id, status, word_count, preview, created_at, updated_at
             FROM mindmap_doc_links
             ORDER BY updated_at DESC",
        )?;
        let rows = stmt.query_map([], map_row)?;
        rows.collect()
    }
}

pub fn upsert_mindmap_doc_link(
    conn: &Connection,
    link: &MindMapDocLinkItem,
) -> Result<(), rusqlite::Error> {
    conn.execute(
        "INSERT INTO mindmap_doc_links
            (id, mindmap_doc_id, sheet_id, node_id, doc_page_id, status, word_count, preview, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
         ON CONFLICT(mindmap_doc_id, sheet_id, node_id) DO UPDATE SET
            id = excluded.id,
            doc_page_id = excluded.doc_page_id,
            status = excluded.status,
            word_count = excluded.word_count,
            preview = excluded.preview,
            updated_at = excluded.updated_at",
        params![
            link.id,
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
    )?;
    Ok(())
}

pub fn delete_mindmap_doc_link_by_id(
    conn: &Connection,
    id: &str,
) -> Result<(), rusqlite::Error> {
    conn.execute("DELETE FROM mindmap_doc_links WHERE id = ?1", params![id])?;
    Ok(())
}

pub fn update_mindmap_doc_link_status_by_id(
    conn: &Connection,
    id: &str,
    status: &str,
    updated_at: i64,
) -> Result<(), rusqlite::Error> {
    conn.execute(
        "UPDATE mindmap_doc_links SET status = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, status, updated_at],
    )?;
    Ok(())
}

#[tauri::command]
pub async fn db_get_mindmap_doc_links(
    mindmap_doc_id: Option<String>,
) -> Result<Vec<MindMapDocLinkItem>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection()?;
        query_mindmap_doc_links(&conn, mindmap_doc_id.as_deref())
            .map_err(|e| format!("查询导图文档关联失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_save_mindmap_doc_link(link: MindMapDocLinkItem) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection()?;
        upsert_mindmap_doc_link(&conn, &link)
            .map_err(|e| format!("保存导图文档关联失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_delete_mindmap_doc_link(id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection()?;
        delete_mindmap_doc_link_by_id(&conn, &id)
            .map_err(|e| format!("删除导图文档关联失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

#[tauri::command]
pub async fn db_update_mindmap_doc_link_status(
    id: String,
    status: String,
    updated_at: i64,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection()?;
        update_mindmap_doc_link_status_by_id(&conn, &id, &status, updated_at)
            .map_err(|e| format!("更新导图文档关联状态失败: {}", e))
    })
    .await
    .map_err(|e| format!("执行异步任务失败: {}", e))?
}

// ==================== 单元测试验证 ====================

#[cfg(test)]
mod tests {
    #[test]
    fn test_partition_crud() {
        let conn = Connection::open_in_memory().expect("open in-memory db");
        init_db_schema(&conn).expect("init schema");

        let p1 = DocPartitionItem {
            id: "part-private".to_string(),
            name: "私人空间".to_string(),
            partition_type: "private".to_string(),
            parent_id: None,
            sort_order: 1.0,
            is_collapsed: false,
            created_at: 1000,
            updated_at: 1000,
        };
        save_doc_partition_atomic(&conn, &p1).expect("save partition");
        let parts = query_all_doc_partitions(&conn).expect("query partitions");
        assert_eq!(parts.len(), 1);
        assert_eq!(parts[0].name, "私人空间");

        delete_doc_partition_atomic(&conn, "part-private").expect("delete partition");
        assert_eq!(query_all_doc_partitions(&conn).expect("query").len(), 0);
    }

    #[test]
    fn test_doc_and_collection_crud() {
        let mut conn = Connection::open_in_memory().expect("open in-memory db");
        init_db_schema(&conn).expect("init schema");

        // 1. 文档页面 CRUD 测试
        let page = DocPageItem {
            id: "page-1".to_string(),
            title: "Notion 风格架构文档".to_string(),
            icon: Some("📝".to_string()),
            cover: None,
            parent_id: None,
            partition_id: Some("part-private".to_string()),
            collection_id: None,
            properties_json: None,
            is_favorite: true,
            is_archived: false,
            created_at: 1000,
            updated_at: 1000,
        };
        save_doc_page_atomic(&conn, &page).expect("save page");
        let pages = query_all_doc_pages(&conn).expect("query pages");
        assert_eq!(pages.len(), 1);
        assert_eq!(pages[0].title, "Notion 风格架构文档");

        // 2. 块级节点 CRUD 测试
        let blocks = vec![
            DocBlockItem {
                id: "b-1".to_string(),
                page_id: "page-1".to_string(),
                parent_id: None,
                block_type: "h1".to_string(),
                content: "核心架构全景".to_string(),
                properties_json: None,
                format_json: None,
                sort_order: 1.0,
                created_at: 1000,
                updated_at: 1000,
            },
            DocBlockItem {
                id: "b-2".to_string(),
                page_id: "page-1".to_string(),
                parent_id: None,
                block_type: "todo".to_string(),
                content: "完成单元测试".to_string(),
                properties_json: Some(r#"{"checked":true}"#.to_string()),
                format_json: None,
                sort_order: 2.0,
                created_at: 1001,
                updated_at: 1001,
            },
        ];
        save_all_blocks_for_page_atomic(&mut conn, "page-1", &blocks).expect("save blocks");
        let fetched_blocks = query_blocks_for_page(&conn, "page-1").expect("query blocks");
        assert_eq!(fetched_blocks.len(), 2);
        assert_eq!(fetched_blocks[1].block_type, "todo");

        // 3. 多维表格与数据行 CRUD 测试
        let col = DbCollectionItem {
            id: "col-1".to_string(),
            page_id: Some("page-1".to_string()),
            partition_id: Some("part-private".to_string()),
            name: "项目进度管理表".to_string(),
            description: Some("多维属性测试".to_string()),
            schema_json: r#"{"title":{"id":"title","name":"任务名称","type":"text"}}"#.to_string(),
            format_json: None,
            is_favorite: true,
            created_at: 1000,
            updated_at: 1000,
        };
        save_collection_atomic(&conn, &col).expect("save col");
        assert_eq!(query_all_collections(&conn).expect("query cols").len(), 1);

        let row = DbCollectionRowItem {
            id: "row-1".to_string(),
            collection_id: "col-1".to_string(),
            cells_json: r#"{"title":"第一行数据"}"#.to_string(),
            sort_order: 1.0,
            created_at: 1000,
            updated_at: 1000,
        };
        save_collection_row_atomic(&conn, &row).expect("save row");
        let rows = query_rows_for_collection(&conn, "col-1").expect("query rows");
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].cells_json, r#"{"title":"第一行数据"}"#);
    }

    use super::*;

    #[test]
    fn test_database_crud() {
        let mut conn = Connection::open_in_memory().expect("open in-memory db");
        init_db_schema(&conn).expect("init schema");

        // 1. 待办测试
        let mock_tasks = vec![
            TaskItem {
                id: "task-1".to_string(),
                title: "开发持久化模块".to_string(),
                status: "todo".to_string(),
                priority: "p1".to_string(),
                is_today: Some(true),
                due_date: Some("2026-11-09".to_string()),
                created_at: 1731139200000,
                completed_at: None,
            },
            TaskItem {
                id: "task-2".to_string(),
                title: "编译单文件 EXE".to_string(),
                status: "done".to_string(),
                priority: "p2".to_string(),
                is_today: Some(false),
                due_date: None,
                created_at: 1731139201000,
                completed_at: Some(1731139300000),
            },
        ];

        save_all_tasks_atomic(&mut conn, &mock_tasks).expect("save tasks");
        let fetched_tasks = query_all_tasks(&conn).expect("fetch tasks");
        assert_eq!(fetched_tasks.len(), 2);
        assert_eq!(fetched_tasks[0], mock_tasks[0]);
        assert_eq!(fetched_tasks[1], mock_tasks[1]);

        // 2. 便签测试
        let mock_memos = vec![
            MemoItem {
                id: "memo-1".to_string(),
                title: Some("置顶测试".to_string()),
                content: "这是便签内容".to_string(),
                is_pinned: true,
                theme: "blue".to_string(),
                created_at: 1731139200000,
                updated_at: 1731139205000,
            },
            MemoItem {
                id: "memo-2".to_string(),
                title: None,
                content: "普通便签".to_string(),
                is_pinned: false,
                theme: "emerald".to_string(),
                created_at: 1731139210000,
                updated_at: 1731139210000,
            },
        ];

        save_all_memos_atomic(&mut conn, &mock_memos).expect("save memos");
        let fetched_memos = query_all_memos(&conn).expect("fetch memos");
        assert_eq!(fetched_memos.len(), 2);
        assert_eq!(fetched_memos[0], mock_memos[0]);
        assert_eq!(fetched_memos[1], mock_memos[1]);

        // 3. 配置项测试
        assert_eq!(query_setting(&conn, "theme").expect("query none"), None);
        save_setting(&conn, "theme", "dark").expect("save setting");
        assert_eq!(
            query_setting(&conn, "theme").expect("query setting"),
            Some("dark".to_string())
        );

        // 覆盖更新测试 (ON CONFLICT)
        save_setting(&conn, "theme", "light").expect("update setting");
        assert_eq!(
            query_setting(&conn, "theme").expect("query updated"),
            Some("light".to_string())
        );
    }

    #[test]
    fn test_empty_set_and_lifecycle_invariants() {
        let mut conn = Connection::open_in_memory().expect("open in-memory db");
        init_db_schema(&conn).expect("init schema");

        // 1. 验证初始化前无生命周期标记
        assert_eq!(query_setting(&conn, "memos_initialized").expect("query"), None);
        assert_eq!(query_setting(&conn, "tasks_initialized").expect("query"), None);

        // 2. 写入种子便签并锁定生命周期标记
        let seed_memos = vec![
            MemoItem {
                id: "seed-memo-1".to_string(),
                title: Some("种子便签".to_string()),
                content: "默认内容".to_string(),
                is_pinned: false,
                theme: "neutral".to_string(),
                created_at: 1000,
                updated_at: 1000,
            },
        ];
        save_all_memos_atomic(&mut conn, &seed_memos).expect("save seed memos");
        save_setting(&conn, "memos_initialized", "true").expect("save init mark");
        assert_eq!(query_all_memos(&conn).expect("query").len(), 1);

        // 3. 用户主动将便签全量删除 (传入空切片)
        save_all_memos_atomic(&mut conn, &[]).expect("delete all memos");
        let fetched_empty_memos = query_all_memos(&conn).expect("query empty memos");
        assert_eq!(fetched_empty_memos.len(), 0, "物理库必须精确维持 0 条记录");

        // 4. 模拟进程重启再次读取：生命周期标记依然有效且便签保持 0 条
        assert_eq!(
            query_setting(&conn, "memos_initialized").expect("query"),
            Some("true".to_string())
        );
        let post_restart_memos = query_all_memos(&conn).expect("post-restart query");
        assert_eq!(post_restart_memos.len(), 0, "冷重启后空集必须得到绝对保留");

        // 5. 待办事项空集与生命周期标记同理验证
        let seed_tasks = vec![
            TaskItem {
                id: "seed-task-1".to_string(),
                title: "种子待办".to_string(),
                status: "todo".to_string(),
                priority: "p2".to_string(),
                is_today: Some(true),
                due_date: None,
                created_at: 1000,
                completed_at: None,
            },
        ];
        save_all_tasks_atomic(&mut conn, &seed_tasks).expect("save seed tasks");
        save_setting(&conn, "tasks_initialized", "true").expect("save init mark");
        assert_eq!(query_all_tasks(&conn).expect("query").len(), 1);

        // 删空待办
        save_all_tasks_atomic(&mut conn, &[]).expect("delete all tasks");
        assert_eq!(query_all_tasks(&conn).expect("query").len(), 0);
        assert_eq!(
            query_setting(&conn, "tasks_initialized").expect("query"),
            Some("true".to_string())
        );
    }

    #[test]
    fn test_doc_markdown_file_sync_contract() {
        let test_title = "02.3-02.5 集合类型、映射类型/与其他内置类型*?<>";
        let cleaned = sanitize_filename(test_title);
        assert!(!cleaned.contains('/'), "非法斜杠必须被清洗");
        assert!(!cleaned.contains('*'), "非法星号必须被清洗");
        assert!(!cleaned.contains('?'), "非法问号必须被清洗");

        let test_content = "# Python 集合与字典实战\n\n- 测试内容第一行\n- 测试内容第二行";
        let local_path = sync_doc_markdown_file("test_page_123", test_title, test_content)
            .expect("sync markdown file failed");

        assert!(std::path::Path::new(&local_path).exists(), "物理落盘文件必须真实存在于磁盘");
        assert!(!local_path.starts_with(r"\\?\"), "路径不得包含 UNC 前缀");

        let read_back = std::fs::read_to_string(&local_path).expect("read back file failed");
        assert_eq!(read_back, test_content, "读取的内容必须与写入内容 100% 保持一致");

        let calc_path = get_doc_local_path("test_page_123", test_title)
            .expect("calc path failed");
        assert_eq!(calc_path, local_path, "查询路径与落盘路径必须严格一致");
    }

    #[test]
    fn test_mindmap_revision_lock_snapshots_and_audit() {
        let mut conn = Connection::open_in_memory().expect("open in-memory db");
        init_db_schema(&conn).expect("init schema");

        assert_eq!(get_mindmap_revision(&conn).expect("initial rev"), 0);

        let snap = MindMapSnapshotItem {
            id: "snap-1".to_string(),
            doc_id: "doc-1".to_string(),
            label: "Agent 重构前".to_string(),
            actor: "selfwork-mcp".to_string(),
            summary: "pre-mutation backup".to_string(),
            revision: 0,
            created_at: 1000,
            doc_json: Some(r#"{"id":"doc-1","title":"V0"}"#.to_string()),
        };
        let audit = AgentAuditLogItem {
            id: "aud-1".to_string(),
            actor: "selfwork-mcp".to_string(),
            tool: "mindmap_batch_mutate".to_string(),
            doc_id: Some("doc-1".to_string()),
            op_count: 3,
            summary: "+2 nodes".to_string(),
            revision: 0,
            created_at: 1001,
        };

        let rev1 = save_mindmap_storage_checked(
            &mut conn,
            Some(0),
            r#"{"documents":[{"id":"doc-1"}]}"#,
            Some(&snap),
            Some(&audit),
        )
        .expect("checked save 0 -> 1");
        assert_eq!(rev1, 1);

        // Stale revision must be rejected atomically
        let conflict = save_mindmap_storage_checked(
            &mut conn,
            Some(0),
            r#"{"documents":[]}"#,
            None,
            None,
        );
        assert!(conflict.is_err());
        assert!(conflict.unwrap_err().starts_with("REVISION_CONFLICT:"));

        let snaps = list_mindmap_snapshots(&conn, Some("doc-1"), 10).expect("list snaps");
        assert_eq!(snaps.len(), 1);
        assert_eq!(snaps[0].id, "snap-1");
        let full = get_mindmap_snapshot_by_id(&conn, "snap-1")
            .expect("get snap")
            .expect("snap exists");
        assert_eq!(full.doc_json.as_deref(), Some(r#"{"id":"doc-1","title":"V0"}"#));

        let logs = list_agent_audit_logs(&conn, None, 10).expect("list audit");
        assert_eq!(logs.len(), 1);
        assert_eq!(logs[0].revision, 1);
    }

    #[test]
    fn test_mindmap_doc_links_crud() {
        let conn = Connection::open_in_memory().expect("open in-memory db");
        init_db_schema(&conn).expect("init schema");

        let link = MindMapDocLinkItem {
            id: "mdl-1".to_string(),
            mindmap_doc_id: "mm-doc-1".to_string(),
            sheet_id: "sheet-1".to_string(),
            node_id: "node-a".to_string(),
            doc_page_id: "page-a".to_string(),
            status: "active".to_string(),
            word_count: 120,
            preview: "持久化架构详细说明".to_string(),
            created_at: 1000,
            updated_at: 1000,
        };
        upsert_mindmap_doc_link(&conn, &link).expect("insert link");
        let list = query_mindmap_doc_links(&conn, Some("mm-doc-1")).expect("query");
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].doc_page_id, "page-a");
        assert_eq!(list[0].word_count, 120);

        // Upsert on unique (mindmap_doc_id, sheet_id, node_id) updates cleanly
        let updated = MindMapDocLinkItem {
            word_count: 256,
            preview: "更新后的架构设计".to_string(),
            updated_at: 2000,
            ..link.clone()
        };
        upsert_mindmap_doc_link(&conn, &updated).expect("upsert link");
        let list2 = query_mindmap_doc_links(&conn, Some("mm-doc-1")).expect("query2");
        assert_eq!(list2.len(), 1);
        assert_eq!(list2[0].word_count, 256);

        update_mindmap_doc_link_status_by_id(&conn, "mdl-1", "orphaned", 3000)
            .expect("orphan link");
        let list3 = query_mindmap_doc_links(&conn, None).expect("query3");
        assert_eq!(list3[0].status, "orphaned");

        delete_mindmap_doc_link_by_id(&conn, "mdl-1").expect("delete link");
        assert_eq!(query_mindmap_doc_links(&conn, Some("mm-doc-1")).expect("query4").len(), 0);
    }
}
