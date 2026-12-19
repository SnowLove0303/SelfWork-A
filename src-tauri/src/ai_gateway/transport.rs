//! HTTP transport for the Docs AI gateway (L3 adapter).
//! Uses an injected `StoredAiConfig`/credential key, bounded retries with
//! cancellation-aware backoff, capability degradation for compatible providers,
//! an incremental UTF-8 decoder and a pinned, cancel-safe SSE chunk reader.

use super::credentials::StoredAiConfig;
use super::protocol::{
    build_chat_payload, classify_http_error, degrade_capability, encode_gateway_error,
    extract_provider_message, parse_retry_after_ms, redact_secret, resolve_opencode_session_id,
    AccumEvent, AiChatRequest, AiStreamEvent, IncrementalUtf8Decoder, PayloadCapabilities,
    RetryPolicy, StreamAccumulator, ERROR_BODY_LIMIT, OPENCODE_SESSION_HEADER,
};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

pub fn build_http_client(timeout_ms: u64) -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .connect_timeout(Duration::from_millis(timeout_ms.min(15_000)))
        .build()
        .map_err(|e| encode_gateway_error("network_error", &e.to_string()))
}

fn apply_opencode_session_header(
    req: reqwest::RequestBuilder,
    cfg: &StoredAiConfig,
    explicit: Option<&str>,
) -> reqwest::RequestBuilder {
    if let Some(session_id) = resolve_opencode_session_id(&cfg.base_url, explicit) {
        req.header(OPENCODE_SESSION_HEADER, session_id)
    } else {
        req
    }
}

async fn read_body_limited(mut resp: reqwest::Response, limit: usize) -> Result<String, String> {
    let mut out: Vec<u8> = Vec::new();
    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| redact_secret(&e.to_string(), ""))?
    {
        let remain = limit.saturating_sub(out.len());
        if remain == 0 {
            break;
        }
        if chunk.len() > remain {
            out.extend_from_slice(&chunk[..remain]);
            break;
        }
        out.extend_from_slice(&chunk);
        if out.len() >= limit {
            break;
        }
    }
    let mut decoder = IncrementalUtf8Decoder::new();
    let mut text = decoder.push_bytes(&out);
    text.push_str(&decoder.finish());
    Ok(text)
}

pub async fn fetch_models_with_config(
    cfg: &StoredAiConfig,
    key: &str,
) -> Result<(Vec<String>, Option<u16>), (String, String, bool, Option<u16>)> {
    let client = build_http_client(cfg.timeout_ms.min(20_000))
        .map_err(|e| {
            let mut parts = e.splitn(2, '|');
            let code = parts.next().unwrap_or("network_error").to_string();
            let msg = parts.next().unwrap_or("").to_string();
            (code, msg, true, None)
        })?;
    let url = format!("{}/models", cfg.base_url.trim_end_matches('/'));
    let timeout = Duration::from_millis(cfg.timeout_ms.min(20_000));
    let cmd_req = client
        .get(&url)
        .bearer_auth(key)
        .header("Accept", "application/json");
    let cmd_req = apply_opencode_session_header(cmd_req, cfg, None);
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
            let code = if e.is_timeout() {
                "timeout"
            } else {
                "network_error"
            };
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
        let body = read_body_limited(resp, ERROR_BODY_LIMIT)
            .await
            .unwrap_or_default();
        let (code, msg, retry) = classify_http_error(status_u16, &body, key);
        return Err((code, msg, retry, Some(status_u16)));
    }
    let body = read_body_limited(resp, 512 * 1024)
        .await
        .map_err(|e| ("network_error".to_string(), e, true, Some(status_u16)))?;
    let value: serde_json::Value = serde_json::from_str(&body).map_err(|_| {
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

fn emit_error<F>(
    emit: &mut F,
    request_id: &str,
    code: &str,
    message: &str,
    retryable: bool,
) -> Result<(), String>
where
    F: FnMut(AiStreamEvent) -> Result<(), String>,
{
    emit(AiStreamEvent::Error {
        request_id: request_id.to_string(),
        code: code.to_string(),
        message: message.to_string(),
        retryable,
    })
}

fn emit_retry<F>(
    emit: &mut F,
    request_id: &str,
    attempt: usize,
    max_attempts: usize,
    delay_ms: u64,
    code: &str,
    message: &str,
) -> Result<(), String>
where
    F: FnMut(AiStreamEvent) -> Result<(), String>,
{
    emit(AiStreamEvent::Retry {
        request_id: request_id.to_string(),
        attempt,
        max_attempts,
        delay_ms,
        code: code.to_string(),
        message: message.to_string(),
    })
}

fn emit_accum_events<F>(
    events: Vec<AccumEvent>,
    request_id: &str,
    secret: &str,
    emit: &mut F,
) -> Result<(), String>
where
    F: FnMut(AiStreamEvent) -> Result<(), String>,
{
    for ev in events {
        let out = match ev {
            AccumEvent::Delta(content) => AiStreamEvent::Delta {
                request_id: request_id.to_string(),
                content,
            },
            AccumEvent::Reasoning(content) => AiStreamEvent::Reasoning {
                request_id: request_id.to_string(),
                content,
            },
            AccumEvent::ToolProgress {
                index,
                name,
                arg_bytes,
            } => AiStreamEvent::ToolProgress {
                request_id: request_id.to_string(),
                index,
                name,
                arg_bytes,
            },
            AccumEvent::Done {
                message,
                finish_reason,
                usage,
            } => AiStreamEvent::Done {
                request_id: request_id.to_string(),
                message,
                finish_reason,
                usage,
            },
            AccumEvent::Error {
                code,
                message,
                retryable,
            } => AiStreamEvent::Error {
                request_id: request_id.to_string(),
                code,
                message: redact_secret(&message, secret),
                retryable,
            },
        };
        emit(out)?;
    }
    Ok(())
}

async fn sleep_cancellable(ms: u64, cancel: &Arc<AtomicBool>, poll_ms: u64) -> bool {
    let mut remaining = ms;
    let step = poll_ms.max(5);
    while remaining > 0 {
        if cancel.load(Ordering::SeqCst) {
            return false;
        }
        let step_ms = remaining.min(step);
        tokio::time::sleep(Duration::from_millis(step_ms)).await;
        remaining = remaining.saturating_sub(step_ms);
    }
    !cancel.load(Ordering::SeqCst)
}

/// Core streaming chat loop. All dependencies are injected so it can be tested
/// against a local mock HTTP server; errors are surfaced as `AiStreamEvent::Error`.
pub async fn run_chat_stream_core<F>(
    request_id: &str,
    request: AiChatRequest,
    cfg: &StoredAiConfig,
    key: &str,
    client: &reqwest::Client,
    cancel: &Arc<AtomicBool>,
    policy: &RetryPolicy,
    emit: &mut F,
) -> Result<(), String>
where
    F: FnMut(AiStreamEvent) -> Result<(), String>,
{
    if request.messages.is_empty() {
        return emit_error(emit, request_id, "invalid_input", "消息列表不能为空", false);
    }
    if cfg.base_url.trim().is_empty() {
        return emit_error(
            emit,
            request_id,
            "missing_base_url",
            "请先配置 Base URL",
            false,
        );
    }
    let model = request
        .model
        .as_deref()
        .map(|m| m.trim())
        .filter(|m| !m.is_empty())
        .map(|m| m.to_string())
        .unwrap_or_else(|| cfg.model.trim().to_string());
    if model.is_empty() {
        return emit_error(
            emit,
            request_id,
            "model_required",
            "请先选择或填写模型 ID",
            false,
        );
    }
    if cancel.load(Ordering::SeqCst) {
        return emit_error(emit, request_id, "cancelled", "已停止生成", true);
    }

    let explicit_session = request.session_id.clone();
    let max_attempts = policy.max_attempts.max(1);
    let poll_ms = policy.poll_interval_ms.max(5);
    let send_timeout = Duration::from_millis(cfg.timeout_ms.clamp(2_000, 300_000));
    let mut caps = PayloadCapabilities::default();
    let mut retries_used: usize = 0;
    let mut degrade_used: usize = 0;

    loop {
        if cancel.load(Ordering::SeqCst) {
            return emit_error(emit, request_id, "cancelled", "已停止生成", true);
        }
        let payload = build_chat_payload(&model, &request, cfg.temperature, cfg.max_tokens, &caps);
        let body = serde_json::to_string(&payload)
            .map_err(|e| encode_gateway_error("invalid_input", &e.to_string()))?;
        let url = format!("{}/chat/completions", cfg.base_url.trim_end_matches('/'));
        let chat_req = client
            .post(&url)
            .bearer_auth(key)
            .header("Content-Type", "application/json")
            .header("Accept", "text/event-stream, application/json")
            .body(body);
        let chat_req = apply_opencode_session_header(chat_req, cfg, explicit_session.as_deref());

        let request_fut = chat_req.send();
        tokio::pin!(request_fut);
        let send_started = Instant::now();
        let resp_result: Result<reqwest::Response, (String, String)> = loop {
            if cancel.load(Ordering::SeqCst) {
                return emit_error(emit, request_id, "cancelled", "已停止生成", true);
            }
            if send_started.elapsed() >= send_timeout {
                break Err(("timeout".to_string(), "模型请求超时".to_string()));
            }
            tokio::select! {
                res = &mut request_fut => {
                    break match res {
                        Ok(r) => Ok(r),
                        Err(e) => {
                            let code = if e.is_timeout() { "timeout" } else { "network_error" };
                            Err((code.to_string(), redact_secret(&e.to_string(), key)))
                        }
                    };
                }
                _ = tokio::time::sleep(Duration::from_millis(poll_ms)) => {}
            }
        };

        let resp = match resp_result {
            Ok(r) => r,
            Err((code, msg)) => {
                if retries_used + 1 < max_attempts {
                    retries_used += 1;
                    let delay = policy.backoff_delay_ms(retries_used - 1, None);
                    emit_retry(
                        emit,
                        request_id,
                        retries_used + 1,
                        max_attempts,
                        delay,
                        &code,
                        &msg,
                    )?;
                    if !sleep_cancellable(delay, cancel, poll_ms).await {
                        return emit_error(emit, request_id, "cancelled", "已停止生成", true);
                    }
                    continue;
                }
                return emit_error(emit, request_id, &code, &msg, true);
            }
        };

        let status = resp.status();
        if !status.is_success() {
            let status_u16 = status.as_u16();
            let retry_after_ms = parse_retry_after_ms(
                resp.headers().get("retry-after").and_then(|v| v.to_str().ok()),
            );
            let body = read_body_limited(resp, ERROR_BODY_LIMIT)
                .await
                .unwrap_or_default();
            let (code, msg, retryable) = classify_http_error(status_u16, &body, key);
            if code == "context_overflow" {
                return emit_error(emit, request_id, &code, &msg, false);
            }
            if (status_u16 == 400 || status_u16 == 422)
                && degrade_used < policy.max_capability_adaptations
            {
                if let Some(feature) = degrade_capability(&mut caps, status_u16, &body) {
                    degrade_used += 1;
                    let detail = extract_provider_message(&body);
                    let notice = if detail.is_empty() {
                        format!("HTTP {}", status_u16)
                    } else {
                        redact_secret(&detail, key)
                    };
                    emit(AiStreamEvent::CapabilityDegraded {
                        request_id: request_id.to_string(),
                        feature: feature.as_str().to_string(),
                        message: notice,
                    })?;
                    continue;
                }
            }
            if retryable && retries_used + 1 < max_attempts {
                retries_used += 1;
                let delay = policy.backoff_delay_ms(retries_used - 1, retry_after_ms);
                emit_retry(
                    emit,
                    request_id,
                    retries_used + 1,
                    max_attempts,
                    delay,
                    &code,
                    &msg,
                )?;
                if !sleep_cancellable(delay, cancel, poll_ms).await {
                    return emit_error(emit, request_id, "cancelled", "已停止生成", true);
                }
                continue;
            }
            return emit_error(emit, request_id, &code, &msg, retryable);
        }

        let content_type = resp
            .headers()
            .get("content-type")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
            .to_ascii_lowercase();
        if !caps.stream || content_type.contains("application/json") {
            let body = match read_body_limited(resp, 2 * 1024 * 1024).await {
                Ok(b) => b,
                Err(e) => {
                    return emit_error(
                        emit,
                        request_id,
                        "network_error",
                        &redact_secret(&e, key),
                        true,
                    )
                }
            };
            return match StreamAccumulator::parse_non_stream_events(&body, key) {
                Some(events) => emit_accum_events(events, request_id, key, emit),
                None => emit_error(
                    emit,
                    request_id,
                    "invalid_response",
                    "模型返回内容无法解析",
                    false,
                ),
            };
        }

        let mut resp = resp;
        let mut acc = StreamAccumulator::new();
        let mut decoder = IncrementalUtf8Decoder::new();
        let mut idle_started = Instant::now();
        let idle_limit = Duration::from_millis(cfg.timeout_ms.clamp(5_000, 300_000));
        loop {
            if cancel.load(Ordering::SeqCst) {
                return emit_error(emit, request_id, "cancelled", "已停止生成", true);
            }
            if idle_started.elapsed() >= idle_limit {
                return emit_error(emit, request_id, "timeout", "模型响应超时", true);
            }
            // reqwest/hyper body polling is cancel-safe: a timed-out `chunk()` poll
            // leaves unread bytes buffered in the response body for the next poll.
            let chunk_res = tokio::time::timeout(
                Duration::from_millis(poll_ms),
                resp.chunk(),
            )
            .await;
            match chunk_res {
                Err(_) => continue,
                Ok(Err(e)) => {
                    let code = if e.is_timeout() { "timeout" } else { "network_error" };
                    let msg = redact_secret(&e.to_string(), key);
                    return emit_error(emit, request_id, code, &msg, true);
                }
                Ok(Ok(None)) => break,
                Ok(Ok(Some(bytes))) => {
                    idle_started = Instant::now();
                    let text = decoder.push_bytes(&bytes);
                    if !text.is_empty() {
                        let events = acc.push(&text);
                        emit_accum_events(events, request_id, key, emit)?;
                    }
                    if acc.is_finished() {
                        break;
                    }
                }
            }
        }
        let tail = decoder.finish();
        if !tail.is_empty() && !acc.is_finished() {
            let events = acc.push(&tail);
            emit_accum_events(events, request_id, key, emit)?;
        }
        if !acc.is_finished() {
            if let Some(ev) = acc.finish(None) {
                emit_accum_events(vec![ev], request_id, key, emit)?;
            }
        }
        return Ok(());
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};
    use std::collections::VecDeque;
    use std::io::{Read, Write};
    use std::net::{Shutdown, TcpListener, TcpStream};
    use std::sync::atomic::AtomicBool;
    use std::sync::{Arc, Mutex};
    use std::thread;
    use std::time::Duration;

    const TEST_KEY: &str = "sk-testsecret123456";

    #[derive(Clone)]
    struct MockResponse {
        status: u16,
        content_type: String,
        extra_headers: Vec<(String, String)>,
        chunks: Vec<Vec<u8>>,
        delay_ms: u64,
    }

    impl MockResponse {
        fn sse(chunks: Vec<Vec<u8>>) -> Self {
            Self {
                status: 200,
                content_type: "text/event-stream".to_string(),
                extra_headers: vec![],
                chunks,
                delay_ms: 0,
            }
        }

        fn sse_text(text: &str) -> Self {
            Self::sse(vec![text.as_bytes().to_vec()])
        }

        fn json(body: &str) -> Self {
            Self {
                status: 200,
                content_type: "application/json".to_string(),
                extra_headers: vec![],
                chunks: vec![body.as_bytes().to_vec()],
                delay_ms: 0,
            }
        }

        fn status(status: u16, body: &str) -> Self {
            Self {
                status,
                content_type: "application/json".to_string(),
                extra_headers: vec![],
                chunks: vec![body.as_bytes().to_vec()],
                delay_ms: 0,
            }
        }

        fn header(mut self, key: &str, value: &str) -> Self {
            self.extra_headers
                .push((key.to_string(), value.to_string()));
            self
        }

        fn with_delay(mut self, ms: u64) -> Self {
            self.delay_ms = ms;
            self
        }
    }

    struct MockServer {
        base_url: String,
        requests: Arc<Mutex<Vec<String>>>,
    }

    fn find_subslice(haystack: &[u8], needle: &[u8]) -> Option<usize> {
        haystack
            .windows(needle.len())
            .position(|window| window == needle)
    }

    fn read_http_request(stream: &mut TcpStream) -> String {
        let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
        let mut buf: Vec<u8> = Vec::new();
        let mut tmp = [0u8; 2048];
        let mut header_end: Option<usize> = None;
        loop {
            match stream.read(&mut tmp) {
                Ok(0) => break,
                Ok(n) => {
                    buf.extend_from_slice(&tmp[..n]);
                    if header_end.is_none() {
                        if let Some(pos) = find_subslice(&buf, b"\r\n\r\n") {
                            header_end = Some(pos + 4);
                        }
                    }
                    if let Some(end) = header_end {
                        let head = String::from_utf8_lossy(&buf[..end]).to_ascii_lowercase();
                        let content_len = head
                            .lines()
                            .find_map(|line| line.strip_prefix("content-length:"))
                            .and_then(|v| v.trim().parse::<usize>().ok())
                            .unwrap_or(0);
                        if buf.len() >= end + content_len {
                            break;
                        }
                    }
                }
                Err(_) => break,
            }
        }
        String::from_utf8_lossy(&buf).to_string()
    }

    fn request_body(raw_request: &str) -> Value {
        let (_, body) = raw_request
            .split_once("\r\n\r\n")
            .expect("http header separator");
        serde_json::from_str(body).expect("json body")
    }

    fn start_mock_server(responses: Vec<MockResponse>) -> MockServer {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind mock server");
        let addr = listener.local_addr().expect("local addr");
        let requests = Arc::new(Mutex::new(Vec::new()));
        let reqs_clone = requests.clone();
        let queue: VecDeque<MockResponse> = responses.into();
        let queue = Arc::new(Mutex::new(queue));
        thread::spawn(move || {
            loop {
                let next = {
                    let mut queue = queue.lock().expect("queue lock");
                    queue.pop_front()
                };
                let Some(resp) = next else {
                    break;
                };
                let Ok((mut stream, _)) = listener.accept() else {
                    break;
                };
                let raw = read_http_request(&mut stream);
                reqs_clone.lock().expect("requests lock").push(raw);
                let mut head = format!(
                    "HTTP/1.1 {} Mock\r\nContent-Type: {}\r\nConnection: close\r\n",
                    resp.status, resp.content_type
                );
                for (k, v) in &resp.extra_headers {
                    head.push_str(&format!("{}: {}\r\n", k, v));
                }
                head.push_str("\r\n");
                let _ = stream.write_all(head.as_bytes());
                let _ = stream.flush();
                for (idx, chunk) in resp.chunks.iter().enumerate() {
                    if idx > 0 && resp.delay_ms > 0 {
                        thread::sleep(Duration::from_millis(resp.delay_ms));
                    }
                    if stream.write_all(chunk).is_err() {
                        break;
                    }
                    let _ = stream.flush();
                }
                let _ = stream.shutdown(Shutdown::Both);
            }
        });
        MockServer {
            base_url: format!("http://{}", addr),
            requests,
        }
    }

    fn test_client() -> reqwest::Client {
        reqwest::Client::builder()
            .no_proxy()
            .build()
            .expect("test client")
    }

    fn test_config(base_url: &str) -> StoredAiConfig {
        StoredAiConfig {
            provider_preset: "custom".to_string(),
            base_url: base_url.to_string(),
            model: "mock-model".to_string(),
            temperature: 0.4,
            max_tokens: 512,
            timeout_ms: 5_000,
            auto_apply_low_risk: false,
            default_language: "zh-CN".to_string(),
            custom_instructions: String::new(),
        }
    }

    fn chat_request(messages: Vec<Value>) -> AiChatRequest {
        AiChatRequest {
            model: None,
            messages,
            tools: None,
            tool_choice: None,
            temperature: None,
            max_tokens: None,
            session_id: None,
        }
    }

    fn fast_policy() -> RetryPolicy {
        RetryPolicy {
            max_attempts: 3,
            base_delay_ms: 5,
            max_delay_ms: 20,
            poll_interval_ms: 5,
            max_capability_adaptations: 6,
        }
    }

    fn run_collect(
        server: &MockServer,
        request: AiChatRequest,
        cancel: &Arc<AtomicBool>,
        policy: &RetryPolicy,
    ) -> Vec<AiStreamEvent> {
        let cfg = test_config(&server.base_url);
        let client = test_client();
        let mut events: Vec<AiStreamEvent> = Vec::new();
        let result = tauri::async_runtime::block_on(run_chat_stream_core(
            "req-test",
            request,
            &cfg,
            TEST_KEY,
            &client,
            cancel,
            policy,
            &mut |ev| {
                events.push(ev);
                Ok(())
            },
        ));
        result.expect("stream core should not return transport-level errors");
        events
    }

    fn deltas(events: &[AiStreamEvent]) -> String {
        events
            .iter()
            .filter_map(|e| match e {
                AiStreamEvent::Delta { content, .. } => Some(content.as_str()),
                _ => None,
            })
            .collect()
    }

    fn done_event(events: &[AiStreamEvent]) -> Option<(&str, Option<&str>, Option<&super::super::protocol::AiUsage>)> {
        events.iter().find_map(|e| match e {
            AiStreamEvent::Done {
                message,
                finish_reason,
                usage,
                ..
            } => Some((message.content.as_str(), finish_reason.as_deref(), usage.as_ref())),
            _ => None,
        })
    }

    fn error_event(events: &[AiStreamEvent]) -> Option<(&str, &str, bool)> {
        events.iter().rev().find_map(|e| match e {
            AiStreamEvent::Error {
                code,
                message,
                retryable,
                ..
            } => Some((code.as_str(), message.as_str(), *retryable)),
            _ => None,
        })
    }

    #[test]
    fn streams_split_multibyte_utf8_chunks_without_replacement() {
        let sse = concat!(
            "data: {\"choices\":[{\"delta\":{\"content\":\"你好，世界🚀\"}}]}\n\n",
            "data: {\"choices\":[{\"delta\":{\"content\":\"，继续\"},\"finish_reason\":\"stop\"}]}\n\n",
            "data: [DONE]\n\n"
        );
        let bytes = sse.as_bytes();
        let first_cn = sse.find('你').expect("find chinese") ;
        let rocket = sse.find('🚀').expect("find emoji");
        let mut cuts = vec![0usize];
        // Cut inside '你' (3 bytes), inside '好' (3 bytes), and inside '🚀' (4 bytes).
        let mut points = vec![first_cn + 1, first_cn + 3 + 2, rocket + 2];
        points.sort_unstable();
        cuts.extend(points);
        cuts.push(bytes.len());
        let mut chunks: Vec<Vec<u8>> = Vec::new();
        for pair in cuts.windows(2) {
            chunks.push(bytes[pair[0]..pair[1]].to_vec());
        }
        let server = start_mock_server(vec![MockResponse::sse(chunks)]);
        let cancel = Arc::new(AtomicBool::new(false));
        let events = run_collect(
            &server,
            chat_request(vec![json!({"role":"user","content":"hi"})]),
            &cancel,
            &fast_policy(),
        );
        assert_eq!(deltas(&events), "你好，世界🚀，继续");
        assert!(!deltas(&events).contains('\u{FFFD}'));
        let (content, finish, _) = done_event(&events).expect("done event");
        assert_eq!(content, "你好，世界🚀，继续");
        assert_eq!(finish, Some("stop"));
    }

    #[test]
    fn parses_fragmented_and_object_tool_arguments_with_progress_usage() {
        let sse = concat!(
            "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"id\":\"call_1\",\"function\":{\"name\":\"read_\",\"arguments\":\"{\\\"page\"}}]}}]}\n\n",
            "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"function\":{\"name\":\"document\",\"arguments\":\"Id\\\":\\\"p1\\\"}\"}}]}}]}\n\n",
            "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":1,\"id\":\"call_2\",\"function\":{\"name\":\"find_content\",\"arguments\":{\"pageId\":\"p2\",\"quote\":\"复盘\"}}}]}}]}\n\n",
            "data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"tool_calls\"}],\"usage\":{\"prompt_tokens\":20,\"completion_tokens\":9,\"total_tokens\":29}}\n\n",
            "data: [DONE]\n\n"
        );
        let server = start_mock_server(vec![MockResponse::sse_text(sse)]);
        let cancel = Arc::new(AtomicBool::new(false));
        let events = run_collect(
            &server,
            chat_request(vec![json!({"role":"user","content":"读一下"})]),
            &cancel,
            &fast_policy(),
        );
        let done = events.iter().find_map(|e| match e {
            AiStreamEvent::Done {
                message,
                finish_reason,
                usage,
                ..
            } => Some((message, finish_reason, usage)),
            _ => None,
        });
        let (message, finish_reason, usage) = done.expect("done event");
        assert_eq!(message.tool_calls.len(), 2);
        assert_eq!(message.tool_calls[0].id, "call_1");
        assert_eq!(message.tool_calls[0].name, "read_document");
        assert_eq!(message.tool_calls[0].arguments, "{\"pageId\":\"p1\"}");
        assert_eq!(message.tool_calls[1].id, "call_2");
        assert_eq!(message.tool_calls[1].name, "find_content");
        let second_args: Value = serde_json::from_str(&message.tool_calls[1].arguments).expect("object args serialized");
        assert_eq!(second_args["pageId"], "p2");
        assert_eq!(second_args["quote"], "复盘");
        assert_eq!(finish_reason.as_deref(), Some("tool_calls"));
        assert_eq!(usage.as_ref().and_then(|u| u.total_tokens), Some(29));
        let progress = events
            .iter()
            .filter(|e| matches!(e, AiStreamEvent::ToolProgress { .. }))
            .count();
        assert!(progress >= 2, "expected tool_progress events");
    }

    #[test]
    fn non_stream_json_emits_tool_progress_delta_reasoning_done_usage() {
        let body = r#"{"choices":[{"message":{"content":"先读取","reasoning_content":"思考","tool_calls":[{"id":"call_obj","type":"function","function":{"name":"find_content","arguments":{"pageId":"p1","quote":"复盘"}}}]},"finish_reason":"tool_calls"}],"usage":{"prompt_tokens":7,"completion_tokens":4,"total_tokens":11}}"#;
        let server = start_mock_server(vec![MockResponse::json(body)]);
        let cancel = Arc::new(AtomicBool::new(false));
        let events = run_collect(
            &server,
            chat_request(vec![json!({"role":"user","content":"找一下"})]),
            &cancel,
            &fast_policy(),
        );
        assert_eq!(deltas(&events), "先读取");
        assert!(events.iter().any(|e| matches!(e, AiStreamEvent::Reasoning { content, .. } if content == "思考")));
        assert!(events.iter().any(|e| matches!(e, AiStreamEvent::ToolProgress { name, .. } if name == "find_content")));
        let done = events.iter().find_map(|e| match e {
            AiStreamEvent::Done { message, finish_reason, usage, .. } => Some((message, finish_reason, usage)),
            _ => None,
        }).expect("done");
        assert_eq!(done.0.tool_calls[0].id, "call_obj");
        assert_eq!(done.0.tool_calls[0].name, "find_content");
        let args: Value = serde_json::from_str(&done.0.tool_calls[0].arguments).expect("args json");
        assert_eq!(args["pageId"], "p1");
        assert_eq!(args["quote"], "复盘");
        assert_eq!(done.1.as_deref(), Some("tool_calls"));
        assert_eq!(done.2.as_ref().and_then(|u| u.total_tokens), Some(11));
    }

    #[test]
    fn eof_without_done_marker_finalizes_partial_stream() {
        let sse = "data: {\"choices\":[{\"delta\":{\"content\":\"partial\"}}]}\n\n";
        let server = start_mock_server(vec![MockResponse::sse_text(sse)]);
        let cancel = Arc::new(AtomicBool::new(false));
        let events = run_collect(
            &server,
            chat_request(vec![json!({"role":"user","content":"hi"})]),
            &cancel,
            &fast_policy(),
        );
        assert_eq!(deltas(&events), "partial");
        let (content, _, _) = done_event(&events).expect("synthesized done");
        assert_eq!(content, "partial");
    }

    #[test]
    fn retries_503_then_succeeds_with_retry_events() {
        let ok_sse = "data: {\"choices\":[{\"delta\":{\"content\":\"ok\"},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n";
        let server = start_mock_server(vec![
            MockResponse::status(503, "{\"error\":{\"message\":\"busy\"}}"),
            MockResponse::sse_text(ok_sse),
        ]);
        let cancel = Arc::new(AtomicBool::new(false));
        let events = run_collect(
            &server,
            chat_request(vec![json!({"role":"user","content":"hi"})]),
            &cancel,
            &fast_policy(),
        );
        assert_eq!(deltas(&events), "ok");
        assert!(events.iter().any(|e| matches!(
            e,
            AiStreamEvent::Retry { attempt: 2, max_attempts: 3, code, .. } if code == "provider_error"
        )));
        let requests = server.requests.lock().expect("requests");
        assert_eq!(requests.len(), 2);
    }

    #[test]
    fn retries_429_with_bounded_retry_after_delay() {
        let ok_sse = "data: {\"choices\":[{\"delta\":{\"content\":\"after-limit\"},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n";
        let server = start_mock_server(vec![
            MockResponse::status(429, "{\"error\":{\"message\":\"rate limited\"}}")
                .header("Retry-After", "10"),
            MockResponse::sse_text(ok_sse),
        ]);
        let cancel = Arc::new(AtomicBool::new(false));
        let policy = fast_policy();
        let events = run_collect(
            &server,
            chat_request(vec![json!({"role":"user","content":"hi"})]),
            &cancel,
            &policy,
        );
        assert_eq!(deltas(&events), "after-limit");
        let retry = events.iter().find_map(|e| match e {
            AiStreamEvent::Retry { delay_ms, code, .. } => Some((*delay_ms, code.as_str())),
            _ => None,
        });
        let (delay_ms, code) = retry.expect("retry event");
        assert_eq!(code, "rate_limited");
        assert_eq!(delay_ms, policy.max_delay_ms);
    }

    #[test]
    fn fails_fast_on_400_and_401_and_redacts_secret() {
        let server401 = start_mock_server(vec![MockResponse::status(
            401,
            &format!("{{\"error\":{{\"message\":\"Invalid key {}\"}}}}", TEST_KEY),
        )]);
        let cancel = Arc::new(AtomicBool::new(false));
        let events = run_collect(
            &server401,
            chat_request(vec![json!({"role":"user","content":"hi"})]),
            &cancel,
            &fast_policy(),
        );
        let (code, message, retryable) = error_event(&events).expect("error event");
        assert_eq!(code, "auth_failed");
        assert!(!retryable);
        assert!(!message.contains(TEST_KEY));
        assert!(message.contains("***"));
        assert_eq!(server401.requests.lock().unwrap().len(), 1);

        let server400 = start_mock_server(vec![MockResponse::status(
            400,
            "{\"error\":{\"message\":\"missing messages\"}}",
        )]);
        let events = run_collect(
            &server400,
            chat_request(vec![json!({"role":"user","content":"hi"})]),
            &cancel,
            &fast_policy(),
        );
        let (code, _, retryable) = error_event(&events).expect("error event");
        assert_eq!(code, "invalid_request");
        assert!(!retryable);
        assert_eq!(server400.requests.lock().unwrap().len(), 1);
    }

    #[test]
    fn context_overflow_is_classified_and_not_retried() {
        let server = start_mock_server(vec![MockResponse::status(
            400,
            "{\"error\":{\"message\":\"This model's maximum context length is 8192 tokens\"}}",
        )]);
        let cancel = Arc::new(AtomicBool::new(false));
        let events = run_collect(
            &server,
            chat_request(vec![json!({"role":"user","content":"hi"})]),
            &cancel,
            &fast_policy(),
        );
        let (code, _, retryable) = error_event(&events).expect("error event");
        assert_eq!(code, "context_overflow");
        assert!(!retryable);
        assert_eq!(server.requests.lock().unwrap().len(), 1);
        assert!(!events.iter().any(|e| matches!(e, AiStreamEvent::Retry { .. })));
    }

    #[test]
    fn degrades_unsupported_capabilities_sequentially_until_success() {
        let ok_json = r#"{"choices":[{"message":{"content":"final"},"finish_reason":"stop"}]}"#;
        let server = start_mock_server(vec![
            MockResponse::status(400, "{\"error\":{\"message\":\"tools are not supported\"}}"),
            MockResponse::status(400, "{\"error\":{\"message\":\"temperature is not supported\"}}"),
            MockResponse::status(400, "{\"error\":{\"message\":\"unsupported parameter: max_tokens\"}}"),
            MockResponse::status(400, "{\"error\":{\"message\":\"max_completion_tokens not supported\"}}"),
            MockResponse::status(400, "{\"error\":{\"message\":\"stream is not supported\"}}"),
            MockResponse::json(ok_json),
        ]);
        let mut request = chat_request(vec![json!({"role":"user","content":"hi"})]);
        request.tools = Some(vec![json!({
            "type": "function",
            "function": {"name": "dummy_tool", "parameters": {"type": "object"}}
        })]);
        let cancel = Arc::new(AtomicBool::new(false));
        let events = run_collect(&server, request, &cancel, &fast_policy());

        assert_eq!(deltas(&events), "final");
        let features: Vec<&str> = events
            .iter()
            .filter_map(|e| match e {
                AiStreamEvent::CapabilityDegraded { feature, .. } => Some(feature.as_str()),
                _ => None,
            })
            .collect();
        assert_eq!(
            features,
            vec!["tools", "temperature", "max_tokens", "max_tokens", "stream"]
        );
        let requests = server.requests.lock().expect("requests");
        assert_eq!(requests.len(), 6);
        let first = request_body(&requests[0]);
        assert!(first.get("tools").is_some());
        assert!(first.get("tool_choice").is_some());
        assert!(first.get("temperature").is_some());
        assert!(first.get("max_tokens").is_some());
        assert_eq!(first.get("stream"), Some(&json!(true)));

        let second = request_body(&requests[1]);
        assert!(second.get("tools").is_none());
        assert!(second.get("tool_choice").is_none());
        assert!(second.get("temperature").is_some());
        assert!(second.get("max_tokens").is_some());

        let third = request_body(&requests[2]);
        assert!(third.get("temperature").is_none());
        assert!(third.get("max_tokens").is_some());

        let fourth = request_body(&requests[3]);
        assert!(fourth.get("max_tokens").is_none());
        assert!(fourth.get("max_completion_tokens").is_some());

        let fifth = request_body(&requests[4]);
        assert!(fifth.get("max_tokens").is_none());
        assert!(fifth.get("max_completion_tokens").is_none());
        assert_eq!(fifth.get("stream"), Some(&json!(true)));

        let sixth = request_body(&requests[5]);
        for key in [
            "tools",
            "tool_choice",
            "temperature",
            "max_tokens",
            "max_completion_tokens",
            "stream",
        ] {
            assert!(sixth.get(key).is_none(), "expected {} to be omitted", key);
        }
    }

    #[test]
    fn sends_auth_header_and_omits_opencode_session_for_non_opencode_host() {
        let ok_sse = "data: {\"choices\":[{\"delta\":{\"content\":\"ok\"},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n";
        let server = start_mock_server(vec![MockResponse::sse_text(ok_sse)]);
        let cancel = Arc::new(AtomicBool::new(false));
        let mut request = chat_request(vec![json!({"role":"user","content":"hi"})]);
        request.session_id = Some("chat-1".to_string());
        let _ = run_collect(&server, request, &cancel, &fast_policy());
        let requests = server.requests.lock().expect("requests");
        let lower = requests[0].to_ascii_lowercase();
        assert!(lower.contains("authorization: bearer sk-testsecret"));
        assert!(!lower.contains("x-opencode-session"));
        let body = request_body(&requests[0]);
        assert_eq!(body["model"], "mock-model");
        assert_eq!(body["stream"], true);
        assert_eq!(body["messages"][0]["content"], "hi");
    }

    #[test]
    fn cancels_during_stream_and_during_backoff_promptly() {
        // Cancel mid-stream while the server is holding back the second chunk.
        let first_chunk = b"data: {\"choices\":[{\"delta\":{\"content\":\"partial1\"}}]}\n\n".to_vec();
        let late_chunk = b"data: {\"choices\":[{\"delta\":{\"content\":\"late\"},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n".to_vec();
        let server = start_mock_server(vec![
            MockResponse::sse(vec![first_chunk, late_chunk]).with_delay(500)
        ]);
        let cancel = Arc::new(AtomicBool::new(false));
        let cancel_clone = cancel.clone();
        let trigger = thread::spawn(move || {
            thread::sleep(Duration::from_millis(120));
            cancel_clone.store(true, Ordering::SeqCst);
        });
        let started = Instant::now();
        let events = run_collect(
            &server,
            chat_request(vec![json!({"role":"user","content":"hi"})]),
            &cancel,
            &fast_policy(),
        );
        trigger.join().ok();
        assert!(started.elapsed() < Duration::from_millis(450));
        let streamed = deltas(&events);
        assert!(streamed.contains("partial1"));
        assert!(!streamed.contains("late"));
        let (code, _, retryable) = error_event(&events).expect("cancel error");
        assert_eq!(code, "cancelled");
        assert!(retryable);

        // Cancel during retry backoff: only one request should reach the server.
        let server2 = start_mock_server(vec![MockResponse::status(
            503,
            "{\"error\":{\"message\":\"busy\"}}",
        )]);
        let cancel2 = Arc::new(AtomicBool::new(false));
        let cancel2_clone = cancel2.clone();
        let trigger2 = thread::spawn(move || {
            thread::sleep(Duration::from_millis(80));
            cancel2_clone.store(true, Ordering::SeqCst);
        });
        let policy = RetryPolicy {
            max_attempts: 3,
            base_delay_ms: 1_000,
            max_delay_ms: 1_000,
            poll_interval_ms: 5,
            max_capability_adaptations: 4,
        };
        let started2 = Instant::now();
        let events2 = run_collect(
            &server2,
            chat_request(vec![json!({"role":"user","content":"hi"})]),
            &cancel2,
            &policy,
        );
        trigger2.join().ok();
        assert!(started2.elapsed() < Duration::from_millis(600));
        assert!(events2.iter().any(|e| matches!(e, AiStreamEvent::Retry { .. })));
        let (code2, _, _) = error_event(&events2).expect("cancel error");
        assert_eq!(code2, "cancelled");
        assert_eq!(server2.requests.lock().unwrap().len(), 1);
    }
}
