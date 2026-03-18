use crate::database::{Clip, Database};
use futures_util::{SinkExt, StreamExt};
use std::collections::VecDeque;
use std::sync::Arc;
use std::time::Instant;
use tauri::AppHandle;
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::Mutex;
use tokio_tungstenite::tungstenite::Message;

const WS_PORT: u16 = 59210;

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
    senders: Vec<futures_util::stream::SplitSink<
        tokio_tungstenite::WebSocketStream<TcpStream>,
        Message,
    >>,
    /// Connected browser info (parallel with senders)
    pub browsers: Vec<BrowserInfo>,
    /// Theme tokens to send on WELCOME
    pub last_theme_tokens: Option<serde_json::Value>,
    /// Locale to send on WELCOME
    pub last_locale: Option<String>,
    /// Queue of pending metadata from extension awaiting clip correlation
    pub pending_meta: VecDeque<PendingMeta>,
}

impl WsBridgeState {
    fn new() -> Self {
        Self {
            senders: Vec::new(),
            browsers: Vec::new(),
            last_theme_tokens: None,
            last_locale: None,
            pending_meta: VecDeque::new(),
        }
    }

    /// Remove expired pending metadata entries
    fn drain_expired(&mut self) {
        let now = Instant::now();
        self.pending_meta.retain(|m| m.expires_at > now);
    }

    /// Try to find a matching PendingMeta for a newly created clip
    pub fn find_match(&mut self, clip_created_at: u64) -> Option<PendingMeta> {
        self.drain_expired();
        if let Some(pos) = self.pending_meta.iter().position(|m| {
            let diff = if m.copied_at > clip_created_at {
                m.copied_at - clip_created_at
            } else {
                clip_created_at - m.copied_at
            };
            diff < 1500 // 1.5 second window
        }) {
            Some(self.pending_meta.remove(pos).unwrap())
        } else {
            None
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
    ) {
        self.drain_expired();
        self.pending_meta.push_back(PendingMeta {
            copied_at,
            url,
            title,
            favicon,
            og_image,
            og_description,
            page_language,
            expires_at: Instant::now() + std::time::Duration::from_secs(2),
        });
        eprintln!("[Clipnova WS] CLIP_META queued via add_pending_meta (pending: {})", self.pending_meta.len());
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

/// Global shared state — accessible from other modules via Tauri managed state
pub type WsState = Arc<Mutex<WsBridgeState>>;

/// Start the WebSocket bridge server
pub fn start_ws_bridge(db: Arc<Database>, app: AppHandle) -> WsState {
    let state = Arc::new(Mutex::new(WsBridgeState::new()));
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
                Ok((stream, peer)) => {
                    eprintln!("[Clipnova WS] New connection from {}", peer);
                    let db = db.clone();
                    let state = state_clone.clone();
                    let app = app.clone();

                    tauri::async_runtime::spawn(async move {
                        if let Err(e) = handle_connection(stream, db, state, app).await {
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

async fn handle_connection(
    stream: TcpStream,
    db: Arc<Database>,
    state: WsState,
    _app: AppHandle,
) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    let ws_stream = tokio_tungstenite::accept_async(stream).await?;
    let (sender, mut receiver) = ws_stream.split();

    // Add sender to state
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
                            let browser = json.get("browser").and_then(|v| v.as_str()).unwrap_or("Unknown").to_string();
                            let version = json.get("version").and_then(|v| v.as_str()).unwrap_or("0").to_string();
                            eprintln!("[Clipnova WS] HELLO from {} v{}", browser, version);

                            let mut s = state.lock().await;
                            // Update browser info
                            if client_idx < s.browsers.len() {
                                s.browsers[client_idx] = BrowserInfo {
                                    browser: browser.clone(),
                                    version: version.clone(),
                                    connected_at: chrono::Utc::now().timestamp_millis(),
                                };
                            }

                            // Send WELCOME with theme tokens and locale
                            let welcome = serde_json::json!({
                                "type": "WELCOME",
                                "tokens": s.last_theme_tokens.clone().unwrap_or(serde_json::json!(null)),
                                "locale": s.last_locale.clone().unwrap_or_else(|| "en".to_string()),
                            });

                            if client_idx < s.senders.len() {
                                let welcome_str = serde_json::to_string(&welcome).unwrap_or_default();
                                let _ = s.senders[client_idx].send(Message::Text(welcome_str)).await;
                            }
                        }

                        "CLIP_META" => {
                            let copied_at = json.get("copied_at").and_then(|v| v.as_u64()).unwrap_or(0);
                            let meta = PendingMeta {
                                copied_at,
                                url: json.get("url").and_then(|v| v.as_str()).map(|s| s.to_string()),
                                title: json.get("title").and_then(|v| v.as_str()).map(|s| s.to_string()),
                                favicon: json.get("favicon").and_then(|v| v.as_str()).map(|s| s.to_string()),
                                og_image: json.get("og_image").and_then(|v| v.as_str()).map(|s| s.to_string()),
                                og_description: json.get("og_description").and_then(|v| v.as_str()).map(|s| s.to_string()),
                                page_language: json.get("page_language").and_then(|v| v.as_str()).map(|s| s.to_string()),
                                expires_at: Instant::now() + std::time::Duration::from_secs(2),
                            };

                            let mut s = state.lock().await;
                            s.drain_expired(); // GC on every incoming message
                            s.pending_meta.push_back(meta);
                            eprintln!("[Clipnova WS] CLIP_META queued (pending: {})", s.pending_meta.len());
                        }

                        "QUICK_CLIP" => {
                            let content = json.get("content").and_then(|v| v.as_str()).unwrap_or("").to_string();
                            let url = json.get("url").and_then(|v| v.as_str()).map(|s| s.to_string());
                            let title = json.get("title").and_then(|v| v.as_str()).map(|s| s.to_string());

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
                                };

                                if let Err(e) = db.insert_clip(&clip) {
                                    eprintln!("[Clipnova WS] Quick clip insert error: {}", e);
                                } else {
                                    eprintln!("[Clipnova WS] Quick clip created: {}", &clip.id[..8]);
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
                            let content = json.get("content").and_then(|v| v.as_str()).unwrap_or("").to_string();
                            let url = json.get("url").and_then(|v| v.as_str()).map(|s| s.to_string());
                            let title = json.get("title").and_then(|v| v.as_str()).map(|s| s.to_string());
                            let favicon = json.get("favicon").and_then(|v| v.as_str()).map(|s| s.to_string());
                            let og_image = json.get("og_image").and_then(|v| v.as_str()).map(|s| s.to_string());
                            let og_description = json.get("og_description").and_then(|v| v.as_str()).map(|s| s.to_string());

                            if !content.is_empty() {
                                use sha2::Digest;
                                let mut hasher = sha2::Sha256::new();
                                hasher.update(content.as_bytes());
                                let hash = hex::encode(hasher.finalize());
                                let now = chrono::Utc::now().timestamp_millis();

                                let clip = Clip {
                                    id: uuid::Uuid::new_v4().to_string(),
                                    content: if content.len() > 10000 { content[..10000].to_string() } else { content },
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
                                };

                                if let Err(e) = db.insert_clip(&clip) {
                                    eprintln!("[Clipnova WS] Save page error: {}", e);
                                } else {
                                    eprintln!("[Clipnova WS] Page saved as clip: {}", &clip.id[..8]);
                                    let mut s = state.lock().await;
                                    let clip_msg = serde_json::json!({
                                        "type": "CLIP_NEW",
                                        "clip": clip,
                                    });
                                    s.broadcast(&clip_msg).await;
                                }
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
        "clients": s.browsers.len(),
        "browsers": s.browsers,
    })
}
