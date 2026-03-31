use crate::database::{Clip, Database};
use futures_util::{SinkExt, StreamExt};
use sha2::{Digest, Sha256};
use std::collections::VecDeque;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::AppHandle;
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::Mutex;
use tokio_tungstenite::tungstenite::Message;

const WS_PORT: u16 = 59210;
const AUTH_FAILURE_LOG_WINDOW: Duration = Duration::from_secs(10);

/// Metadata from extension waiting to be matched with a clip
#[derive(Debug, Clone)]
pub struct PendingMeta {
    pub copied_at: u64,
    pub url: Option<String>,
    pub title: Option<String>,
    pub favicon: Option<String>,
    pub og_image: Option<String>,
    pub og_description: Option<String>,
    pub page_language: Option<String>,
    pub selected_text: Option<String>,
    pub selected_hash: Option<String>,
    pub expires_at: Instant,
}

/// Info about a connected browser client
#[derive(Debug, Clone, serde::Serialize)]
pub struct BrowserInfo {
    pub browser: String,
    pub version: String,
    pub connected_at: i64,
}

/// Shared state for the WebSocket bridge
pub struct WsBridgeState {
    /// Sender halves of all connected clients
    senders: Vec<
        futures_util::stream::SplitSink<tokio_tungstenite::WebSocketStream<TcpStream>, Message>,
    >,
    /// Connected browser info (parallel with senders)
    pub browsers: Vec<BrowserInfo>,
    /// Theme tokens to send on WELCOME
    pub last_theme_tokens: Option<serde_json::Value>,
    /// Locale to send on WELCOME
    pub last_locale: Option<String>,
    /// Queue of pending metadata from extension awaiting clip correlation
    pub pending_meta: VecDeque<PendingMeta>,
    /// Auth token for extension authentication
    pub auth_token: String,
    /// Path to persist auth token
    auth_path: PathBuf,
    /// Count of rejected auth attempts (for UI diagnostics)
    pub auth_failures: u32,
    auth_failure_log_window_started_at: Option<Instant>,
    suppressed_auth_failure_logs: u32,
}

impl WsBridgeState {
    pub fn new(app_data_dir: &std::path::Path) -> Self {
        let auth_path = app_data_dir.join("ws_auth.json");
        let auth_token = load_or_generate_token(&auth_path);
        eprintln!(
            "[Clipnova WS] Auth token loaded: {}...{}",
            &auth_token[..4],
            &auth_token[auth_token.len() - 4..]
        );
        Self {
            senders: Vec::new(),
            browsers: Vec::new(),
            last_theme_tokens: None,
            last_locale: None,
            pending_meta: VecDeque::new(),
            auth_token,
            auth_path,
            auth_failures: 0,
            auth_failure_log_window_started_at: None,
            suppressed_auth_failure_logs: 0,
        }
    }

    pub fn new_for_test(app_data_dir: &std::path::Path, auth_token: String) -> Self {
        let auth_path = app_data_dir.join("ws_auth.json");
        Self {
            senders: Vec::new(),
            browsers: Vec::new(),
            last_theme_tokens: None,
            last_locale: None,
            pending_meta: VecDeque::new(),
            auth_token,
            auth_path,
            auth_failures: 0,
            auth_failure_log_window_started_at: None,
            suppressed_auth_failure_logs: 0,
        }
    }

    /// Remove expired pending metadata entries
    fn drain_expired(&mut self) {
        let now = Instant::now();
        self.pending_meta.retain(|m| m.expires_at > now);
    }

    /// Try to find a matching PendingMeta for a newly created clip
    pub fn find_match(&mut self, clip: &Clip) -> Option<PendingMeta> {
        self.drain_expired();

        let best = self
            .pending_meta
            .iter()
            .enumerate()
            .filter_map(|(index, meta)| {
                pending_meta_match_rank(clip, meta).map(|rank| (index, rank))
            })
            .min_by_key(|(_, rank)| *rank)
            .map(|(index, _)| index);

        best.and_then(|index| self.pending_meta.remove(index))
    }

    fn record_auth_failure(&mut self, reason: &str) -> Option<String> {
        self.auth_failures += 1;

        let now = Instant::now();
        if let Some(window_started_at) = self.auth_failure_log_window_started_at {
            if now.duration_since(window_started_at) < AUTH_FAILURE_LOG_WINDOW {
                self.suppressed_auth_failure_logs += 1;
                return None;
            }
        }

        let suppressed = std::mem::take(&mut self.suppressed_auth_failure_logs);
        self.auth_failure_log_window_started_at = Some(now);

        if suppressed > 0 {
            Some(format!(
                "[Clipnova WS] AUTH rejected ({reason}) — {suppressed} similar attempts suppressed"
            ))
        } else {
            Some(format!("[Clipnova WS] AUTH rejected ({reason})"))
        }
    }

    /// Add a pending metadata entry (called from both WS handler and HTTP /save-meta)
    pub fn add_pending_meta(
        &mut self,
        copied_at: u64,
        url: Option<String>,
        title: Option<String>,
        favicon: Option<String>,
        og_image: Option<String>,
        og_description: Option<String>,
        page_language: Option<String>,
        selected_text: Option<String>,
        selected_hash: Option<String>,
    ) {
        self.drain_expired();
        let normalized_text = normalize_pending_meta_text(selected_text.as_deref());
        let normalized_hash = selected_hash
            .filter(|value| !value.trim().is_empty())
            .or_else(|| normalized_text.as_deref().map(hash_pending_meta_text));
        self.pending_meta.push_back(PendingMeta {
            copied_at,
            url,
            title,
            favicon,
            og_image,
            og_description,
            page_language,
            selected_text: normalized_text,
            selected_hash: normalized_hash,
            expires_at: Instant::now() + std::time::Duration::from_secs(2),
        });
        eprintln!(
            "[Clipnova WS] CLIP_META queued via add_pending_meta (pending: {})",
            self.pending_meta.len()
        );
    }

    /// Broadcast a JSON message to all connected clients
    async fn broadcast(&mut self, msg: &serde_json::Value) {
        let text = serde_json::to_string(msg).unwrap_or_default();
        let mut to_remove = Vec::new();

        for (i, sender) in self.senders.iter_mut().enumerate() {
            if sender.send(Message::Text(text.clone())).await.is_err() {
                to_remove.push(i);
            }
        }

        // Remove disconnected clients (reverse order to preserve indices)
        for i in to_remove.into_iter().rev() {
            let _ = self.senders.remove(i);
            if i < self.browsers.len() {
                let browser = self.browsers.remove(i);
                eprintln!("[Clipnova WS] Client disconnected: {}", browser.browser);
            }
        }
    }
}

fn abs_diff_u64(a: u64, b: u64) -> u64 {
    a.abs_diff(b)
}

fn normalize_pending_meta_text(value: Option<&str>) -> Option<String> {
    let raw = value?;
    let collapsed = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    let trimmed = collapsed.trim();
    if trimmed.is_empty() {
        return None;
    }

    let limited: String = trimmed.chars().take(240).collect();
    Some(limited)
}

fn hash_pending_meta_text(value: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(value.as_bytes());
    hex::encode(hasher.finalize())
}

fn matches_pending_meta_hash(clip_content: &str, selected_hash: &str) -> bool {
    let Some(clip_text) = normalize_pending_meta_text(Some(clip_content)) else {
        return false;
    };

    hash_pending_meta_text(&clip_text) == selected_hash
}

fn matches_pending_meta_text(clip_content: &str, selected_text: &str) -> bool {
    let Some(clip_text) = normalize_pending_meta_text(Some(clip_content)) else {
        return false;
    };

    clip_text == selected_text
        || clip_text.starts_with(selected_text)
        || selected_text.starts_with(&clip_text)
        || clip_text.contains(selected_text)
}

fn pending_meta_match_rank(clip: &Clip, meta: &PendingMeta) -> Option<(u8, u64)> {
    let time_diff = abs_diff_u64(meta.copied_at, clip.created_at as u64);
    let has_explicit_match_signal = meta.selected_hash.is_some() || meta.selected_text.is_some();

    if let Some(selected_hash) = meta.selected_hash.as_deref() {
        if matches_pending_meta_hash(&clip.content, selected_hash) {
            if time_diff < 8_000 {
                return Some((0, time_diff));
            }
            return None;
        }
    }

    if let Some(selected_text) = meta.selected_text.as_deref() {
        if matches_pending_meta_text(&clip.content, selected_text) {
            if time_diff < 5_000 {
                return Some((1, time_diff));
            }
            return None;
        }
    }

    if has_explicit_match_signal {
        return None;
    }

    if time_diff < 1_500 {
        return Some((2, time_diff));
    }

    None
}

/// Global shared state — accessible from other modules via Tauri managed state
pub type WsState = Arc<Mutex<WsBridgeState>>;

const KEYRING_SERVICE: &str = "clipnova-ws-auth";
const KEYRING_USER: &str = "default";

/// Load token from OS credential store (preferred) or JSON file (fallback)
fn load_or_generate_token(path: &std::path::Path) -> String {
    // 1. Try OS credential store first
    if let Ok(entry) = keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER) {
        if let Ok(token) = entry.get_password() {
            if !token.is_empty() {
                eprintln!("[Clipnova WS] Token loaded from OS credential store");
                return token;
            }
        }
    }

    // 2. Try legacy JSON file (migration path)
    if let Ok(data) = std::fs::read_to_string(path) {
        if let Ok(json) = serde_json::from_str::<serde_json::Value>(&data) {
            if let Some(token) = json.get("token").and_then(|v| v.as_str()) {
                if !token.is_empty() {
                    // Migrate to credential store
                    if let Ok(entry) = keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER) {
                        if entry.set_password(token).is_ok() {
                            eprintln!(
                                "[Clipnova WS] Token migrated from JSON to OS credential store"
                            );
                            let _ = std::fs::remove_file(path); // clean up plaintext
                        }
                    }
                    return token.to_string();
                }
            }
        }
    }

    // 3. Generate new token
    let token = uuid::Uuid::new_v4().to_string();
    save_token(path, &token);
    token
}

/// Save token to OS credential store (preferred) or JSON file (fallback)
fn save_token(path: &std::path::Path, token: &str) {
    // Try OS credential store
    if let Ok(entry) = keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER) {
        if entry.set_password(token).is_ok() {
            eprintln!("[Clipnova WS] Token saved to OS credential store");
            return;
        }
    }

    // Fallback to JSON file
    eprintln!("[Clipnova WS] Credential store unavailable, falling back to JSON file");
    let json = serde_json::json!({ "token": token });
    let _ = std::fs::write(
        path,
        serde_json::to_string_pretty(&json).unwrap_or_default(),
    );
}

/// Start the WebSocket bridge server
pub fn start_ws_bridge(db: Arc<Database>, app: AppHandle) -> WsState {
    let app_data_dir = app.path().app_data_dir().expect("app data dir");
    let state = Arc::new(Mutex::new(WsBridgeState::new(&app_data_dir)));
    let state_clone = state.clone();

    tauri::async_runtime::spawn(async move {
        let addr = format!("127.0.0.1:{}", WS_PORT);
        let listener = match TcpListener::bind(&addr).await {
            Ok(l) => {
                eprintln!("[Clipnova WS] Server listening on ws://{}", addr);
                l
            }
            Err(e) => {
                eprintln!("[Clipnova WS] Failed to bind to {}: {}", addr, e);
                return;
            }
        };

        loop {
            match listener.accept().await {
                Ok((stream, _peer)) => {
                    let db = db.clone();
                    let state = state_clone.clone();
                    let app_handle = app.clone();

                    tauri::async_runtime::spawn(async move {
                        if let Err(e) = handle_connection(stream, db, state, Some(app_handle)).await
                        {
                            eprintln!("[Clipnova WS] Connection error: {}", e);
                        }
                    });
                }
                Err(e) => {
                    eprintln!("[Clipnova WS] Accept error: {}", e);
                }
            }
        }
    });

    state
}

use tauri::{Emitter, Manager};

async fn handle_connection(
    stream: TcpStream,
    db: Arc<Database>,
    state: WsState,
    app: Option<AppHandle>,
) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    let ws_stream = tokio_tungstenite::accept_async(stream).await?;
    let (mut sender, mut receiver) = ws_stream.split();

    // ──── AUTH phase: first message must be AUTH with valid token ────
    let expected_token = {
        let s = state.lock().await;
        s.auth_token.clone()
    };

    let auth_result: Result<(), &'static str> =
        match tokio::time::timeout(Duration::from_secs(5), receiver.next()).await {
            Ok(Some(Ok(Message::Text(text)))) => {
                if let Ok(json) = serde_json::from_str::<serde_json::Value>(&text) {
                    let msg_type = json.get("type").and_then(|v| v.as_str()).unwrap_or("");
                    let token = json.get("token").and_then(|v| v.as_str()).unwrap_or("");
                    if msg_type == "AUTH" && token == expected_token {
                        eprintln!("[Clipnova WS] AUTH accepted");
                        Ok(())
                    } else {
                        Err("wrong token or type")
                    }
                } else {
                    Err("invalid JSON")
                }
            }
            Ok(Some(Ok(_))) => Err("non-text message"),
            Ok(Some(Err(e))) => {
                eprintln!("[Clipnova WS] AUTH read error: {}", e);
                Err("read error")
            }
            Ok(None) => Err("connection closed"),
            Err(_) => Err("timeout"),
        };

    if let Err(reason) = auth_result {
        let fail_msg = serde_json::json!({ "type": "AUTH_FAILED" });
        let _ = sender
            .send(Message::Text(
                serde_json::to_string(&fail_msg).unwrap_or_default(),
            ))
            .await;
        let _ = sender.close().await;
        let mut s = state.lock().await;
        if let Some(log_line) = s.record_auth_failure(reason) {
            eprintln!("{log_line}");
        }
        return Ok(());
    }

    // ──── AUTH passed — send WELCOME immediately, then register client ────
    {
        let s = state.lock().await;
        let welcome = serde_json::json!({
            "type": "WELCOME",
            "tokens": s.last_theme_tokens.clone().unwrap_or(serde_json::json!(null)),
            "locale": s.last_locale.clone().unwrap_or_else(|| "en".to_string()),
        });
        let welcome_str = serde_json::to_string(&welcome).unwrap_or_default();
        let _ = sender.send(Message::Text(welcome_str)).await;
        eprintln!("[Clipnova WS] WELCOME sent immediately after AUTH");
    }

    let client_idx = {
        let mut s = state.lock().await;
        s.senders.push(sender);
        s.browsers.push(BrowserInfo {
            browser: "Unknown".to_string(),
            version: "0".to_string(),
            connected_at: chrono::Utc::now().timestamp_millis(),
        });
        s.senders.len() - 1
    };

    // Process incoming messages
    while let Some(msg) = receiver.next().await {
        match msg {
            Ok(Message::Text(text)) => {
                if let Ok(json) = serde_json::from_str::<serde_json::Value>(&text) {
                    let msg_type = json.get("type").and_then(|v| v.as_str()).unwrap_or("");
                    match msg_type {
                        "HELLO" => {
                            let browser = json
                                .get("browser")
                                .and_then(|v| v.as_str())
                                .unwrap_or("Unknown")
                                .to_string();
                            let version = json
                                .get("version")
                                .and_then(|v| v.as_str())
                                .unwrap_or("0")
                                .to_string();
                            eprintln!("[Clipnova WS] HELLO from {} v{}", browser, version);

                            // Only update browser info — WELCOME already sent after AUTH
                            let mut s = state.lock().await;
                            if client_idx < s.browsers.len() {
                                s.browsers[client_idx] = BrowserInfo {
                                    browser: browser.clone(),
                                    version: version.clone(),
                                    connected_at: chrono::Utc::now().timestamp_millis(),
                                };
                            }
                        }

                        "CLIP_META" => {
                            let copied_at =
                                json.get("copied_at").and_then(|v| v.as_u64()).unwrap_or(0);
                            let url = json
                                .get("url")
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string());
                            let title = json
                                .get("title")
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string());
                            let favicon = json
                                .get("favicon")
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string());
                            let og_image = json
                                .get("og_image")
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string());
                            let og_description = json
                                .get("og_description")
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string());
                            let page_language = json
                                .get("page_language")
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string());
                            let selected_text = json
                                .get("selected_text")
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string());
                            let selected_hash = json
                                .get("selected_hash")
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string());

                            let attach_target = db
                                .find_recent_clip_for_meta_attach(selected_text.as_deref())
                                .ok()
                                .flatten();

                            if let Some(clip) = attach_target {
                                if db
                                    .update_source_metadata(
                                        &clip.id,
                                        url.as_deref(),
                                        title.as_deref(),
                                        favicon.as_deref(),
                                        og_image.as_deref(),
                                        og_description.as_deref(),
                                        page_language.as_deref(),
                                    )
                                    .is_ok()
                                {
                                    if let (Some(app_handle), Ok(updated_clip)) =
                                        (app.as_ref(), db.get_clip_by_id(&clip.id))
                                    {
                                        let _ = app_handle.emit("clip:updated", &updated_clip);
                                    }
                                }
                            } else {
                                let mut s = state.lock().await;
                                s.add_pending_meta(
                                    copied_at,
                                    url,
                                    title,
                                    favicon,
                                    og_image,
                                    og_description,
                                    page_language,
                                    selected_text,
                                    selected_hash,
                                );
                            }
                        }

                        "QUICK_CLIP" => {
                            let content = json
                                .get("content")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string();
                            let url = json
                                .get("url")
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string());
                            let title = json
                                .get("title")
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string());

                            if !content.is_empty() {
                                use sha2::Digest;
                                let mut hasher = sha2::Sha256::new();
                                hasher.update(content.as_bytes());
                                let hash = hex::encode(hasher.finalize());
                                let now = chrono::Utc::now().timestamp_millis();

                                let clip = Clip {
                                    id: uuid::Uuid::new_v4().to_string(),
                                    content,
                                    content_type: "text".to_string(),
                                    content_hash: hash,
                                    created_at: now,
                                    updated_at: now,
                                    pinned: false,
                                    favorited: false,
                                    privacy_flag: false,
                                    deleted: false,
                                    source_app: Some("Browser Extension".to_string()),
                                    source_url: url,
                                    source_title: title,
                                    ai_category: None,
                                    ai_summary: None,
                                    code_language: None,
                                    file_name: None,
                                    file_size: None,
                                    favicon: None,
                                    og_image: None,
                                    og_description: None,
                                    page_language: None,
                                    via_extension: true,
                                    tags: vec![],
                                    source_file_name: None,
                                    source_file_path: None,
                                    source_file_kind: None,
                                    source_file_meta: None,
                                    ocr_text: None,
                                    ocr_status: Some("none".to_string()),
                                    ocr_updated_at: None,
                                    ocr_error: None,
                                    file_operation: None,
                                    file_source_dir: None,
                                    file_count: None,
                                    source_project_name: None,
                                    source_project_path: None,
                                    move_status: None,
                                };

                                if let Err(e) = db.insert_clip(&clip) {
                                    eprintln!("[Clipnova WS] Quick clip insert error: {}", e);
                                } else {
                                    eprintln!(
                                        "[Clipnova WS] Quick clip created: {}",
                                        &clip.id[..8]
                                    );
                                    // Broadcast to all clients
                                    let mut s = state.lock().await;
                                    let clip_msg = serde_json::json!({
                                        "type": "CLIP_NEW",
                                        "clip": clip,
                                    });
                                    s.broadcast(&clip_msg).await;
                                }
                            }
                        }

                        "SAVE_PAGE" => {
                            let content = json
                                .get("content")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string();
                            let url = json
                                .get("url")
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string());
                            let title = json
                                .get("title")
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string());
                            let favicon = json
                                .get("favicon")
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string());
                            let og_image = json
                                .get("og_image")
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string());
                            let og_description = json
                                .get("og_description")
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string());

                            if !content.is_empty() {
                                use sha2::Digest;
                                let mut hasher = sha2::Sha256::new();
                                hasher.update(content.as_bytes());
                                let hash = hex::encode(hasher.finalize());
                                let now = chrono::Utc::now().timestamp_millis();

                                let clip = Clip {
                                    id: uuid::Uuid::new_v4().to_string(),
                                    content: if content.len() > 10000 {
                                        content[..10000].to_string()
                                    } else {
                                        content
                                    },
                                    content_type: "text".to_string(),
                                    content_hash: hash,
                                    created_at: now,
                                    updated_at: now,
                                    pinned: false,
                                    favorited: false,
                                    privacy_flag: false,
                                    deleted: false,
                                    source_app: Some("Browser Extension".to_string()),
                                    source_url: url,
                                    source_title: title,
                                    ai_category: Some("webpage".to_string()),
                                    ai_summary: og_description.clone(),
                                    code_language: None,
                                    file_name: None,
                                    file_size: None,
                                    favicon,
                                    og_image,
                                    og_description,
                                    page_language: None,
                                    via_extension: true,
                                    tags: vec!["webpage".to_string()],
                                    source_file_name: None,
                                    source_file_path: None,
                                    source_file_kind: None,
                                    source_file_meta: None,
                                    ocr_text: None,
                                    ocr_status: Some("none".to_string()),
                                    ocr_updated_at: None,
                                    ocr_error: None,
                                    file_operation: None,
                                    file_source_dir: None,
                                    file_count: None,
                                    source_project_name: None,
                                    source_project_path: None,
                                    move_status: None,
                                };

                                if let Err(e) = db.insert_clip(&clip) {
                                    eprintln!("[Clipnova WS] Save page error: {}", e);
                                } else {
                                    eprintln!(
                                        "[Clipnova WS] Page saved as clip: {}",
                                        &clip.id[..8]
                                    );
                                    let mut s = state.lock().await;
                                    let clip_msg = serde_json::json!({
                                        "type": "CLIP_NEW",
                                        "clip": clip,
                                    });
                                    s.broadcast(&clip_msg).await;
                                }
                            }
                        }

                        "FORM_SAVE" => {
                            // Extension captured a form submit → save encrypted
                            let request_id = json
                                .get("request_id")
                                .and_then(|v| v.as_str())
                                .map(|v| v.to_string());
                            let url = json
                                .get("url")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string();
                            let form_name = json
                                .get("form_name")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string();
                            let fields_raw =
                                json.get("fields").cloned().unwrap_or(serde_json::json!([]));

                            if let Ok(fields) = serde_json::from_value::<
                                Vec<crate::form_memory::FormField>,
                            >(fields_raw)
                            {
                                if !fields.is_empty() {
                                    let save_result = crate::form_memory::save_form_session(
                                        &db, &url, &form_name, &fields,
                                    );
                                    match &save_result {
                                        Ok(id) => eprintln!(
                                            "[Clipnova WS] Form session saved: {} ({} fields)",
                                            &id[..8],
                                            fields.len()
                                        ),
                                        Err(e) => eprintln!("[Clipnova WS] Form save error: {}", e),
                                    }

                                    let response = serde_json::json!({
                                        "type": "FORM_SAVE_ACK",
                                        "request_id": request_id,
                                        "ok": save_result.is_ok(),
                                        "session_id": save_result.as_ref().ok(),
                                        "reason": save_result.as_ref().err(),
                                    });

                                    let mut s = state.lock().await;
                                    if client_idx < s.senders.len() {
                                        let resp_str =
                                            serde_json::to_string(&response).unwrap_or_default();
                                        let _ = s.senders[client_idx]
                                            .send(Message::Text(resp_str))
                                            .await;
                                    }
                                }
                            }
                        }

                        "FORM_REQUEST" => {
                            // Extension asks for form data for current URL → respond with FORM_RESPONSE
                            let request_id = json
                                .get("request_id")
                                .and_then(|v| v.as_str())
                                .map(|v| v.to_string());
                            let url = json
                                .get("url")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string();
                            let forms_raw =
                                json.get("forms").cloned().unwrap_or(serde_json::json!([]));
                            let page_forms = serde_json::from_value::<
                                Vec<crate::form_memory::FormRequestDescriptor>,
                            >(forms_raw)
                            .unwrap_or_default();

                            let sessions = crate::form_memory::get_sessions_for_request(
                                &db,
                                &url,
                                &page_forms,
                            )
                            .unwrap_or_default();
                            let response = serde_json::json!({
                                "type": "FORM_RESPONSE",
                                "request_id": request_id,
                                "url": url,
                                "sessions": sessions,
                            });

                            let mut s = state.lock().await;
                            if client_idx < s.senders.len() {
                                let resp_str = serde_json::to_string(&response).unwrap_or_default();
                                let _ = s.senders[client_idx].send(Message::Text(resp_str)).await;
                            }
                        }

                        "PING" => {
                            // Keepalive from extension — respond with PONG
                            let mut s = state.lock().await;
                            if client_idx < s.senders.len() {
                                let pong = serde_json::json!({ "type": "PONG" });
                                let pong_str = serde_json::to_string(&pong).unwrap_or_default();
                                let _ = s.senders[client_idx].send(Message::Text(pong_str)).await;
                            }
                        }

                        "PONG" => {
                            // Keepalive response — nothing to do
                        }

                        _ => {
                            eprintln!("[Clipnova WS] Unknown message type: {}", msg_type);
                        }
                    }
                }
            }
            Ok(Message::Close(_)) => {
                eprintln!("[Clipnova WS] Client sent close frame");
                break;
            }
            Err(e) => {
                eprintln!("[Clipnova WS] Read error: {}", e);
                break;
            }
            _ => {}
        }
    }

    // Clean up disconnected client
    let mut s = state.lock().await;
    if client_idx < s.senders.len() {
        let _ = s.senders.remove(client_idx);
    }
    if client_idx < s.browsers.len() {
        let browser = s.browsers.remove(client_idx);
        eprintln!("[Clipnova WS] Client disconnected: {}", browser.browser);
    }

    Ok(())
}

#[doc(hidden)]
pub fn test_state(app_data_dir: &std::path::Path, auth_token: String) -> WsState {
    Arc::new(Mutex::new(WsBridgeState::new_for_test(
        app_data_dir,
        auth_token,
    )))
}

#[doc(hidden)]
pub async fn handle_connection_for_test(
    stream: TcpStream,
    db: Arc<Database>,
    state: WsState,
) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    handle_connection(stream, db, state, None).await
}

// ──── Public API functions (called from other modules) ────

/// Broadcast a new clip event to all connected extension clients
pub async fn broadcast_clip_new(state: &WsState, clip: &Clip) {
    let mut s = state.lock().await;
    let msg = serde_json::json!({
        "type": "CLIP_NEW",
        "clip": clip,
    });
    s.broadcast(&msg).await;
}

/// Broadcast a clip update event to all connected extension clients
pub async fn broadcast_clip_updated(state: &WsState, clip: &Clip) {
    let mut s = state.lock().await;
    let msg = serde_json::json!({
        "type": "CLIP_UPDATED",
        "clip": clip,
    });
    s.broadcast(&msg).await;
}

/// Broadcast theme change to all connected extension clients
pub async fn broadcast_theme_change(state: &WsState, tokens: serde_json::Value) {
    let mut s = state.lock().await;
    s.last_theme_tokens = Some(tokens.clone());
    let msg = serde_json::json!({
        "type": "THEME_CHANGE",
        "tokens": tokens,
    });
    s.broadcast(&msg).await;
}

/// Update stored locale (for new WELCOME messages)
pub async fn set_locale(state: &WsState, locale: String) {
    let mut s = state.lock().await;
    s.last_locale = Some(locale);
}

/// Get extension connection status
pub async fn get_status(state: &WsState) -> serde_json::Value {
    let s = state.lock().await;
    serde_json::json!({
        "connected": !s.browsers.is_empty(),
        "connected_clients": s.browsers.len(),
        "browsers": s.browsers,
        "auth_failures": s.auth_failures,
    })
}

// ──── Tauri commands for WS Auth token management ────

#[tauri::command]
pub async fn get_ws_token(state: tauri::State<'_, WsState>) -> Result<String, String> {
    let s = state.lock().await;
    Ok(s.auth_token.clone())
}

#[tauri::command]
pub async fn regenerate_ws_token(state: tauri::State<'_, WsState>) -> Result<String, String> {
    let mut s = state.lock().await;
    let new_token = uuid::Uuid::new_v4().to_string();
    save_token(&s.auth_path, &new_token);
    s.auth_token = new_token.clone();
    // Disconnect all existing clients (they have old token)
    for sender in s.senders.drain(..) {
        let mut sender = sender;
        let _ = sender.close().await;
    }
    s.browsers.clear();
    eprintln!("[Clipnova WS] Token regenerated, all clients disconnected");
    Ok(new_token)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_clip(overrides: impl FnOnce(&mut Clip)) -> Clip {
        let mut clip = Clip {
            id: "clip-1".to_string(),
            content: "First line of copied text\nSecond line".to_string(),
            content_type: "text".to_string(),
            content_hash: "hash".to_string(),
            created_at: 10_000,
            updated_at: 10_000,
            pinned: false,
            favorited: false,
            privacy_flag: false,
            deleted: false,
            source_app: Some("chrome.exe".to_string()),
            source_url: None,
            source_title: None,
            ai_category: None,
            ai_summary: None,
            code_language: None,
            file_name: None,
            file_size: None,
            favicon: None,
            og_image: None,
            og_description: None,
            page_language: None,
            via_extension: false,
            tags: vec![],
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
            file_operation: None,
            file_source_dir: None,
            file_count: None,
            move_status: None,
        };
        overrides(&mut clip);
        clip
    }

    fn pending_meta(copied_at: u64, selected_text: Option<&str>) -> PendingMeta {
        let normalized_text = normalize_pending_meta_text(selected_text);
        PendingMeta {
            copied_at,
            url: Some("https://example.com/post".to_string()),
            title: Some("Example".to_string()),
            favicon: None,
            og_image: None,
            og_description: None,
            page_language: None,
            selected_text: normalized_text.clone(),
            selected_hash: normalized_text.as_deref().map(hash_pending_meta_text),
            expires_at: Instant::now() + Duration::from_secs(2),
        }
    }

    #[test]
    fn find_match_prefers_selected_text_over_time_only_match() {
        let temp_dir = tempfile::tempdir().unwrap();
        let mut state = WsBridgeState::new_for_test(temp_dir.path(), "token".to_string());

        state
            .pending_meta
            .push_back(pending_meta(10_100, Some("different text")));
        state.pending_meta.push_back(pending_meta(
            12_500,
            Some("First line of copied text Second line"),
        ));

        let matched = state
            .find_match(&make_clip(|_| {}))
            .expect("meta should match");
        assert_eq!(matched.url.as_deref(), Some("https://example.com/post"));
        assert_eq!(
            matched.selected_text.as_deref(),
            Some("First line of copied text Second line")
        );
    }

    #[test]
    fn find_match_falls_back_to_time_window_when_selected_text_missing() {
        let temp_dir = tempfile::tempdir().unwrap();
        let mut state = WsBridgeState::new_for_test(temp_dir.path(), "token".to_string());

        state.pending_meta.push_back(pending_meta(10_800, None));

        let matched = state
            .find_match(&make_clip(|_| {}))
            .expect("time-only match should work");
        assert!(matched.selected_text.is_none());
    }

    #[test]
    fn find_match_allows_wider_window_for_text_match() {
        let temp_dir = tempfile::tempdir().unwrap();
        let mut state = WsBridgeState::new_for_test(temp_dir.path(), "token".to_string());

        state.pending_meta.push_back(pending_meta(
            13_800,
            Some("First line of copied text Second line"),
        ));

        let matched = state
            .find_match(&make_clip(|_| {}))
            .expect("text match should survive longer");
        assert_eq!(
            matched.selected_text.as_deref(),
            Some("First line of copied text Second line")
        );
    }

    #[test]
    fn find_match_accepts_hash_match_even_without_selected_text() {
        let temp_dir = tempfile::tempdir().unwrap();
        let mut state = WsBridgeState::new_for_test(temp_dir.path(), "token".to_string());
        let expected_hash = hash_pending_meta_text("First line of copied text Second line");

        state.pending_meta.push_back(PendingMeta {
            copied_at: 12_900,
            url: Some("https://example.com/post".to_string()),
            title: Some("Example".to_string()),
            favicon: None,
            og_image: None,
            og_description: None,
            page_language: None,
            selected_text: None,
            selected_hash: Some(expected_hash.clone()),
            expires_at: Instant::now() + Duration::from_secs(2),
        });

        let matched = state
            .find_match(&make_clip(|_| {}))
            .expect("hash match should work");
        assert_eq!(
            matched.selected_hash.as_deref(),
            Some(expected_hash.as_str())
        );
    }

    #[test]
    fn auth_failure_logging_is_throttled_per_window() {
        let temp_dir = tempfile::tempdir().unwrap();
        let mut state = WsBridgeState::new_for_test(temp_dir.path(), "token".to_string());

        let first = state
            .record_auth_failure("wrong token or type")
            .expect("first auth failure should log");
        assert!(first.contains("wrong token or type"));

        let second = state.record_auth_failure("wrong token or type");
        assert!(
            second.is_none(),
            "duplicate auth failures should be throttled"
        );

        state.auth_failure_log_window_started_at =
            Some(Instant::now() - AUTH_FAILURE_LOG_WINDOW - Duration::from_secs(1));

        let third = state
            .record_auth_failure("wrong token or type")
            .expect("new auth failure window should log again");
        assert!(third.contains("similar attempts suppressed"));
    }
}
