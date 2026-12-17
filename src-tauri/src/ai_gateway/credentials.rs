//! Provider configuration, DPAPI-protected credential storage and config policy migration (L3 adapter).

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

use crate::db::{get_db_connection, query_setting, save_setting};
use super::protocol::{encode_gateway_error, normalize_base_url};

pub const SETTING_KEY: &str = "docs_ai_config_v1";
pub const POLICY_MIGRATION_SETTING_KEY: &str = "docs_ai_policy_v2_migrated";
pub const DEFAULT_BASE_URL: &str = "https://opencode.ai/zen/go/v1";
pub const DEFAULT_PROVIDER_PRESET: &str = "opencode_go";
pub const DEFAULT_LANGUAGE: &str = "zh-CN";
const CREDENTIAL_FILE_NAME: &str = "ai-credentials.bin";
const CREDENTIAL_DIR_NAME: &str = "SelfWork";
const MAX_KEY_LEN: usize = 4096;
const MAX_MODEL_LEN: usize = 200;
const MAX_CUSTOM_INSTRUCTIONS_CHARS: usize = 4000;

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
    #[serde(default)]
    pub custom_instructions: String,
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
            custom_instructions: String::new(),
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
    pub custom_instructions: String,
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
            custom_instructions: c.custom_instructions.clone(),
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
    pub custom_instructions: Option<String>,
    pub api_key: Option<String>,
    pub clear_api_key: Option<bool>,
}

// ==================== Credential Storage (DPAPI on Windows) ====================

fn credential_path() -> Result<PathBuf, String> {
    #[cfg(windows)]
    let base = std::env::var_os("APPDATA").map(PathBuf::from).or_else(|| {
        std::env::var_os("USERPROFILE")
            .map(|p| PathBuf::from(p).join("AppData").join("Roaming"))
    });
    #[cfg(not(windows))]
    let base = std::env::var_os("XDG_DATA_HOME").map(PathBuf::from).or_else(|| {
        std::env::var_os("HOME").map(|p| PathBuf::from(p).join(".local").join("share"))
    });
    let base = base.ok_or_else(|| {
        encode_gateway_error("credential_store_unavailable", "无法定位系统凭据目录")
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
    Ok(plain.to_vec())
}

#[cfg(not(windows))]
fn unprotect_secret(encrypted: &[u8]) -> Result<Vec<u8>, String> {
    Ok(encrypted.to_vec())
}

pub fn write_key_file(plain_key: &str) -> Result<(), String> {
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

pub fn remove_key_file() -> Result<(), String> {
    let path = credential_path()?;
    if path.exists() {
        fs::remove_file(&path).map_err(|_| {
            encode_gateway_error("credential_store_failed", "清除凭据失败")
        })?;
    }
    Ok(())
}

pub fn has_stored_key() -> bool {
    credential_path()
        .ok()
        .map(|p| p.exists() && fs::metadata(&p).map(|m| m.len() > 0).unwrap_or(false))
        .unwrap_or(false)
}

pub fn read_stored_key() -> Result<String, String> {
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

// ==================== Config Persistence & Policy Migration ====================

/// One-time migration: legacy stored `autoApplyLowRisk: true` without the v2 marker is reset to false.
pub fn apply_policy_migration(cfg: &mut StoredAiConfig, marker_present: bool) -> bool {
    if !marker_present && cfg.auto_apply_low_risk {
        cfg.auto_apply_low_risk = false;
        true
    } else {
        false
    }
}

pub fn load_stored_config_from_conn(
    conn: &rusqlite::Connection,
) -> Result<StoredAiConfig, String> {
    let raw = query_setting(conn, SETTING_KEY)
        .map_err(|e| encode_gateway_error("config_load_failed", &e.to_string()))?;
    let mut cfg = raw
        .and_then(|text| serde_json::from_str::<StoredAiConfig>(&text).ok())
        .unwrap_or_default();
    if cfg.base_url.trim().is_empty() {
        cfg.base_url = default_base_url();
    }
    if cfg.provider_preset.trim().is_empty() {
        cfg.provider_preset = default_provider_preset();
    }
    let marker = query_setting(conn, POLICY_MIGRATION_SETTING_KEY)
        .map_err(|e| encode_gateway_error("config_load_failed", &e.to_string()))?;
    let marker_present = marker.as_deref() == Some("true");
    let migrated = apply_policy_migration(&mut cfg, marker_present);
    if migrated {
        persist_stored_config_to_conn(conn, &cfg)?;
    }
    if !marker_present {
        save_setting(conn, POLICY_MIGRATION_SETTING_KEY, "true")
            .map_err(|e| encode_gateway_error("config_save_failed", &e.to_string()))?;
    }
    Ok(cfg)
}

pub fn load_stored_config() -> Result<StoredAiConfig, String> {
    let conn = get_db_connection().map_err(|e| encode_gateway_error("config_load_failed", &e))?;
    load_stored_config_from_conn(&conn)
}

pub fn persist_stored_config_to_conn(
    conn: &rusqlite::Connection,
    cfg: &StoredAiConfig,
) -> Result<(), String> {
    let text = serde_json::to_string(cfg)
        .map_err(|e| encode_gateway_error("config_save_failed", &e.to_string()))?;
    save_setting(conn, SETTING_KEY, &text)
        .map_err(|e| encode_gateway_error("config_save_failed", &e.to_string()))
}

pub fn persist_stored_config(cfg: &StoredAiConfig) -> Result<(), String> {
    let conn = get_db_connection().map_err(|e| encode_gateway_error("config_save_failed", &e))?;
    persist_stored_config_to_conn(&conn, cfg)
}

fn sanitize_custom_instructions(raw: &str) -> String {
    let cleaned: String = raw
        .trim()
        .chars()
        .filter(|c| !c.is_control() || matches!(c, '\n' | '\r' | '\t'))
        .collect();
    if cleaned.chars().count() > MAX_CUSTOM_INSTRUCTIONS_CHARS {
        cleaned.chars().take(MAX_CUSTOM_INSTRUCTIONS_CHARS).collect()
    } else {
        cleaned
    }
}

pub fn sanitize_config_into(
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
    if let Some(custom) = input.custom_instructions {
        next.custom_instructions = sanitize_custom_instructions(&custom);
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai_gateway::protocol::{classify_http_error, redact_secret};

    fn empty_input() -> AiConfigInput {
        AiConfigInput {
            provider_preset: None,
            base_url: None,
            model: None,
            temperature: None,
            max_tokens: None,
            timeout_ms: None,
            auto_apply_low_risk: None,
            default_language: None,
            custom_instructions: None,
            api_key: None,
            clear_api_key: None,
        }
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
            custom_instructions: Some("  保持简洁\t\n不要编造  ".into()),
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
        assert_eq!(next.custom_instructions, "保持简洁\t\n不要编造");
        assert_eq!(key.as_deref(), Some("sk-abc"));
        assert!(!clear);
    }

    #[test]
    fn legacy_auto_apply_config_migrates_once_and_explicit_opt_in_persists() {
        let conn = rusqlite::Connection::open_in_memory().unwrap();
        crate::db::init_db_schema(&conn).unwrap();
        let mut legacy = StoredAiConfig::default();
        legacy.auto_apply_low_risk = true;
        legacy.model = "muse-ember-1.1".into();
        persist_stored_config_to_conn(&conn, &legacy).unwrap();

        let loaded = load_stored_config_from_conn(&conn).unwrap();
        assert!(!loaded.auto_apply_low_risk);
        assert_eq!(loaded.model, "muse-ember-1.1");

        let saved = sanitize_config_into(
            loaded,
            AiConfigInput {
                auto_apply_low_risk: Some(true),
                ..empty_input()
            },
        )
        .unwrap();
        persist_stored_config_to_conn(&conn, &saved.0).unwrap();
        let reloaded = load_stored_config_from_conn(&conn).unwrap();
        assert!(reloaded.auto_apply_low_risk);
    }

    #[test]
    fn redaction_and_error_classification_contract() {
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
