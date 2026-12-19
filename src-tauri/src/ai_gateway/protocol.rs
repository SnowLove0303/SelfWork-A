//! Pure OpenAI-compatible protocol helpers: incremental UTF-8 decoding, SSE/tool-call
//! aggregation, HTTP/stream error classification, redaction and retry/degrade policies.
//! Zero UI prose or document/domain literals.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::sync::OnceLock;

pub const ERROR_BODY_LIMIT: usize = 4096;
pub const MAX_BASE_URL_LEN: usize = 512;
pub const OPENCODE_SESSION_HEADER: &str = "x-opencode-session";
pub const PROCESS_SESSION_ID_PREFIX: &str = "selfwork-";

const PROTOCOL_CONTEXT_OVERFLOW_PATTERNS: &[&str] = &[
    "context_length_exceeded",
    "context_window_exceeded",
    "context window",
    "context length",
    "maximum context",
    "max context",
    "too many tokens",
    "prompt is too long",
    "input is too long",
    "request too large",
    "reduce the length of the messages",
    "exceeds the maximum",
];

pub fn process_session_id() -> &'static str {
    static PROCESS_SESSION_ID: OnceLock<String> = OnceLock::new();
    PROCESS_SESSION_ID.get_or_init(|| format!("{}{}", PROCESS_SESSION_ID_PREFIX, std::process::id()))
}

pub fn sanitize_session_id(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 128 || trimmed.chars().any(|c| c.is_control()) {
        return None;
    }
    Some(trimmed.to_string())
}

pub fn resolve_opencode_session_id(base_url: &str, explicit: Option<&str>) -> Option<String> {
    let lower = base_url.to_ascii_lowercase();
    if !lower.contains("opencode.ai") {
        return None;
    }
    explicit
        .and_then(sanitize_session_id)
        .or_else(|| Some(process_session_id().to_string()))
}

pub fn encode_gateway_error(code: &str, message: &str) -> String {
    format!("{}|{}", code, message)
}

/// Incrementally decode arbitrary byte chunks into UTF-8 strings without corrupting
/// multibyte characters split across network chunk boundaries.
#[derive(Debug, Default)]
pub struct IncrementalUtf8Decoder {
    pending: Vec<u8>,
}

impl IncrementalUtf8Decoder {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn push_bytes(&mut self, bytes: &[u8]) -> String {
        if bytes.is_empty() {
            return String::new();
        }
        self.pending.extend_from_slice(bytes);
        let mut out = String::new();
        loop {
            match std::str::from_utf8(&self.pending) {
                Ok(valid) => {
                    out.push_str(valid);
                    self.pending.clear();
                    break;
                }
                Err(err) => {
                    let valid_up_to = err.valid_up_to();
                    if valid_up_to > 0 {
                        if let Ok(valid) = std::str::from_utf8(&self.pending[..valid_up_to]) {
                            out.push_str(valid);
                        }
                    }
                    match err.error_len() {
                        Some(invalid_len) => {
                            out.push('\u{FFFD}');
                            self.pending.drain(..valid_up_to + invalid_len);
                        }
                        None => {
                            // Incomplete trailing multibyte sequence: keep for the next chunk.
                            self.pending.drain(..valid_up_to);
                            break;
                        }
                    }
                }
            }
        }
        out
    }

    /// Flush any remaining incomplete bytes at EOF as replacement characters.
    pub fn finish(&mut self) -> String {
        if self.pending.is_empty() {
            return String::new();
        }
        let tail = String::from_utf8_lossy(&self.pending).to_string();
        self.pending.clear();
        tail
    }
}

/// Bounded retry/backoff and capability adaptation policy (injected; test-overridable).
#[derive(Debug, Clone)]
pub struct RetryPolicy {
    /// Total attempts including the initial request (>= 1).
    pub max_attempts: usize,
    pub base_delay_ms: u64,
    pub max_delay_ms: u64,
    pub poll_interval_ms: u64,
    pub max_capability_adaptations: usize,
}

impl Default for RetryPolicy {
    fn default() -> Self {
        Self {
            max_attempts: 3,
            base_delay_ms: 400,
            max_delay_ms: 2_400,
            poll_interval_ms: 100,
            max_capability_adaptations: 4,
        }
    }
}

impl RetryPolicy {
    pub fn backoff_delay_ms(&self, retry_index: usize, retry_after_ms: Option<u64>) -> u64 {
        if let Some(hint) = retry_after_ms {
            return hint.min(self.max_delay_ms);
        }
        let shift = retry_index.min(16) as u32;
        let raw = self.base_delay_ms.saturating_mul(1u64.checked_shl(shift).unwrap_or(u64::MAX));
        raw.min(self.max_delay_ms)
    }
}

pub fn parse_retry_after_ms(raw: Option<&str>) -> Option<u64> {
    let value = raw?.trim();
    if value.is_empty() {
        return None;
    }
    let seconds: u64 = value.parse().ok()?;
    Some(seconds.saturating_mul(1_000))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CapabilityFeature {
    ToolChoice,
    Tools,
    Temperature,
    MaxTokens,
    Stream,
}

impl CapabilityFeature {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::ToolChoice => "tool_choice",
            Self::Tools => "tools",
            Self::Temperature => "temperature",
            Self::MaxTokens => "max_tokens",
            Self::Stream => "stream",
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct PayloadCapabilities {
    pub tools: bool,
    pub tool_choice: bool,
    pub temperature: bool,
    pub max_tokens: bool,
    pub max_completion_tokens: bool,
    pub stream: bool,
}

impl Default for PayloadCapabilities {
    fn default() -> Self {
        Self {
            tools: true,
            tool_choice: true,
            temperature: true,
            max_tokens: true,
            max_completion_tokens: false,
            stream: true,
        }
    }
}

/// Decide which optional provider parameter to drop/adapt for a 400/422 error.
/// Returns `None` when the error is not a recognizable unsupported-parameter shape
/// or no remaining optional feature can be adapted.
pub fn degrade_capability(
    caps: &mut PayloadCapabilities,
    status: u16,
    body_text: &str,
) -> Option<CapabilityFeature> {
    if status != 400 && status != 422 {
        return None;
    }
    let lower = body_text.to_ascii_lowercase();
    let unsupported = lower.contains("not support")
        || lower.contains("unsupported")
        || lower.contains("unknown parameter")
        || lower.contains("unrecognized")
        || lower.contains("invalid parameter")
        || lower.contains("extra inputs")
        || lower.contains("extra fields")
        || lower.contains("invalid_request_error");
    if !unsupported {
        return None;
    }
    if caps.tools && lower.contains("tool_choice") && caps.tool_choice {
        caps.tool_choice = false;
        return Some(CapabilityFeature::ToolChoice);
    }
    if caps.tools
        && (lower.contains("tool_choice")
            || lower.contains("\"tools\"")
            || lower.contains("tools")
            || lower.contains("function calling")
            || lower.contains("function_call"))
    {
        caps.tools = false;
        return Some(CapabilityFeature::Tools);
    }
    if caps.temperature && lower.contains("temperature") {
        caps.temperature = false;
        return Some(CapabilityFeature::Temperature);
    }
    if lower.contains("max_tokens") && caps.max_tokens {
        caps.max_tokens = false;
        caps.max_completion_tokens = true;
        return Some(CapabilityFeature::MaxTokens);
    }
    if lower.contains("max_completion_tokens") && caps.max_completion_tokens {
        caps.max_completion_tokens = false;
        return Some(CapabilityFeature::MaxTokens);
    }
    if caps.stream && lower.contains("stream") {
        caps.stream = false;
        return Some(CapabilityFeature::Stream);
    }
    None
}

/// Validate `tool_choice` against the supported shapes. Invalid or null values
/// fall back to `"auto"` so a provider never receives a malformed parameter.
pub fn sanitize_tool_choice(value: Option<Value>) -> Value {
    match value {
        Some(Value::String(s)) if matches!(s.as_str(), "auto" | "required" | "none") => {
            Value::String(s)
        }
        Some(v @ Value::Object(_)) => {
            let valid = v.get("type").and_then(Value::as_str) == Some("function")
                && v.get("function")
                    .and_then(|f| f.get("name"))
                    .and_then(Value::as_str)
                    .map(|name| !name.trim().is_empty())
                    .unwrap_or(false);
            if valid {
                v
            } else {
                Value::String("auto".to_string())
            }
        }
        _ => Value::String("auto".to_string()),
    }
}

/// Build the provider chat completions JSON payload according to current capability flags.
pub fn build_chat_payload(
    model: &str,
    request: &AiChatRequest,
    cfg_temperature: f32,
    cfg_max_tokens: u32,
    caps: &PayloadCapabilities,
) -> Value {
    let mut payload = json!({
        "model": model,
        "messages": request.messages,
    });
    if caps.stream {
        payload["stream"] = Value::Bool(true);
    }
    if caps.temperature {
        let temp = request.temperature.unwrap_or(cfg_temperature).clamp(0.0, 2.0);
        payload["temperature"] = json!(temp);
    }
    let max_tokens = request.max_tokens.unwrap_or(cfg_max_tokens).clamp(64, 32768);
    if caps.max_completion_tokens {
        payload["max_completion_tokens"] = json!(max_tokens);
    } else if caps.max_tokens {
        payload["max_tokens"] = json!(max_tokens);
    }
    if caps.tools {
        if let Some(tools) = request.tools.as_ref() {
            if !tools.is_empty() {
                payload["tools"] = Value::Array(tools.clone());
                if caps.tool_choice {
                    payload["tool_choice"] = sanitize_tool_choice(request.tool_choice.clone());
                }
            }
        }
    }
    payload
}

/// Normalize and validate an OpenAI-compatible base URL.
pub fn normalize_base_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_end_matches('/').to_string();
    if trimmed.is_empty() {
        return Err(encode_gateway_error("invalid_input", "Base URL 不能为空"));
    }
    if trimmed.len() > MAX_BASE_URL_LEN {
        return Err(encode_gateway_error("invalid_input", "Base URL 过长"));
    }
    if trimmed.chars().any(|c| c.is_control() || c.is_whitespace()) {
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

pub fn is_context_overflow_text(text: &str) -> bool {
    let lower = text.to_ascii_lowercase();
    PROTOCOL_CONTEXT_OVERFLOW_PATTERNS
        .iter()
        .any(|pattern| lower.contains(pattern))
}

pub fn extract_provider_message(body: &str) -> String {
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
    if matches!(status, 400 | 413 | 422)
        && (is_context_overflow_text(&raw_msg) || is_context_overflow_text(body))
    {
        return ("context_overflow".to_string(), safe_msg, false);
    }
    let (code, retryable) = match status {
        400 | 413 | 422 => ("invalid_request", false),
        401 | 403 => ("auth_failed", false),
        404 => ("model_not_found", false),
        408 => ("timeout", true),
        429 => ("rate_limited", true),
        500..=599 => ("provider_error", true),
        _ => ("provider_error", false),
    };
    (code.to_string(), safe_msg, retryable)
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AiUsage {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub prompt_tokens: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub completion_tokens: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub total_tokens: Option<u64>,
}

impl AiUsage {
    pub fn is_empty(&self) -> bool {
        self.prompt_tokens.is_none() && self.completion_tokens.is_none() && self.total_tokens.is_none()
    }
}

fn read_u64_field(v: &Value, snake: &str, camel: &str) -> Option<u64> {
    v.get(snake)
        .or_else(|| v.get(camel))
        .and_then(|x| x.as_u64().or_else(|| x.as_f64().filter(|n| n.is_finite()).map(|n| n.max(0.0) as u64)))
}

pub fn parse_usage(v: Option<&Value>) -> Option<AiUsage> {
    let obj = v?.as_object()?;
    let value = Value::Object(obj.clone());
    let usage = AiUsage {
        prompt_tokens: read_u64_field(&value, "prompt_tokens", "promptTokens"),
        completion_tokens: read_u64_field(&value, "completion_tokens", "completionTokens"),
        total_tokens: read_u64_field(&value, "total_tokens", "totalTokens"),
    };
    if usage.is_empty() {
        None
    } else {
        Some(usage)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AiToolCallOut {
    pub id: String,
    pub name: String,
    pub arguments: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AiAssistantMessage {
    pub content: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reasoning: Option<String>,
    pub tool_calls: Vec<AiToolCallOut>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChatRequest {
    pub model: Option<String>,
    pub messages: Vec<Value>,
    pub tools: Option<Vec<Value>>,
    #[serde(default)]
    pub tool_choice: Option<Value>,
    pub temperature: Option<f32>,
    pub max_tokens: Option<u32>,
    #[serde(default)]
    pub session_id: Option<String>,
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
    #[serde(rename = "retry")]
    Retry {
        #[serde(rename = "requestId")]
        request_id: String,
        attempt: usize,
        #[serde(rename = "maxAttempts")]
        max_attempts: usize,
        #[serde(rename = "delayMs")]
        delay_ms: u64,
        code: String,
        message: String,
    },
    #[serde(rename = "capability_degraded")]
    CapabilityDegraded {
        #[serde(rename = "requestId")]
        request_id: String,
        feature: String,
        message: String,
    },
    #[serde(rename = "done")]
    Done {
        #[serde(rename = "requestId")]
        request_id: String,
        message: AiAssistantMessage,
        #[serde(rename = "finishReason")]
        finish_reason: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        usage: Option<AiUsage>,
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
        usage: Option<AiUsage>,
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
    usage: Option<AiUsage>,
    finished: bool,
}

fn content_to_string(v: Option<&Value>) -> String {
    match v {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Array(parts)) => {
            let mut out = String::new();
            for part in parts {
                if let Some(s) = part.as_str() {
                    out.push_str(s);
                } else if let Some(s) = part.get("text").and_then(|x| x.as_str()) {
                    out.push_str(s);
                }
            }
            out
        }
        _ => String::new(),
    }
}

fn arguments_delta_to_string(v: Option<&Value>) -> String {
    match v {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Null) | None => String::new(),
        Some(other) => other.to_string(),
    }
}

fn merge_tool_call(
    entry: &mut ToolCallAcc,
    call: &Value,
    idx: usize,
    events: &mut Vec<AccumEvent>,
) {
    if let Some(id) = call.get("id").and_then(|x| x.as_str()) {
        if !id.is_empty() {
            entry.id = id.to_string();
        }
    }
    let func = call.get("function").unwrap_or(call);
    let mut name_updated = false;
    if let Some(name) = func.get("name").and_then(|x| x.as_str()) {
        if !name.is_empty() {
            entry.name.push_str(name);
            name_updated = true;
        }
    }
    let arg_piece = arguments_delta_to_string(func.get("arguments"));
    if !arg_piece.is_empty() {
        entry.arguments.push_str(&arg_piece);
    }
    let arg_bytes = entry.arguments.len();
    let delta_bytes = arg_bytes.saturating_sub(entry.last_reported_bytes);
    if !entry.name.is_empty() && ((!entry.reported_name && name_updated) || delta_bytes >= 128) {
        entry.reported_name = true;
        entry.last_reported_bytes = arg_bytes;
        events.push(AccumEvent::ToolProgress {
            index: idx,
            name: entry.name.clone(),
            arg_bytes,
        });
    }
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
            usage: self.usage.clone(),
        }
    }

    fn apply_chunk_value(&mut self, v: &Value, events: &mut Vec<AccumEvent>) {
        if let Some(usage) = parse_usage(v.get("usage")) {
            self.usage = Some(usage);
        }
        if let Some(err) = v.get("error") {
            let msg = err
                .get("message")
                .and_then(|x| x.as_str())
                .or_else(|| err.as_str())
                .unwrap_or("Provider stream error");
            let overflow = is_context_overflow_text(msg);
            events.push(AccumEvent::Error {
                code: if overflow { "context_overflow" } else { "provider_error" }.to_string(),
                message: redact_secret(msg, ""),
                retryable: !overflow,
            });
            self.finished = true;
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
        let content_piece = content_to_string(delta.get("content"));
        if !content_piece.is_empty() {
            self.content.push_str(&content_piece);
            events.push(AccumEvent::Delta(content_piece));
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
                merge_tool_call(entry, call, idx, events);
            }
        } else if let Some(legacy) = delta.get("function_call") {
            let entry = self.tool_calls.entry(0).or_default();
            let wrapped = json!({ "id": entry.id, "function": legacy });
            merge_tool_call(entry, &wrapped, 0, events);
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
            if matches!(ev, AccumEvent::Done { .. } | AccumEvent::Error { .. }) {
                if matches!(ev, AccumEvent::Error { .. }) {
                    self.finished = true;
                }
                return Some(ev);
            }
        }
        if self.finished {
            return None;
        }
        let fr = finish_reason.or_else(|| self.finish_reason.clone());
        Some(self.build_done(fr))
    }

    /// Parse a non-streaming JSON chat completion body into progress + delta/reasoning + Done/Error events.
    pub fn parse_non_stream_events(body: &str, secret: &str) -> Option<Vec<AccumEvent>> {
        let v: Value = serde_json::from_str(body).ok()?;
        if let Some(err) = v.get("error") {
            let msg = err
                .get("message")
                .and_then(|x| x.as_str())
                .or_else(|| err.as_str())
                .unwrap_or("Provider error");
            let overflow = is_context_overflow_text(msg);
            return Some(vec![AccumEvent::Error {
                code: if overflow { "context_overflow" } else { "provider_error" }.to_string(),
                message: redact_secret(msg, secret),
                retryable: !overflow,
            }]);
        }
        let choice = v.get("choices").and_then(|c| c.as_array()).and_then(|a| a.first())?;
        let msg = choice.get("message").or_else(|| choice.get("delta"))?;
        let content = content_to_string(msg.get("content"));
        let reasoning = msg
            .get("reasoning_content")
            .and_then(|x| x.as_str())
            .or_else(|| msg.get("reasoning").and_then(|x| x.as_str()))
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string());
        let mut tool_calls: Vec<AiToolCallOut> = Vec::new();
        let mut events: Vec<AccumEvent> = Vec::new();
        if let Some(calls) = msg.get("tool_calls").and_then(|x| x.as_array()) {
            for (i, call) in calls.iter().enumerate() {
                let id = call
                    .get("id")
                    .and_then(|x| x.as_str())
                    .filter(|s| !s.is_empty())
                    .map(|s| s.to_string())
                    .unwrap_or_else(|| format!("call_{}", i));
                let func = call.get("function").unwrap_or(call);
                let name = func
                    .get("name")
                    .and_then(|x| x.as_str())
                    .unwrap_or("")
                    .to_string();
                let arguments = arguments_delta_to_string(func.get("arguments"));
                events.push(AccumEvent::ToolProgress {
                    index: i,
                    name: name.clone(),
                    arg_bytes: arguments.len(),
                });
                tool_calls.push(AiToolCallOut { id, name, arguments });
            }
        } else if let Some(legacy) = msg.get("function_call") {
            let name = legacy
                .get("name")
                .and_then(|x| x.as_str())
                .unwrap_or("")
                .to_string();
            let arguments = arguments_delta_to_string(legacy.get("arguments"));
            events.push(AccumEvent::ToolProgress {
                index: 0,
                name: name.clone(),
                arg_bytes: arguments.len(),
            });
            tool_calls.push(AiToolCallOut {
                id: "call_0".to_string(),
                name,
                arguments,
            });
        }
        let finish_reason = choice
            .get("finish_reason")
            .and_then(|x| x.as_str())
            .map(|s| s.to_string());
        let usage = parse_usage(v.get("usage"));
        if !content.is_empty() {
            events.push(AccumEvent::Delta(content.clone()));
        }
        if let Some(r) = reasoning.as_ref() {
            events.push(AccumEvent::Reasoning(r.clone()));
        }
        events.push(AccumEvent::Done {
            message: AiAssistantMessage {
                content,
                reasoning,
                tool_calls,
            },
            finish_reason,
            usage,
        });
        Some(events)
    }

    /// Backward-compatible single-event helper (returns the terminal Done/Error event).
    pub fn from_non_stream_json(body: &str) -> Option<AccumEvent> {
        Self::parse_non_stream_events(body, "")?.into_iter().last()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn incremental_utf8_decoder_handles_split_multibyte_bytes() {
        let text = "中文🚀测试é";
        let bytes = text.as_bytes();
        let mut dec = IncrementalUtf8Decoder::new();
        let mut out = String::new();
        for b in bytes {
            out.push_str(&dec.push_bytes(&[*b]));
        }
        out.push_str(&dec.finish());
        assert_eq!(out, text);
        assert!(!out.contains('\u{FFFD}'));
    }

    #[test]
    fn incremental_utf8_decoder_replaces_invalid_sequences_and_keeps_valid_tail() {
        let mut dec = IncrementalUtf8Decoder::new();
        let mut bytes = vec![0xFF];
        bytes.extend_from_slice("好".as_bytes());
        let out = dec.push_bytes(&bytes);
        assert!(out.contains('\u{FFFD}'));
        assert!(out.contains('好'));
    }

    #[test]
    fn retry_policy_backoff_is_bounded_and_respects_retry_after() {
        let policy = RetryPolicy {
            max_attempts: 4,
            base_delay_ms: 100,
            max_delay_ms: 350,
            poll_interval_ms: 10,
            max_capability_adaptations: 2,
        };
        assert_eq!(policy.backoff_delay_ms(0, None), 100);
        assert_eq!(policy.backoff_delay_ms(1, None), 200);
        assert_eq!(policy.backoff_delay_ms(2, None), 350);
        assert_eq!(policy.backoff_delay_ms(9, None), 350);
        assert_eq!(policy.backoff_delay_ms(0, Some(90_000)), 350);
        assert_eq!(parse_retry_after_ms(Some("2")), Some(2000));
        assert_eq!(parse_retry_after_ms(Some("bad")), None);
    }

    #[test]
    fn degrade_capability_drops_unsupported_optional_features_in_order() {
        let mut caps = PayloadCapabilities::default();
        assert_eq!(
            degrade_capability(&mut caps, 400, "{\"error\":{\"message\":\"tools are not supported\"}}"),
            Some(CapabilityFeature::Tools)
        );
        assert!(!caps.tools);
        assert_eq!(
            degrade_capability(&mut caps, 422, "temperature is not supported"),
            Some(CapabilityFeature::Temperature)
        );
        assert!(!caps.temperature);
        assert_eq!(
            degrade_capability(&mut caps, 400, "unsupported parameter: max_tokens"),
            Some(CapabilityFeature::MaxTokens)
        );
        assert!(!caps.max_tokens);
        assert!(caps.max_completion_tokens);
        assert_eq!(
            degrade_capability(&mut caps, 400, "max_completion_tokens not supported"),
            Some(CapabilityFeature::MaxTokens)
        );
        assert!(!caps.max_completion_tokens);
        assert_eq!(
            degrade_capability(&mut caps, 400, "stream is not supported"),
            Some(CapabilityFeature::Stream)
        );
        assert!(!caps.stream);
        assert_eq!(degrade_capability(&mut caps, 400, "bad request"), None);
        assert_eq!(degrade_capability(&mut caps, 401, "tools not supported"), None);
    }

    #[test]
    fn degrade_capability_drops_only_tool_choice_before_tools() {
        let mut caps = PayloadCapabilities::default();
        assert_eq!(
            degrade_capability(&mut caps, 400, "unsupported parameter: tool_choice"),
            Some(CapabilityFeature::ToolChoice)
        );
        assert!(!caps.tool_choice);
        assert!(caps.tools, "tools must survive a tool_choice-only rejection");
        assert_eq!(
            degrade_capability(&mut caps, 400, "unsupported parameter: tool_choice"),
            Some(CapabilityFeature::Tools)
        );
        assert!(!caps.tools);
    }

    #[test]
    fn build_chat_payload_sanitizes_tool_choice_values() {
        let caps = PayloadCapabilities::default();
        let tools = vec![json!({"type":"function","function":{"name":"dummy_tool","parameters":{"type":"object"}}})];
        let mk = |tool_choice: Option<Value>| AiChatRequest {
            model: None,
            messages: vec![json!({"role":"user","content":"hi"})],
            tools: Some(tools.clone()),
            tool_choice,
            temperature: None,
            max_tokens: None,
            session_id: None,
        };
        assert_eq!(
            build_chat_payload("m", &mk(None), 0.4, 1024, &caps)["tool_choice"],
            json!("auto")
        );
        assert_eq!(
            build_chat_payload("m", &mk(Some(json!("required"))), 0.4, 1024, &caps)["tool_choice"],
            json!("required")
        );
        assert_eq!(
            build_chat_payload("m", &mk(Some(json!("none"))), 0.4, 1024, &caps)["tool_choice"],
            json!("none")
        );
        let named = json!({"type":"function","function":{"name":"propose_doc_edits"}});
        assert_eq!(
            build_chat_payload("m", &mk(Some(named.clone())), 0.4, 1024, &caps)["tool_choice"],
            named
        );
        assert_eq!(
            build_chat_payload("m", &mk(Some(json!(null))), 0.4, 1024, &caps)["tool_choice"],
            json!("auto")
        );
        assert_eq!(
            build_chat_payload("m", &mk(Some(json!("bogus"))), 0.4, 1024, &caps)["tool_choice"],
            json!("auto")
        );
        assert_eq!(
            build_chat_payload(
                "m",
                &mk(Some(json!({"type":"function","function":{"name":""}}))),
                0.4,
                1024,
                &caps
            )["tool_choice"],
            json!("auto")
        );
        let mut no_choice = PayloadCapabilities::default();
        no_choice.tool_choice = false;
        assert!(build_chat_payload("m", &mk(Some(json!("required"))), 0.4, 1024, &no_choice)
            .get("tool_choice")
            .is_none());
    }

    #[test]
    fn classifies_context_overflow_separately_from_invalid_request() {
        let (code, _, retryable) =
            classify_http_error(400, "{\"error\":{\"message\":\"This model's maximum context length is 8192 tokens\"}}", "sk-secret-123456");
        assert_eq!(code, "context_overflow");
        assert!(!retryable);
        let (code400, _, retry400) = classify_http_error(400, "{\"error\":{\"message\":\"missing messages\"}}", "");
        assert_eq!(code400, "invalid_request");
        assert!(!retry400);
    }

    #[test]
    fn accumulates_object_arguments_and_usage() {
        let mut acc = StreamAccumulator::new();
        let mut events = acc.push(
            "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"id\":\"call_obj\",\"function\":{\"name\":\"read_document\",\"arguments\":{\"pageId\":\"p1\"}}}]}}]}\n",
        );
        events.extend(acc.push(
            "data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"tool_calls\"}],\"usage\":{\"prompt_tokens\":11,\"completion_tokens\":7,\"total_tokens\":18}}\n\ndata: [DONE]\n\n",
        ));
        let done = events.iter().find_map(|e| match e {
            AccumEvent::Done { message, finish_reason, usage } => Some((message, finish_reason, usage)),
            _ => None,
        }).expect("done");
        assert_eq!(done.0.tool_calls[0].arguments, "{\"pageId\":\"p1\"}");
        assert_eq!(done.1.as_deref(), Some("tool_calls"));
        assert_eq!(done.2.as_ref().and_then(|u| u.total_tokens), Some(18));
        assert!(events.iter().any(|e| matches!(e, AccumEvent::ToolProgress { .. })));
    }

    #[test]
    fn parses_non_stream_object_arguments_with_progress_and_usage() {
        let body = r#"{"choices":[{"message":{"content":"hi","reasoning_content":"think","tool_calls":[{"id":"c1","type":"function","function":{"name":"find_content","arguments":{"pageId":"p1","quote":"abc"}}}]},"finish_reason":"tool_calls"}],"usage":{"promptTokens":5,"completionTokens":3,"totalTokens":8}}"#;
        let events = StreamAccumulator::parse_non_stream_events(body, "sk-secret-xyz").expect("events");
        assert!(events.iter().any(|e| matches!(e, AccumEvent::ToolProgress { name, .. } if name == "find_content")));
        assert!(events.iter().any(|e| matches!(e, AccumEvent::Delta(t) if t == "hi")));
        assert!(events.iter().any(|e| matches!(e, AccumEvent::Reasoning(t) if t == "think")));
        match events.last().unwrap() {
            AccumEvent::Done { message, finish_reason, usage } => {
                assert_eq!(message.tool_calls[0].arguments, "{\"pageId\":\"p1\",\"quote\":\"abc\"}");
                assert_eq!(finish_reason.as_deref(), Some("tool_calls"));
                assert_eq!(usage.as_ref().and_then(|u| u.total_tokens), Some(8));
            }
            other => panic!("unexpected {:?}", other),
        }
    }
}
