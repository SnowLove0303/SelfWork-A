//! L3 Docs AI Gateway Adapter.
//! Owns provider configuration, OS-protected credential storage (Windows DPAPI),
//! model listing, connectivity test and OpenAI-compatible streaming chat with
//! cancellation. Pure SSE/tool-call accumulation and error classification live
//! in testable helper structs in this module; zero UI prose/domain literals.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::ipc::Channel;

use crate::db::{get_db_connection, query_setting, save_setting};

const SETTING_KEY: &str = "docs_ai_config_v1";
const DEFAULT_BASE_URL: &str = "https://opencode.ai/zen/go/v1";
const DEFAULT_PROVIDER_PRESET: &str = "opencode_go";
const DEFAULT_LANGUAGE: &str = "zh-CN";
const CREDENTIAL_FILE_NAME: &str = "ai-credentials.bin";
const CREDENTIAL_DIR_NAME: &str = "SelfWork";
const MAX_KEY_LEN: usize = 4096;
const MAX_MODEL_LEN: usize = 200;
const MAX_BASE_URL_LEN: usize = 512;
const ERROR_BODY_LIMIT: usize = 4096;
const CANCEL_POLL_MS: u64 = 120;
const OPENCODE_SESSION_HEADER: &str = "x-opencode-session";
const PROCESS_SESSION_ID_PREFIX: &str = "selfwork-";

fn process_session_id() -> &'static String {
    static PROCESS_SESSION_ID: OnceLock<String> = OnceLock::new();
    PROCESS_SESSION_ID.get_or_init(|| {
        format!("{}{}", PROCESS_SESSION_ID_PREFIX, std::process::id())
    })
}

fn sanitize_session_id(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 128 || trimmed.chars().any(|c| c.is_control()) {
        return None;
    }
    Some(trimmed.to_string())
}

fn resolve_opencode_session_id(base_url: &str, explicit: Option<&str>) -> Option<String> {
    let lower = base_url.to_ascii_lowercase();
    if !lower.contains("opencode.ai") {
        return None;
    }
    explicit
        .and_then(sanitize_session_id)
        .or_else(|| Some(process_session_id().clone()))
}

fn apply_opencode_session_header(
    mut req: reqwest::RequestBuilder,
    cfg: &StoredAiConfig,
    explicit: Option<&str>,
) -> reqwest::RequestBuilder {
    if let Some(session_id) = resolve_opencode_session_id(&cfg.base_url, explicit) {
        req = req.header(OPENCODE_SESSION_HEADER, session_id);
    }
    req
}

fn default_provider_preset() -> String {
    DEFAULT_PROVIDER_PRESET.to_string()
}
fn default_base_url() -> String {
    DEFAULT_BASE_URL.to_string()
}
fn default_language() -> String {
    DEFAULT_LANGUAGE.to_string()
}
fn default_temperature() -> f32 {
    0.4
}
fn default_max_tokens() -> u32 {
    8192
}
fn default_timeout_ms() -> u64 {
    60000
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredAiConfig {
    #[serde(default = "default_provider_preset")]
    pub provider_preset: String,
    #[serde(default = "default_base_url")]
    pub base_url: String,
    #[serde(default)]
    pub model: String,
    #[serde(default = "default_temperature")]
    pub temperature: f32,
    #[serde(default = "default_max_tokens")]
    pub max_tokens: u32,
    #[serde(default = "default_timeout_ms")]
    pub timeout_ms: u64,
    #[serde(default)]
    pub auto_apply_low_risk: bool,
    #[serde(default = "default_language")]
    pub default_language: String,
}

impl Default for StoredAiConfig {
    fn default() -> Self {
        Self {
            provider_preset: default_provider_preset(),
            base_url: default_base_url(),
            model: String::new(),
            temperature: default_temperature(),
            max_tokens: default_max_tokens(),
            timeout_ms: default_timeout_ms(),
            auto_apply_low_risk: false,
            default_language: default_language(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiPublicConfig {
    pub provider_preset: String,
    pub base_url: String,
    pub model: String,
    pub has_api_key: bool,
    pub temperature: f32,
    pub max_tokens: u32,
    pub timeout_ms: u64,
    pub auto_apply_low_risk: bool,
    pub default_language: String,
}

impl From<&StoredAiConfig> for AiPublicConfig {
    fn from(c: &StoredAiConfig) -> Self {
        Self {
            provider_preset: c.provider_preset.clone(),
            base_url: c.base_url.clone(),
            model: c.model.clone(),
            has_api_key: has_stored_key(),
            temperature: c.temperature,
            max_tokens: c.max_tokens,
            timeout_ms: c.timeout_ms,
            auto_apply_low_risk: c.auto_apply_low_risk,
            default_language: c.default_language.clone(),
        }
    }
}

/// Write-only input; intentionally has no Debug derive so a key cannot be logged accidentally.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiConfigInput {
    pub provider_preset: Option<String>,
    pub base_url: Option<String>,
    pub model: Option<String>,
    pub temperature: Option<f32>,
    pub max_tokens: Option<u32>,
    pub timeout_ms: Option<u64>,
    pub auto_apply_low_risk: Option<bool>,
    pub default_language: Option<String>,
    pub api_key: Option<String>,
    pub clear_api_key: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiModelInfo {
    pub id: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiConnectionTestResult {
    pub ok: bool,
    pub status: Option<u16>,
    pub latency_ms: u64,
    pub model_count: usize,
    pub sample_models: Vec<String>,
    pub error_code: Option<String>,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChatRequest {
    pub model: Option<String>,
    pub messages: Vec<Value>,
    pub tools: Option<Vec<Value>>,
    pub temperature: Option<f32>,
    pub max_tokens: Option<u32>,
    #[serde(default)]
    pub session_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AiToolCallOut {
    pub id: String,
    pub name: String,
    pub arguments: String,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AiAssistantMessage {
    pub content: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reasoning: Option<String>,
    pub tool_calls: Vec<AiToolCallOut>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type")]
pub enum AiStreamEvent {
    #[serde(rename = "delta")]
    Delta {
        #[serde(rename = "requestId")]
        request_id: String,
        content: String,
    },
    #[serde(rename = "reasoning")]
    Reasoning {
        #[serde(rename = "requestId")]
        request_id: String,
        content: String,
    },
    #[serde(rename = "tool_progress")]
    ToolProgress {
        #[serde(rename = "requestId")]
        request_id: String,
        index: usize,
        name: String,
        #[serde(rename = "argBytes")]
        arg_bytes: usize,
    },
    #[serde(rename = "done")]
    Done {
        #[serde(rename = "requestId")]
        request_id: String,
        message: AiAssistantMessage,
        #[serde(rename = "finishReason")]
        finish_reason: Option<String>,
    },
    #[serde(rename = "error")]
    Error {
        #[serde(rename = "requestId")]
        request_id: String,
        code: String,
        message: String,
        retryable: bool,
    },
}

pub fn encode_gateway_error(code: &str, message: &str) -> String {
    format!("{}|{}", code, message)
}

// ==================== Pure Protocol Helpers (Tested) ====================

/// Normalize and validate an OpenAI-compatible base URL.
pub fn normalize_base_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_end_matches('/').to_string();
    if trimmed.is_empty() {
        return Err(encode_gateway_error(
            "invalid_input",
            "Base URL 不能为空",
        ));
    }
    if trimmed.len() > MAX_BASE_URL_LEN {
        return Err(encode_gateway_error("invalid_input", "Base URL 过长"));
    }
    if trimmed
        .chars()
        .any(|c| c.is_control() || c.is_whitespace())
    {
        return Err(encode_gateway_error(
            "invalid_input",
            "Base URL 不能包含空白或控制字符",
        ));
    }
    let parsed = reqwest::Url::parse(&trimmed)
        .map_err(|_| encode_gateway_error("invalid_input", "Base URL 格式无效"))?;
    match parsed.scheme() {
        "http" | "https" => {}
        _ => {
            return Err(encode_gateway_error(
                "invalid_input",
                "Base URL 仅支持 http/https",
            ))
        }
    }
    if parsed.host_str().map(|h| h.is_empty()).unwrap_or(true) {
        return Err(encode_gateway_error("invalid_input", "Base URL 缺少主机名"));
    }
    Ok(trimmed)
}

/// Redact a known secret plus common bearer/sk- token shapes from arbitrary text.
pub fn redact_secret(text: &str, secret: &str) -> String {
    let mut out = text.to_string();
    if !secret.is_empty() {
        out = out.replace(secret, "***");
    }
    // Scrub residual bearer tokens and sk-* style tokens without regex dependency.
    let mut scrubbed = String::with_capacity(out.len());
    for token in out.split_inclusive(|c: char| c.is_whitespace() || matches!(c, '"' | '\'' | ',' | ')' | ']' | '}')) {
        let stripped = token.trim_end_matches(|c: char| c.is_whitespace() || matches!(c, '"' | '\'' | ',' | ')' | ']' | '}'));
        let tail = &token[stripped.len()..];
        if stripped.starts_with("sk-") && stripped.len() >= 10 {
            scrubbed.push_str("sk-***");
        } else if stripped.to_ascii_lowercase().starts_with("bearer") && stripped.len() > 10 {
            scrubbed.push_str("Bearer ***");
        } else {
            scrubbed.push_str(stripped);
        }
        scrubbed.push_str(tail);
    }
    let trimmed_len = 600usize;
    if scrubbed.chars().count() > trimmed_len {
        let cut: String = scrubbed.chars().take(trimmed_len).collect();
        format!("{}…", cut)
    } else {
        scrubbed
    }
}

fn extract_provider_message(body: &str) -> String {
    if let Ok(v) = serde_json::from_str::<Value>(body) {
        if let Some(msg) = v
            .pointer("/error/message")
            .and_then(|x| x.as_str())
            .or_else(|| v.pointer("/message").and_then(|x| x.as_str()))
            .or_else(|| v.pointer("/error").and_then(|x| x.as_str()))
        {
            return msg.to_string();
        }
    }
    body.lines().next().unwrap_or("").trim().to_string()
}

/// Map HTTP status + body into (code, message, retryable) with secret redaction.
pub fn classify_http_error(status: u16, body: &str, secret: &str) -> (String, String, bool) {
    let raw_msg = extract_provider_message(body);
    let safe_msg = if raw_msg.is_empty() {
        format!("Provider HTTP {}", status)
    } else {
        redact_secret(&raw_msg, secret)
    };
    let (code, retryable) = match status {
        400 | 422 => ("invalid_request", false),
        401 | 403 => ("auth_failed", false),
        404 => ("model_not_found", false),
        408 => ("timeout", true),
        429 => ("rate_limited", true),
        500..=599 => ("provider_error", true),
        _ => ("provider_error", false),
    };
    (code.to_string(), safe_msg, retryable)
}

#[derive(Debug, Clone)]
pub enum AccumEvent {
    Delta(String),
    Reasoning(String),
    ToolProgress {
        index: usize,
        name: String,
        arg_bytes: usize,
    },
    Done {
        message: AiAssistantMessage,
        finish_reason: Option<String>,
    },
    Error {
        code: String,
        message: String,
        retryable: bool,
    },
}

#[derive(Debug, Default)]
struct ToolCallAcc {
    id: String,
    name: String,
    arguments: String,
    last_reported_bytes: usize,
    reported_name: bool,
}

/// Stateful SSE / OpenAI-compatible chunk accumulator (pure, no IO).
#[derive(Debug, Default)]
pub struct StreamAccumulator {
    buffer: String,
    content: String,
    reasoning: String,
    tool_calls: BTreeMap<usize, ToolCallAcc>,
    finish_reason: Option<String>,
    finished: bool,
}

impl StreamAccumulator {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn is_finished(&self) -> bool {
        self.finished
    }

    fn build_done(&mut self, finish_reason: Option<String>) -> AccumEvent {
        self.finished = true;
        let tool_calls = self
            .tool_calls
            .iter()
            .map(|(idx, t)| AiToolCallOut {
                id: if t.id.is_empty() {
                    format!("call_{}", idx)
                } else {
                    t.id.clone()
                },
                name: t.name.clone(),
                arguments: t.arguments.clone(),
            })
            .collect();
        let reasoning = if self.reasoning.is_empty() {
            None
        } else {
            Some(self.reasoning.clone())
        };
        AccumEvent::Done {
            message: AiAssistantMessage {
                content: self.content.clone(),
                reasoning,
                tool_calls,
            },
            finish_reason,
        }
    }

    fn apply_chunk_value(&mut self, v: &Value, events: &mut Vec<AccumEvent>) {
        if let Some(err) = v.get("error") {
            let msg = err
                .get("message")
                .and_then(|x| x.as_str())
                .unwrap_or("Provider stream error");
            events.push(AccumEvent::Error {
                code: "provider_error".to_string(),
                message: redact_secret(msg, ""),
                retryable: true,
            });
            return;
        }
        let Some(choice) = v
            .get("choices")
            .and_then(|c| c.as_array())
            .and_then(|arr| arr.first())
        else {
            return;
        };
        if let Some(fr) = choice.get("finish_reason").and_then(|x| x.as_str()) {
            self.finish_reason = Some(fr.to_string());
        }
        let Some(delta) = choice.get("delta").or_else(|| choice.get("message")) else {
            return;
        };
        if let Some(content) = delta.get("content").and_then(|x| x.as_str()) {
            if !content.is_empty() {
                self.content.push_str(content);
                events.push(AccumEvent::Delta(content.to_string()));
            }
        }
        let reasoning_piece = delta
            .get("reasoning_content")
            .and_then(|x| x.as_str())
            .or_else(|| delta.get("reasoning").and_then(|x| x.as_str()));
        if let Some(reasoning) = reasoning_piece {
            if !reasoning.is_empty() {
                self.reasoning.push_str(reasoning);
                events.push(AccumEvent::Reasoning(reasoning.to_string()));
            }
        }
        if let Some(calls) = delta.get("tool_calls").and_then(|x| x.as_array()) {
            for (pos, call) in calls.iter().enumerate() {
                let idx = call
                    .get("index")
                    .and_then(|x| x.as_u64())
                    .map(|n| n as usize)
                    .unwrap_or(pos);
                let entry = self.tool_calls.entry(idx).or_default();
                if let Some(id) = call.get("id").and_then(|x| x.as_str()) {
                    if !id.is_empty() {
                        entry.id = id.to_string();
                    }
                }
                if let Some(func) = call.get("function") {
                    let mut name_updated = false;
                    if let Some(name) = func.get("name").and_then(|x| x.as_str()) {
                        if !name.is_empty() {
                            entry.name.push_str(name);
                            name_updated = true;
                        }
                    }
                    if let Some(args) = func.get("arguments").and_then(|x| x.as_str()) {
                        entry.arguments.push_str(args);
                    }
                    let arg_bytes = entry.arguments.len();
                    let delta_bytes = arg_bytes.saturating_sub(entry.last_reported_bytes);
                    if !entry.name.is_empty()
                        && ((!entry.reported_name && name_updated) || delta_bytes >= 128)
                    {
                        entry.reported_name = true;
                        entry.last_reported_bytes = arg_bytes;
                        events.push(AccumEvent::ToolProgress {
                            index: idx,
                            name: entry.name.clone(),
                            arg_bytes,
                        });
                    }
                }
            }
        }
    }

    fn process_line(&mut self, line: &str, events: &mut Vec<AccumEvent>) {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with(':') {
            return;
        }
        let data = match trimmed.strip_prefix("data:") {
            Some(rest) => rest.trim(),
            None => return,
        };
        if data == "[DONE]" {
            if !self.finished {
                let ev = self.build_done(self.finish_reason.clone());
                events.push(ev);
            }
            return;
        }
        if let Ok(v) = serde_json::from_str::<Value>(data) {
            self.apply_chunk_value(&v, events);
        }
    }

    /// Feed a text chunk; returns zero or more incremental events.
    pub fn push(&mut self, chunk: &str) -> Vec<AccumEvent> {
        let mut events = Vec::new();
        self.buffer.push_str(chunk);
        while let Some(pos) = self.buffer.find('\n') {
            let line: String = self.buffer.drain(..=pos).collect();
            let line = line.trim_end_matches(['\r', '\n']);
            self.process_line(line, &mut events);
        }
        events
    }

    /// Finalize at EOF (or cancellation/finish_reason without `[DONE]`).
    pub fn finish(&mut self, finish_reason: Option<String>) -> Option<AccumEvent> {
        if self.finished {
            return None;
        }
        let leftover = std::mem::take(&mut self.buffer);
        let mut events = Vec::new();
        if !leftover.trim().is_empty() {
            self.process_line(&leftover, &mut events);
        }
        if let Some(ev) = events.into_iter().last() {
            if matches!(ev, AccumEvent::Done { .. }) {
                return Some(ev);
            }
        }
        if self.finished {
            return None;
        }
        let fr = finish_reason.or_else(|| self.finish_reason.clone());
        Some(self.build_done(fr))
    }

    /// Parse a non-streaming JSON chat completion body into Done/Error events.
    pub fn from_non_stream_json(body: &str) -> Option<AccumEvent> {
        let v: Value = serde_json::from_str(body).ok()?;
        if let Some(err) = v.get("error") {
            let msg = err
                .get("message")
                .and_then(|x| x.as_str())
                .unwrap_or("Provider error");
            return Some(AccumEvent::Error {
                code: "provider_error".to_string(),
                message: redact_secret(msg, ""),
                retryable: true,
            });
        }
        let choice = v.pointer("/choices/0")?;
        let msg = choice.get("message")?;
        let content = msg
            .get("content")
            .and_then(|x| x.as_str())
            .unwrap_or("")
            .to_string();
        let reasoning = msg
            .get("reasoning_content")
            .and_then(|x| x.as_str())
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string());
        let mut tool_calls = Vec::new();
        if let Some(calls) = msg.get("tool_calls").and_then(|x| x.as_array()) {
            for (i, call) in calls.iter().enumerate() {
                let id = call
                    .get("id")
                    .and_then(|x| x.as_str())
                    .filter(|s| !s.is_empty())
                    .map(|s| s.to_string())
                    .unwrap_or_else(|| format!("call_{}", i));
                let name = call
                    .pointer("/function/name")
                    .and_then(|x| x.as_str())
                    .unwrap_or("")
                    .to_string();
                let arguments = call
                    .pointer("/function/arguments")
                    .and_then(|x| x.as_str())
                    .unwrap_or("")
                    .to_string();
                tool_calls.push(AiToolCallOut {
                    id,
                    name,
                    arguments,
                });
            }
        }
        Some(AccumEvent::Done {
            message: AiAssistantMessage {
                content,
                reasoning,
                tool_calls,
            },
            finish_reason: choice
                .get("finish_reason")
                .and_then(|x| x.as_str())
                .map(|s| s.to_string()),
        })
    }
}

// ==================== Credential Storage (DPAPI on Windows) ====================

fn credential_path() -> Result<PathBuf, String> {
    #[cfg(windows)]
    let base = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .or_else(|| {
            std::env::var_os("USERPROFILE").map(|p| {
                PathBuf::from(p)
                    .join("AppData")
                    .join("Roaming")
            })
        });
    #[cfg(not(windows))]
    let base = std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|p| PathBuf::from(p).join(".local").join("share")));
    let base = base.ok_or_else(|| {
        encode_gateway_error(
            "credential_store_unavailable",
            "无法定位系统凭据目录",
        )
    })?;
    Ok(base.join(CREDENTIAL_DIR_NAME).join(CREDENTIAL_FILE_NAME))
}

#[cfg(windows)]
fn protect_secret(plain: &[u8]) -> Result<Vec<u8>, String> {
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{CryptProtectData, CRYPT_INTEGER_BLOB};
    let mut input = CRYPT_INTEGER_BLOB {
        cbData: plain.len() as u32,
        pbData: plain.as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: std::ptr::null_mut(),
    };
    let ok = unsafe {
        CryptProtectData(
            &mut input,
            std::ptr::null(),
            std::ptr::null(),
            std::ptr::null(),
            std::ptr::null(),
            0,
            &mut output,
        )
    };
    if ok == 0 {
        return Err(encode_gateway_error(
            "credential_protect_failed",
            "系统凭据加密失败",
        ));
    }
    let data = unsafe { std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec() };
    unsafe {
        LocalFree(output.pbData as *mut core::ffi::c_void);
    }
    Ok(data)
}

#[cfg(windows)]
fn unprotect_secret(encrypted: &[u8]) -> Result<Vec<u8>, String> {
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{CryptUnprotectData, CRYPT_INTEGER_BLOB};
    let mut input = CRYPT_INTEGER_BLOB {
        cbData: encrypted.len() as u32,
        pbData: encrypted.as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: std::ptr::null_mut(),
    };
    let ok = unsafe {
        CryptUnprotectData(
            &mut input,
            std::ptr::null_mut(),
            std::ptr::null(),
            std::ptr::null(),
            std::ptr::null(),
            0,
            &mut output,
        )
    };
    if ok == 0 {
        return Err(encode_gateway_error(
            "credential_unprotect_failed",
            "系统凭据解密失败",
        ));
    }
    let data = unsafe { std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec() };
    unsafe {
        LocalFree(output.pbData as *mut core::ffi::c_void);
    }
    Ok(data)
}

#[cfg(not(windows))]
fn protect_secret(plain: &[u8]) -> Result<Vec<u8>, String> {
    // Non-Windows fallback: restricted-permission file storage (no fake crypto).
    Ok(plain.to_vec())
}

#[cfg(not(windows))]
fn unprotect_secret(encrypted: &[u8]) -> Result<Vec<u8>, String> {
    Ok(encrypted.to_vec())
}

fn write_key_file(plain_key: &str) -> Result<(), String> {
    let path = credential_path()?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|_| {
            encode_gateway_error("credential_store_failed", "无法创建凭据目录")
        })?;
    }
    let encrypted = protect_secret(plain_key.as_bytes())?;
    let tmp = path.with_extension("bin.tmp");
    fs::write(&tmp, &encrypted)
        .map_err(|_| encode_gateway_error("credential_store_failed", "写入凭据失败"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&tmp, fs::Permissions::from_mode(0o600));
    }
    if path.exists() {
        let _ = fs::remove_file(&path);
    }
    fs::rename(&tmp, &path)
        .map_err(|_| encode_gateway_error("credential_store_failed", "保存凭据失败"))?;
    Ok(())
}

fn remove_key_file() -> Result<(), String> {
    let path = credential_path()?;
    if path.exists() {
        fs::remove_file(&path).map_err(|_| {
            encode_gateway_error("credential_store_failed", "清除凭据失败")
        })?;
    }
    Ok(())
}

fn has_stored_key() -> bool {
    credential_path()
        .ok()
        .map(|p| p.exists() && fs::metadata(&p).map(|m| m.len() > 0).unwrap_or(false))
        .unwrap_or(false)
}

fn read_stored_key() -> Result<String, String> {
    let path = credential_path()?;
    if !path.exists() {
        return Err(encode_gateway_error("missing_api_key", "未配置 API Key"));
    }
    let encrypted = fs::read(&path)
        .map_err(|_| encode_gateway_error("credential_store_failed", "读取凭据失败"))?;
    if encrypted.is_empty() {
        return Err(encode_gateway_error("missing_api_key", "未配置 API Key"));
    }
    let plain = unprotect_secret(&encrypted)?;
    String::from_utf8(plain)
        .map_err(|_| encode_gateway_error("credential_corrupted", "凭据内容无效"))
}

// ==================== Config Persistence ====================

fn load_stored_config() -> Result<StoredAiConfig, String> {
    let conn = get_db_connection().map_err(|e| encode_gateway_error("config_load_failed", &e))?;
    let raw = query_setting(&conn, SETTING_KEY)
        .map_err(|e| encode_gateway_error("config_load_failed", &e.to_string()))?;
    if let Some(text) = raw {
        if let Ok(mut cfg) = serde_json::from_str::<StoredAiConfig>(&text) {
            if cfg.base_url.trim().is_empty() {
                cfg.base_url = default_base_url();
            }
            if cfg.provider_preset.trim().is_empty() {
                cfg.provider_preset = default_provider_preset();
            }
            return Ok(cfg);
        }
    }
    Ok(StoredAiConfig::default())
}

fn persist_stored_config(cfg: &StoredAiConfig) -> Result<(), String> {
    let conn = get_db_connection().map_err(|e| encode_gateway_error("config_save_failed", &e))?;
    let text = serde_json::to_string(cfg)
        .map_err(|e| encode_gateway_error("config_save_failed", &e.to_string()))?;
    save_setting(&conn, SETTING_KEY, &text)
        .map_err(|e| encode_gateway_error("config_save_failed", &e.to_string()))
}

fn sanitize_config_into(
    base: StoredAiConfig,
    input: AiConfigInput,
) -> Result<(StoredAiConfig, Option<String>, bool), String> {
    let mut next = base;
    if let Some(preset) = input.provider_preset {
        let p = preset.trim();
        if p.is_empty() || p.len() > 64 {
            return Err(encode_gateway_error("invalid_input", "供应商预设无效"));
        }
        next.provider_preset = p.to_string();
    }
    if let Some(url) = input.base_url {
        next.base_url = normalize_base_url(&url)?;
    }
    if let Some(model) = input.model {
        let m = model.trim();
        if m.len() > MAX_MODEL_LEN || m.chars().any(|c| c.is_control()) {
            return Err(encode_gateway_error("invalid_input", "模型 ID 无效"));
        }
        next.model = m.to_string();
    }
    if let Some(temp) = input.temperature {
        if !temp.is_finite() {
            return Err(encode_gateway_error("invalid_input", "temperature 必须是数字"));
        }
        next.temperature = temp.clamp(0.0, 2.0);
    }
    if let Some(max_tokens) = input.max_tokens {
        next.max_tokens = max_tokens.clamp(64, 32768);
    }
    if let Some(timeout_ms) = input.timeout_ms {
        next.timeout_ms = timeout_ms.clamp(2000, 300_000);
    }
    if let Some(auto) = input.auto_apply_low_risk {
        next.auto_apply_low_risk = auto;
    }
    if let Some(lang) = input.default_language {
        let l = lang.trim();
        if !l.is_empty() && l.len() <= 32 {
            next.default_language = l.to_string();
        }
    }
    let mut new_key: Option<String> = None;
    if let Some(api_key) = input.api_key {
        let trimmed = api_key.trim();
        if !trimmed.is_empty() {
            if trimmed.len() > MAX_KEY_LEN || trimmed.chars().any(|c| c.is_control()) {
                return Err(encode_gateway_error("invalid_input", "API Key 格式无效"));
            }
            new_key = Some(trimmed.to_string());
        }
    }
    let clear_key = input.clear_api_key.unwrap_or(false);
    Ok((next, new_key, clear_key))
}

// ==================== HTTP Provider Calls ====================

fn build_http_client(timeout_ms: u64) -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .connect_timeout(Duration::from_millis(timeout_ms.min(15_000)))
        .build()
        .map_err(|e| encode_gateway_error("network_error", &e.to_string()))
}

async fn fetch_models_with_config(
    cfg: &StoredAiConfig,
    key: &str,
) -> Result<(Vec<String>, Option<u16>), (String, String, bool, Option<u16>)> {
    let client = build_http_client(cfg.timeout_ms.min(20_000))
        .map_err(|e| parse_encoded_err(&e))?;
    let url = format!("{}/models", cfg.base_url.trim_end_matches('/'));
    let timeout = Duration::from_millis(cfg.timeout_ms.min(20_000));
    let mut cmd_req = client.get(&url).bearer_auth(key).header("Accept", "application/json");
    cmd_req = apply_opencode_session_header(cmd_req, cfg, None);
    let fut = cmd_req.send();
    let resp = match tokio::time::timeout(timeout, fut).await {
        Err(_) => {
            return Err((
                "timeout".to_string(),
                "模型列表请求超时".to_string(),
                true,
                None,
            ))
        }
        Ok(Err(e)) => {
            let code = if e.is_timeout() { "timeout" } else { "network_error" };
            return Err((
                code.to_string(),
                redact_secret(&e.to_string(), key),
                true,
                None,
            ));
        }
        Ok(Ok(r)) => r,
    };
    let status = resp.status();
    let status_u16 = status.as_u16();
    if !status.is_success() {
        let body = read_body_limited(resp, ERROR_BODY_LIMIT).await.unwrap_or_default();
        let (code, msg, retry) = classify_http_error(status_u16, &body, key);
        return Err((code, msg, retry, Some(status_u16)));
    }
    let body = read_body_limited(resp, 512 * 1024)
        .await
        .map_err(|e| ("network_error".to_string(), e, true, Some(status_u16)))?;
    let value: Value = serde_json::from_str(&body).map_err(|_| {
        (
            "invalid_response".to_string(),
            "模型列表响应不是有效 JSON".to_string(),
            false,
            Some(status_u16),
        )
    })?;
    let mut ids: Vec<String> = Vec::new();
    if let Some(arr) = value.get("data").and_then(|x| x.as_array()) {
        for item in arr {
            if let Some(id) = item.get("id").and_then(|x| x.as_str()) {
                if !id.trim().is_empty() && !ids.iter().any(|existing| existing == id) {
                    ids.push(id.to_string());
                }
            }
        }
    } else if let Some(arr) = value.get("models").and_then(|x| x.as_array()) {
        for item in arr {
            if let Some(id) = item
                .get("id")
                .or_else(|| item.get("name"))
                .and_then(|x| x.as_str())
            {
                if !id.trim().is_empty() && !ids.iter().any(|existing| existing == id) {
                    ids.push(id.to_string());
                }
            }
        }
    }
    Ok((ids, Some(status_u16)))
}

fn parse_encoded_err(encoded: &str) -> (String, String, bool, Option<u16>) {
    let mut parts = encoded.splitn(2, '|');
    let code = parts.next().unwrap_or("provider_error").to_string();
    let msg = parts.next().unwrap_or("").to_string();
    let retryable = matches!(code.as_str(), "timeout" | "network_error" | "provider_error" | "rate_limited");
    (code, msg, retryable, None)
}

async fn read_body_limited(mut resp: reqwest::Response, limit: usize) -> Result<String, String> {
    let mut out: Vec<u8> = Vec::new();
    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| redact_secret(&e.to_string(), ""))?
    {
        out.extend_from_slice(&chunk);
        if out.len() >= limit {
            out.truncate(limit);
            break;
        }
    }
    Ok(String::from_utf8_lossy(&out).to_string())
}

// ==================== Tauri Commands ====================

#[tauri::command]
pub async fn ai_get_config() -> Result<AiPublicConfig, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let cfg = load_stored_config()?;
        Ok(AiPublicConfig::from(&cfg))
    })
    .await
    .map_err(|e| encode_gateway_error("internal_error", &e.to_string()))?
}

#[tauri::command]
pub async fn ai_save_config(input: AiConfigInput) -> Result<AiPublicConfig, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let base = load_stored_config()?;
        let (next, new_key, clear_key) = sanitize_config_into(base, input)?;
        if clear_key {
            remove_key_file()?;
        }
        if let Some(key) = new_key {
            write_key_file(&key)?;
        }
        persist_stored_config(&next)?;
        Ok(AiPublicConfig::from(&next))
    })
    .await
    .map_err(|e| encode_gateway_error("internal_error", &e.to_string()))?
}

#[tauri::command]
pub async fn ai_list_models() -> Result<Vec<AiModelInfo>, String> {
    let cfg = tauri::async_runtime::spawn_blocking(load_stored_config)
        .await
        .map_err(|e| encode_gateway_error("internal_error", &e.to_string()))??;
    let key = tauri::async_runtime::spawn_blocking(read_stored_key)
        .await
        .map_err(|e| encode_gateway_error("internal_error", &e.to_string()))??;
    let (ids, _) = fetch_models_with_config(&cfg, &key)
        .await
        .map_err(|(code, msg, _, _)| encode_gateway_error(&code, &msg))?;
    Ok(ids.into_iter().map(|id| AiModelInfo { id }).collect())
}

#[tauri::command]
pub async fn ai_test_connection() -> Result<AiConnectionTestResult, String> {
    let cfg = tauri::async_runtime::spawn_blocking(load_stored_config)
        .await
        .map_err(|e| encode_gateway_error("internal_error", &e.to_string()))??;
    let key = match tauri::async_runtime::spawn_blocking(read_stored_key).await {
        Ok(Ok(k)) => k,
        Ok(Err(e)) => {
            let (code, msg, _, _) = parse_encoded_err(&e);
            return Ok(AiConnectionTestResult {
                ok: false,
                status: None,
                latency_ms: 0,
                model_count: 0,
                sample_models: vec![],
                error_code: Some(code),
                message: Some(msg),
            });
        }
        Err(e) => return Err(encode_gateway_error("internal_error", &e.to_string())),
    };
    let started = Instant::now();
    match fetch_models_with_config(&cfg, &key).await {
        Ok((ids, status)) => {
            let sample = ids.iter().take(8).cloned().collect();
            Ok(AiConnectionTestResult {
                ok: true,
                status,
                latency_ms: started.elapsed().as_millis() as u64,
                model_count: ids.len(),
                sample_models: sample,
                error_code: None,
                message: None,
            })
        }
        Err((code, msg, _, status)) => Ok(AiConnectionTestResult {
            ok: false,
            status,
            latency_ms: started.elapsed().as_millis() as u64,
            model_count: 0,
            sample_models: vec![],
            error_code: Some(code),
            message: Some(msg),
        }),
    }
}

fn cancel_registry() -> &'static Mutex<HashMap<String, Arc<AtomicBool>>> {
    static REGISTRY: OnceLock<Mutex<HashMap<String, Arc<AtomicBool>>>> = OnceLock::new();
    REGISTRY.get_or_init(|| Mutex::new(HashMap::new()))
}

#[tauri::command]
pub fn ai_cancel_stream(request_id: String) -> Result<bool, String> {
    let registry = cancel_registry()
        .lock()
        .map_err(|_| encode_gateway_error("internal_error", "取消表锁定失败"))?;
    if let Some(flag) = registry.get(&request_id) {
        flag.store(true, Ordering::SeqCst);
        return Ok(true);
    }
    Ok(false)
}

fn emit_event(channel: &Channel<AiStreamEvent>, event: AiStreamEvent) -> Result<(), String> {
    channel
        .send(event)
        .map_err(|e| encode_gateway_error("event_send_failed", &e.to_string()))
}

#[tauri::command]
pub async fn ai_chat_stream(
    request_id: String,
    request: AiChatRequest,
    on_event: Channel<AiStreamEvent>,
) -> Result<(), String> {
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut registry = cancel_registry()
            .lock()
            .map_err(|_| encode_gateway_error("internal_error", "取消表锁定失败"))?;
        registry.insert(request_id.clone(), cancel.clone());
        // Bound stale cancellation flags if a previous request crashed without cleanup.
        if registry.len() > 64 {
            let stale: Vec<String> = registry.keys().take(registry.len() - 32).cloned().collect();
            for key in stale {
                if key != request_id {
                    registry.remove(&key);
                }
            }
        }
    }
    let result = run_chat_stream(&request_id, request, &cancel, &on_event).await;
    if let Ok(mut registry) = cancel_registry().lock() {
        registry.remove(&request_id);
    }
    result
}

async fn run_chat_stream(
    request_id: &str,
    request: AiChatRequest,
    cancel: &Arc<AtomicBool>,
    on_event: &Channel<AiStreamEvent>,
) -> Result<(), String> {
    let send_error = |code: &str, message: &str, retryable: bool| -> Result<(), String> {
        emit_event(
            on_event,
            AiStreamEvent::Error {
                request_id: request_id.to_string(),
                code: code.to_string(),
                message: message.to_string(),
                retryable,
            },
        )
    };

    if request.messages.is_empty() {
        return send_error("invalid_input", "消息列表不能为空", false);
    }
    let cfg = match tauri::async_runtime::spawn_blocking(load_stored_config).await {
        Ok(Ok(c)) => c,
        Ok(Err(e)) => {
            let (code, msg, _, _) = parse_encoded_err(&e);
            return send_error(&code, &msg, false);
        }
        Err(e) => return send_error("internal_error", &e.to_string(), false),
    };
    let key = match tauri::async_runtime::spawn_blocking(read_stored_key).await {
        Ok(Ok(k)) => k,
        Ok(Err(e)) => {
            let (code, msg, retryable, _) = parse_encoded_err(&e);
            return send_error(&code, &msg, retryable);
        }
        Err(e) => return send_error("internal_error", &e.to_string(), false),
    };
    if cfg.base_url.trim().is_empty() {
        return send_error("missing_base_url", "请先配置 Base URL", false);
    }
    let model = request
        .model
        .as_deref()
        .map(|m| m.trim())
        .filter(|m| !m.is_empty())
        .map(|m| m.to_string())
        .unwrap_or_else(|| cfg.model.trim().to_string());
    if model.is_empty() {
        return send_error("model_required", "请先选择或填写模型 ID", false);
    }
    if cancel.load(Ordering::SeqCst) {
        return send_error("cancelled", "已停止生成", true);
    }

    let mut payload = json!({
        "model": model,
        "messages": request.messages,
        "stream": true,
        "temperature": request.temperature.unwrap_or(cfg.temperature).clamp(0.0, 2.0),
        "max_tokens": request.max_tokens.unwrap_or(cfg.max_tokens).clamp(64, 32768),
    });
    if let Some(tools) = request.tools {
        if !tools.is_empty() {
            payload["tools"] = Value::Array(tools);
            payload["tool_choice"] = Value::String("auto".to_string());
        }
    }
    let body = serde_json::to_string(&payload)
        .map_err(|e| encode_gateway_error("invalid_input", &e.to_string()))?;
    let client = match build_http_client(cfg.timeout_ms) {
        Ok(c) => c,
        Err(e) => {
            let (code, msg, _, _) = parse_encoded_err(&e);
            return send_error(&code, &msg, false);
        }
    };
    let url = format!("{}/chat/completions", cfg.base_url.trim_end_matches('/'));

    // Send with cancel-aware polling around the request future.
    let mut chat_req = client
        .post(&url)
        .bearer_auth(&key)
        .header("Content-Type", "application/json")
        .header("Accept", "text/event-stream, application/json");
    chat_req = apply_opencode_session_header(chat_req, &cfg, request.session_id.as_deref());
    let request_fut = chat_req.body(body).send();
    tokio::pin!(request_fut);
    let send_timeout = Duration::from_millis(cfg.timeout_ms.clamp(2_000, 300_000));
    let send_started = Instant::now();
    let resp_result: Result<reqwest::Response, reqwest::Error> = loop {
        if cancel.load(Ordering::SeqCst) {
            return send_error("cancelled", "已停止生成", true);
        }
        if send_started.elapsed() >= send_timeout {
            return send_error("timeout", "模型请求超时", true);
        }
        tokio::select! {
            res = &mut request_fut => {
                break res;
            }
            _ = tokio::time::sleep(Duration::from_millis(CANCEL_POLL_MS)) => {}
        }
    };
    let resp = match resp_result {
        Ok(r) => r,
        Err(e) => {
            let code = if e.is_timeout() { "timeout" } else { "network_error" };
            return send_error(code, &redact_secret(&e.to_string(), &key), true);
        }
    };

    let status = resp.status();
    if !status.is_success() {
        let body = read_body_limited(resp, ERROR_BODY_LIMIT).await.unwrap_or_default();
        let (code, msg, retryable) = classify_http_error(status.as_u16(), &body, &key);
        return send_error(&code, &msg, retryable);
    }

    let content_type = resp
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_ascii_lowercase();
    if content_type.contains("application/json") {
        let body = match read_body_limited(resp, 2 * 1024 * 1024).await {
            Ok(b) => b,
            Err(e) => return send_error("network_error", &redact_secret(&e, &key), true),
        };
        return match StreamAccumulator::from_non_stream_json(&body) {
            Some(AccumEvent::Error { code, message, retryable }) => {
                send_error(&code, &redact_secret(&message, &key), retryable)
            }
            Some(AccumEvent::Done { message, finish_reason }) => {
                if !message.content.is_empty() {
                    emit_event(
                        on_event,
                        AiStreamEvent::Delta {
                            request_id: request_id.to_string(),
                            content: message.content.clone(),
                        },
                    )?;
                }
                if let Some(r) = message.reasoning.as_ref() {
                    if !r.is_empty() {
                        emit_event(
                            on_event,
                            AiStreamEvent::Reasoning {
                                request_id: request_id.to_string(),
                                content: r.clone(),
                            },
                        )?;
                    }
                }
                emit_event(
                    on_event,
                    AiStreamEvent::Done {
                        request_id: request_id.to_string(),
                        message,
                        finish_reason,
                    },
                )
            }
            _ => send_error("invalid_response", "模型返回内容无法解析", false),
        };
    }

    let mut resp = resp;
    let mut acc = StreamAccumulator::new();
    let mut idle_started = Instant::now();
    let idle_limit = Duration::from_millis(cfg.timeout_ms.clamp(5_000, 300_000));
    loop {
        if cancel.load(Ordering::SeqCst) {
            return send_error("cancelled", "已停止生成", true);
        }
        if idle_started.elapsed() >= idle_limit {
            return send_error("timeout", "模型响应超时", true);
        }
        let chunk_res = tokio::time::timeout(Duration::from_millis(CANCEL_POLL_MS), resp.chunk()).await;
        match chunk_res {
            Err(_) => continue,
            Ok(Err(e)) => {
                let code = if e.is_timeout() { "timeout" } else { "network_error" };
                return send_error(code, &redact_secret(&e.to_string(), &key), true);
            }
            Ok(Ok(None)) => break,
            Ok(Ok(Some(bytes))) => {
                idle_started = Instant::now();
                let text = String::from_utf8_lossy(&bytes);
                let events = acc.push(&text);
                for ev in events {
                    match ev {
                        AccumEvent::Delta(content) => emit_event(
                            on_event,
                            AiStreamEvent::Delta {
                                request_id: request_id.to_string(),
                                content,
                            },
                        )?,
                        AccumEvent::Reasoning(content) => emit_event(
                            on_event,
                            AiStreamEvent::Reasoning {
                                request_id: request_id.to_string(),
                                content,
                            },
                        )?,
                        AccumEvent::ToolProgress { index, name, arg_bytes } => emit_event(
                            on_event,
                            AiStreamEvent::ToolProgress {
                                request_id: request_id.to_string(),
                                index,
                                name,
                                arg_bytes,
                            },
                        )?,
                        AccumEvent::Done { message, finish_reason } => {
                            emit_event(
                                on_event,
                                AiStreamEvent::Done {
                                    request_id: request_id.to_string(),
                                    message,
                                    finish_reason,
                                },
                            )?;
                        }
                        AccumEvent::Error { code, message, retryable } => {
                            emit_event(
                                on_event,
                                AiStreamEvent::Error {
                                    request_id: request_id.to_string(),
                                    code,
                                    message: redact_secret(&message, &key),
                                    retryable,
                                },
                            )?;
                        }
                    }
                }
                if acc.is_finished() {
                    break;
                }
            }
        }
    }
    if !acc.is_finished() {
        if let Some(ev) = acc.finish(None) {
            if let AccumEvent::Done { message, finish_reason } = ev {
                emit_event(
                    on_event,
                    AiStreamEvent::Done {
                        request_id: request_id.to_string(),
                        message,
                        finish_reason,
                    },
                )?;
            }
        }
    }
    Ok(())
}

// ==================== Unit Tests ====================

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accumulates_text_deltas_in_order() {
        let mut acc = StreamAccumulator::new();
        let mut events = Vec::new();
        events.extend(acc.push("data: {\"choices\":[{\"delta\":{\"content\":\"你\"}}]}\n\n"));
        events.extend(acc.push("data: {\"choices\":[{\"delta\":{\"content\":\"好\"},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n"));
        let delta_text: String = events
            .iter()
            .filter_map(|e| match e {
                AccumEvent::Delta(s) => Some(s.as_str()),
                _ => None,
            })
            .collect();
        assert_eq!(delta_text, "你好");
        let done = events.iter().find_map(|e| match e {
            AccumEvent::Done { message, finish_reason } => Some((message, finish_reason)),
            _ => None,
        });
        let (msg, fr) = done.expect("done event");
        assert_eq!(msg.content, "你好");
        assert_eq!(fr.as_deref(), Some("stop"));
        assert!(msg.tool_calls.is_empty());
        assert!(acc.finish(None).is_none());
    }

    #[test]
    fn accumulates_fragmented_tool_calls_and_reasoning() {
        let mut acc = StreamAccumulator::new();
        let mut events = Vec::new();
        events.extend(acc.push("data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"思考\"}}]}\n"));
        events.extend(acc.push("data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"id\":\"call_abc\",\"function\":{\"name\":\"search_\",\"arguments\":\"{\\\"title\"}}]}}]}\n"));
        events.extend(acc.push("data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"function\":{\"name\":\"documents\",\"arguments\":\"Hint\\\":\\\"复盘\\\"}\"}}]}}]}\n"));
        events.extend(acc.push("data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":1,\"function\":{\"name\":\"read_document\",\"arguments\":\"{\\\"pageId\\\":\\\"p1\\\"}\"}}]},\"finish_reason\":\"tool_calls\"}]}\n\ndata: [DONE]\n\n"));
        let done = events
            .iter()
            .find_map(|e| match e {
                AccumEvent::Done { message, finish_reason } => Some((message, finish_reason)),
                _ => None,
            })
            .expect("done");
        assert_eq!(done.0.reasoning.as_deref(), Some("思考"));
        assert_eq!(done.0.tool_calls.len(), 2);
        assert_eq!(done.0.tool_calls[0].id, "call_abc");
        assert_eq!(done.0.tool_calls[0].name, "search_documents");
        assert_eq!(done.0.tool_calls[0].arguments, "{\"titleHint\":\"复盘\"}");
        assert_eq!(done.0.tool_calls[1].id, "call_1");
        assert_eq!(done.0.tool_calls[1].name, "read_document");
        assert_eq!(done.1.as_deref(), Some("tool_calls"));
        let progress_count = events
            .iter()
            .filter(|e| matches!(e, AccumEvent::ToolProgress { .. }))
            .count();
        assert!(progress_count >= 2, "expected throttled tool_progress events");
    }

    #[test]
    fn finalizes_stream_without_done_marker_at_eof() {
        let mut acc = StreamAccumulator::new();
        let mut events = acc.push("data: {\"choices\":[{\"delta\":{\"content\":\"尾\"}}]}\n");
        events.extend(acc.push("data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"length\"}]}\n"));
        if let Some(eof_ev) = acc.finish(None) {
            events.push(eof_ev);
        }
        let done = events.iter().find_map(|e| match e {
            AccumEvent::Done { message, finish_reason } => Some((message, finish_reason)),
            _ => None,
        });
        let (msg, fr) = done.expect("eof done");
        assert_eq!(msg.content, "尾");
        assert_eq!(fr.as_deref(), Some("length"));
    }

    #[test]
    fn finish_at_eof_synthesizes_done_without_done_marker() {
        let mut acc = StreamAccumulator::new();
        let events = acc.push("data: {\"choices\":[{\"delta\":{\"content\":\"partial\"}}]}\ndata: {broken");
        assert_eq!(events.len(), 1);
        let done = acc.finish(Some("length".into())).expect("done at eof");
        match done {
            AccumEvent::Done { message, finish_reason } => {
                assert_eq!(message.content, "partial");
                assert_eq!(finish_reason.as_deref(), Some("length"));
            }
            _ => panic!("expected done"),
        }
        assert!(acc.finish(None).is_none());
    }

    #[test]
    fn classifies_http_errors_and_redacts_secret() {
        let secret = "sk-secret-value-123456";
        let body = format!("{{\"error\":{{\"message\":\"Invalid key {}\"}}}}", secret);
        let (code, msg, retryable) = classify_http_error(401, &body, secret);
        assert_eq!(code, "auth_failed");
        assert!(!retryable);
        assert!(!msg.contains(secret));
        assert!(msg.contains("***"));

        let (code429, _, retry429) = classify_http_error(429, "too many requests", secret);
        assert_eq!(code429, "rate_limited");
        assert!(retry429);

        let (code500, _, retry500) = classify_http_error(503, "oops", secret);
        assert_eq!(code500, "provider_error");
        assert!(retry500);

        let (code404, _, retry404) = classify_http_error(404, "{}", secret);
        assert_eq!(code404, "model_not_found");
        assert!(!retry404);
    }

    #[test]
    fn redact_scrubs_residual_token_shapes_and_truncates() {
        let long = format!("prefix sk-abcdef1234567890 {}", "x".repeat(900));
        let out = redact_secret(&long, "");
        assert!(!out.contains("sk-abcdef1234567890"));
        assert!(out.contains("sk-***"));
        assert!(out.chars().count() <= 601);
    }

    #[test]
    fn normalizes_base_url_contract() {
        assert_eq!(
            normalize_base_url(" https://opencode.ai/zen/go/v1/ ").unwrap(),
            "https://opencode.ai/zen/go/v1"
        );
        assert!(normalize_base_url("ftp://example.com").is_err());
        assert!(normalize_base_url("").is_err());
        assert!(normalize_base_url("https://example.com/a b").is_err());
        assert!(normalize_base_url("not a url").is_err());
        assert_eq!(
            normalize_base_url("http://127.0.0.1:8080/v1").unwrap(),
            "http://127.0.0.1:8080/v1"
        );
    }

    #[test]
    fn public_config_never_serializes_api_key_field() {
        let cfg = StoredAiConfig::default();
        let public = AiPublicConfig::from(&cfg);
        let serialized = serde_json::to_string(&public).unwrap();
        assert!(serialized.contains("\"hasApiKey\""));
        assert!(!serialized.contains("apiKey\""));
        assert!(!serialized.contains("sk-"));
    }

    #[test]
    fn sanitize_config_clamps_and_validates() {
        let base = StoredAiConfig::default();
        let input = AiConfigInput {
            provider_preset: Some("custom".into()),
            base_url: Some("https://example.com/v1/".into()),
            model: Some("  model-x  ".into()),
            temperature: Some(9.0),
            max_tokens: Some(10),
            timeout_ms: Some(100),
            auto_apply_low_risk: Some(true),
            default_language: Some("zh-CN".into()),
            api_key: Some("  sk-abc  ".into()),
            clear_api_key: Some(false),
        };
        let (next, key, clear) = sanitize_config_into(base, input).unwrap();
        assert_eq!(next.base_url, "https://example.com/v1");
        assert_eq!(next.model, "model-x");
        assert_eq!(next.temperature, 2.0);
        assert_eq!(next.max_tokens, 64);
        assert_eq!(next.timeout_ms, 2000);
        assert!(next.auto_apply_low_risk);
        assert_eq!(key.as_deref(), Some("sk-abc"));
        assert!(!clear);
    }

    #[test]
    fn opencode_session_header_resolution_is_scoped_and_stable() {
        assert_eq!(
            resolve_opencode_session_id("https://opencode.ai/zen/go/v1", Some(" chat-42 ")).as_deref(),
            Some("chat-42")
        );
        let fallback = resolve_opencode_session_id("https://opencode.ai/zen/go/v1", None)
            .expect("opencode endpoints must receive a session header");
        assert!(fallback.starts_with(PROCESS_SESSION_ID_PREFIX));
        assert_eq!(
            fallback,
            resolve_opencode_session_id("https://opencode.ai/zen/go/v1", None).expect("stable")
        );
        assert_eq!(
            resolve_opencode_session_id("https://example.com/v1", Some("chat-42")),
            None
        );
        assert!(sanitize_session_id("  ").is_none());
        assert!(sanitize_session_id(&"x".repeat(129)).is_none());
    }

    #[cfg(windows)]
    #[test]
    fn dpapi_roundtrip_protects_and_restores_secret() {
        let secret = b"sk-dpapi-roundtrip-test-123456";
        let enc = protect_secret(secret).expect("protect");
        assert_ne!(&enc[..], &secret[..]);
        let dec = unprotect_secret(&enc).expect("unprotect");
        assert_eq!(dec, secret);
    }
}
