//! L3 Localhost-only HTTP/1.1 API Bridge for External AI Agents & selfwork-mcp.
//!
//! Security & Consistency Invariants:
//! - Strictly binds 127.0.0.1 (never 0.0.0.0).
//! - Requires per-session 256-bit OS CSPRNG Bearer token (constant-time comparison).
//! - Persists runtime discovery descriptor to `%APPDATA%\SelfWork\api-runtime.json`.
//! - Enforces optimistic revision locking via `db::save_mindmap_storage_checked` (409 on stale write).
//! - Broadcasts Tauri events (`selfwork://mindmap-external-update`, `selfwork://mindmap-view-command`)
//!   so live React MindMap canvases hot-reload atomically with a single Ctrl+Z Undo checkpoint.

use crate::db::{
    get_db_connection, get_db_path, get_mindmap_revision, get_mindmap_snapshot_by_id,
    insert_mindmap_snapshot, list_agent_audit_logs, list_mindmap_snapshots, query_setting,
    save_mindmap_storage_checked, save_setting, AgentAuditLogItem, MindMapSnapshotItem,
    MINDMAP_STORAGE_SETTING_KEY,
};
use crate::db_portable::get_app_data_dir;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

const DEFAULT_LOCAL_API_PORT: u16 = 17321;
const MAX_HTTP_BODY_BYTES: usize = 32 * 1024 * 1024;
const MAX_CONCURRENT_CONNS: usize = 32;
const MAX_HTTP_HEADERS: usize = 64;
const MAX_HEADER_LINE_BYTES: usize = 8192;
const ALLOWED_SETTINGS_KEYS: &[&str] = &["sw_tasks_storage_v2"];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalApiRuntimeInfo {
    pub host: String,
    pub port: u16,
    pub token: String,
    pub pid: u32,
    pub version: String,
    pub started_at: i64,
    pub read_only: bool,
    pub db_path: String,
    pub runtime_file: String,
    pub revision: i64,
}

pub struct LocalApiHandle {
    pub port: u16,
    pub token: String,
    pub started_at: i64,
    pub read_only: AtomicBool,
    pub active_conns: AtomicUsize,
}

struct ConnGuard<'a>(&'a AtomicUsize);
impl Drop for ConnGuard<'_> {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::Relaxed);
    }
}

static GLOBAL_LOCAL_API: OnceLock<Arc<LocalApiHandle>> = OnceLock::new();

#[cfg(windows)]
#[link(name = "advapi32")]
extern "system" {
    fn SystemFunction036(random_buffer: *mut u8, random_buffer_length: u32) -> u8;
}

fn generate_csprng_token() -> String {
    let mut bytes = [0u8; 32];
    #[cfg(windows)]
    {
        let ok = unsafe { SystemFunction036(bytes.as_mut_ptr(), bytes.len() as u32) };
        if ok == 0 {
            fallback_entropy(&mut bytes);
        }
    }
    #[cfg(not(windows))]
    {
        if let Ok(mut f) = std::fs::File::open("/dev/urandom") {
            if f.read_exact(&mut bytes).is_err() {
                fallback_entropy(&mut bytes);
            }
        } else {
            fallback_entropy(&mut bytes);
        }
    }
    let mut hex = String::with_capacity(64);
    for b in bytes {
        hex.push_str(&format!("{:02x}", b));
    }
    hex
}

fn fallback_entropy(bytes: &mut [u8; 32]) {
    use std::collections::hash_map::RandomState;
    use std::hash::{BuildHasher, Hasher};
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let pid = std::process::id() as u128;
    for chunk in bytes.chunks_mut(8) {
        let mut h = RandomState::new().build_hasher();
        h.write_u128(now);
        h.write_u128(pid);
        let v = h.finish().to_le_bytes();
        for (dst, src) in chunk.iter_mut().zip(v.iter()) {
            *dst = *src;
        }
    }
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff: u8 = 0;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

pub fn get_runtime_file_path() -> PathBuf {
    get_app_data_dir().join("api-runtime.json")
}

/// Rewrite `%APPDATA%\SelfWork\api-runtime.json` so external MCP servers immediately track DB switches.
pub fn refresh_runtime_descriptor() {
    if let Some(handle) = GLOBAL_LOCAL_API.get() {
        write_runtime_descriptor(handle);
    }
}

fn build_runtime_info(handle: &LocalApiHandle) -> LocalApiRuntimeInfo {
    let runtime_path = get_runtime_file_path();
    let rev = get_db_connection()
        .ok()
        .and_then(|c| get_mindmap_revision(&c).ok())
        .unwrap_or(0);
    LocalApiRuntimeInfo {
        host: "127.0.0.1".to_string(),
        port: handle.port,
        token: handle.token.clone(),
        pid: std::process::id(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        started_at: handle.started_at,
        read_only: handle.read_only.load(Ordering::Relaxed),
        db_path: get_db_path().to_string_lossy().to_string(),
        runtime_file: runtime_path.to_string_lossy().to_string(),
        revision: rev,
    }
}

fn write_runtime_descriptor(handle: &LocalApiHandle) {
    let runtime_path = get_runtime_file_path();
    let info = build_runtime_info(handle);
    if let Ok(json_text) = serde_json::to_string_pretty(&info) {
        let tmp_path = runtime_path.with_extension(format!("json.tmp.{}", std::process::id()));
        if std::fs::write(&tmp_path, json_text.as_bytes()).is_ok() {
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = std::fs::set_permissions(&tmp_path, std::fs::Permissions::from_mode(0o600));
            }
            if std::fs::rename(&tmp_path, &runtime_path).is_err() {
                let _ = std::fs::write(&runtime_path, json_text.as_bytes());
                let _ = std::fs::remove_file(&tmp_path);
            }
        }
    }
}

pub fn start_local_api_server(app_handle: AppHandle) -> Result<Arc<LocalApiHandle>, String> {
    if let Some(existing) = GLOBAL_LOCAL_API.get() {
        return Ok(existing.clone());
    }
    let listener = TcpListener::bind(("127.0.0.1", DEFAULT_LOCAL_API_PORT))
        .or_else(|_| TcpListener::bind(("127.0.0.1", 0)))
        .map_err(|e| format!("Local API bind failed: {}", e))?;
    let port = listener
        .local_addr()
        .map_err(|e| format!("Local API addr failed: {}", e))?
        .port();
    let started_at = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64;
    let handle = Arc::new(LocalApiHandle {
        port,
        token: generate_csprng_token(),
        started_at,
        read_only: AtomicBool::new(false),
        active_conns: AtomicUsize::new(0),
    });
    write_runtime_descriptor(&handle);
    let _ = GLOBAL_LOCAL_API.set(handle.clone());

    let worker_handle = handle.clone();
    std::thread::Builder::new()
        .name("selfwork-local-api".to_string())
        .spawn(move || {
            for incoming in listener.incoming() {
                let Ok(mut stream) = incoming else {
                    continue;
                };
                let prev = worker_handle.active_conns.fetch_add(1, Ordering::Relaxed);
                if prev >= MAX_CONCURRENT_CONNS {
                    worker_handle.active_conns.fetch_sub(1, Ordering::Relaxed);
                    write_json_response(
                        &mut stream,
                        503,
                        "Service Unavailable",
                        &json!({ "ok": false, "error": "TOO_MANY_CONNECTIONS" }),
                    );
                    continue;
                }
                let h = worker_handle.clone();
                let app = app_handle.clone();
                if std::thread::Builder::new()
                    .spawn(move || {
                        let _guard = ConnGuard(&h.active_conns);
                        handle_http_connection(stream, &h, &app);
                    })
                    .is_err()
                {
                    worker_handle.active_conns.fetch_sub(1, Ordering::Relaxed);
                }
            }
        })
        .map_err(|e| format!("Local API thread spawn failed: {}", e))?;

    Ok(handle)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoragePutRequest {
    expected_revision: Option<i64>,
    storage: Value,
    snapshot: Option<MindMapSnapshotItem>,
    audit: Option<AgentAuditLogItem>,
    doc_id: Option<String>,
    actor: Option<String>,
    summary: Option<String>,
    view_command: Option<Value>,
}

fn write_json_response(stream: &mut TcpStream, status: u16, reason: &str, body: &Value) {
    let payload = serde_json::to_vec(body).unwrap_or_else(|_| b"{}".to_vec());
    let header = format!(
        "HTTP/1.1 {} {}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\nCache-Control: no-store\r\n\r\n",
        status,
        reason,
        payload.len()
    );
    let _ = stream.write_all(header.as_bytes());
    let _ = stream.write_all(&payload);
    let _ = stream.flush();
}

fn extract_query_param(query: &str, key: &str) -> Option<String> {
    for pair in query.split('&') {
        let mut parts = pair.splitn(2, '=');
        let k = parts.next().unwrap_or("");
        let v = parts.next().unwrap_or("");
        if k == key && !v.is_empty() {
            return Some(percent_decode(v));
        }
    }
    None
}

fn percent_decode(input: &str) -> String {
    let mut out = Vec::with_capacity(input.len());
    let bytes = input.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn parse_byte_range(header: &str, total_len: u64) -> Option<(u64, u64)> {
    let spec = header.trim().strip_prefix("bytes=")?;
    let first = spec.split(',').next()?.trim();
    let (start_s, end_s) = first.split_once('-')?;
    if total_len == 0 {
        return None;
    }
    if start_s.is_empty() {
        let suffix = end_s.trim().parse::<u64>().ok()?;
        if suffix == 0 {
            return None;
        }
        let start = total_len.saturating_sub(suffix);
        return Some((start, total_len - 1));
    }
    let start = start_s.trim().parse::<u64>().ok()?;
    if start >= total_len {
        return None;
    }
    let end = if end_s.trim().is_empty() {
        total_len - 1
    } else {
        end_s.trim().parse::<u64>().ok()?.min(total_len - 1)
    };
    if end < start {
        return None;
    }
    Some((start, end))
}

fn serve_compare_raw_file(
    stream: &mut TcpStream,
    method: &str,
    query: &str,
    range_header: Option<&str>,
) {
    let Some(raw_path) = extract_query_param(query, "path") else {
        write_json_response(stream, 400, "Bad Request", &json!({ "ok": false, "error": "PATH_REQUIRED" }));
        return;
    };
    let (canonical, meta) = match crate::compare_fs::validate_readable_local_file(&raw_path) {
        Ok(res) => res,
        Err(err) => {
            write_json_response(stream, 404, "Not Found", &json!({ "ok": false, "error": err }));
            return;
        }
    };

    let total_len = meta.len();
    let mime = crate::compare_fs::compare_mime_for_path(&canonical);
    let safe_name = canonical
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("preview")
        .replace('"', "_");

    let (status, reason, start, end) = match range_header.and_then(|h| parse_byte_range(h, total_len)) {
        Some((s, e)) => (206u16, "Partial Content", s, e),
        None => (200u16, "OK", 0u64, total_len.saturating_sub(1)),
    };
    let content_len = if total_len == 0 { 0 } else { end - start + 1 };

    let mut header = format!(
        "HTTP/1.1 {} {}\r\nContent-Type: {}\r\nAccept-Ranges: bytes\r\nContent-Length: {}\r\nContent-Disposition: inline; filename=\"{}\"\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Private-Network: true\r\nAccess-Control-Expose-Headers: Accept-Ranges, Content-Length, Content-Range\r\nCache-Control: no-store\r\nConnection: close\r\n",
        status, reason, mime, content_len, safe_name
    );
    if status == 206 {
        header.push_str(&format!("Content-Range: bytes {}-{}/{}\r\n", start, end, total_len));
    }
    header.push_str("\r\n");

    if stream.write_all(header.as_bytes()).is_err() {
        return;
    }
    if method == "HEAD" || content_len == 0 {
        let _ = stream.flush();
        return;
    }

    let Ok(mut file) = std::fs::File::open(&canonical) else {
        return;
    };
    if start > 0 && file.seek(SeekFrom::Start(start)).is_err() {
        return;
    }

    let mut remaining = content_len;
    let mut buf = [0u8; 65536];
    while remaining > 0 {
        let to_read = (remaining as usize).min(buf.len());
        match file.read(&mut buf[..to_read]) {
            Ok(0) => break,
            Ok(n) => {
                if stream.write_all(&buf[..n]).is_err() {
                    break;
                }
                remaining -= n as u64;
            }
            Err(_) => break,
        }
    }
    let _ = stream.flush();
}

fn handle_http_connection(mut stream: TcpStream, handle: &LocalApiHandle, app: &AppHandle) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(10)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(10)));

    let mut reader = BufReader::new(match stream.try_clone() {
        Ok(s) => s,
        Err(_) => return,
    });

    let mut request_line = String::new();
    let req_bytes = reader
        .by_ref()
        .take((MAX_HEADER_LINE_BYTES + 1) as u64)
        .read_line(&mut request_line)
        .unwrap_or(0);
    if req_bytes == 0 {
        return;
    }
    if req_bytes > MAX_HEADER_LINE_BYTES {
        write_json_response(&mut stream, 431, "Request Header Fields Too Large", &json!({ "ok": false, "error": "REQUEST_LINE_TOO_LONG" }));
        return;
    }
    let parts: Vec<&str> = request_line.trim_end().split_whitespace().collect();
    if parts.len() < 2 {
        write_json_response(&mut stream, 400, "Bad Request", &json!({ "ok": false, "error": "BAD_REQUEST_LINE" }));
        return;
    }
    let method = parts[0];
    let target = parts[1];
    let (path, query) = match target.split_once('?') {
        Some((p, q)) => (p, q),
        None => (target, ""),
    };

    let mut content_length: usize = 0;
    let mut auth_header = String::new();
    let mut range_header = String::new();
    let mut header_count: usize = 0;
    let mut line = String::new();
    loop {
        line.clear();
        let n = reader
            .by_ref()
            .take((MAX_HEADER_LINE_BYTES + 1) as u64)
            .read_line(&mut line)
            .unwrap_or(0);
        if n == 0 || line == "\r\n" || line == "\n" {
            break;
        }
        if n > MAX_HEADER_LINE_BYTES {
            write_json_response(&mut stream, 431, "Request Header Fields Too Large", &json!({ "ok": false, "error": "HEADER_LINE_TOO_LONG" }));
            return;
        }
        header_count += 1;
        if header_count > MAX_HTTP_HEADERS {
            write_json_response(&mut stream, 431, "Request Header Fields Too Large", &json!({ "ok": false, "error": "TOO_MANY_HEADERS" }));
            return;
        }
        if let Some((k, v)) = line.split_once(':') {
            let kl = k.trim().to_ascii_lowercase();
            let vt = v.trim();
            if kl == "content-length" {
                match vt.parse::<usize>() {
                    Ok(parsed) => content_length = parsed,
                    Err(_) => {
                        write_json_response(&mut stream, 400, "Bad Request", &json!({ "ok": false, "error": "BAD_CONTENT_LENGTH" }));
                        return;
                    }
                }
            } else if kl == "transfer-encoding" {
                write_json_response(&mut stream, 400, "Bad Request", &json!({ "ok": false, "error": "UNSUPPORTED_TRANSFER_ENCODING" }));
                return;
            } else if kl == "authorization" {
                auth_header = vt.to_string();
            } else if kl == "range" {
                range_header = vt.to_string();
            }
        }
    }

    if method == "OPTIONS" {
        let resp = "HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Private-Network: true\r\nAccess-Control-Allow-Methods: GET, HEAD, POST, PUT, OPTIONS\r\nAccess-Control-Allow-Headers: Range, Authorization, Content-Type\r\nAccess-Control-Max-Age: 86400\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
        let _ = stream.write_all(resp.as_bytes());
        let _ = stream.flush();
        return;
    }

    let expected_auth = format!("Bearer {}", handle.token);
    let header_authed = constant_time_eq(auth_header.as_bytes(), expected_auth.as_bytes());
    let raw_route = (method == "GET" || method == "HEAD") && path == "/api/compare/raw";
    let query_authed = raw_route
        && extract_query_param(query, "token")
            .map(|t| constant_time_eq(t.as_bytes(), handle.token.as_bytes()))
            .unwrap_or(false);
    if !header_authed && !query_authed {
        write_json_response(&mut stream, 401, "Unauthorized", &json!({ "ok": false, "error": "UNAUTHORIZED" }));
        return;
    }

    if raw_route {
        let range_opt = if range_header.is_empty() { None } else { Some(range_header.as_str()) };
        serve_compare_raw_file(&mut stream, method, query, range_opt);
        return;
    }

    if content_length > MAX_HTTP_BODY_BYTES {
        write_json_response(&mut stream, 413, "Payload Too Large", &json!({ "ok": false, "error": "BODY_TOO_LARGE" }));
        return;
    }

    let mut body_buf = vec![0u8; content_length];
    if content_length > 0 && reader.read_exact(&mut body_buf).is_err() {
        write_json_response(&mut stream, 400, "Bad Request", &json!({ "ok": false, "error": "TRUNCATED_BODY" }));
        return;
    }

    // Allow non-destructive viewport focus (`POST /api/v1/view`) even when read-only lock is active
    let is_mutation = method != "GET" && method != "HEAD" && path != "/api/v1/view";
    if is_mutation && handle.read_only.load(Ordering::Relaxed) {
        write_json_response(
            &mut stream,
            403,
            "Forbidden",
            &json!({ "ok": false, "error": "READ_ONLY_MODE" }),
        );
        return;
    }

    match (method, path) {
        ("GET", "/api/v1/health") => {
            let rev = get_db_connection()
                .ok()
                .and_then(|c| get_mindmap_revision(&c).ok())
                .unwrap_or(0);
            write_json_response(
                &mut stream,
                200,
                "OK",
                &json!({
                    "ok": true,
                    "host": "127.0.0.1",
                    "pid": std::process::id(),
                    "port": handle.port,
                    "version": env!("CARGO_PKG_VERSION"),
                    "readOnly": handle.read_only.load(Ordering::Relaxed),
                    "revision": rev,
                    "dbPath": get_db_path().to_string_lossy().to_string(),
                }),
            );
        }
        ("GET", "/api/v1/storage") => match get_db_connection() {
            Ok(conn) => {
                let rev = get_mindmap_revision(&conn).unwrap_or(0);
                let raw = query_setting(&conn, MINDMAP_STORAGE_SETTING_KEY)
                    .ok()
                    .flatten();
                let storage_val: Value = raw
                    .as_deref()
                    .and_then(|s| serde_json::from_str(s).ok())
                    .unwrap_or(Value::Null);
                write_json_response(
                    &mut stream,
                    200,
                    "OK",
                    &json!({
                        "ok": true,
                        "revision": rev,
                        "readOnly": handle.read_only.load(Ordering::Relaxed),
                        "storage": storage_val
                    }),
                );
            }
            Err(err) => {
                write_json_response(&mut stream, 500, "Internal Server Error", &json!({ "ok": false, "error": err }));
            }
        },
        ("PUT", "/api/v1/storage") => {
            let req: StoragePutRequest = match serde_json::from_slice(&body_buf) {
                Ok(v) => v,
                Err(e) => {
                    write_json_response(&mut stream, 400, "Bad Request", &json!({ "ok": false, "error": format!("INVALID_JSON: {}", e) }));
                    return;
                }
            };
            let storage_json = match serde_json::to_string(&req.storage) {
                Ok(s) => s,
                Err(e) => {
                    write_json_response(&mut stream, 400, "Bad Request", &json!({ "ok": false, "error": e.to_string() }));
                    return;
                }
            };
            match get_db_connection() {
                Ok(mut conn) => {
                    let snap_id = req.snapshot.as_ref().map(|s| s.id.clone());
                    match save_mindmap_storage_checked(
                        &mut conn,
                        req.expected_revision,
                        &storage_json,
                        req.snapshot.as_ref(),
                        req.audit.as_ref(),
                    ) {
                        Ok(next_rev) => {
                            let _ = app.emit(
                                "selfwork://mindmap-external-update",
                                json!({
                                    "revision": next_rev,
                                    "docId": req.doc_id,
                                    "actor": req.actor.unwrap_or_else(|| "agent".to_string()),
                                    "summary": req.summary.unwrap_or_else(|| "外部 Agent 已更新思维导图".to_string()),
                                    "viewCommand": req.view_command,
                                }),
                            );
                            write_json_response(
                                &mut stream,
                                200,
                                "OK",
                                &json!({ "ok": true, "revision": next_rev, "snapshotId": snap_id }),
                            );
                        }
                        Err(err) if err.starts_with("REVISION_CONFLICT:") => {
                            let cur = get_mindmap_revision(&conn).unwrap_or(0);
                            write_json_response(
                                &mut stream,
                                409,
                                "Conflict",
                                &json!({ "ok": false, "error": "REVISION_CONFLICT", "currentRevision": cur, "detail": err }),
                            );
                        }
                        Err(err) => {
                            write_json_response(&mut stream, 500, "Internal Server Error", &json!({ "ok": false, "error": err }));
                        }
                    }
                }
                Err(err) => {
                    write_json_response(&mut stream, 500, "Internal Server Error", &json!({ "ok": false, "error": err }));
                }
            }
        }
        ("GET", "/api/v1/snapshots") => match get_db_connection() {
            Ok(conn) => {
                let doc_id = extract_query_param(query, "docId");
                let limit = extract_query_param(query, "limit")
                    .and_then(|s| s.parse::<i64>().ok())
                    .unwrap_or(50);
                match list_mindmap_snapshots(&conn, doc_id.as_deref(), limit) {
                    Ok(snaps) => write_json_response(&mut stream, 200, "OK", &json!({ "ok": true, "snapshots": snaps })),
                    Err(e) => write_json_response(&mut stream, 500, "Internal Server Error", &json!({ "ok": false, "error": e.to_string() })),
                }
            }
            Err(err) => write_json_response(&mut stream, 500, "Internal Server Error", &json!({ "ok": false, "error": err })),
        },
        ("POST", "/api/v1/snapshots") => {
            let snap: MindMapSnapshotItem = match serde_json::from_slice(&body_buf) {
                Ok(v) => v,
                Err(e) => {
                    write_json_response(&mut stream, 400, "Bad Request", &json!({ "ok": false, "error": e.to_string() }));
                    return;
                }
            };
            match get_db_connection() {
                Ok(conn) => match insert_mindmap_snapshot(&conn, &snap) {
                    Ok(_) => write_json_response(&mut stream, 200, "OK", &json!({ "ok": true, "id": snap.id })),
                    Err(e) => write_json_response(&mut stream, 500, "Internal Server Error", &json!({ "ok": false, "error": e.to_string() })),
                },
                Err(err) => write_json_response(&mut stream, 500, "Internal Server Error", &json!({ "ok": false, "error": err })),
            }
        }
        ("GET", p) if p.starts_with("/api/v1/snapshots/") => {
            let id = percent_decode(p.trim_start_matches("/api/v1/snapshots/"));
            match get_db_connection() {
                Ok(conn) => match get_mindmap_snapshot_by_id(&conn, &id) {
                    Ok(Some(snap)) => write_json_response(&mut stream, 200, "OK", &json!({ "ok": true, "snapshot": snap })),
                    Ok(None) => write_json_response(&mut stream, 404, "Not Found", &json!({ "ok": false, "error": "SNAPSHOT_NOT_FOUND" })),
                    Err(e) => write_json_response(&mut stream, 500, "Internal Server Error", &json!({ "ok": false, "error": e.to_string() })),
                },
                Err(err) => write_json_response(&mut stream, 500, "Internal Server Error", &json!({ "ok": false, "error": err })),
            }
        }
        ("GET", "/api/v1/audit") => match get_db_connection() {
            Ok(conn) => {
                let doc_id = extract_query_param(query, "docId");
                let limit = extract_query_param(query, "limit")
                    .and_then(|s| s.parse::<i64>().ok())
                    .unwrap_or(50);
                match list_agent_audit_logs(&conn, doc_id.as_deref(), limit) {
                    Ok(logs) => write_json_response(&mut stream, 200, "OK", &json!({ "ok": true, "logs": logs })),
                    Err(e) => write_json_response(&mut stream, 500, "Internal Server Error", &json!({ "ok": false, "error": e.to_string() })),
                }
            }
            Err(err) => write_json_response(&mut stream, 500, "Internal Server Error", &json!({ "ok": false, "error": err })),
        },
        ("GET", p) if p.starts_with("/api/v1/settings/") => {
            let key = percent_decode(p.trim_start_matches("/api/v1/settings/"));
            if !ALLOWED_SETTINGS_KEYS.contains(&key.as_str()) {
                write_json_response(&mut stream, 403, "Forbidden", &json!({ "ok": false, "error": "SETTING_KEY_NOT_ALLOWED" }));
                return;
            }
            match get_db_connection() {
                Ok(conn) => match query_setting(&conn, &key) {
                    Ok(val) => write_json_response(&mut stream, 200, "OK", &json!({ "ok": true, "key": key, "value": val })),
                    Err(e) => write_json_response(&mut stream, 500, "Internal Server Error", &json!({ "ok": false, "error": e.to_string() })),
                },
                Err(err) => write_json_response(&mut stream, 500, "Internal Server Error", &json!({ "ok": false, "error": err })),
            }
        }
        ("PUT", p) if p.starts_with("/api/v1/settings/") => {
            let key = percent_decode(p.trim_start_matches("/api/v1/settings/"));
            if !ALLOWED_SETTINGS_KEYS.contains(&key.as_str()) {
                write_json_response(&mut stream, 403, "Forbidden", &json!({ "ok": false, "error": "SETTING_KEY_NOT_ALLOWED" }));
                return;
            }
            let body_val: Value = match serde_json::from_slice(&body_buf) {
                Ok(v) => v,
                Err(e) => {
                    write_json_response(&mut stream, 400, "Bad Request", &json!({ "ok": false, "error": format!("INVALID_JSON: {}", e) }));
                    return;
                }
            };
            let Some(val_str) = body_val.get("value").and_then(|v| v.as_str()) else {
                write_json_response(&mut stream, 400, "Bad Request", &json!({ "ok": false, "error": "VALUE_STRING_REQUIRED" }));
                return;
            };
            match get_db_connection() {
                Ok(conn) => match save_setting(&conn, &key, val_str) {
                    Ok(()) => write_json_response(&mut stream, 200, "OK", &json!({ "ok": true, "key": key })),
                    Err(e) => write_json_response(&mut stream, 500, "Internal Server Error", &json!({ "ok": false, "error": e.to_string() })),
                },
                Err(err) => write_json_response(&mut stream, 500, "Internal Server Error", &json!({ "ok": false, "error": err })),
            }
        }
        ("POST", "/api/v1/view") => {
            let payload: Value = serde_json::from_slice(&body_buf).unwrap_or_else(|_| json!({}));
            let _ = app.emit("selfwork://mindmap-view-command", &payload);
            write_json_response(&mut stream, 200, "OK", &json!({ "ok": true }));
        }
        _ => {
            write_json_response(&mut stream, 404, "Not Found", &json!({ "ok": false, "error": "ROUTE_NOT_FOUND" }));
        }
    }
}

#[tauri::command]
pub fn local_api_get_status() -> Result<LocalApiRuntimeInfo, String> {
    let handle = GLOBAL_LOCAL_API
        .get()
        .ok_or_else(|| "LOCAL_API_NOT_STARTED".to_string())?;
    Ok(build_runtime_info(handle))
}

#[tauri::command]
pub fn local_api_set_read_only(read_only: bool) -> Result<LocalApiRuntimeInfo, String> {
    let handle = GLOBAL_LOCAL_API
        .get()
        .ok_or_else(|| "LOCAL_API_NOT_STARTED".to_string())?;
    handle.read_only.store(read_only, Ordering::Relaxed);
    write_runtime_descriptor(handle);
    Ok(build_runtime_info(handle))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_csprng_token_and_constant_time_eq() {
        let t1 = generate_csprng_token();
        let t2 = generate_csprng_token();
        assert_eq!(t1.len(), 64);
        assert_eq!(t2.len(), 64);
        assert_ne!(t1, t2);
        assert!(constant_time_eq(t1.as_bytes(), t1.as_bytes()));
        assert!(!constant_time_eq(t1.as_bytes(), t2.as_bytes()));
    }

    #[test]
    fn test_percent_decode_and_query_extract() {
        assert_eq!(
            extract_query_param("docId=doc%2D1&limit=20", "docId").as_deref(),
            Some("doc-1")
        );
        assert_eq!(extract_query_param("docId=doc-1&limit=20", "limit").as_deref(), Some("20"));
        assert_eq!(extract_query_param("docId=doc-1", "missing"), None);
    }

    #[test]
    fn test_parse_byte_range() {
        assert_eq!(parse_byte_range("bytes=0-99", 500), Some((0, 99)));
        assert_eq!(parse_byte_range("bytes=100-", 500), Some((100, 499)));
        assert_eq!(parse_byte_range("bytes=-50", 500), Some((450, 499)));
        assert_eq!(parse_byte_range("bytes=600-700", 500), None);
    }
}
