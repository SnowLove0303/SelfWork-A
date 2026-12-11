use serde::{Deserialize, Serialize};
use std::collections::hash_map::DefaultHasher;
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;

const MAX_READABLE_FILE_BYTES: u64 = 64 * 1024 * 1024;
const MAX_DIRECTORY_SCAN_ENTRIES: usize = 4000;
const MAX_DIRECTORY_SCAN_DEPTH: usize = 5;
static LIBREOFFICE_CONVERT_LOCK: Mutex<()> = Mutex::new(());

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

fn cache_artifact_path_for(
    source: &Path,
    modified_ms: u64,
    size_bytes: u64,
    target_ext: &str,
) -> PathBuf {
    let mut hasher = DefaultHasher::new();
    path_to_display(source).hash(&mut hasher);
    modified_ms.hash(&mut hasher);
    size_bytes.hash(&mut hasher);
    target_ext.hash(&mut hasher);
    let key = hasher.finish();
    std::env::temp_dir()
        .join("selfwork-compare-cache")
        .join(format!("doc_{:016x}.{}", key, target_ext))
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
                if out_file.exists() {
                    result = Some("LibreOffice".to_string());
                }
            }
        }
    }
    let _ = fs::remove_dir_all(&job_dir);
    result
}

#[cfg(windows)]
fn try_windows_com_word_convert(src: &Path, com_format_id: u32, out_file: &Path) -> Option<String> {
    try_windows_com_batch_convert(&[(src.to_path_buf(), out_file.to_path_buf())], com_format_id)
}

#[cfg(windows)]
fn try_windows_com_batch_convert(pairs: &[(PathBuf, PathBuf)], com_format_id: u32) -> Option<String> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    if pairs.is_empty() {
        return None;
    }
    for (_, dst) in pairs {
        if let Some(parent) = dst.parent() {
            let _ = fs::create_dir_all(parent);
        }
    }

    let pairs_ps: Vec<String> = pairs
        .iter()
        .map(|(src, dst)| {
            format!(
                "@('{}','{}')",
                path_to_display(src).replace('\'', "''"),
                path_to_display(dst).replace('\'', "''")
            )
        })
        .collect();

    let script = format!(
        "$items=@({items}); $progs=@('KWPS.Application','WPS.Application','Word.Application'); foreach($p in $progs){{ $app=$null; $initCnt=0; try{{ $app=New-Object -ComObject $p; try{{ $initCnt=$app.Documents.Count }}catch{{}}; $app.Visible=$false; try{{ $app.DisplayAlerts=0 }}catch{{}}; foreach($pair in $items){{ $s=$pair[0]; $d=$pair[1]; if(-not (Test-Path $d)){{ $doc=$app.Documents.Open($s,$false,$true); $doc.SaveAs([ref]$d,[ref]{fmt}); $doc.Close($false) }} }}; Write-Output $p; break }} catch {{ }} finally {{ if($app -ne $null){{ try{{ $cur=0; try{{ $cur=$app.Documents.Count }}catch{{}}; if($initCnt -eq 0 -and $cur -eq 0){{ $app.Quit() }} }}catch{{}} }} }} }}",
        items = pairs_ps.join(","),
        fmt = com_format_id
    );

    let mut cmd = Command::new("powershell.exe");
    cmd.creation_flags(0x08000000);
    cmd.args(["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-Command", &script]);
    if let Ok(output) = cmd.output() {
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if !stdout.is_empty() && pairs.iter().any(|(_, dst)| dst.exists()) {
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

    let mod_ms = metadata_modified_ms(&meta);
    let cached_docx = cache_artifact_path_for(&canonical, mod_ms, meta.len(), "docx");
    if cached_docx.exists() {
        if let Ok(bytes) = fs::read(&cached_docx) {
            return Ok(CompareDocConvertDto {
                status: "converted".to_string(),
                converter_name: Some("Cache".to_string()),
                reason: None,
                base64_docx: Some(crate::encode_base64_bytes(&bytes)),
                fallback_text: None,
            });
        }
    }

    #[cfg(windows)]
    {
        if let Some(conv) = run_libreoffice_convert(&canonical, "docx", &cached_docx)
            .or_else(|| try_windows_com_word_convert(&canonical, 16, &cached_docx))
        {
            if let Ok(bytes) = fs::read(&cached_docx) {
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

    let mod_ms = metadata_modified_ms(&meta);
    let cached_pdf = cache_artifact_path_for(&canonical, mod_ms, meta.len(), "pdf");
    if cached_pdf.exists() {
        return Ok(ComparePdfConvertDto {
            status: "converted".to_string(),
            converter_name: Some("Cache".to_string()),
            reason: None,
            pdf_path: Some(path_to_display(&cached_pdf)),
            fallback_text: None,
        });
    }

    #[cfg(windows)]
    {
        if let Some(conv) = try_windows_com_word_convert(&canonical, 17, &cached_pdf)
            .or_else(|| run_libreoffice_convert(&canonical, "pdf", &cached_pdf))
        {
            if cached_pdf.exists() {
                return Ok(ComparePdfConvertDto {
                    status: "converted".to_string(),
                    converter_name: Some(conv),
                    reason: None,
                    pdf_path: Some(path_to_display(&cached_pdf)),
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

    let mod_ms = metadata_modified_ms(&meta);
    let cached_pdf = cache_artifact_path_for(&canonical, mod_ms, meta.len(), "pdf");
    if cached_pdf.exists() {
        return Ok(ComparePdfConvertDto {
            status: "converted".to_string(),
            converter_name: Some("Cache".to_string()),
            reason: None,
            pdf_path: Some(path_to_display(&cached_pdf)),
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
    let mut pending: Vec<(PathBuf, PathBuf)> = Vec::new();
    for raw in paths.iter().take(12) {
        let Ok((canonical, meta)) = validate_readable_local_file(raw) else {
            continue;
        };
        let ext = normalized_ext(&canonical);
        if ext != "doc" {
            continue;
        }
        let cached_pdf = cache_artifact_path_for(&canonical, metadata_modified_ms(&meta), meta.len(), "pdf");
        if !cached_pdf.exists() {
            pending.push((canonical, cached_pdf));
        }
    }
    if pending.is_empty() {
        return 0;
    }
    #[cfg(windows)]
    {
        if try_windows_com_batch_convert(&pending, 17).is_none() {
            for (src, dst) in &pending {
                if !dst.exists() {
                    let _ = run_libreoffice_convert(src, "pdf", dst);
                }
            }
        }
    }
    pending.iter().filter(|(_, dst)| dst.exists()).count()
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

#[tauri::command]
pub async fn compare_pick_directory(title: Option<String>) -> Result<Option<String>, String> {
    let dialog_title = title.unwrap_or_else(|| "选择比对文件夹".to_string());
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(windows)]
        {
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
            let _ = dialog_title;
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
}
