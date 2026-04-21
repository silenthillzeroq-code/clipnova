use crate::ai;
use crate::database::{Clip, Database};
use crate::source_file;
use arboard::Clipboard;
use sha2::{Digest, Sha256};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

static MONITORING_ENABLED: AtomicBool = AtomicBool::new(true);
static IS_AUTO_TYPING: AtomicBool = AtomicBool::new(false);
static MONITOR_PAUSED_UNTIL_MS: AtomicU64 = AtomicU64::new(0);

pub fn is_monitoring_enabled() -> bool {
    MONITORING_ENABLED.load(Ordering::SeqCst)
}

pub fn toggle_monitoring() -> bool {
    let previous = MONITORING_ENABLED.fetch_xor(true, Ordering::SeqCst);
    !previous
}

/// Set auto-typing flag (prevents clipboard self-capture during vault auto-type)
pub fn set_auto_typing(val: bool) {
    IS_AUTO_TYPING.store(val, Ordering::SeqCst);
}

pub fn is_auto_typing() -> bool {
    IS_AUTO_TYPING.load(Ordering::SeqCst)
}

/// Temporarily pause the clipboard monitor to avoid lock contention
/// during clipboard write operations.
pub fn pause_monitor() {
    pause_monitor_for(Duration::from_secs(5));
    // Brief sleep to ensure the monitor thread is not mid-read
    std::thread::sleep(Duration::from_millis(100));
}

/// Resume the clipboard monitor after a clipboard write operation.
pub fn resume_monitor() {
    MONITOR_PAUSED_UNTIL_MS.store(0, Ordering::SeqCst);
}

fn pause_monitor_for(duration: Duration) {
    let until_ms = now_unix_millis().saturating_add(duration.as_millis() as u64);
    MONITOR_PAUSED_UNTIL_MS.store(until_ms, Ordering::SeqCst);
}

fn is_monitor_paused() -> bool {
    let until_ms = MONITOR_PAUSED_UNTIL_MS.load(Ordering::SeqCst);
    if until_ms == 0 {
        return false;
    }

    let now_ms = now_unix_millis();
    if now_ms >= until_ms {
        let _ = MONITOR_PAUSED_UNTIL_MS.compare_exchange(
            until_ms,
            0,
            Ordering::SeqCst,
            Ordering::SeqCst,
        );
        return false;
    }

    true
}

fn now_unix_millis() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

/// Get the title of the currently focused window (Windows only)
#[cfg(target_os = "windows")]
pub fn get_foreground_window_title() -> Option<String> {
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowTextW};

    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_null() {
            return None;
        }

        let mut buf = [0u16; 512];
        let len = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
        if len <= 0 {
            return None;
        }

        let title = String::from_utf16_lossy(&buf[..len as usize]);
        let trimmed = title.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        }
    }
}

#[cfg(not(target_os = "windows"))]
pub fn get_foreground_window_title() -> Option<String> {
    None
}

/// Get the foreground window HWND for focus pinning (Windows only)
#[cfg(target_os = "windows")]
pub fn get_foreground_hwnd() -> isize {
    use windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    unsafe { GetForegroundWindow() as isize }
}

#[cfg(not(target_os = "windows"))]
pub fn get_foreground_hwnd() -> isize {
    0
}

/// Get the foreground window process ID (Windows only)
#[cfg(target_os = "windows")]
fn get_foreground_process_id() -> u32 {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, GetWindowThreadProcessId,
    };

    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_null() {
            return 0;
        }

        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        pid
    }
}

#[cfg(not(target_os = "windows"))]
fn get_foreground_process_id() -> u32 {
    0
}

/// Get the foreground window process name (Windows only)
#[cfg(target_os = "windows")]
fn get_foreground_process_name() -> Option<String> {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::ProcessStatus::GetModuleFileNameExW;
    use windows_sys::Win32::System::Threading::{
        OpenProcess, PROCESS_QUERY_INFORMATION, PROCESS_VM_READ,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    use windows_sys::Win32::UI::WindowsAndMessaging::GetWindowThreadProcessId;

    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_null() {
            return None;
        }

        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if pid == 0 {
            return None;
        }

        let process = OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ, 0, pid);
        if process.is_null() {
            return None;
        }

        let mut buf = [0u16; 512];
        let len = GetModuleFileNameExW(
            process,
            std::ptr::null_mut(),
            buf.as_mut_ptr(),
            buf.len() as u32,
        );
        CloseHandle(process);

        if len == 0 {
            return None;
        }

        let full_path = String::from_utf16_lossy(&buf[..len as usize]);
        // Extract just the filename
        full_path.rsplit('\\').next().map(|s| s.to_string())
    }
}

#[cfg(not(target_os = "windows"))]
fn get_foreground_process_name() -> Option<String> {
    None
}

/// URL detection is now handled by the Clipnova Chrome extension via HTTP bridge.
/// The extension sends the page URL via POST /clip-url when a copy event occurs.
fn get_browser_url_via_uia() -> Option<String> {
    None
}

/// Extract URL and title from browser window
fn extract_browser_info(
    window_title: &str,
    process_name: &str,
) -> (Option<String>, Option<String>) {
    let proc_lower = process_name.to_lowercase();
    let is_browser = proc_lower.contains("chrome")
        || proc_lower.contains("firefox")
        || proc_lower.contains("msedge")
        || proc_lower.contains("opera")
        || proc_lower.contains("brave")
        || proc_lower.contains("vivaldi");

    if !is_browser {
        return (None, None);
    }

    // Browser title format: "Page Title - Browser Name" or "Page Title — Browser Name"
    let separators = [
        " - Google Chrome",
        " — Mozilla Firefox",
        " - Mozilla Firefox",
        " - Microsoft Edge",
        " - Opera",
        " - Brave",
        " - Vivaldi",
        " — Google Chrome",
        " — Microsoft Edge",
        " — Opera",
        " — Brave",
        " — Vivaldi",
    ];

    let mut page_title = window_title.to_string();
    for sep in &separators {
        if let Some(idx) = window_title.find(sep) {
            page_title = window_title[..idx].to_string();
            break;
        }
    }

    // Try Windows UI Automation first (reads actual URL from address bar)
    let source_url = get_browser_url_via_uia().or_else(|| {
        // Fallback: try to find URL in window title via regex
        let url_re = regex::Regex::new(r"https?://[^\s]+").unwrap();
        url_re
            .find(&page_title)
            .or_else(|| url_re.find(window_title))
            .map(|m| m.as_str().to_string())
    });

    let source_title = if page_title.is_empty() {
        None
    } else {
        Some(page_title)
    };

    (source_url, source_title)
}

/// Excluded apps configuration (user-configurable blacklist)
#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
pub struct ExcludedAppsConfig {
    pub excluded_apps: Vec<String>,
    pub excluded_titles: Vec<String>,
    #[serde(default)]
    pub excluded_urls: Vec<String>,
    pub auto_clear_seconds: u64,
}

impl Default for ExcludedAppsConfig {
    fn default() -> Self {
        Self {
            excluded_apps: vec![
                "keepass".into(),
                "1password".into(),
                "bitwarden".into(),
                "lastpass".into(),
                "dashlane".into(),
                "roboform".into(),
                "enpass".into(),
                "nordpass".into(),
            ],
            excluded_titles: vec![
                "password".into(),
                "пароль".into(),
                "пароли".into(),
                "master password".into(),
                "unlock vault".into(),
                "credentials".into(),
                "sign in".into(),
                "log in".into(),
            ],
            excluded_urls: vec![],
            auto_clear_seconds: 30,
        }
    }
}

/// Check if a source URL matches any blacklisted URL patterns
pub fn is_blacklisted_url(source_url: Option<&str>, config: &ExcludedAppsConfig) -> bool {
    if config.excluded_urls.is_empty() {
        return false;
    }
    if let Some(url) = source_url {
        let url_lower = url.to_lowercase();
        config.excluded_urls.iter().any(|pattern| {
            let p = pattern.to_lowercase();
            url_lower.contains(&p)
        })
    } else {
        false
    }
}

pub fn load_excluded_apps_config(app_data_dir: &std::path::Path) -> ExcludedAppsConfig {
    let path = app_data_dir.join("excluded_apps.json");
    if let Ok(data) = std::fs::read_to_string(&path) {
        serde_json::from_str(&data).unwrap_or_default()
    } else {
        let config = ExcludedAppsConfig::default();
        let _ = save_excluded_apps_config(&config, app_data_dir);
        config
    }
}

pub fn save_excluded_apps_config(
    config: &ExcludedAppsConfig,
    app_data_dir: &std::path::Path,
) -> Result<(), String> {
    let path = app_data_dir.join("excluded_apps.json");
    let json = serde_json::to_string_pretty(config).map_err(|e| e.to_string())?;
    std::fs::write(&path, json).map_err(|e| e.to_string())
}

/// Check if the foreground app is a password manager or password input
fn is_password_context(
    process_name: &str,
    window_title: &str,
    config: &ExcludedAppsConfig,
) -> bool {
    let proc_lower = process_name.to_lowercase();
    let title_lower = window_title.to_lowercase();

    if config
        .excluded_apps
        .iter()
        .any(|app| proc_lower.contains(&app.to_lowercase()))
    {
        return true;
    }

    if config
        .excluded_titles
        .iter()
        .any(|t| title_lower.contains(&t.to_lowercase()))
    {
        return true;
    }

    false
}

/// Detect the content type from clipboard text
fn detect_content_type(text: &str) -> String {
    let trimmed = text.trim();

    // URL detection
    if trimmed.starts_with("http://")
        || trimmed.starts_with("https://")
        || trimmed.starts_with("ftp://")
    {
        return "link".to_string();
    }

    // File path detection (Windows / Unix)
    if (trimmed.len() > 3
        && trimmed.chars().nth(1) == Some(':')
        && trimmed.chars().nth(2) == Some('\\'))
        || trimmed.starts_with("/home/")
        || trimmed.starts_with("/usr/")
        || trimmed.starts_with("/tmp/")
    {
        return "file".to_string();
    }

    // HTML / XML detection (fast check before general code)
    let lower = trimmed.to_lowercase();
    if lower.starts_with("<!doctype") || lower.starts_with("<html") || lower.starts_with("<?xml") {
        return "code".to_string();
    }

    // JSON detection
    if (trimmed.starts_with('{') && trimmed.ends_with('}'))
        || (trimmed.starts_with('[') && trimmed.ends_with(']'))
    {
        // Make sure it's multi-line or has quotes to distinguish from short text
        if trimmed.contains('"') && trimmed.lines().count() > 1 {
            return "code".to_string();
        }
    }

    // Code heuristics
    let code_indicators = [
        "fn ",
        "pub fn",
        "let ",
        "const ",
        "def ",
        "class ",
        "import ",
        "function ",
        "=>",
        "->",
        "pub struct",
        "#include",
        "package ",
        "SELECT ",
        "INSERT ",
        "UPDATE ",
        "DELETE ",
        "CREATE TABLE",
        "console.log",
        "println!",
        "System.out",
        "print(",
        "<div",
        "<span",
        "<head",
        "<body",
        "<meta",
        "<link",
        "<script",
        "<style",
        "#!/bin",
        "#!/usr",
        "@import",
        "@media",
        "@keyframes",
        "export default",
        "module.exports",
        "require(",
    ];
    let lines: Vec<&str> = trimmed.lines().collect();
    if lines.len() > 1 {
        let indicator_count = code_indicators
            .iter()
            .filter(|i| trimmed.contains(**i))
            .count();
        if indicator_count >= 2 {
            return "code".to_string();
        }
        // Check for consistent indentation (code-like)
        let indented_lines = lines
            .iter()
            .filter(|l| l.starts_with("  ") || l.starts_with("\t"))
            .count();
        if indented_lines as f64 / lines.len() as f64 > 0.4 && indicator_count >= 1 {
            return "code".to_string();
        }
        // Check for code-like structure: lots of braces, semicolons at end of lines, angle brackets
        let brace_count = trimmed.matches('{').count() + trimmed.matches('}').count();
        let semicolon_eol = lines.iter().filter(|l| l.trim().ends_with(';')).count();
        let html_tags = trimmed.matches("</").count();
        if brace_count >= 4 || semicolon_eol >= 3 || html_tags >= 3 {
            return "code".to_string();
        }
    }

    "text".to_string()
}

/// Detect if text contains sensitive data — enhanced with regex patterns
fn detect_sensitive(text: &str) -> bool {
    detect_sensitivity_level(text).is_some()
}

/// Detect sensitivity level: returns None if not sensitive, or Some("level") with the kind
fn detect_sensitivity_level(text: &str) -> Option<&'static str> {
    let lower = text.to_lowercase();

    // ── Prefix-based API key detection ──
    let api_prefixes = [
        "sk-",
        "sk_live_",
        "sk_test_", // OpenAI / Stripe
        "pk_live_",
        "pk_test_", // Stripe public keys
        "AKIA",
        "ASIA", // AWS keys
        "ghp_",
        "gho_",
        "ghu_",
        "ghs_",
        "ghr_",   // GitHub tokens
        "glpat-", // GitLab tokens
        "xoxb-",
        "xoxp-",
        "xoxo-",      // Slack tokens
        "AIza",       // Google API keys
        "ya29.",      // Google OAuth tokens
        "anthropic-", // Anthropic keys
        "gsk_",       // Groq API keys
        "hf_",        // HuggingFace tokens
        "npm_",       // npm tokens
        "pypi-",      // PyPI tokens
        "sbp_",       // Supabase tokens
        "eyJ",        // JWT tokens (base64 encoded JSON)
    ];
    if api_prefixes.iter().any(|p| text.contains(p)) {
        return Some("api_key");
    }

    // ── Keyword-based detection ──
    let sensitive_keywords = [
        "password",
        "passwd",
        "secret",
        "private_key",
        "api_key",
        "apikey",
        "access_token",
        "auth_token",
        "bearer ",
        "authorization:",
        "client_secret",
        "database_url",
        "connection_string",
    ];
    if sensitive_keywords.iter().any(|k| lower.contains(k)) {
        return Some("credential");
    }

    // ── Regex-based pattern detection ──

    // Credit card numbers (Visa, Mastercard, Amex, Discover — with optional separators)
    if let Ok(re) = regex::Regex::new(
        r"\b(?:4[0-9]{3}[\s-]?[0-9]{4}[\s-]?[0-9]{4}[\s-]?[0-9]{4}|5[1-5][0-9]{2}[\s-]?[0-9]{4}[\s-]?[0-9]{4}[\s-]?[0-9]{4}|3[47][0-9]{2}[\s-]?[0-9]{6}[\s-]?[0-9]{5}|6(?:011|5[0-9]{2})[\s-]?[0-9]{4}[\s-]?[0-9]{4}[\s-]?[0-9]{4})\b",
    ) {
        if re.is_match(text) {
            return Some("credit_card");
        }
    }

    // SSN format (US Social Security Number)
    if let Ok(re) = regex::Regex::new(r"\b\d{3}-\d{2}-\d{4}\b") {
        if re.is_match(text) {
            return Some("ssn");
        }
    }

    // Private key blocks (PEM format)
    if lower.contains("-----begin")
        && (lower.contains("private key") || lower.contains("rsa") || lower.contains("pgp"))
    {
        return Some("private_key");
    }

    // Long hex strings (>40 chars — likely API keys, hashes, or secrets)
    if let Ok(re) = regex::Regex::new(r"[0-9a-f]{40,}") {
        if re.is_match(&lower) {
            return Some("hex_secret");
        }
    }

    None
}

/// Hash content for deduplication
fn hash_content(content: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(content);
    hex::encode(hasher.finalize())
}

fn serialize_source_file_info(
    info: &source_file::SourceFileInfo,
) -> (
    Option<String>,
    Option<String>,
    Option<String>,
    Option<String>,
) {
    let kind = serde_json::to_string(&info.kind)
        .ok()
        .map(|value| value.trim_matches('"').to_string());
    let meta = serde_json::to_string(&info.meta).ok();
    (info.file_name.clone(), info.file_path.clone(), kind, meta)
}

fn spawn_pending_meta_attach(
    app: &AppHandle,
    db: &Arc<Database>,
    ws_state: &crate::ws_bridge::WsState,
    clip: &Clip,
) {
    let clip_id = clip.id.clone();
    let clip_for_meta = clip.clone();
    let db_c = db.clone();
    let ws_c = ws_state.clone();
    let app_c = app.clone();

    std::thread::spawn(move || {
        let rt = match tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
        {
            Ok(rt) => rt,
            Err(_) => return,
        };

        rt.block_on(async move {
            let maybe_meta = {
                let mut s = ws_c.lock().await;
                s.find_match(&clip_for_meta)
            };

            let Some(meta) = maybe_meta else {
                return;
            };

            if let (Some(existing_url), Some(meta_url)) =
                (clip_for_meta.source_url.as_deref(), meta.url.as_deref())
            {
                if existing_url != meta_url {
                    eprintln!(
                        "[Clipnova] Skipping pending meta attach for clip {} due to conflicting URL",
                        &clip_id[..clip_id.len().min(8)]
                    );
                    return;
                }
            }

            eprintln!("[Clipnova] WS meta matched for clip {}", &clip_id[..8]);
            let _ = db_c.update_source_metadata(
                &clip_id,
                meta.url.as_deref(),
                meta.title.as_deref(),
                meta.favicon.as_deref(),
                meta.og_image.as_deref(),
                meta.og_description.as_deref(),
                meta.page_language.as_deref(),
            );

            if let Ok(updated_clip) = db_c.get_clip_by_id(&clip_id) {
                let _ = app_c.emit("clip:updated", &updated_clip);
            }
        });
    });
}

fn background_ai_route_available(
    app: &AppHandle,
    ai_config: &ai::AiConfig,
    kind: crate::commands::AiAvailabilityTaskKind,
    privacy_sensitive: bool,
) -> bool {
    let Some(runtime) =
        app.try_state::<std::sync::Mutex<crate::local_ai_runtime::LocalAiRuntimeManager>>()
    else {
        return false;
    };
    let Some(models) =
        app.try_state::<std::sync::Mutex<crate::local_ai_models::LocalAiModelManager>>()
    else {
        return false;
    };
    let Some(runtimes) = app.try_state::<std::sync::Mutex<crate::local_ai_runtime_packages::LocalAiRuntimePackageManager>>() else {
        return false;
    };

    crate::commands::any_ai_route_available(
        app,
        ai_config,
        kind,
        privacy_sensitive,
        &runtime,
        &models,
        &runtimes,
    )
}

/// Save image data as files: original (full-res) + thumbnail (400px max)
/// Returns "file://{clip_id}" as the content string for the DB
fn save_image_to_files(
    images_dir: &std::path::Path,
    clip_id: &str,
    image_data: &arboard::ImageData,
) -> Option<String> {
    use image::{DynamicImage, ImageBuffer, RgbaImage};
    use std::io::Cursor;

    let width = image_data.width as u32;
    let height = image_data.height as u32;

    // Reject invalid/enormous images
    if width > 8192 || height > 8192 || width == 0 || height == 0 {
        return None;
    }

    // Create an RGBA image from the raw bytes
    let img: RgbaImage = ImageBuffer::from_raw(width, height, image_data.bytes.to_vec())?;
    let dyn_img = DynamicImage::ImageRgba8(img);

    // Save ORIGINAL (full resolution) as PNG
    let original_path = images_dir.join(format!("{}.png", clip_id));
    {
        let mut buf = Cursor::new(Vec::new());
        dyn_img.write_to(&mut buf, image::ImageFormat::Png).ok()?;
        std::fs::write(&original_path, buf.into_inner()).ok()?;
    }

    // Save THUMBNAIL (max 400px) as PNG
    let thumb_path = images_dir.join(format!("{}_thumb.png", clip_id));
    {
        let max_dim = 400u32;
        let thumb = if width > max_dim || height > max_dim {
            dyn_img.thumbnail(max_dim, max_dim)
        } else {
            dyn_img.clone()
        };
        let mut buf = Cursor::new(Vec::new());
        thumb.write_to(&mut buf, image::ImageFormat::Png).ok()?;
        std::fs::write(&thumb_path, buf.into_inner()).ok()?;
    }

    Some(format!("file://{}", clip_id))
}

/// Start the clipboard monitoring thread
pub fn start_monitor(app: AppHandle, db: Arc<Database>, ws_state: crate::ws_bridge::WsState) {
    std::thread::spawn(move || {
        let mut last_hash = String::new();
        let mut consecutive_clipboard_failures = 0u32;
        let mut last_clipboard_error_log = Instant::now()
            .checked_sub(Duration::from_secs(10))
            .unwrap_or_else(Instant::now);

        // Load configs
        let app_data_dir = app.path().app_data_dir().unwrap_or_default();
        let excluded_config = load_excluded_apps_config(&app_data_dir);

        let images_dir = app_data_dir.join("images");

        // Load source file detection rules
        let source_rules = source_file::load_rules(&app_data_dir);

        // Load general config (hot-reloadable via generation counter)
        let mut general_config = crate::general_config::load_general_config(&app_data_dir);
        let mut last_config_gen = crate::general_config::current_generation();

        loop {
            let poll_ms = general_config.polling_interval_ms.max(200).min(2000) as u64;
            std::thread::sleep(Duration::from_millis(poll_ms));

            // Hot-reload general config when it has been saved from Settings
            let current_gen = crate::general_config::current_generation();
            if current_gen != last_config_gen {
                general_config = crate::general_config::load_general_config(&app_data_dir);
                last_config_gen = current_gen;
            }

            if !is_monitoring_enabled() || is_auto_typing() || is_monitor_paused() {
                continue;
            }

            // === FILE COPY CHECK (CF_HDROP) ===
            if let Some(file_data) = crate::file_copy::try_capture_file_copy() {
                consecutive_clipboard_failures = 0;
                let hash = crate::file_copy::build_file_clip_content_hash(&file_data);
                if hash != last_hash {
                    last_hash = hash.clone();

                    match db.has_hash(&hash) {
                        Ok(true) => {
                            if let Ok(Some(bumped)) = db.bump_clip_to_top(&hash) {
                                let _ = app.emit("clip:updated", &bumped);
                            }
                        }
                        Err(e) => {
                            eprintln!("[Clipnova] DB hash check error (files): {}", e);
                        }
                        _ => {
                            let process_name = get_foreground_process_name().unwrap_or_default();
                            let now = chrono::Utc::now().timestamp_millis();
                            let summary = crate::file_copy::build_file_summary(&file_data);
                            let total_size_str =
                                crate::file_copy::format_file_size(file_data.total_size);
                            let content = serde_json::to_string(&file_data).unwrap_or_default();

                            let op_str = serde_json::to_value(&file_data.operation)
                                .ok()
                                .and_then(|v| v.as_str().map(|s| s.to_string()))
                                .unwrap_or_else(|| "copy".to_string());
                            let move_st = if op_str == "cut" {
                                "pending"
                            } else {
                                "original"
                            };
                            // Concatenate all file names for FTS
                            let all_names: String = file_data
                                .files
                                .iter()
                                .map(|f| f.name.as_str())
                                .collect::<Vec<_>>()
                                .join(", ");

                            let clip = Clip {
                                id: uuid::Uuid::new_v4().to_string(),
                                content,
                                content_type: "files".to_string(),
                                content_hash: hash,
                                created_at: now,
                                updated_at: now,
                                pinned: false,
                                favorited: false,
                                privacy_flag: false,
                                deleted: false,
                                source_app: if process_name.is_empty() {
                                    Some("Explorer".to_string())
                                } else {
                                    Some(process_name)
                                },
                                source_url: None,
                                source_title: None,
                                ai_category: Some("files".to_string()),
                                ai_summary: Some(summary),
                                code_language: None,
                                file_name: Some(all_names),
                                file_size: Some(total_size_str),
                                favicon: None,
                                og_image: None,
                                og_description: None,
                                page_language: None,
                                via_extension: false,
                                tags: vec!["file".to_string()],
                                source_file_name: None,
                                source_file_path: None,
                                source_file_kind: None,
                                source_file_meta: None,
                                source_project_name: None,
                                source_project_path: None,
                                ocr_text: None,
                                ocr_status: Some("none".to_string()),
                                ocr_updated_at: None,
                                ocr_error: None,
                                file_operation: Some(op_str),
                                file_source_dir: Some(file_data.source_dir.clone()),
                                file_count: Some(file_data.files.len() as i32),
                                move_status: Some(move_st.to_string()),
                            };

                            if let Err(e) = db.insert_clip(&clip) {
                                eprintln!("[Clipnova] DB insert file clip error: {}", e);
                            } else {
                                // Insert per-file entries into file_entries table
                                if let Err(e) = db.insert_file_entries(&clip.id, &file_data.files) {
                                    eprintln!("[Clipnova] DB insert file_entries error: {}", e);
                                }
                                if let Err(e) = app.emit("clip:new", &clip) {
                                    eprintln!("[Clipnova] Emit error: {}", e);
                                }
                            }
                        }
                    }
                }
                continue;
            }

            // === IMAGE CHECK ===
            let mut clipboard = match Clipboard::new() {
                Ok(instance) => instance,
                Err(error) => {
                    consecutive_clipboard_failures =
                        consecutive_clipboard_failures.saturating_add(1);
                    if last_clipboard_error_log.elapsed() >= Duration::from_secs(2) {
                        eprintln!(
                            "[Clipnova] Clipboard monitor waiting for clipboard access: {}",
                            error
                        );
                        last_clipboard_error_log = Instant::now();
                    }
                    continue;
                }
            };

            // Only get process info AFTER we detect a change (saves CPU on every idle poll)
            let image_result = clipboard.get_image();
            if let Ok(image_data) = image_result {
                consecutive_clipboard_failures = 0;
                // Check image size/resolution limits from general config
                let raw_size = (image_data.width * image_data.height * 4) as u64;
                let max_dim = std::cmp::max(image_data.width, image_data.height) as u32;
                if general_config.max_image_bytes > 0 && raw_size > general_config.max_image_bytes {
                    continue; // Image too large, skip
                }
                if general_config.max_image_resolution > 0
                    && max_dim > general_config.max_image_resolution
                {
                    continue; // Image resolution too high, skip
                }

                let hash = hash_content(&image_data.bytes);
                if hash != last_hash {
                    last_hash = hash.clone();

                    // Check if already in DB
                    match db.has_hash(&hash) {
                        Ok(true) => {
                            // Bump existing clip to top
                            if let Ok(Some(bumped)) = db.bump_clip_to_top(&hash) {
                                let _ = app.emit("clip:updated", &bumped);
                            }
                        }
                        Err(e) => {
                            eprintln!("[Clipnova] DB hash check error: {}", e);
                        }
                        _ => {
                            // Only now get process info (expensive syscalls)
                            let process_name = get_foreground_process_name().unwrap_or_default();
                            let now = chrono::Utc::now().timestamp_millis();
                            let clip_id = uuid::Uuid::new_v4().to_string();
                            let content = save_image_to_files(&images_dir, &clip_id, &image_data)
                                .unwrap_or_else(|| {
                                    format!("[Image {}×{}]", image_data.width, image_data.height)
                                });
                            let file_size =
                                Some(format!("{}×{} px", image_data.width, image_data.height));

                            let clip = Clip {
                                id: clip_id,
                                content,
                                content_type: "image".to_string(),
                                content_hash: hash,
                                created_at: now,
                                updated_at: now,
                                pinned: false,
                                favorited: false,
                                privacy_flag: false,
                                deleted: false,
                                source_app: if process_name.is_empty() {
                                    None
                                } else {
                                    Some(process_name.clone())
                                },
                                source_url: None,
                                source_title: None,
                                ai_category: Some("media".to_string()),
                                ai_summary: Some(format!(
                                    "Image {}×{}",
                                    image_data.width, image_data.height
                                )),
                                code_language: None,
                                file_name: None,
                                file_size,
                                favicon: None,
                                og_image: None,
                                og_description: None,
                                page_language: None,
                                via_extension: false,
                                tags: vec!["image".to_string()],
                                source_file_name: None,
                                source_file_path: None,
                                source_file_kind: None,
                                source_file_meta: None,
                                source_project_name: None,
                                source_project_path: None,
                                ocr_text: None,
                                ocr_status: Some(if general_config.auto_ocr_images {
                                    "pending".to_string()
                                } else {
                                    "none".to_string()
                                }),
                                ocr_updated_at: None,
                                ocr_error: None,
                                file_operation: None,
                                file_source_dir: None,
                                file_count: None,
                                move_status: None,
                            };

                            if let Err(e) = db.insert_clip(&clip) {
                                eprintln!("[Clipnova] DB insert image error: {}", e);
                            } else {
                                if let Err(e) = app.emit("clip:new", &clip) {
                                    eprintln!("[Clipnova] Emit error: {}", e);
                                }
                                if general_config.auto_ocr_images {
                                    if let Some(queue) = app.try_state::<crate::image_ocr_queue::ImageOcrQueueManager>() {
                                        if let Err(error) = queue.enqueue_clip(clip.id.clone()) {
                                            eprintln!(
                                                "[Clipnova OCR] queue enqueue failed for {}: {}",
                                                clip.id, error
                                            );
                                        }
                                    }
                                }
                                // Emit sound event for frontend
                                if general_config.sounds_enabled && general_config.sound_on_copy {
                                    let _ = app.emit("sound:copy", general_config.sound_volume);
                                }
                                // Prune excess clips if limit is set
                                if general_config.max_history_clips > 0 {
                                    if let Err(e) =
                                        db.prune_excess_clips(general_config.max_history_clips)
                                    {
                                        eprintln!("[Clipnova] Prune error: {}", e);
                                    }
                                }
                            }
                        }
                    }
                }
                continue;
            }

            // Try to read TEXT from clipboard
            let image_error = image_result.err().map(|error| error.to_string());
            let text_result = clipboard.get_text();
            if let Ok(text) = text_result {
                consecutive_clipboard_failures = 0;
                let trimmed = text.trim();
                if trimmed.is_empty() || trimmed.len() > 100_000 {
                    continue; // Skip empty or overly large content
                }

                let hash = hash_content(trimmed.as_bytes());

                // Skip if same as last read
                if hash == last_hash {
                    continue;
                }
                last_hash = hash.clone();

                // Only now get process/window info (expensive syscalls)
                let foreground_hwnd = get_foreground_hwnd();
                let foreground_pid = get_foreground_process_id();
                let process_name = get_foreground_process_name().unwrap_or_default();
                let window_title = get_foreground_window_title().unwrap_or_default();

                // Skip password manager contexts
                if !process_name.is_empty()
                    && is_password_context(&process_name, &window_title, &excluded_config)
                {
                    // Auto-clear clipboard after configured seconds for security
                    let clear_secs = excluded_config.auto_clear_seconds;
                    std::thread::spawn(move || {
                        std::thread::sleep(std::time::Duration::from_secs(clear_secs));
                        // Clear the system clipboard
                        if let Ok(mut clipboard) = arboard::Clipboard::new() {
                            let _ = clipboard.set_text("");
                        }
                    });
                    continue;
                }

                // Check if already in DB — bump to top if duplicate
                match db.has_hash(&hash) {
                    Ok(true) => {
                        // Duplicate content — bump existing clip to the top
                        if let Ok(Some(bumped)) = db.bump_clip_to_top(&hash) {
                            let _ = app.emit("clip:updated", &bumped);
                            spawn_pending_meta_attach(&app, &db, &ws_state, &bumped);
                        }
                        continue;
                    }
                    Err(e) => {
                        eprintln!("[Clipnova] DB hash check error: {}", e);
                        continue;
                    }
                    _ => {}
                }

                let content_type = detect_content_type(trimmed);
                let is_sensitive = detect_sensitive(trimmed);
                let now = chrono::Utc::now().timestamp_millis();

                // Extract browser info (URL + page title) from window title
                let (source_url, source_title) = extract_browser_info(&window_title, &process_name);
                let source_app = if process_name.is_empty() {
                    None
                } else {
                    Some(process_name.clone())
                };

                // ── Blacklist URL check ──
                if is_blacklisted_url(source_url.as_deref(), &excluded_config) {
                    continue;
                }

                // Run AI categorization — real API if configured, otherwise offline
                if let Some(queue) = app.try_state::<crate::local_ai_queue::LocalAiQueueManager>() {
                    queue.mark_hot_path_activity();
                }
                let ai_meta = ai::categorize_offline(trimmed, &content_type);

                // ── Source File Detection (sync, < 1ms) ──
                let sf =
                    source_file::detect_source_file(&window_title, &process_name, &source_rules);
                let should_schedule_uia =
                    source_file::should_schedule_uia_fallback(&process_name, sf.as_ref())
                        && foreground_hwnd != 0
                        && foreground_pid != 0;
                let (sf_name, sf_path, sf_kind, sf_meta) = match sf.as_ref() {
                    Some(info) => serialize_source_file_info(info),
                    None => (None, None, None, None),
                };

                // ── P2: Recent Documents Resolver ──
                // If we have a filename but no path, try to resolve from recent docs
                let sf_path = if sf_path.is_none() {
                    if let Some(ref name) = sf_name {
                        source_file::resolve_full_path_from_recent(name, &process_name)
                    } else {
                        None
                    }
                } else {
                    sf_path
                };

                // ── Project Detection ──
                let project = source_file::detect_project_from_title(&window_title, &process_name);
                let project_info = sf_path
                    .as_deref()
                    .and_then(source_file::resolve_project_root);
                let sp_name =
                    project.or_else(|| project_info.as_ref().and_then(|p| p.project_name.clone()));
                let sp_path = project_info.and_then(|p| p.project_path);

                let clip = Clip {
                    id: uuid::Uuid::new_v4().to_string(),
                    content: trimmed.to_string(),
                    content_type,
                    content_hash: hash,
                    created_at: now,
                    updated_at: now,
                    pinned: false,
                    favorited: false,
                    privacy_flag: is_sensitive,
                    deleted: false,
                    source_app,
                    source_url,
                    source_title,
                    ai_category: ai_meta.category,
                    ai_summary: ai_meta.summary,
                    code_language: None,
                    file_name: None,
                    file_size: None,
                    favicon: None,
                    og_image: None,
                    og_description: None,
                    page_language: None,
                    via_extension: false,
                    tags: ai_meta.suggested_tags,
                    source_file_name: sf_name,
                    source_file_path: sf_path,
                    source_file_kind: sf_kind,
                    source_file_meta: sf_meta,
                    source_project_name: sp_name,
                    source_project_path: sp_path,
                    ocr_text: None,
                    ocr_status: Some("none".to_string()),
                    ocr_updated_at: None,
                    ocr_error: None,
                    file_operation: None,
                    file_source_dir: None,
                    file_count: None,
                    move_status: None,
                };

                // Insert into DB
                if let Err(e) = db.insert_clip(&clip) {
                    eprintln!("[Clipnova] DB insert error: {}", e);
                    continue;
                }

                // Emit event to frontend
                if let Err(e) = app.emit("clip:new", &clip) {
                    eprintln!("[Clipnova] Emit error: {}", e);
                }

                // Emit sound event for frontend
                if general_config.sounds_enabled && general_config.sound_on_copy {
                    let _ = app.emit("sound:copy", general_config.sound_volume);
                }

                // Prune excess clips if limit is set
                if general_config.max_history_clips > 0 {
                    if let Err(e) = db.prune_excess_clips(general_config.max_history_clips) {
                        eprintln!("[Clipnova] Prune error: {}", e);
                    }
                }

                if should_schedule_uia {
                    let clip_id = clip.id.clone();
                    let app_c = app.clone();
                    let db_c = db.clone();
                    let process_name_c = process_name.clone();
                    let rules_c = source_rules.clone();
                    let current_source = sf.clone();
                    std::thread::spawn(move || {
                        std::thread::sleep(Duration::from_millis(120));

                        let Some(candidate) = source_file::detect_source_file_via_uia(
                            foreground_hwnd,
                            foreground_pid,
                            &process_name_c,
                            &rules_c,
                        ) else {
                            return;
                        };

                        if !source_file::is_better_source_candidate(
                            &candidate,
                            current_source.as_ref(),
                        ) {
                            return;
                        }

                        let (name, path, kind, meta) = serialize_source_file_info(&candidate);
                        if let Err(error) = db_c.update_source_file_context(
                            &clip_id,
                            name.as_deref(),
                            path.as_deref(),
                            kind.as_deref(),
                            meta.as_deref(),
                        ) {
                            eprintln!("[Clipnova] UIA source context update failed: {}", error);
                            return;
                        }

                        if let Ok(updated_clip) = db_c.get_clip_by_id(&clip_id) {
                            let _ = app_c.emit("clip:updated", &updated_clip);
                        }
                    });
                }

                if crate::vault::should_prompt_for_detected_password(
                    trimmed,
                    clip.created_at,
                    clip.source_app.as_deref(),
                    clip.source_title.as_deref(),
                    clip.source_url.as_deref(),
                ) {
                    let payload = crate::vault::build_detected_password_payload(
                        trimmed,
                        clip.created_at,
                        clip.source_app.as_deref(),
                        clip.source_title.as_deref(),
                        clip.source_url.as_deref(),
                        Some(&clip.id),
                    );
                    if let Err(error) = app.emit("vault:password-detected", &payload) {
                        eprintln!("[Clipnova] Emit vault password detection error: {}", error);
                    }
                }

                spawn_pending_meta_attach(&app, &db, &ws_state, &clip);

                if let Some(queue) = app.try_state::<crate::local_ai_queue::LocalAiQueueManager>() {
                    let maybe_ai_config = app
                        .path()
                        .app_data_dir()
                        .ok()
                        .map(|dir| ai::load_config(&dir));

                    if let Some(ai_config) = maybe_ai_config.as_ref() {
                        let auto_clip_processing_enabled = (ai_config.auto_categorize
                            || ai_config.auto_summary)
                            && background_ai_route_available(
                                &app,
                                ai_config,
                                crate::commands::AiAvailabilityTaskKind::Generation,
                                clip.privacy_flag,
                            );

                        if auto_clip_processing_enabled {
                            queue.enqueue_clip_processing(
                                clip.id.clone(),
                                clip.content.clone(),
                                clip.content_type.clone(),
                                clip.privacy_flag,
                            );
                        }

                        // Auto-embed in background for semantic search (fire-and-forget)
                        if clip.content_type != "image"
                            && clip.content.len() >= 10
                            && background_ai_route_available(
                                &app,
                                ai_config,
                                crate::commands::AiAvailabilityTaskKind::Embedding,
                                clip.privacy_flag,
                            )
                        {
                            let text = if clip.content.len() > 2000 {
                                clip.content[..2000].to_string()
                            } else {
                                clip.content.clone()
                            };
                            queue.enqueue_clip_embedding(clip.id.clone(), text, clip.privacy_flag);
                        }
                    }
                }
            } else if let Some(text_error) = text_result.err().map(|error| error.to_string()) {
                consecutive_clipboard_failures = consecutive_clipboard_failures.saturating_add(1);

                if consecutive_clipboard_failures >= 3 {
                    if last_clipboard_error_log.elapsed() >= Duration::from_secs(2) {
                        let image_error = image_error
                            .as_deref()
                            .unwrap_or("clipboard did not expose image data");
                        eprintln!(
                            "[Clipnova] Clipboard monitor is recreating clipboard session after repeated access failures (image: {}; text: {})",
                            image_error,
                            text_error
                        );
                        last_clipboard_error_log = Instant::now();
                    }
                    consecutive_clipboard_failures = 0;
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn monitor_pause_expires_automatically() {
        pause_monitor_for(Duration::from_millis(15));
        assert!(is_monitor_paused());

        std::thread::sleep(Duration::from_millis(30));
        assert!(!is_monitor_paused());

        resume_monitor();
        assert!(!is_monitor_paused());
    }
}
