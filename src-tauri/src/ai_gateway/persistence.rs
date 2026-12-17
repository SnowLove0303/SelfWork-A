//! Local SQLite persistence adapter for Docs AI proposals and resumable session
//! runtime state (`docs_ai_proposals` / `docs_ai_state`, schema v3 additive).
//! Enforces kind/id whitelist, payload size bounds and a stored-key leak guard.

use rusqlite::{params, Connection};
use serde::Serialize;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::ipc::Channel;

use super::protocol::encode_gateway_error;
use crate::db::get_db_connection;

pub const KIND_PROPOSAL: &str = "proposal";
pub const KIND_SESSION_STATE: &str = "session_state";
pub const MAX_ID_LEN: usize = 128;
pub const MAX_PAYLOAD_BYTES: usize = 2 * 1024 * 1024;
const LOAD_LIMIT: usize = 200;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiStoreRecord {
    pub id: String,
    pub payload_json: String,
    pub updated_at: i64,
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

fn validate_kind(kind: &str) -> Result<(), String> {
    match kind {
        KIND_PROPOSAL | KIND_SESSION_STATE => Ok(()),
        _ => Err(encode_gateway_error("invalid_input", "不支持的存储类型")),
    }
}

fn validate_id(id: &str) -> Result<(), String> {
    if id.trim().is_empty() || id.len() > MAX_ID_LEN || id.chars().any(|c| c.is_control()) {
        return Err(encode_gateway_error("invalid_input", "记录 ID 无效"));
    }
    Ok(())
}

pub fn store_load(conn: &Connection, kind: &str) -> Result<Vec<AiStoreRecord>, String> {
    validate_kind(kind)?;
    let map_err = |e: rusqlite::Error| encode_gateway_error("store_load_failed", &e.to_string());
    let mut records: Vec<AiStoreRecord> = Vec::new();
    if kind == KIND_PROPOSAL {
        let mut stmt = conn
            .prepare(
                "SELECT id, payload_json, updated_at FROM docs_ai_proposals
                 ORDER BY updated_at DESC, id DESC LIMIT ?1",
            )
            .map_err(map_err)?;
        let rows = stmt
            .query_map(params![LOAD_LIMIT as i64], |row| {
                Ok(AiStoreRecord {
                    id: row.get(0)?,
                    payload_json: row.get(1)?,
                    updated_at: row.get(2)?,
                })
            })
            .map_err(map_err)?;
        for row in rows {
            records.push(row.map_err(map_err)?);
        }
    } else {
        let mut stmt = conn
            .prepare(
                "SELECT id, payload_json, updated_at FROM docs_ai_state
                 WHERE kind = ?1 ORDER BY updated_at DESC, id DESC LIMIT ?2",
            )
            .map_err(map_err)?;
        let rows = stmt
            .query_map(params![KIND_SESSION_STATE, LOAD_LIMIT as i64], |row| {
                Ok(AiStoreRecord {
                    id: row.get(0)?,
                    payload_json: row.get(1)?,
                    updated_at: row.get(2)?,
                })
            })
            .map_err(map_err)?;
        for row in rows {
            records.push(row.map_err(map_err)?);
        }
    }
    Ok(records)
}

pub fn store_put(
    conn: &Connection,
    kind: &str,
    id: &str,
    payload_json: &str,
    updated_at: Option<i64>,
    secret_guard: Option<&str>,
) -> Result<AiStoreRecord, String> {
    validate_kind(kind)?;
    validate_id(id)?;
    if payload_json.is_empty() || payload_json.len() > MAX_PAYLOAD_BYTES {
        return Err(encode_gateway_error("invalid_input", "存储内容大小无效"));
    }
    if let Some(secret) = secret_guard {
        if !secret.is_empty() && payload_json.contains(secret) {
            return Err(encode_gateway_error(
                "SECRET_LEAK_BLOCKED",
                "拒绝持久化包含凭据的内容",
            ));
        }
    }
    let updated = updated_at.filter(|v| *v > 0).unwrap_or_else(now_ms);
    let write_err = |e: rusqlite::Error| encode_gateway_error("store_write_failed", &e.to_string());
    if kind == KIND_PROPOSAL {
        let (status, created_at) = match serde_json::from_str::<serde_json::Value>(payload_json) {
            Ok(value) => {
                let status = value
                    .get("status")
                    .and_then(|s| s.as_str())
                    .filter(|s| !s.trim().is_empty())
                    .unwrap_or("unknown")
                    .to_string();
                let created = value
                    .get("createdAt")
                    .and_then(|c| {
                        c.as_i64()
                            .or_else(|| c.as_f64().filter(|f| f.is_finite()).map(|f| f as i64))
                    })
                    .filter(|c| *c > 0)
                    .unwrap_or(updated);
                (status, created)
            }
            Err(_) => ("unknown".to_string(), updated),
        };
        conn.execute(
            "INSERT INTO docs_ai_proposals (id, payload_json, status, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(id) DO UPDATE SET
                 payload_json = excluded.payload_json,
                 status = excluded.status,
                 updated_at = excluded.updated_at",
            params![id, payload_json, status, created_at, updated],
        )
        .map_err(write_err)?;
    } else {
        conn.execute(
            "INSERT INTO docs_ai_state (kind, id, payload_json, updated_at)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(kind, id) DO UPDATE SET
                 payload_json = excluded.payload_json,
                 updated_at = excluded.updated_at",
            params![KIND_SESSION_STATE, id, payload_json, updated],
        )
        .map_err(write_err)?;
    }
    Ok(AiStoreRecord {
        id: id.to_string(),
        payload_json: payload_json.to_string(),
        updated_at: updated,
    })
}

pub fn store_delete(conn: &Connection, kind: &str, id: &str) -> Result<usize, String> {
    validate_kind(kind)?;
    validate_id(id)?;
    let map_err = |e: rusqlite::Error| encode_gateway_error("store_delete_failed", &e.to_string());
    let changed = if kind == KIND_PROPOSAL {
        conn.execute("DELETE FROM docs_ai_proposals WHERE id = ?1", params![id])
            .map_err(map_err)?
    } else {
        conn.execute(
            "DELETE FROM docs_ai_state WHERE kind = ?1 AND id = ?2",
            params![KIND_SESSION_STATE, id],
        )
        .map_err(map_err)?
    };
    Ok(changed)
}

pub fn store_clear(conn: &Connection, kind: &str) -> Result<usize, String> {
    validate_kind(kind)?;
    let map_err = |e: rusqlite::Error| encode_gateway_error("store_clear_failed", &e.to_string());
    let changed = if kind == KIND_PROPOSAL {
        conn.execute("DELETE FROM docs_ai_proposals", [])
            .map_err(map_err)?
    } else {
        conn.execute(
            "DELETE FROM docs_ai_state WHERE kind = ?1",
            params![KIND_SESSION_STATE],
        )
        .map_err(map_err)?
    };
    Ok(changed)
}

#[tauri::command]
pub async fn ai_store_load(kind: String) -> Result<Vec<AiStoreRecord>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection().map_err(|e| encode_gateway_error("store_load_failed", &e))?;
        store_load(&conn, &kind)
    })
    .await
    .map_err(|e| encode_gateway_error("internal_error", &e.to_string()))?
}

#[tauri::command]
pub async fn ai_store_put(
    kind: String,
    id: String,
    payload_json: String,
    updated_at: Option<i64>,
) -> Result<AiStoreRecord, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection().map_err(|e| encode_gateway_error("store_write_failed", &e))?;
        let guard = super::credentials::read_stored_key().ok();
        store_put(
            &conn,
            &kind,
            &id,
            &payload_json,
            updated_at,
            guard.as_deref(),
        )
    })
    .await
    .map_err(|e| encode_gateway_error("internal_error", &e.to_string()))?
}

#[tauri::command]
pub async fn ai_store_delete(kind: String, id: String) -> Result<usize, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection().map_err(|e| encode_gateway_error("store_delete_failed", &e))?;
        store_delete(&conn, &kind, &id)
    })
    .await
    .map_err(|e| encode_gateway_error("internal_error", &e.to_string()))?
}

#[tauri::command]
pub async fn ai_store_clear(kind: String) -> Result<usize, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = get_db_connection().map_err(|e| encode_gateway_error("store_clear_failed", &e))?;
        store_clear(&conn, &kind)
    })
    .await
    .map_err(|e| encode_gateway_error("internal_error", &e.to_string()))?
}

// Keep the channel import referenced for future event-bridge helpers without warnings.
#[allow(dead_code)]
fn _channel_type_hint(_: Option<Channel<super::protocol::AiStreamEvent>>) {}

#[cfg(test)]
mod tests {
    use super::*;

    fn memory_db() -> Connection {
        let conn = Connection::open_in_memory().expect("open memory db");
        crate::db::init_db_schema(&conn).expect("init schema");
        conn
    }

    #[test]
    fn additive_v3_tables_exist_after_init() {
        let conn = memory_db();
        assert!(crate::db_migrations::table_exists(&conn, "docs_ai_proposals").unwrap());
        assert!(crate::db_migrations::table_exists(&conn, "docs_ai_state").unwrap());
        let version: i32 = conn
            .query_row("PRAGMA user_version", [], |r| r.get(0))
            .unwrap();
        assert_eq!(version, crate::db_migrations::CURRENT_DB_SCHEMA_VERSION);
    }

    #[test]
    fn proposal_put_load_update_preserves_created_at_and_status() {
        let conn = memory_db();
        let payload = r#"{"id":"prop_1","status":"pending","createdAt":1700000000000,"ops":[]}"#;
        let saved = store_put(
            &conn,
            KIND_PROPOSAL,
            "prop_1",
            payload,
            Some(1700000000500),
            None,
        )
        .expect("put");
        assert_eq!(saved.updated_at, 1700000000500);

        let updated_payload = r#"{"id":"prop_1","status":"applied","createdAt":1700000000000,"ops":[]}"#;
        store_put(
            &conn,
            KIND_PROPOSAL,
            "prop_1",
            updated_payload,
            Some(1700000002000),
            None,
        )
        .expect("update");
        let loaded = store_load(&conn, KIND_PROPOSAL).expect("load");
        assert_eq!(loaded.len(), 1);
        assert_eq!(loaded[0].id, "prop_1");
        assert_eq!(loaded[0].updated_at, 1700000002000);
        assert!(loaded[0].payload_json.contains("\"applied\""));

        let (status, created_at): (String, i64) = conn
            .query_row(
                "SELECT status, created_at FROM docs_ai_proposals WHERE id = 'prop_1'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(status, "applied");
        assert_eq!(created_at, 1700000000000);
    }

    #[test]
    fn session_state_roundtrip_delete_and_clear() {
        let conn = memory_db();
        store_put(
            &conn,
            KIND_SESSION_STATE,
            "session_1",
            r#"{"messages":[],"llmHistory":[]}"#,
            Some(1000),
            None,
        )
        .expect("put state");
        let loaded = store_load(&conn, KIND_SESSION_STATE).expect("load state");
        assert_eq!(loaded.len(), 1);
        assert_eq!(loaded[0].id, "session_1");

        let removed = store_delete(&conn, KIND_SESSION_STATE, "session_1").expect("delete");
        assert_eq!(removed, 1);
        assert!(store_load(&conn, KIND_SESSION_STATE).unwrap().is_empty());

        store_put(&conn, KIND_SESSION_STATE, "a", "{}", None, None).unwrap();
        store_put(&conn, KIND_SESSION_STATE, "b", "{}", None, None).unwrap();
        let cleared = store_clear(&conn, KIND_SESSION_STATE).expect("clear");
        assert_eq!(cleared, 2);
        assert!(store_load(&conn, KIND_SESSION_STATE).unwrap().is_empty());
    }

    #[test]
    fn store_load_returns_newest_records_in_descending_order_when_over_limit() {
        let conn = memory_db();
        let total = LOAD_LIMIT + 5;
        for i in 0..total {
            let ts = 1_000 + i as i64;
            let payload = format!(
                r#"{{"id":"prop_{i}","status":"pending","createdAt":{ts},"ops":[]}}"#
            );
            store_put(&conn, KIND_PROPOSAL, &format!("prop_{i}"), &payload, Some(ts), None)
                .expect("put proposal");
        }
        let loaded = store_load(&conn, KIND_PROPOSAL).expect("load proposals");
        assert_eq!(loaded.len(), LOAD_LIMIT);
        assert_eq!(loaded[0].id, format!("prop_{}", total - 1));
        assert_eq!(loaded[0].updated_at, 1_000 + (total - 1) as i64);
        assert_eq!(loaded[LOAD_LIMIT - 1].id, "prop_5");
        assert!(loaded.windows(2).all(|w| w[0].updated_at >= w[1].updated_at));

        let state_total = LOAD_LIMIT + 3;
        for i in 0..state_total {
            let ts = 2_000 + i as i64;
            store_put(&conn, KIND_SESSION_STATE, &format!("state_{i}"), "{}", Some(ts), None)
                .expect("put state");
        }
        let states = store_load(&conn, KIND_SESSION_STATE).expect("load states");
        assert_eq!(states.len(), LOAD_LIMIT);
        assert_eq!(states[0].id, format!("state_{}", state_total - 1));
        assert_eq!(states[LOAD_LIMIT - 1].id, "state_3");
        assert!(states.windows(2).all(|w| w[0].updated_at >= w[1].updated_at));
    }

    #[test]
    fn rejects_invalid_kind_id_oversize_and_secret_leaks() {
        let conn = memory_db();
        assert!(store_load(&conn, "unknown").is_err());
        assert!(store_put(&conn, "unknown", "id", "{}", None, None).is_err());
        assert!(store_put(&conn, KIND_PROPOSAL, "", "{}", None, None).is_err());
        assert!(store_put(&conn, KIND_PROPOSAL, &"x".repeat(129), "{}", None, None).is_err());
        assert!(store_put(&conn, KIND_PROPOSAL, "ok_id", "", None, None).is_err());
        let huge = format!("{{\"pad\":\"{}\"}}", "y".repeat(MAX_PAYLOAD_BYTES));
        assert!(store_put(&conn, KIND_PROPOSAL, "huge", &huge, None, None).is_err());

        let secret = "sk-testsecret123456";
        let leak = format!("{{\"status\":\"pending\",\"note\":\"oops {}\"}}", secret);
        let err = store_put(&conn, KIND_PROPOSAL, "leaky", &leak, None, Some(secret))
            .expect_err("secret leak must be blocked");
        assert!(err.starts_with("SECRET_LEAK_BLOCKED|"));
        assert!(store_load(&conn, KIND_PROPOSAL).unwrap().is_empty());
    }
}
