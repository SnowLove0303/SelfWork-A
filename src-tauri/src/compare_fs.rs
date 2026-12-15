use serde::{Deserialize, Serialize};
use std::collections::hash_map::DefaultHasher;
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::UNIX_EPOCH;

const MAX_READABLE_FILE_BYTES: u64 = 64 * 1024 * 1024;
const MAX_DIRECTORY_SCAN_ENTRIES: usize = 4000;
const MAX_DIRECTORY_SCAN_DEPTH: usize = 5;
static LIBREOFFICE_CONVERT_LOCK: Mutex<()> = Mutex::new(());
static OFFICE_COM_CONVERT_LOCK: Mutex<()> = Mutex::new(());
static NATIVE_OFFICE_COM_AVAILABLE: OnceLock<bool> = OnceLock::new();
const WINDOWS_OFFICE_COM_PROGIDS: &[&str] = &[
    "KWPS.Application",
    "WPS.Application",
    "Word.Application",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompareDirEntryDto {
    pub name: String,
    pub path: String,
    pub parent_dir: String,
    pub ext: String,
    pub is_dir: bool,
    pub size_bytes: u64,
    pub modified_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompareDirListingDto {
    pub dir_path: String,
    pub parent_path: Option<String>,
    pub entries: Vec<CompareDirEntryDto>,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ComparePathResolveDto {
    Dir {
        listing: CompareDirListingDto,
    },
    #[serde(rename_all = "camelCase")]
    File {
        listing: CompareDirListingDto,
        selected_file_path: String,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompareFilePayloadDto {
    pub path: String,
    pub name: String,
    pub parent_dir: String,
    pub ext: String,
    pub size_bytes: u64,
    pub modified_ms: u64,
    pub base64_content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompareFileStatDto {
    pub path: String,
    pub exists: bool,
    pub size_bytes: u64,
    pub modified_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompareDocConvertDto {
    pub status: String, // "converted" | "fallback_text" | "unavailable"
    pub converter_name: Option<String>,
    pub reason: Option<String>,
    pub base64_docx: Option<String>,
    pub fallback_text: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ComparePdfConvertDto {
    pub status: String, // "converted" | "fallback_text" | "unavailable"
    pub converter_name: Option<String>,
    pub reason: Option<String>,
    pub pdf_path: Option<String>,
    pub fallback_text: Option<String>,
}

pub(crate) fn compare_mime_for_path(path: &Path) -> &'static str {
    match normalized_ext(path).as_str() {
        "pdf" => "application/pdf",
        "docx" => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "doc" => "application/msword",
        "xlsx" => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "xls" => "application/vnd.ms-excel",
        "csv" => "text/csv; charset=utf-8",
        "md" | "markdown" => "text/markdown; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "txt" | "log" | "xml" | "yaml" | "yml" | "toml" => "text/plain; charset=utf-8",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "svg" => "image/svg+xml",
        _ => "application/octet-stream",
    }
}

pub(crate) fn validate_readable_local_file(file_path: &str) -> Result<(PathBuf, fs::Metadata), String> {
    let trimmed = crate::strip_outer_quotes(file_path);
    if trimmed.is_empty() {
        return Err("文件路径不能为空".to_string());
    }
    let path = Path::new(trimmed);
    if !path.exists() {
        return Err(format!("文件不存在: {}", trimmed));
    }
    if path.is_dir() {
        return Err(format!("目标为文件夹而非文件: {}", trimmed));
    }
    let meta = fs::metadata(path).map_err(|e| format!("读取文件属性失败 ({}): {}", trimmed, e))?;
    if meta.len() > MAX_READABLE_FILE_BYTES {
        return Err(format!(
            "文件体积超过安全预览上限 ({} MB > 64 MB)",
            meta.len() / (1024 * 1024)
        ));
    }
    let canonical = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    Ok((canonical, meta))
}

fn metadata_modified_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn normalized_ext(path: &Path) -> String {
    path.extension()
        .and_then(|s| s.to_str())
        .map(|s| s.trim().to_ascii_lowercase())
        .unwrap_or_default()
}

fn path_to_display(path: &Path) -> String {
    let raw = path.display().to_string();
    #[cfg(windows)]
    {
        if let Some(stripped) = raw.strip_prefix("\\\\?\\") {
            return stripped.to_string();
        }
    }
    raw
}

fn should_skip_entry_name(name: &str, ignored_prefixes: &[String]) -> bool {
    let lower = name.to_ascii_lowercase();
    for prefix in ignored_prefixes {
        let p = prefix.trim().to_ascii_lowercase();
        if !p.is_empty() && lower.starts_with(&p) {
            return true;
        }
    }
    false
}

fn collect_directory_entries(
    dir: &Path,
    depth: usize,
    include_subdirs: bool,
    ignored_prefixes: &[String],
    out: &mut Vec<CompareDirEntryDto>,
    truncated: &mut bool,
) -> Result<(), String> {
    if *truncated {
        return Ok(());
    }
    let read_dir = fs::read_dir(dir)
        .map_err(|e| format!("无法读取目录 {}: {}", path_to_display(dir), e))?;

    let mut subdirs: Vec<PathBuf> = Vec::new();
    for item in read_dir {
        if out.len() >= MAX_DIRECTORY_SCAN_ENTRIES {
            *truncated = true;
            break;
        }
        let Ok(entry) = item else { continue };
        let file_name = entry.file_name().to_string_lossy().to_string();
        if should_skip_entry_name(&file_name, ignored_prefixes) {
            continue;
        }
        let entry_path = entry.path();
        let Ok(meta) = entry.metadata() else { continue };
        let is_dir = meta.is_dir();
        if is_dir {
            if depth == 0 {
                out.push(CompareDirEntryDto {
                    name: file_name,
                    path: path_to_display(&entry_path),
                    parent_dir: path_to_display(dir),
                    ext: String::new(),
                    is_dir: true,
                    size_bytes: 0,
                    modified_ms: metadata_modified_ms(&meta),
                });
            }
            if include_subdirs && depth < MAX_DIRECTORY_SCAN_DEPTH {
                subdirs.push(entry_path);
            }
        } else {
            out.push(CompareDirEntryDto {
                name: file_name,
                path: path_to_display(&entry_path),
                parent_dir: path_to_display(dir),
                ext: normalized_ext(&entry_path),
                is_dir: false,
                size_bytes: meta.len(),
                modified_ms: metadata_modified_ms(&meta),
            });
        }
    }

    if include_subdirs && !*truncated {
        for sub in subdirs {
            let _ = collect_directory_entries(
                &sub,
                depth + 1,
                include_subdirs,
                ignored_prefixes,
                out,
                truncated,
            );
            if *truncated {
                break;
            }
        }
    }
    Ok(())
}

pub fn list_directory_sync(
    dir_path: &str,
    include_subdirs: bool,
    ignored_prefixes: &[String],
) -> Result<CompareDirListingDto, String> {
    let trimmed = crate::strip_outer_quotes(dir_path);
    if trimmed.is_empty() {
        return Err("目录路径不能为空".to_string());
    }
    let candidate = Path::new(trimmed);
    if !candidate.exists() {
        return Err(format!("目录不存在: {}", trimmed));
    }
    if !candidate.is_dir() {
        return Err(format!("指定路径不是文件夹: {}", trimmed));
    }

    let canonical = fs::canonicalize(candidate).unwrap_or_else(|_| candidate.to_path_buf());
    let mut entries: Vec<CompareDirEntryDto> = Vec::new();
    let mut truncated = false;
    collect_directory_entries(
        &canonical,
        0,
        include_subdirs,
        ignored_prefixes,
        &mut entries,
        &mut truncated,
    )?;

    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_ascii_lowercase().cmp(&b.name.to_ascii_lowercase()))
    });

    let parent_path = canonical
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .map(path_to_display);

    Ok(CompareDirListingDto {
        dir_path: path_to_display(&canonical),
        parent_path,
        entries,
        truncated,
    })
}

pub fn resolve_path_target_sync(
    raw_path: &str,
    include_subdirs: bool,
    ignored_prefixes: &[String],
) -> Result<ComparePathResolveDto, String> {
    let trimmed = crate::strip_outer_quotes(raw_path);
    if trimmed.is_empty() {
        return Err("路径不能为空".to_string());
    }
    let candidate = Path::new(trimmed);
    if !candidate.exists() {
        return Err(format!("路径不存在: {}", trimmed));
    }
    if candidate.is_file() {
        let canonical_file = fs::canonicalize(candidate).unwrap_or_else(|_| candidate.to_path_buf());
        let parent_dir = canonical_file
            .parent()
            .ok_or_else(|| format!("无法解析文件所在目录: {}", trimmed))?;
        let listing = list_directory_sync(
            &path_to_display(parent_dir),
            include_subdirs,
            ignored_prefixes,
        )?;
        return Ok(ComparePathResolveDto::File {
            listing,
            selected_file_path: path_to_display(&canonical_file),
        });
    }
    let listing = list_directory_sync(trimmed, include_subdirs, ignored_prefixes)?;
    Ok(ComparePathResolveDto::Dir { listing })
}

pub fn read_local_file_sync(file_path: &str) -> Result<CompareFilePayloadDto, String> {
    let trimmed = crate::strip_outer_quotes(file_path);
    if trimmed.is_empty() {
        return Err("文件路径不能为空".to_string());
    }
    let path = Path::new(trimmed);
    if !path.exists() {
        return Err(format!("文件不存在: {}", trimmed));
    }
    if path.is_dir() {
        return Err(format!("目标为文件夹而非文件: {}", trimmed));
    }
    let meta = fs::metadata(path).map_err(|e| format!("读取文件属性失败 ({}): {}", trimmed, e))?;
    if meta.len() > MAX_READABLE_FILE_BYTES {
        return Err(format!(
            "文件体积超过安全预览上限 ({} MB > 64 MB)",
            meta.len() / (1024 * 1024)
        ));
    }
    let bytes = fs::read(path).map_err(|e| format!("读取文件失败 ({}): {}", trimmed, e))?;
    let canonical = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let name = canonical
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("file")
        .to_string();
    let parent_dir = canonical
        .parent()
        .map(path_to_display)
        .unwrap_or_default();

    Ok(CompareFilePayloadDto {
        path: path_to_display(&canonical),
        name,
        parent_dir,
        ext: normalized_ext(&canonical),
        size_bytes: meta.len(),
        modified_ms: metadata_modified_ms(&meta),
        base64_content: crate::encode_base64_bytes(&bytes),
    })
}

pub fn stat_files_sync(paths: &[String]) -> Vec<CompareFileStatDto> {
    paths
        .iter()
        .map(|raw| {
            let trimmed = crate::strip_outer_quotes(raw);
            let path = Path::new(trimmed);
            match fs::metadata(path) {
                Ok(meta) if !meta.is_dir() => CompareFileStatDto {
                    path: raw.clone(),
                    exists: true,
                    size_bytes: meta.len(),
                    modified_ms: metadata_modified_ms(&meta),
                },
                _ => CompareFileStatDto {
                    path: raw.clone(),
                    exists: false,
                    size_bytes: 0,
                    modified_ms: 0,
                },
            }
        })
        .collect()
}

fn is_ole2_metadata_noise(text: &str) -> bool {
    let lower = text.to_ascii_lowercase();
    const NOISE_TOKENS: &[&str] = &[
        "summaryinformation",
        "documentsummaryinformation",
        "wpscustomdata",
        "worddocument",
        "root entry",
        "0table",
        "1table",
        "msoproductbuildver",
        "msosimpletext",
        "compobj",
        "ole10native",
    ];
    if NOISE_TOKENS.iter().any(|tok| lower.contains(tok)) {
        return true;
    }
    let hex_like = text
        .chars()
        .filter(|c| c.is_ascii_hexdigit() || *c == '_' || *c == '-')
        .count();
    text.len() >= 18 && hex_like * 10 >= text.len() * 8
}

/// Best-effort text extraction from legacy Word `.doc` binary when no external COM/LibreOffice converter is available.
pub fn extract_doc_fallback_text(bytes: &[u8]) -> String {
    let mut chunks: Vec<String> = Vec::new();

    // 1. Scan contiguous printable UTF-16LE runs (length >= 6 chars) containing letters/CJK
    let mut i = 0;
    let mut utf16_run: Vec<u16> = Vec::new();
    let flush_utf16 = |run: &mut Vec<u16>, out: &mut Vec<String>| {
        if run.len() >= 6 {
            let s = String::from_utf16_lossy(run);
            let meaningful = s
                .chars()
                .filter(|c| c.is_alphanumeric() || ('\u{4e00}'..='\u{9fff}').contains(c))
                .count();
            if meaningful >= 4 {
                let cleaned = s.trim();
                if !cleaned.is_empty() && !is_ole2_metadata_noise(cleaned) {
                    out.push(cleaned.to_string());
                }
            }
        }
        run.clear();
    };

    while i + 1 < bytes.len() {
        let code = u16::from_le_bytes([bytes[i], bytes[i + 1]]);
        let printable = (0x0020..=0x007E).contains(&code)
            || (0x4E00..=0x9FFF).contains(&code)
            || (0x3000..=0x303F).contains(&code)
            || (0xFF00..=0xFFEF).contains(&code)
            || code == 0x000D
            || code == 0x000A
            || code == 0x0009;
        if printable {
            utf16_run.push(code);
        } else {
            flush_utf16(&mut utf16_run, &mut chunks);
        }
        i += 2;
    }
    flush_utf16(&mut utf16_run, &mut chunks);

    // 2. Fallback ASCII runs if UTF-16LE yielded very little text
    if chunks.is_empty() {
        let mut ascii_run = String::new();
        for &b in bytes {
            if (0x20..=0x7E).contains(&b) || b == b'\r' || b == b'\n' || b == b'\t' {
                ascii_run.push(b as char);
            } else {
                if ascii_run.trim().len() >= 12 {
                    chunks.push(ascii_run.trim().to_string());
                }
                ascii_run.clear();
            }
        }
        if ascii_run.trim().len() >= 12 {
            chunks.push(ascii_run.trim().to_string());
        }
    }

    chunks.join("\n").chars().take(16000).collect()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum OfficeCacheTier {
    NativeCom,
    FallbackConverter,
}

impl OfficeCacheTier {
    fn cache_prefix(self) -> &'static str {
        match self {
            Self::NativeCom => "v2com",
            Self::FallbackConverter => "v2fb",
        }
    }

    fn converter_label(self) -> &'static str {
        match self {
            Self::NativeCom => "Cache",
            Self::FallbackConverter => "LibreOffice-Cache",
        }
    }
}

fn expected_artifact_signature(target_ext: &str) -> Option<(&'static [u8], usize)> {
    match target_ext {
        "pdf" => Some((b"%PDF-", 256)),
        "docx" => Some((b"PK\x03\x04", 128)),
        _ => None,
    }
}

/// L2 Pure Artifact Validator: verifies magic prefix and minimum payload length against
/// caller-injected signature bounds (zero L1 coupling).
fn validate_artifact_bytes(
    head: &[u8],
    total_len: usize,
    signature: Option<(&[u8], usize)>,
) -> bool {
    match signature {
        Some((magic, min_len)) => total_len >= min_len && head.starts_with(magic),
        None => total_len > 0,
    }
}

fn is_valid_cached_artifact(path: &Path, target_ext: &str) -> bool {
    use std::io::Read;
    let Ok(meta) = fs::metadata(path) else {
        return false;
    };
    let total_len = usize::try_from(meta.len()).unwrap_or(usize::MAX);
    let Ok(mut file) = fs::File::open(path) else {
        return false;
    };
    let mut head = [0u8; 16];
    let Ok(n) = file.read(&mut head) else {
        return false;
    };
    validate_artifact_bytes(&head[..n], total_len, expected_artifact_signature(target_ext))
}

fn tiered_cache_paths(source: &Path, meta: &fs::Metadata, target_ext: &str) -> (PathBuf, PathBuf) {
    let mod_ms = metadata_modified_ms(meta);
    let com_path = cache_artifact_path_for_tier(
        source,
        mod_ms,
        meta.len(),
        target_ext,
        OfficeCacheTier::NativeCom,
    );
    let fb_path = cache_artifact_path_for_tier(
        source,
        mod_ms,
        meta.len(),
        target_ext,
        OfficeCacheTier::FallbackConverter,
    );
    (com_path, fb_path)
}

fn resolve_cached_tier_hit(
    com_path: &Path,
    fb_path: &Path,
    target_ext: &str,
) -> Option<(OfficeCacheTier, PathBuf)> {
    let tier = resolve_preferred_office_cache(
        is_valid_cached_artifact(com_path, target_ext),
        is_valid_cached_artifact(fb_path, target_ext),
        has_native_office_com(),
    )?;
    let path = match tier {
        OfficeCacheTier::NativeCom => com_path.to_path_buf(),
        OfficeCacheTier::FallbackConverter => fb_path.to_path_buf(),
    };
    Some((tier, path))
}

fn staging_temp_path(dst: &Path, pid: u32, idx: usize, target_ext: &str) -> PathBuf {
    let tmp_name = format!(
        "{}.tmp_{}_{}.{}",
        dst.file_stem().and_then(|s| s.to_str()).unwrap_or("doc"),
        pid,
        idx,
        target_ext
    );
    dst.with_file_name(tmp_name)
}

fn purge_invalid_target_files(pairs: &[(PathBuf, PathBuf)], target_ext: &str) {
    for (_, dst) in pairs {
        if dst.exists() && !is_valid_cached_artifact(dst, target_ext) {
            let _ = fs::remove_file(dst);
        }
    }
}

/// L2 Pure Tier Resolution: returns Primary cache whenever valid, allows Fallback
/// cache ONLY when Primary engine is unavailable on the host, and returns None
/// when only Fallback exists on a Primary-capable host so callers upgrade cleanly.
fn resolve_preferred_office_cache(
    primary_valid: bool,
    fallback_valid: bool,
    primary_engine_available: bool,
) -> Option<OfficeCacheTier> {
    if primary_valid {
        Some(OfficeCacheTier::NativeCom)
    } else if fallback_valid && !primary_engine_available {
        Some(OfficeCacheTier::FallbackConverter)
    } else {
        None
    }
}

#[cfg(windows)]
fn has_native_office_com() -> bool {
    *NATIVE_OFFICE_COM_AVAILABLE.get_or_init(|| {
        use std::os::windows::process::CommandExt;
        use std::process::Command;
        for progid in WINDOWS_OFFICE_COM_PROGIDS {
            let mut cmd = Command::new("reg.exe");
            cmd.creation_flags(0x08000000);
            cmd.args(["query", &format!("HKCR\\{}\\CLSID", progid)]);
            if let Ok(out) = cmd.output() {
                if out.status.success() {
                    return true;
                }
            }
        }
        false
    })
}

#[cfg(not(windows))]
fn has_native_office_com() -> bool {
    false
}

fn cache_artifact_path_for_tier(
    source: &Path,
    modified_ms: u64,
    size_bytes: u64,
    target_ext: &str,
    tier: OfficeCacheTier,
) -> PathBuf {
    let mut hasher = DefaultHasher::new();
    path_to_display(source).hash(&mut hasher);
    modified_ms.hash(&mut hasher);
    size_bytes.hash(&mut hasher);
    target_ext.hash(&mut hasher);
    tier.cache_prefix().hash(&mut hasher);
    let key = hasher.finish();
    std::env::temp_dir()
        .join("selfwork-compare-cache")
        .join(format!("doc_{}_{:016x}.{}", tier.cache_prefix(), key, target_ext))
}

#[cfg(windows)]
fn find_soffice_executable() -> Option<&'static str> {
    let candidates = [
        "C:\\Program Files\\LibreOffice\\program\\soffice.exe",
        "C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe",
        "soffice",
    ];
    candidates
        .iter()
        .copied()
        .find(|p| *p == "soffice" || Path::new(p).exists())
}

#[cfg(windows)]
fn run_libreoffice_convert(src: &Path, target_ext: &str, out_file: &Path) -> Option<String> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    let soffice = find_soffice_executable()?;
    let _guard = LIBREOFFICE_CONVERT_LOCK.lock().ok()?;
    if is_valid_cached_artifact(out_file, target_ext) {
        return Some("LibreOffice-Cache".to_string());
    }
    let out_dir = out_file.parent()?;
    let lo_profile = out_dir.join("lo-profile");
    let job_dir = out_dir.join(format!("_lo_job_{}", std::process::id()));
    let _ = fs::remove_dir_all(&job_dir);
    let _ = fs::create_dir_all(&job_dir);
    let _ = fs::create_dir_all(&lo_profile);

    let profile_uri = format!(
        "-env:UserInstallation=file:///{}",
        path_to_display(&lo_profile).replace('\\', "/")
    );
    let mut cmd = Command::new(soffice);
    cmd.creation_flags(0x08000000);
    cmd.args([
        &profile_uri,
        "--headless",
        "--norestore",
        "--invisible",
        "--convert-to",
        target_ext,
        "--outdir",
        &path_to_display(&job_dir),
        &path_to_display(src),
    ]);

    let mut result = None;
    if let Ok(out) = cmd.output() {
        if out.status.success() {
            let expected_stem = src.file_stem()?.to_string_lossy().to_string();
            let mut generated = job_dir.join(format!("{}.{}", expected_stem, target_ext));
            if !generated.exists() {
                if let Ok(entries) = fs::read_dir(&job_dir) {
                    for ent in entries.flatten() {
                        let p = ent.path();
                        if normalized_ext(&p) == target_ext {
                            generated = p;
                            break;
                        }
                    }
                }
            }
            if generated.exists() {
                if fs::rename(&generated, out_file).is_err() {
                    let _ = fs::copy(&generated, out_file);
                }
                if is_valid_cached_artifact(out_file, target_ext) {
                    result = Some("LibreOffice".to_string());
                } else {
                    let _ = fs::remove_file(out_file);
                }
            }
        }
    }
    let _ = fs::remove_dir_all(&job_dir);
    result
}

#[cfg(windows)]
fn try_windows_com_word_convert(
    src: &Path,
    com_format_id: u32,
    out_file: &Path,
    target_ext: &str,
) -> Option<String> {
    try_windows_com_batch_convert(
        &[(src.to_path_buf(), out_file.to_path_buf())],
        com_format_id,
        target_ext,
    )
}

#[cfg(windows)]
fn try_windows_com_batch_convert(
    pairs: &[(PathBuf, PathBuf)],
    com_format_id: u32,
    target_ext: &str,
) -> Option<String> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    if pairs.is_empty() {
        return None;
    }

    let _com_guard = OFFICE_COM_CONVERT_LOCK.lock().ok()?;
    let pending: Vec<(PathBuf, PathBuf)> = pairs
        .iter()
        .filter(|(_, dst)| !is_valid_cached_artifact(dst, target_ext))
        .cloned()
        .collect();
    if pending.is_empty() {
        return Some("Cache".to_string());
    }

    purge_invalid_target_files(&pending, target_ext);
    for (_, dst) in &pending {
        if let Some(parent) = dst.parent() {
            let _ = fs::create_dir_all(parent);
        }
    }

    let pid = std::process::id();
    let pairs_ps: Vec<String> = pending
        .iter()
        .enumerate()
        .map(|(idx, (src, dst))| {
            let tmp_path = staging_temp_path(dst, pid, idx, target_ext);
            format!(
                "@('{}','{}','{}')",
                path_to_display(src).replace('\'', "''"),
                path_to_display(dst).replace('\'', "''"),
                path_to_display(&tmp_path).replace('\'', "''")
            )
        })
        .collect();

    let progs_ps: Vec<String> = WINDOWS_OFFICE_COM_PROGIDS
        .iter()
        .map(|p| format!("'{}'", p))
        .collect();
    let min_bytes = expected_artifact_signature(target_ext)
        .map(|(_, m)| m)
        .unwrap_or(1);

    let script = format!(
        "$items=@({items}); $progs=@({progs}); foreach($p in $progs){{ $app=$null; $initCnt=0; try{{ $app=New-Object -ComObject $p; try{{ $initCnt=$app.Documents.Count }}catch{{}}; $app.Visible=$false; try{{ $app.DisplayAlerts=0 }}catch{{}}; $anyOk=$false; foreach($pair in $items){{ $s=$pair[0]; $d=$pair[1]; $tmp=$pair[2]; for($attempt=0; $attempt -lt 2; $attempt++){{ $doc=$null; try{{ if(Test-Path -LiteralPath $tmp){{ Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }}; $doc=$app.Documents.Open($s,$false,$true); $doc.SaveAs([ref]$tmp,[ref]{fmt}); $doc.Close($false); [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($doc); $doc=$null; if((Test-Path -LiteralPath $tmp) -and ((Get-Item -LiteralPath $tmp).Length -ge {min_bytes})){{ Move-Item -LiteralPath $tmp -Destination $d -Force; $anyOk=$true; break }} }} catch {{ if($doc -ne $null){{ try{{ $doc.Close($false) }}catch{{}}; try{{ [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($doc) }}catch{{}} }}; Start-Sleep -Milliseconds 350 }} }} }}; if($anyOk){{ Write-Output $p; break }} }} catch {{ }} finally {{ if($app -ne $null){{ try{{ $cur=0; try{{ $cur=$app.Documents.Count }}catch{{}}; if($initCnt -eq 0 -and $cur -eq 0){{ $app.Quit() }} }}catch{{}} }} }} }}",
        items = pairs_ps.join(","),
        progs = progs_ps.join(","),
        fmt = com_format_id,
        min_bytes = min_bytes
    );

    let mut cmd = Command::new("powershell.exe");
    cmd.creation_flags(0x08000000);
    cmd.args(["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-Command", &script]);
    if let Ok(output) = cmd.output() {
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        for (idx, (_, dst)) in pending.iter().enumerate() {
            let _ = fs::remove_file(staging_temp_path(dst, pid, idx, target_ext));
            if dst.exists() && !is_valid_cached_artifact(dst, target_ext) {
                let _ = fs::remove_file(dst);
            }
        }
        if !stdout.is_empty() && pending.iter().any(|(_, dst)| is_valid_cached_artifact(dst, target_ext)) {
            return Some(stdout);
        }
    }
    None
}

pub fn convert_doc_to_docx_sync(doc_path: &str) -> Result<CompareDocConvertDto, String> {
    let (canonical, meta) = validate_readable_local_file(doc_path)?;
    if normalized_ext(&canonical) != "doc" {
        return Err("仅支持将 .doc 二进制文档桥接转换".to_string());
    }

    let (com_docx, fb_docx) = tiered_cache_paths(&canonical, &meta, "docx");

    if let Some((tier, hit_path)) = resolve_cached_tier_hit(&com_docx, &fb_docx, "docx") {
        if let Ok(bytes) = fs::read(&hit_path) {
            return Ok(CompareDocConvertDto {
                status: "converted".to_string(),
                converter_name: Some(tier.converter_label().to_string()),
                reason: None,
                base64_docx: Some(crate::encode_base64_bytes(&bytes)),
                fallback_text: None,
            });
        }
    }

    #[cfg(windows)]
    {
        if let Some(conv) = try_windows_com_word_convert(&canonical, 16, &com_docx, "docx") {
            if is_valid_cached_artifact(&com_docx, "docx") {
                if let Ok(bytes) = fs::read(&com_docx) {
                    return Ok(CompareDocConvertDto {
                        status: "converted".to_string(),
                        converter_name: Some(conv),
                        reason: None,
                        base64_docx: Some(crate::encode_base64_bytes(&bytes)),
                        fallback_text: None,
                    });
                }
            }
        }
        if is_valid_cached_artifact(&fb_docx, "docx") {
            if let Ok(bytes) = fs::read(&fb_docx) {
                return Ok(CompareDocConvertDto {
                    status: "converted".to_string(),
                    converter_name: Some(OfficeCacheTier::FallbackConverter.converter_label().to_string()),
                    reason: None,
                    base64_docx: Some(crate::encode_base64_bytes(&bytes)),
                    fallback_text: None,
                });
            }
        }
        if let Some(conv) = run_libreoffice_convert(&canonical, "docx", &fb_docx) {
            if let Ok(bytes) = fs::read(&fb_docx) {
                return Ok(CompareDocConvertDto {
                    status: "converted".to_string(),
                    converter_name: Some(conv),
                    reason: None,
                    base64_docx: Some(crate::encode_base64_bytes(&bytes)),
                    fallback_text: None,
                });
            }
        }
    }

    let raw_bytes = fs::read(&canonical).map_err(|e| format!("读取 .doc 文件失败: {}", e))?;
    let fallback = extract_doc_fallback_text(&raw_bytes);
    if fallback.trim().is_empty() {
        Ok(CompareDocConvertDto {
            status: "unavailable".to_string(),
            converter_name: None,
            reason: Some(
                "未检测到可用的本机 Word / WPS / LibreOffice 转换组件，且无法提取明文文本，请使用系统默认程序查看。".to_string(),
            ),
            base64_docx: None,
            fallback_text: None,
        })
    } else {
        Ok(CompareDocConvertDto {
            status: "fallback_text".to_string(),
            converter_name: None,
            reason: Some(
                "未检测到本机 Word / WPS / LibreOffice 无头转换组件，已降级提取可读文本片段供浏览与对照。".to_string(),
            ),
            base64_docx: None,
            fallback_text: Some(fallback),
        })
    }
}

pub fn convert_office_to_pdf_sync(doc_path: &str) -> Result<ComparePdfConvertDto, String> {
    let (canonical, meta) = validate_readable_local_file(doc_path)?;
    let ext = normalized_ext(&canonical);
    if !matches!(ext.as_str(), "doc" | "docx" | "rtf" | "odt" | "wps") {
        return Err(format!("不支持将 .{} 文件转换为 PDF 预览", ext));
    }

    let (com_pdf, fb_pdf) = tiered_cache_paths(&canonical, &meta, "pdf");

    if let Some((tier, hit_path)) = resolve_cached_tier_hit(&com_pdf, &fb_pdf, "pdf") {
        return Ok(ComparePdfConvertDto {
            status: "converted".to_string(),
            converter_name: Some(tier.converter_label().to_string()),
            reason: None,
            pdf_path: Some(path_to_display(&hit_path)),
            fallback_text: None,
        });
    }

    #[cfg(windows)]
    {
        if let Some(conv) = try_windows_com_word_convert(&canonical, 17, &com_pdf, "pdf") {
            if is_valid_cached_artifact(&com_pdf, "pdf") {
                return Ok(ComparePdfConvertDto {
                    status: "converted".to_string(),
                    converter_name: Some(conv),
                    reason: None,
                    pdf_path: Some(path_to_display(&com_pdf)),
                    fallback_text: None,
                });
            }
        }
        if is_valid_cached_artifact(&fb_pdf, "pdf") {
            return Ok(ComparePdfConvertDto {
                status: "converted".to_string(),
                converter_name: Some(OfficeCacheTier::FallbackConverter.converter_label().to_string()),
                reason: None,
                pdf_path: Some(path_to_display(&fb_pdf)),
                fallback_text: None,
            });
        }
        if let Some(conv) = run_libreoffice_convert(&canonical, "pdf", &fb_pdf) {
            if is_valid_cached_artifact(&fb_pdf, "pdf") {
                return Ok(ComparePdfConvertDto {
                    status: "converted".to_string(),
                    converter_name: Some(conv),
                    reason: None,
                    pdf_path: Some(path_to_display(&fb_pdf)),
                    fallback_text: None,
                });
            }
        }
    }

    if ext == "doc" {
        let raw_bytes = fs::read(&canonical).map_err(|e| format!("读取 .doc 文件失败: {}", e))?;
        let fallback = extract_doc_fallback_text(&raw_bytes);
        if !fallback.trim().is_empty() {
            return Ok(ComparePdfConvertDto {
                status: "fallback_text".to_string(),
                converter_name: None,
                reason: Some(
                    "未检测到本机 LibreOffice / Word / WPS，已降级提取可读文本片段供浏览与对照。".to_string(),
                ),
                pdf_path: None,
                fallback_text: Some(fallback),
            });
        }
    }

    Ok(ComparePdfConvertDto {
        status: "unavailable".to_string(),
        converter_name: None,
        reason: Some(
            "未检测到可用的本机 LibreOffice / Word / WPS 排版引擎，可继续使用标准视图或交由系统默认程序打开。".to_string(),
        ),
        pdf_path: None,
        fallback_text: None,
    })
}

#[tauri::command]
pub async fn compare_list_directory(
    dir_path: String,
    include_subdirs: Option<bool>,
    ignored_prefixes: Option<Vec<String>>,
) -> Result<CompareDirListingDto, String> {
    let subdirs = include_subdirs.unwrap_or(false);
    let prefixes = ignored_prefixes.unwrap_or_else(|| vec!["~$".to_string(), ".~".to_string()]);
    tauri::async_runtime::spawn_blocking(move || {
        list_directory_sync(&dir_path, subdirs, &prefixes)
    })
    .await
    .map_err(|e| format!("扫描目录任务异常: {}", e))?
}

#[tauri::command]
pub async fn compare_resolve_path_target(
    raw_path: String,
    include_subdirs: Option<bool>,
    ignored_prefixes: Option<Vec<String>>,
) -> Result<ComparePathResolveDto, String> {
    let subdirs = include_subdirs.unwrap_or(false);
    let prefixes = ignored_prefixes.unwrap_or_else(|| vec!["~$".to_string(), ".~".to_string()]);
    tauri::async_runtime::spawn_blocking(move || {
        resolve_path_target_sync(&raw_path, subdirs, &prefixes)
    })
    .await
    .map_err(|e| format!("解析路径目标异常: {}", e))?
}

#[tauri::command]
pub async fn compare_read_local_file(file_path: String) -> Result<CompareFilePayloadDto, String> {
    tauri::async_runtime::spawn_blocking(move || read_local_file_sync(&file_path))
        .await
        .map_err(|e| format!("读取本地文件任务异常: {}", e))?
}

#[tauri::command]
pub async fn compare_stat_files(paths: Vec<String>) -> Result<Vec<CompareFileStatDto>, String> {
    tauri::async_runtime::spawn_blocking(move || stat_files_sync(&paths))
        .await
        .map_err(|e| format!("检查文件状态任务异常: {}", e))
}

#[tauri::command]
pub async fn compare_convert_doc_to_docx(doc_path: String) -> Result<CompareDocConvertDto, String> {
    tauri::async_runtime::spawn_blocking(move || convert_doc_to_docx_sync(&doc_path))
        .await
        .map_err(|e| format!("转换 .doc 任务异常: {}", e))?
}

pub fn probe_cached_office_pdf_sync(doc_path: &str) -> Result<ComparePdfConvertDto, String> {
    let (canonical, meta) = validate_readable_local_file(doc_path)?;
    let ext = normalized_ext(&canonical);
    if !matches!(ext.as_str(), "doc" | "docx" | "rtf" | "odt" | "wps") {
        return Err(format!("不支持探测 .{} 的 PDF 缓存", ext));
    }

    let (com_pdf, fb_pdf) = tiered_cache_paths(&canonical, &meta, "pdf");

    if let Some((tier, hit_path)) = resolve_cached_tier_hit(&com_pdf, &fb_pdf, "pdf") {
        return Ok(ComparePdfConvertDto {
            status: "converted".to_string(),
            converter_name: Some(tier.converter_label().to_string()),
            reason: None,
            pdf_path: Some(path_to_display(&hit_path)),
            fallback_text: None,
        });
    }

    let fallback = if ext == "doc" {
        fs::read(&canonical)
            .ok()
            .map(|b| extract_doc_fallback_text(&b))
            .filter(|t| !t.trim().is_empty())
    } else {
        None
    };

    Ok(ComparePdfConvertDto {
        status: if fallback.is_some() {
            "fallback_text".to_string()
        } else {
            "unavailable".to_string()
        },
        converter_name: None,
        reason: Some("PDF 缓存尚未就绪，正在后台转换高保真视图...".to_string()),
        pdf_path: None,
        fallback_text: fallback,
    })
}

pub fn prewarm_office_pdfs_sync(paths: &[String]) -> usize {
    let mut pending: Vec<(PathBuf, PathBuf, PathBuf)> = Vec::new();
    let native_available = has_native_office_com();
    for raw in paths.iter().take(12) {
        let Ok((canonical, meta)) = validate_readable_local_file(raw) else {
            continue;
        };
        if normalized_ext(&canonical) != "doc" {
            continue;
        }
        let (com_pdf, fb_pdf) = tiered_cache_paths(&canonical, &meta, "pdf");
        if is_valid_cached_artifact(&com_pdf, "pdf") {
            continue;
        }
        if !native_available && is_valid_cached_artifact(&fb_pdf, "pdf") {
            continue;
        }
        pending.push((canonical, com_pdf, fb_pdf));
    }
    if pending.is_empty() {
        return 0;
    }
    #[cfg(windows)]
    {
        if native_available {
            let com_pairs: Vec<(PathBuf, PathBuf)> = pending
                .iter()
                .map(|(src, com_dst, _)| (src.clone(), com_dst.clone()))
                .collect();
            let _ = try_windows_com_batch_convert(&com_pairs, 17, "pdf");
        }
        for (src, com_dst, fb_dst) in &pending {
            if !is_valid_cached_artifact(com_dst, "pdf") && !is_valid_cached_artifact(fb_dst, "pdf") {
                let _ = run_libreoffice_convert(src, "pdf", fb_dst);
            }
        }
    }
    pending
        .iter()
        .filter(|(_, com_dst, fb_dst)| {
            is_valid_cached_artifact(com_dst, "pdf") || is_valid_cached_artifact(fb_dst, "pdf")
        })
        .count()
}

#[tauri::command]
pub async fn compare_convert_office_to_pdf(file_path: String) -> Result<ComparePdfConvertDto, String> {
    tauri::async_runtime::spawn_blocking(move || convert_office_to_pdf_sync(&file_path))
        .await
        .map_err(|e| format!("转换办公文档为 PDF 任务异常: {}", e))?
}

#[tauri::command]
pub async fn compare_probe_cached_office_pdf(file_path: String) -> Result<ComparePdfConvertDto, String> {
    tauri::async_runtime::spawn_blocking(move || probe_cached_office_pdf_sync(&file_path))
        .await
        .map_err(|e| format!("探测办公文档 PDF 缓存异常: {}", e))?
}

#[tauri::command]
pub async fn compare_prewarm_office_pdfs(paths: Vec<String>) -> Result<usize, String> {
    tauri::async_runtime::spawn_blocking(move || prewarm_office_pdfs_sync(&paths))
        .await
        .map_err(|e| format!("后台预热办公文档缓存异常: {}", e))
}

#[cfg(windows)]
mod win32_dir_picker {
    use std::ffi::{c_void, OsStr};
    use std::os::windows::ffi::OsStrExt;

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct Guid {
        data1: u32,
        data2: u16,
        data3: u16,
        data4: [u8; 8],
    }

    const CLSID_FILE_OPEN_DIALOG: Guid = Guid {
        data1: 0xDC1C_5A9C,
        data2: 0xE88A,
        data3: 0x4dde,
        data4: [0xA5, 0xA1, 0x60, 0xF8, 0x2A, 0x20, 0xAE, 0xF7],
    };

    const IID_I_FILE_OPEN_DIALOG: Guid = Guid {
        data1: 0xd57c_7288,
        data2: 0xd4ad,
        data3: 0x4768,
        data4: [0xbe, 0x02, 0x9d, 0x96, 0x95, 0x32, 0xd9, 0x60],
    };

    const IID_I_SHELL_ITEM: Guid = Guid {
        data1: 0x4382_6d1e,
        data2: 0xe718,
        data3: 0x42ee,
        data4: [0xbc, 0x55, 0xa1, 0xe2, 0x61, 0xc3, 0x7b, 0xfe],
    };

    const CLSCTX_INPROC_SERVER: u32 = 0x1;
    const COINIT_APARTMENTTHREADED: u32 = 0x2;
    const COINIT_DISABLE_OLE1DDE: u32 = 0x4;
    const FOS_PICKFOLDERS: u32 = 0x0000_0020;
    const FOS_FORCEFILESYSTEM: u32 = 0x0000_0040;
    const FOS_NOCHANGEDIR: u32 = 0x0000_0008;
    const FOS_PATHMUSTEXIST: u32 = 0x0000_0800;
    const SIGDN_FILESYSPATH: u32 = 0x8005_8000;
    const HRESULT_ERROR_CANCELLED: i32 = 0x8007_04C7u32 as i32;

    #[repr(C)]
    struct IUnknownVtbl {
        query_interface: usize,
        add_ref: usize,
        release: unsafe extern "system" fn(this: *mut c_void) -> u32,
    }

    #[repr(C)]
    struct IFileDialogVtbl {
        base: IUnknownVtbl,
        show: unsafe extern "system" fn(this: *mut c_void, hwnd_owner: isize) -> i32,
        set_file_types: usize,
        set_file_type_index: usize,
        get_file_type_index: usize,
        advise: usize,
        unadvise: usize,
        set_options: unsafe extern "system" fn(this: *mut c_void, fos: u32) -> i32,
        get_options: unsafe extern "system" fn(this: *mut c_void, pfos: *mut u32) -> i32,
        set_default_folder: usize,
        set_folder: unsafe extern "system" fn(this: *mut c_void, psi: *mut c_void) -> i32,
        get_folder: usize,
        get_current_selection: usize,
        set_file_name: usize,
        get_file_name: usize,
        set_title: unsafe extern "system" fn(this: *mut c_void, psz_title: *const u16) -> i32,
        set_ok_button_label: usize,
        set_file_name_label: usize,
        get_result: unsafe extern "system" fn(this: *mut c_void, ppsi: *mut *mut c_void) -> i32,
    }

    #[repr(C)]
    struct IShellItemVtbl {
        base: IUnknownVtbl,
        bind_to_handler: usize,
        get_parent: usize,
        get_display_name: unsafe extern "system" fn(
            this: *mut c_void,
            sigdn_name: u32,
            ppsz_name: *mut *mut u16,
        ) -> i32,
    }

    #[link(name = "ole32")]
    extern "system" {
        fn CoInitializeEx(pv_reserved: *mut c_void, dw_co_init: u32) -> i32;
        fn CoUninitialize();
        fn CoCreateInstance(
            rclsid: *const Guid,
            p_unk_outer: *mut c_void,
            dw_cls_context: u32,
            riid: *const Guid,
            ppv: *mut *mut c_void,
        ) -> i32;
        fn CoTaskMemFree(pv: *mut c_void);
    }

    #[link(name = "shell32")]
    extern "system" {
        fn SHCreateItemFromParsingName(
            psz_path: *const u16,
            pbc: *mut c_void,
            riid: *const Guid,
            ppv: *mut *mut c_void,
        ) -> i32;
    }

    fn to_wide_null(s: &str) -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
    }

    pub fn pick_directory_com(
        owner_hwnd: isize,
        title: &str,
        initial_dir: Option<&str>,
    ) -> Result<Option<String>, String> {
        unsafe {
            let hr_init = CoInitializeEx(
                std::ptr::null_mut(),
                COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE,
            );
            let should_uninit = hr_init >= 0;

            let mut dialog_ptr: *mut c_void = std::ptr::null_mut();
            let hr_create = CoCreateInstance(
                &CLSID_FILE_OPEN_DIALOG,
                std::ptr::null_mut(),
                CLSCTX_INPROC_SERVER,
                &IID_I_FILE_OPEN_DIALOG,
                &mut dialog_ptr,
            );
            if hr_create < 0 || dialog_ptr.is_null() {
                if should_uninit {
                    CoUninitialize();
                }
                return Err(format!("CoCreateInstance(IFileOpenDialog) failed: 0x{:08X}", hr_create as u32));
            }

            let vtbl = *(dialog_ptr as *const *const IFileDialogVtbl);
            let mut opts: u32 = 0;
            if ((*vtbl).get_options)(dialog_ptr, &mut opts) >= 0 {
                let _ = ((*vtbl).set_options)(
                    dialog_ptr,
                    opts | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_NOCHANGEDIR | FOS_PATHMUSTEXIST,
                );
            }

            let title_w = to_wide_null(title);
            let _ = ((*vtbl).set_title)(dialog_ptr, title_w.as_ptr());

            if let Some(dir) = initial_dir.map(|s| s.trim()).filter(|s| !s.is_empty()) {
                let dir_path = std::path::Path::new(dir);
                if dir_path.exists() && dir_path.is_dir() {
                    let dir_w = to_wide_null(dir);
                    let mut folder_item: *mut c_void = std::ptr::null_mut();
                    if SHCreateItemFromParsingName(
                        dir_w.as_ptr(),
                        std::ptr::null_mut(),
                        &IID_I_SHELL_ITEM,
                        &mut folder_item,
                    ) >= 0
                        && !folder_item.is_null()
                    {
                        let _ = ((*vtbl).set_folder)(dialog_ptr, folder_item);
                        let item_vtbl = *(folder_item as *const *const IUnknownVtbl);
                        let _ = ((*item_vtbl).release)(folder_item);
                    }
                }
            }

            let hr_show = ((*vtbl).show)(dialog_ptr, owner_hwnd);
            let result = if hr_show >= 0 {
                let mut shell_item: *mut c_void = std::ptr::null_mut();
                if ((*vtbl).get_result)(dialog_ptr, &mut shell_item) >= 0 && !shell_item.is_null() {
                    let item_vtbl = *(shell_item as *const *const IShellItemVtbl);
                    let mut path_ptr: *mut u16 = std::ptr::null_mut();
                    let picked = if ((*item_vtbl).get_display_name)(
                        shell_item,
                        SIGDN_FILESYSPATH,
                        &mut path_ptr,
                    ) >= 0
                        && !path_ptr.is_null()
                    {
                        let mut len = 0usize;
                        while *path_ptr.add(len) != 0 {
                            len += 1;
                        }
                        let s = String::from_utf16_lossy(std::slice::from_raw_parts(path_ptr, len))
                            .trim()
                            .to_string();
                        CoTaskMemFree(path_ptr as *mut c_void);
                        if s.is_empty() { None } else { Some(s) }
                    } else {
                        None
                    };
                    let _ = ((*item_vtbl).base.release)(shell_item);
                    Ok(picked)
                } else {
                    Ok(None)
                }
            } else if hr_show == HRESULT_ERROR_CANCELLED {
                Ok(None)
            } else {
                Err(format!("IFileOpenDialog::Show failed: 0x{:08X}", hr_show as u32))
            };

            let _ = ((*vtbl).base.release)(dialog_ptr);
            if should_uninit {
                CoUninitialize();
            }
            result
        }
    }
}

#[tauri::command]
pub async fn compare_pick_directory(
    window: tauri::Window,
    title: Option<String>,
    initial_dir: Option<String>,
) -> Result<Option<String>, String> {
    #[cfg(windows)]
    let owner_hwnd = window.hwnd().map(|h| h.0 as isize).unwrap_or(0);
    #[cfg(not(windows))]
    let _ = window;

    let dialog_title = title.unwrap_or_else(|| "选择比对文件夹".to_string());
    let initial_clean = initial_dir.map(|s| crate::strip_outer_quotes(&s).to_string());

    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(windows)]
        {
            // Run modern Explorer IFileOpenDialog (FOS_PICKFOLDERS) on a clean STA thread
            let title_com = dialog_title.clone();
            let init_com = initial_clean.clone();
            let com_result = std::thread::spawn(move || {
                win32_dir_picker::pick_directory_com(owner_hwnd, &title_com, init_com.as_deref())
            })
            .join()
            .unwrap_or_else(|_| Err("目录选择线程异常中止".to_string()));

            if let Ok(picked) = com_result {
                return Ok(picked);
            }

            // Fallback to WinForms FolderBrowserDialog if Shell COM is unavailable
            use std::os::windows::process::CommandExt;
            use std::process::Command;

            let escaped_title = dialog_title.replace('\'', "''");
            let ps_script = format!(
                "Add-Type -AssemblyName System.Windows.Forms; $d=New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description='{title}'; $d.UseDescriptionForTitle=$true; $f=New-Object System.Windows.Forms.Form -Property @{{TopMost=$true}}; if($d.ShowDialog($f) -eq [System.Windows.Forms.DialogResult]::OK){{ $bytes=[System.Text.Encoding]::UTF8.GetBytes($d.SelectedPath); ($bytes | ForEach-Object {{ $_.ToString('X2') }}) -join '' }}",
                title = escaped_title
            );
            let mut cmd = Command::new("powershell.exe");
            cmd.creation_flags(0x08000000);
            cmd.args([
                "-NoProfile",
                "-NonInteractive",
                "-STA",
                "-ExecutionPolicy",
                "Bypass",
                "-Command",
                &ps_script,
            ]);
            let out = cmd.output().map_err(|e| format!("打开文件夹选择器失败: {}", e))?;
            if !out.status.success() {
                return Ok(None);
            }
            let hex_str = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if hex_str.is_empty() {
                return Ok(None);
            }
            if let Some(decoded) = crate::decode_hex_to_utf8(&hex_str) {
                if !decoded.trim().is_empty() {
                    return Ok(Some(decoded.trim().to_string()));
                }
            }
            Ok(None)
        }
        #[cfg(not(windows))]
        {
            let _ = (dialog_title, initial_clean);
            Ok(None)
        }
    })
    .await
    .map_err(|e| format!("目录选择器线程异常: {}", e))?
}

#[tauri::command]
pub async fn compare_pick_files(
    window: tauri::Window,
    title: Option<String>,
    filters: Vec<crate::FileDialogFilter>,
) -> Result<Option<String>, String> {
    #[cfg(windows)]
    let owner_hwnd = window.hwnd().map(|h| h.0 as isize).unwrap_or(0);
    #[cfg(not(windows))]
    let _ = window;

    let dialog_title = title.unwrap_or_else(|| "选择待比对文档".to_string());
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(windows)]
        {
            crate::run_win32_file_dialog(false, owner_hwnd, &dialog_title, None, &filters)
        }
        #[cfg(not(windows))]
        {
            let _ = (dialog_title, filters);
            Err("当前平台暂未实现原生文件选择".to_string())
        }
    })
    .await
    .map_err(|e| format!("文件选择线程异常: {}", e))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_list_directory_filters_lockfiles_and_resolves_parent() {
        let dir = std::env::temp_dir().join(format!("sw_compare_dir_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("sub_folder")).unwrap();
        fs::write(dir.join("alpha.docx"), b"PK\x03\x04mock").unwrap();
        fs::write(dir.join("~$alpha.docx"), b"lock").unwrap();
        fs::write(dir.join("beta.md"), b"# Title\nBody").unwrap();
        fs::write(dir.join("sub_folder").join("nested.pdf"), b"%PDF-1.4").unwrap();

        let prefixes = vec!["~$".to_string(), ".~".to_string()];
        let flat = list_directory_sync(&dir.display().to_string(), false, &prefixes).unwrap();
        assert!(flat.parent_path.is_some());
        let names: Vec<String> = flat.entries.iter().map(|e| e.name.clone()).collect();
        assert!(names.contains(&"sub_folder".to_string()));
        assert!(names.contains(&"alpha.docx".to_string()));
        assert!(names.contains(&"beta.md".to_string()));
        assert!(!names.contains(&"~$alpha.docx".to_string()));
        assert!(!names.contains(&"nested.pdf".to_string()));

        let recursive = list_directory_sync(&dir.display().to_string(), true, &prefixes).unwrap();
        let rec_names: Vec<String> = recursive.entries.iter().map(|e| e.name.clone()).collect();
        assert!(rec_names.contains(&"nested.pdf".to_string()));

        match resolve_path_target_sync(&dir.join("alpha.docx").display().to_string(), false, &prefixes).unwrap() {
            ComparePathResolveDto::File { listing, selected_file_path } => {
                assert!(selected_file_path.ends_with("alpha.docx"));
                assert!(listing.entries.iter().any(|e| e.name == "beta.md"));
            }
            ComparePathResolveDto::Dir { .. } => panic!("expected File variant for alpha.docx"),
        }

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_list_directory_nonexistent_rejected() {
        let err = list_directory_sync("Z:\\__Missing_Compare_Dir_99999__", false, &[]).unwrap_err();
        assert!(err.contains("目录不存在"));
    }

    #[test]
    fn test_read_and_stat_local_file() {
        let file = std::env::temp_dir().join(format!("sw_compare_read_{}.md", std::process::id()));
        fs::write(&file, "# 标题\n对比正文").unwrap();
        let payload = read_local_file_sync(&file.display().to_string()).unwrap();
        assert_eq!(payload.ext, "md");
        assert!(payload.size_bytes > 5);
        assert!(!payload.base64_content.is_empty());

        let stats = stat_files_sync(&[
            file.display().to_string(),
            "Z:\\__missing_stat_file__.pdf".to_string(),
        ]);
        assert_eq!(stats.len(), 2);
        assert!(stats[0].exists);
        assert!(!stats[1].exists);

        let _ = fs::remove_file(&file);
    }

    #[test]
    fn test_extract_doc_fallback_text_reads_utf16le_and_ascii() {
        let sample = "合同关键条款验收标准 2026";
        let mut raw = vec![0u8; 8];
        for ch in sample.encode_utf16() {
            raw.extend_from_slice(&ch.to_le_bytes());
        }
        raw.extend_from_slice(&[0u8; 8]);
        let extracted = extract_doc_fallback_text(&raw);
        assert!(extracted.contains("合同关键条款"));
    }

    #[test]
    fn test_doc_convert_rejects_invalid_input() {
        assert!(convert_doc_to_docx_sync("").is_err());
        assert!(convert_office_to_pdf_sync("").is_err());
        let wrong = std::env::temp_dir().join(format!("sw_not_doc_{}.txt", std::process::id()));
        fs::write(&wrong, b"hello").unwrap();
        assert!(convert_doc_to_docx_sync(&wrong.display().to_string()).is_err());
        assert!(convert_office_to_pdf_sync(&wrong.display().to_string()).is_err());
        let _ = fs::remove_file(&wrong);
        assert_eq!(compare_mime_for_path(Path::new("sample.pdf")), "application/pdf");
        assert_eq!(
            compare_mime_for_path(Path::new("spec.xlsx")),
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );
    }

    #[test]
    fn test_office_cache_tier_resolution_truth_table() {
        assert_eq!(
            resolve_preferred_office_cache(true, false, false),
            Some(OfficeCacheTier::NativeCom)
        );
        assert_eq!(
            resolve_preferred_office_cache(true, true, true),
            Some(OfficeCacheTier::NativeCom)
        );
        // Fallback cache is rejected when primary native engine is available (forces upgrade)
        assert_eq!(resolve_preferred_office_cache(false, true, true), None);
        // Fallback cache is reused ONLY when primary engine is absent
        assert_eq!(
            resolve_preferred_office_cache(false, true, false),
            Some(OfficeCacheTier::FallbackConverter)
        );
        assert_eq!(resolve_preferred_office_cache(false, false, true), None);
        assert_eq!(resolve_preferred_office_cache(false, false, false), None);
    }

    #[test]
    fn test_validate_artifact_bytes_magic_and_size() {
        assert!(validate_artifact_bytes(
            b"%PDF-1.7",
            256,
            expected_artifact_signature("pdf")
        ));
        assert!(!validate_artifact_bytes(
            b"%PDF-1.7",
            120,
            expected_artifact_signature("pdf")
        ));
        assert!(!validate_artifact_bytes(
            b"NOT_A_PDF",
            4096,
            expected_artifact_signature("pdf")
        ));
        assert!(validate_artifact_bytes(
            b"PK\x03\x04\x14\x00",
            128,
            expected_artifact_signature("docx")
        ));
        assert!(!validate_artifact_bytes(
            b"%PDF-1.7",
            4096,
            expected_artifact_signature("docx")
        ));
        assert!(!validate_artifact_bytes(
            b"PK\x03\x04",
            32,
            expected_artifact_signature("docx")
        ));
        // Blind Schema-Swap test: synthetic container magic & size threshold with zero L2 changes
        assert!(validate_artifact_bytes(b"SYNTH01", 64, Some((b"SYNTH", 64))));
        assert!(!validate_artifact_bytes(b"SYNTH01", 32, Some((b"SYNTH", 64))));
        assert!(!validate_artifact_bytes(b"OTHER01", 128, Some((b"SYNTH", 64))));
    }

    #[test]
    fn test_purge_invalid_target_files_cleans_corrupt_artifacts() {
        let dir = std::env::temp_dir().join(format!("sw_purge_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let corrupt = dir.join("corrupt.pdf");
        let valid = dir.join("valid.pdf");
        fs::write(&corrupt, vec![b'%'; 150]).unwrap();
        let mut good_bytes = b"%PDF-1.7\n".to_vec();
        good_bytes.resize(300, b'0');
        fs::write(&valid, &good_bytes).unwrap();

        let src = dir.join("src.doc");
        purge_invalid_target_files(
            &[(src.clone(), corrupt.clone()), (src, valid.clone())],
            "pdf",
        );
        assert!(!corrupt.exists(), "Corrupt pre-existing artifact must be removed");
        assert!(valid.exists(), "Valid artifact must be preserved");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_tiered_cache_paths_isolate_legacy_and_tiers() {
        let src = Path::new("F:\\docs\\sample.doc");
        let com_path = cache_artifact_path_for_tier(src, 100, 200, "pdf", OfficeCacheTier::NativeCom);
        let fb_path = cache_artifact_path_for_tier(
            src,
            100,
            200,
            "pdf",
            OfficeCacheTier::FallbackConverter,
        );
        assert_ne!(com_path, fb_path);
        let com_name = com_path.file_name().unwrap().to_string_lossy();
        let fb_name = fb_path.file_name().unwrap().to_string_lossy();
        assert!(com_name.starts_with("doc_v2com_"));
        assert!(fb_name.starts_with("doc_v2fb_"));
    }
}
