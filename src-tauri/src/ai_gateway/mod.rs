//! L3 Docs AI Gateway Adapter.
//! Owns provider configuration, OS-protected credential storage (Windows DPAPI),
//! model listing, connectivity test, OpenAI-compatible streaming chat with
//! cancellation, and SQLite-backed AI state persistence. Pure protocol helpers
//! live in `protocol`, HTTP transport in `transport`, config/credentials in
//! `credentials`, and SQLite adapters in `persistence`.

pub mod credentials;
pub mod persistence;
pub mod protocol;
pub mod transport;

pub use credentials::{AiConfigInput, AiPublicConfig, StoredAiConfig};
pub use protocol::{
    encode_gateway_error, AiAssistantMessage, AiChatRequest, AiStreamEvent, AiToolCallOut,
    AiUsage,
};

use credentials::{
    load_stored_config, persist_stored_config, read_stored_key, remove_key_file,
    sanitize_config_into, write_key_file,
};
use protocol::RetryPolicy;
use serde::Serialize;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Instant;
use tauri::ipc::Channel;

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

pub fn parse_encoded_err(encoded: &str) -> (String, String, bool, Option<u16>) {
    let mut parts = encoded.splitn(2, '|');
    let code = parts.next().unwrap_or("provider_error").to_string();
    let msg = parts.next().unwrap_or("").to_string();
    let retryable = matches!(
        code.as_str(),
        "timeout" | "network_error" | "provider_error" | "rate_limited"
    );
    (code, msg, retryable, None)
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
    let (ids, _) = transport::fetch_models_with_config(&cfg, &key)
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
    match transport::fetch_models_with_config(&cfg, &key).await {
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
    let emit_error = |code: &str, message: &str, retryable: bool| -> Result<(), String> {
        on_event
            .send(AiStreamEvent::Error {
                request_id: request_id.to_string(),
                code: code.to_string(),
                message: message.to_string(),
                retryable,
            })
            .map_err(|e| encode_gateway_error("event_send_failed", &e.to_string()))
    };

    if request.messages.is_empty() {
        return emit_error("invalid_input", "消息列表不能为空", false);
    }
    let cfg = match tauri::async_runtime::spawn_blocking(load_stored_config).await {
        Ok(Ok(c)) => c,
        Ok(Err(e)) => {
            let (code, msg, _, _) = parse_encoded_err(&e);
            return emit_error(&code, &msg, false);
        }
        Err(e) => return emit_error("internal_error", &e.to_string(), false),
    };
    let key = match tauri::async_runtime::spawn_blocking(read_stored_key).await {
        Ok(Ok(k)) => k,
        Ok(Err(e)) => {
            let (code, msg, retryable, _) = parse_encoded_err(&e);
            return emit_error(&code, &msg, retryable);
        }
        Err(e) => return emit_error("internal_error", &e.to_string(), false),
    };
    let client = match transport::build_http_client(cfg.timeout_ms) {
        Ok(c) => c,
        Err(e) => {
            let (code, msg, _, _) = parse_encoded_err(&e);
            return emit_error(&code, &msg, false);
        }
    };
    let policy = RetryPolicy::default();
    let mut emit = |event: AiStreamEvent| -> Result<(), String> {
        on_event
            .send(event)
            .map_err(|e| encode_gateway_error("event_send_failed", &e.to_string()))
    };
    transport::run_chat_stream_core(
        request_id, request, &cfg, &key, &client, cancel, &policy, &mut emit,
    )
    .await
}

#[cfg(test)]
mod tests {
    use crate::ai_gateway::protocol::{
        resolve_opencode_session_id, sanitize_session_id, AccumEvent, StreamAccumulator,
        PROCESS_SESSION_ID_PREFIX,
    };

    #[test]
    fn accumulates_text_deltas_in_order() {
        let mut acc = StreamAccumulator::new();
        let mut events = Vec::new();
        events.extend(acc.push("data: {\"choices\":[{\"delta\":{\"content\":\"你\"}}]}\n\n"));
        events.extend(acc.push(
            "data: {\"choices\":[{\"delta\":{\"content\":\"好\"},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n",
        ));
        let delta_text: String = events
            .iter()
            .filter_map(|e| match e {
                AccumEvent::Delta(s) => Some(s.as_str()),
                _ => None,
            })
            .collect();
        assert_eq!(delta_text, "你好");
        let done = events.iter().find_map(|e| match e {
            AccumEvent::Done {
                message,
                finish_reason,
                ..
            } => Some((message, finish_reason)),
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
        events.extend(acc.push(
            "data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"思考中\"}}]}\n",
        ));
        events.extend(acc.push(
            "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"id\":\"call_abc\",\"function\":{\"name\":\"search_\",\"arguments\":\"{\\\"title\"}}]}}]}\n",
        ));
        events.extend(acc.push(
            "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"function\":{\"name\":\"documents\",\"arguments\":\"Hint\\\":\\\"复盘\\\"}\"}}]}}]}\n",
        ));
        events.extend(acc.push(
            "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":1,\"function\":{\"name\":\"read_document\",\"arguments\":\"{\\\"pageId\\\":\\\"p1\\\"}\"}}]},\"finish_reason\":\"tool_calls\"}]}\n\ndata: [DONE]\n\n",
        ));
        let done = events
            .iter()
            .find_map(|e| match e {
                AccumEvent::Done {
                    message,
                    finish_reason,
                    ..
                } => Some((message, finish_reason)),
                _ => None,
            })
            .expect("done");
        assert_eq!(done.0.reasoning.as_deref(), Some("思考中"));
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
        let mut events = acc.push("data: {\"choices\":[{\"delta\":{\"content\":\"好\"}}]}\n");
        events.extend(acc.push(
            "data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"length\"}]}\n",
        ));
        if let Some(eof_ev) = acc.finish(None) {
            events.push(eof_ev);
        }
        let done = events.iter().find_map(|e| match e {
            AccumEvent::Done {
                message,
                finish_reason,
                ..
            } => Some((message, finish_reason)),
            _ => None,
        });
        let (msg, fr) = done.expect("eof done");
        assert_eq!(msg.content, "好");
        assert_eq!(fr.as_deref(), Some("length"));
    }

    #[test]
    fn finish_at_eof_synthesizes_done_without_done_marker() {
        let mut acc = StreamAccumulator::new();
        let events = acc.push(
            "data: {\"choices\":[{\"delta\":{\"content\":\"partial\"}}]}\ndata: {broken",
        );
        assert_eq!(events.len(), 1);
        let done = acc.finish(Some("length".into())).expect("done at eof");
        match done {
            AccumEvent::Done {
                message,
                finish_reason,
                ..
            } => {
                assert_eq!(message.content, "partial");
                assert_eq!(finish_reason.as_deref(), Some("length"));
            }
            _ => panic!("expected done"),
        }
        assert!(acc.finish(None).is_none());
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
}
