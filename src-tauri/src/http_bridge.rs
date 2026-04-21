//! HTTP Bridge Server for Chrome Extension communication
//! Runs on localhost:21547, provides REST API for clip data and URL capture

use crate::database::Database;
use once_cell::sync::Lazy;
use std::collections::HashMap;
use std::io::Cursor;
use std::sync::Arc;
use std::sync::Mutex;
use tauri::Manager;

const BRIDGE_PORT: u16 = 21547;

// ── Pairing State ──

#[derive(Clone)]
struct PairRequest {
    created_at: i64,
    approved: bool,
    token: Option<String>,
}

static PENDING_PAIRS: Lazy<Mutex<HashMap<String, PairRequest>>> =
    Lazy::new(|| Mutex::new(HashMap::new()));

/// Start the HTTP bridge server in a background thread
pub fn start_bridge(db: Arc<Database>, app_handle: tauri::AppHandle) {
    std::thread::spawn(move || {
        let addr = format!("127.0.0.1:{}", BRIDGE_PORT);
        let server = match tiny_http::Server::http(&addr) {
            Ok(s) => s,
            Err(e) => {
                eprintln!(
                    "[Clipnova Bridge] Failed to start HTTP bridge on {}: {}",
                    addr, e
                );
                return;
            }
        };
        eprintln!("[Clipnova Bridge] HTTP bridge running on http://{}", addr);

        for mut request in server.incoming_requests() {
            let url = request.url().to_string();
            let method = request.method().to_string();

            // CORS headers for chrome-extension:// origin
            let cors_headers = vec![
                tiny_http::Header::from_bytes("Access-Control-Allow-Origin", "*").unwrap(),
                tiny_http::Header::from_bytes(
                    "Access-Control-Allow-Methods",
                    "GET, POST, DELETE, OPTIONS",
                )
                .unwrap(),
                tiny_http::Header::from_bytes("Access-Control-Allow-Headers", "Content-Type")
                    .unwrap(),
                tiny_http::Header::from_bytes("Content-Type", "application/json; charset=utf-8")
                    .unwrap(),
            ];

            // Handle CORS preflight
            if method == "OPTIONS" {
                let response = tiny_http::Response::empty(200);
                let mut resp = response;
                for h in &cors_headers {
                    resp = resp.with_header(h.clone());
                }
                let _ = request.respond(resp);
                continue;
            }

            let (status, body) = handle_request(&method, &url, &mut request, &db, &app_handle);

            let response = tiny_http::Response::new(
                tiny_http::StatusCode(status),
                cors_headers,
                Cursor::new(body.into_bytes()),
                None,
                None,
            );
            let _ = request.respond(response);
        }
    });
}

fn handle_request(
    method: &str,
    url: &str,
    request: &mut tiny_http::Request,
    db: &Arc<Database>,
    app_handle: &tauri::AppHandle,
) -> (u16, String) {
    match (method, url) {
        // Health check
        ("GET", "/health") => (
            200,
            r#"{"status":"ok","version":"0.2","app":"Clipnova"}"#.to_string(),
        ),

        // Get recent clips
        ("GET", path) if path.starts_with("/clips") => {
            // Parse ?limit=N from query string
            let limit = url
                .split("limit=")
                .nth(1)
                .and_then(|s| s.split('&').next())
                .and_then(|s| s.parse::<i64>().ok())
                .unwrap_or(15);

            match db.get_clips(limit, 0, None) {
                Ok(clips) => {
                    // Filter out privacy-flagged clips (vault data, etc.)
                    let safe_clips: Vec<_> =
                        clips.into_iter().filter(|c| !c.privacy_flag).collect();
                    // Return lightweight clip data (truncate large content)
                    let items: Vec<serde_json::Value> = safe_clips
                        .iter()
                        .map(|c| {
                            let preview = if c.content_type == "image" {
                                format!("[Image {}]", c.id.chars().take(8).collect::<String>())
                            } else if c.content.len() > 300 {
                                format!(
                                    "{}…",
                                    &c.content[..c
                                        .content
                                        .char_indices()
                                        .take_while(|(i, _)| *i < 300)
                                        .last()
                                        .map(|(i, _)| i)
                                        .unwrap_or(300)]
                                )
                            } else {
                                c.content.clone()
                            };
                            serde_json::json!({
                                "id": c.id,
                                "content_type": c.content_type,
                                "preview": preview,
                                "created_at": c.created_at,
                                "source_app": c.source_app,
                                "source_url": c.source_url,
                                "source_title": c.source_title,
                                "ai_category": c.ai_category,
                                "ai_summary": c.ai_summary,
                                "pinned": c.pinned,
                                "favorited": c.favorited,
                                "tags": c.tags,
                                "has_image": c.content_type == "image",
                            })
                        })
                        .collect();
                    (
                        200,
                        serde_json::to_string(&items).unwrap_or("[]".to_string()),
                    )
                }
                Err(e) => (500, format!(r#"{{"error":"{}"}}"#, e)),
            }
        }

        // Get full clip by ID (redact private clips)
        ("GET", path) if path.starts_with("/clip/") && !path.ends_with("/pin") => {
            let id = &path[6..];
            match db.get_clip_by_id(id) {
                Ok(clip) => {
                    if clip.privacy_flag {
                        (403, r#"{"error":"access denied"}"#.to_string())
                    } else {
                        (
                            200,
                            serde_json::to_string(&clip).unwrap_or("{}".to_string()),
                        )
                    }
                }
                Err(e) => (404, format!(r#"{{"error":"{}"}}"#, e)),
            }
        }

        // Get current theme + locale from synced prefs file
        ("GET", "/theme") | ("GET", "/locale") | ("GET", "/prefs") => {
            use tauri::Manager;
            let prefs_path = app_handle
                .path()
                .app_data_dir()
                .ok()
                .map(|d| d.join("extension_prefs.json"));

            let prefs: serde_json::Value = prefs_path
                .and_then(|p| std::fs::read_to_string(p).ok())
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or(serde_json::json!({
                    "theme_id": "deep-space",
                    "locale": "ru"
                }));

            (200, prefs.to_string())
        }

        // Receive CLIP_META from extension via HTTP (fallback when WS not connected)
        ("POST", "/save-meta") => {
            match read_request_body(request) {
                Ok(body_str) => {
                    match serde_json::from_str::<serde_json::Value>(&body_str) {
                        Ok(json) => {
                            let copied_at = json["copied_at"].as_u64().unwrap_or(0);
                            let url = json["url"].as_str().map(|s| s.to_string());
                            let title = json["title"].as_str().map(|s| s.to_string());
                            let favicon = json["favicon"].as_str().map(|s| s.to_string());
                            let og_image = json["og_image"].as_str().map(|s| s.to_string());
                            let og_description =
                                json["og_description"].as_str().map(|s| s.to_string());
                            let page_language =
                                json["page_language"].as_str().map(|s| s.to_string());
                            let selected_text =
                                json["selected_text"].as_str().map(|s| s.to_string());
                            let selected_hash =
                                json["selected_hash"].as_str().map(|s| s.to_string());

                            if copied_at == 0 {
                                return (400, r#"{"error":"copied_at required"}"#.to_string());
                            }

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
                                    use tauri::Emitter;
                                    if let Ok(updated_clip) = db.get_clip_by_id(&clip.id) {
                                        let _ = app_handle.emit("clip:updated", &updated_clip);
                                    }
                                }
                            } else {
                                // Queue it in the WS bridge pending meta (same as WS CLIP_META)
                                use tauri::Manager;
                                let ws_state = app_handle
                                    .state::<crate::ws_bridge::WsState>()
                                    .inner()
                                    .clone();
                                let rt = tokio::runtime::Builder::new_current_thread()
                                    .enable_all()
                                    .build();
                                if let Ok(rt) = rt {
                                    rt.block_on(async {
                                        let mut state: tokio::sync::MutexGuard<
                                            '_,
                                            crate::ws_bridge::WsBridgeState,
                                        > = ws_state.lock().await;
                                        state.add_pending_meta(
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
                                    });
                                }
                            }

                            (200, r#"{"status":"ok"}"#.to_string())
                        }
                        Err(e) => (400, format!(r#"{{"error":"{}"}}"#, e)),
                    }
                }
                Err(e) => (400, format!(r#"{{"error":"{}"}}"#, e)),
            }
        }

        // Save browser form memory payload via HTTP fallback when WS is unavailable.
        ("POST", "/form-save") => match read_request_body(request) {
            Ok(body_str) => match serde_json::from_str::<serde_json::Value>(&body_str) {
                Ok(json) => {
                    let url = json["url"].as_str().unwrap_or("").trim().to_string();
                    let form_name = json["form_name"]
                        .as_str()
                        .unwrap_or("")
                        .trim()
                        .to_string();
                    let fields_raw =
                        json.get("fields").cloned().unwrap_or(serde_json::json!([]));

                    if url.is_empty() {
                        return (
                            400,
                            serde_json::json!({
                                "ok": false,
                                "reason": "url is required",
                            })
                            .to_string(),
                        );
                    }

                    let fields = match serde_json::from_value::<Vec<crate::form_memory::FormField>>(
                        fields_raw,
                    ) {
                        Ok(value) => value,
                        Err(error) => {
                            return (
                                400,
                                serde_json::json!({
                                    "ok": false,
                                    "reason": format!("Invalid fields payload: {error}"),
                                })
                                .to_string(),
                            );
                        }
                    };

                    if fields.is_empty() {
                        return (
                            200,
                            serde_json::json!({
                                "ok": false,
                                "reason": "No fields to save",
                            })
                            .to_string(),
                        );
                    }

                    match crate::form_memory::save_form_session(db, &url, &form_name, &fields) {
                        Ok(session_id) => (
                            200,
                            serde_json::json!({
                                "ok": true,
                                "session_id": session_id,
                            })
                            .to_string(),
                        ),
                        Err(reason) => (
                            200,
                            serde_json::json!({
                                "ok": false,
                                "reason": reason,
                            })
                            .to_string(),
                        ),
                    }
                }
                Err(error) => (
                    400,
                    serde_json::json!({
                        "ok": false,
                        "reason": format!("Invalid JSON: {error}"),
                    })
                    .to_string(),
                ),
            },
            Err(error) => (
                400,
                serde_json::json!({
                    "ok": false,
                    "reason": error,
                })
                .to_string(),
            ),
        },

        // Resolve saved browser form sessions via HTTP fallback when WS is unavailable.
        ("POST", "/form-request") => match read_request_body(request) {
            Ok(body_str) => match serde_json::from_str::<serde_json::Value>(&body_str) {
                Ok(json) => {
                    let url = json["url"].as_str().unwrap_or("").trim().to_string();
                    let forms_raw = json.get("forms").cloned().unwrap_or(serde_json::json!([]));

                    if url.is_empty() {
                        return (
                            400,
                            serde_json::json!({
                                "ok": false,
                                "reason": "url is required",
                                "sessions": [],
                            })
                            .to_string(),
                        );
                    }

                    let descriptors = match serde_json::from_value::<
                        Vec<crate::form_memory::FormRequestDescriptor>,
                    >(forms_raw)
                    {
                        Ok(value) => value,
                        Err(error) => {
                            return (
                                400,
                                serde_json::json!({
                                    "ok": false,
                                    "reason": format!("Invalid forms payload: {error}"),
                                    "sessions": [],
                                })
                                .to_string(),
                            );
                        }
                    };

                    match crate::form_memory::get_sessions_for_request(db, &url, &descriptors) {
                        Ok(sessions) => (
                            200,
                            serde_json::json!({
                                "ok": true,
                                "sessions": sessions,
                            })
                            .to_string(),
                        ),
                        Err(reason) => (
                            500,
                            serde_json::json!({
                                "ok": false,
                                "reason": reason,
                                "sessions": [],
                            })
                            .to_string(),
                        ),
                    }
                }
                Err(error) => (
                    400,
                    serde_json::json!({
                        "ok": false,
                        "reason": format!("Invalid JSON: {error}"),
                        "sessions": [],
                    })
                    .to_string(),
                ),
            },
            Err(error) => (
                400,
                serde_json::json!({
                    "ok": false,
                    "reason": error,
                    "sessions": [],
                })
                .to_string(),
            ),
        },

        // Receive URL from extension
        ("POST", "/clip-url") => {
            match read_request_body(request) {
                Ok(body_str) => {
                    match serde_json::from_str::<serde_json::Value>(&body_str) {
                        Ok(json) => {
                            let url = json["url"].as_str().unwrap_or("");
                            let title = json["title"].as_str();
                            let favicon = json["favicon"].as_str();
                            let content_hash = json["content_hash"].as_str().unwrap_or("");
                            let selected_text = json["selected_text"].as_str().unwrap_or("");

                            if url.is_empty() {
                                return (400, r#"{"error":"url is required"}"#.to_string());
                            }

                            eprintln!(
                                "[Clipnova] /clip-url request: url={}, hash={}, text_len={}",
                                &url[..url.len().min(60)],
                                &content_hash[..content_hash.len().min(16)],
                                selected_text.len()
                            );

                            // Strategy 1: Browser process matching (most reliable)
                            let clip_opt = match db.get_latest_clip_from_browser() {
                                Ok(Some(clip)) if clip.source_url.is_none() => {
                                    eprintln!("[Clipnova] ✅ Strategy 1: browser process match → clip {} ({})", clip.id, clip.content_type);
                                    Some(clip)
                                }
                                Ok(Some(clip)) => {
                                    eprintln!("[Clipnova] ⚠ Strategy 1: found clip {} but already has URL: {:?}", clip.id, clip.source_url);
                                    None
                                }
                                Ok(None) => {
                                    eprintln!(
                                        "[Clipnova] ❌ Strategy 1: no recent browser clip found"
                                    );
                                    None
                                }
                                Err(e) => {
                                    eprintln!("[Clipnova] ❌ Strategy 1 error: {}", e);
                                    None
                                }
                            };

                            // Strategy 2: Content hash matching
                            let clip_opt = clip_opt.or_else(|| {
                                if !content_hash.is_empty() {
                                    match db.find_recent_clip_by_hash(content_hash) {
                                        Ok(Some(clip)) if clip.source_url.is_none() => {
                                            eprintln!("[Clipnova] ✅ Strategy 2: hash match → clip {}", clip.id);
                                            Some(clip)
                                        },
                                        Ok(Some(_)) => { eprintln!("[Clipnova] ⚠ Strategy 2: hash match but already has URL"); None },
                                        Ok(None) => { eprintln!("[Clipnova] ❌ Strategy 2: no hash match"); None },
                                        Err(_) => None,
                                    }
                                } else {
                                    eprintln!("[Clipnova] ⏭ Strategy 2: skipped (no hash)");
                                    None
                                }
                            });

                            // Strategy 3: Selected text prefix matching (for when hash differs)
                            let clip_opt = clip_opt.or_else(|| {
                                if selected_text.len() >= 10 {
                                    match db.find_recent_clip_by_text_prefix(selected_text) {
                                        Ok(Some(clip)) if clip.source_url.is_none() => {
                                            eprintln!("[Clipnova] ✅ Strategy 3: text prefix match → clip {}", clip.id);
                                            Some(clip)
                                        },
                                        Ok(Some(_)) => { eprintln!("[Clipnova] ⚠ Strategy 3: text match but already has URL"); None },
                                        Ok(None) => { eprintln!("[Clipnova] ❌ Strategy 3: no text prefix match"); None },
                                        Err(_) => None,
                                    }
                                } else {
                                    eprintln!("[Clipnova] ⏭ Strategy 3: skipped (text too short: {} chars)", selected_text.len());
                                    None
                                }
                            });

                            match clip_opt {
                                Some(clip) => {
                                    match db.update_source_url(&clip.id, url, title, favicon) {
                                        Ok(_) => {
                                            // Emit event so frontend refreshes
                                            use tauri::Emitter;
                                            let _ = app_handle.emit(
                                                "clip:url-attached",
                                                serde_json::json!({
                                                    "clip_id": clip.id,
                                                    "url": url,
                                                    "title": title
                                                }),
                                            );
                                            eprintln!(
                                                "[Clipnova] ✅ URL attached to clip {}",
                                                clip.id
                                            );
                                            (
                                                200,
                                                format!(r#"{{"ok":true,"clip_id":"{}"}}"#, clip.id),
                                            )
                                        }
                                        Err(e) => (500, format!(r#"{{"error":"{}"}}"#, e)),
                                    }
                                }
                                None => {
                                    eprintln!(
                                        "[Clipnova] ❌ No matching clip found for URL {}",
                                        &url[..url.len().min(60)]
                                    );
                                    (
                                        200,
                                        r#"{"ok":false,"reason":"no recent clip found"}"#
                                            .to_string(),
                                    )
                                }
                            }
                        }
                        Err(e) => (400, format!(r#"{{"error":"Invalid JSON: {}"}}"#, e)),
                    }
                }
                Err(e) => (400, format!(r#"{{"error":"{}"}}"#, e)),
            }
        }

        // Save selection from extension (creates a new clip)
        ("POST", "/save-selection") => match read_request_body(request) {
            Ok(body_str) => match serde_json::from_str::<serde_json::Value>(&body_str) {
                Ok(json) => {
                    let text = json["text"].as_str().unwrap_or("").trim();
                    let url = json["url"].as_str();
                    let title = json["title"].as_str();
                    let _favicon = json["favicon"].as_str();

                    if text.is_empty() {
                        return (400, r#"{"error":"text is required"}"#.to_string());
                    }

                    let content_type =
                        if text.starts_with("http://") || text.starts_with("https://") {
                            "link"
                        } else {
                            "text"
                        };

                    let id = uuid::Uuid::new_v4().to_string();
                    let hash = {
                        use sha2::Digest;
                        let mut hasher = sha2::Sha256::new();
                        hasher.update(text.as_bytes());
                        hex::encode(hasher.finalize())
                    };

                    let auto_ocr_images = app_handle
                        .path()
                        .app_data_dir()
                        .ok()
                        .map(|dir| crate::general_config::load_general_config(&dir).auto_ocr_images)
                        .unwrap_or(false);

                    let new_clip = crate::database::Clip {
                        id: id.clone(),
                        content: text.to_string(),
                        content_type: content_type.to_string(),
                        content_hash: hash,
                        created_at: chrono::Utc::now().timestamp_millis(),
                        updated_at: chrono::Utc::now().timestamp_millis(),
                        pinned: false,
                        favorited: false,
                        privacy_flag: false,
                        deleted: false,
                        source_app: Some("Browser Extension".to_string()),
                        source_url: url.map(|s| s.to_string()),
                        source_title: title.map(|s| s.to_string()),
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
                        source_project_name: None,
                        source_project_path: None,
                        ocr_text: None,
                        ocr_status: Some(if auto_ocr_images && content_type == "image" {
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

                    match db.insert_clip(&new_clip) {
                        Ok(_) => {
                            if auto_ocr_images && content_type == "image" {
                                if let Some(queue) = app_handle
                                    .try_state::<crate::image_ocr_queue::ImageOcrQueueManager>(
                                ) {
                                    if let Err(error) = queue.enqueue_clip(id.clone()) {
                                        eprintln!(
                                            "[Clipnova OCR] extension image enqueue failed for {}: {}",
                                            id, error
                                        );
                                    }
                                }
                            }
                            use tauri::Emitter;
                            let _ = app_handle.emit(
                                "clip:saved-from-extension",
                                serde_json::json!({
                                    "clip_id": id,
                                }),
                            );
                            eprintln!("[Clipnova] ✅ Selection saved as clip {}", id);
                            (200, format!(r#"{{"ok":true,"clip_id":"{}"}}"#, id))
                        }
                        Err(e) => (500, format!(r#"{{"error":"{}"}}"#, e)),
                    }
                }
                Err(e) => (400, format!(r#"{{"error":"Invalid JSON: {}"}}"#, e)),
            },
            Err(e) => (400, format!(r#"{{"error":"{}"}}"#, e)),
        },

        // Toggle pin on clip
        ("POST", path) if path.starts_with("/clip/") && path.ends_with("/pin") => {
            let id = &path[6..path.len() - 4];
            match db.toggle_pin(id) {
                Ok(clip) => (200, format!(r#"{{"ok":true,"pinned":{}}}"#, clip.pinned)),
                Err(e) => (404, format!(r#"{{"error":"{}"}}"#, e)),
            }
        }

        // Delete clip
        ("DELETE", path) if path.starts_with("/clip/") => {
            let id = &path[6..];
            match db.delete_clip(id) {
                Ok(_) => (200, r#"{"ok":true}"#.to_string()),
                Err(e) => (500, format!(r#"{{"error":"{}"}}"#, e)),
            }
        }

        // Focus the main app window
        ("POST", "/focus-app") => {
            use tauri::Manager;
            if let Some(window) = app_handle.get_webview_window("main") {
                let _ = window.show();
                let _ = window.set_focus();
                (200, r#"{"ok":true}"#.to_string())
            } else {
                (500, r#"{"error":"window not found"}"#.to_string())
            }
        }

        // ── Pairing ──

        // Extension requests pairing
        ("POST", "/pair") => {
            let browser_info = match read_request_body(request) {
                Ok(body) => serde_json::from_str::<serde_json::Value>(&body)
                    .ok()
                    .and_then(|j| j["browser"].as_str().map(|s| s.to_string()))
                    .unwrap_or("Unknown browser".to_string()),
                Err(_) => "Unknown browser".to_string(),
            };

            let request_id = uuid::Uuid::new_v4().to_string();
            let pair = PairRequest {
                created_at: chrono::Utc::now().timestamp_millis(),
                approved: false,
                token: None,
            };

            if let Ok(mut pairs) = PENDING_PAIRS.lock() {
                // Clean up old requests (> 5 minutes)
                let now = chrono::Utc::now().timestamp_millis();
                pairs.retain(|_, p| now - p.created_at < 300_000);
                pairs.insert(request_id.clone(), pair);
            }

            // Emit event to frontend to show approval dialog
            use tauri::Emitter;
            let _ = app_handle.emit(
                "extension:pair-request",
                serde_json::json!({
                    "request_id": request_id,
                    "browser": browser_info,
                }),
            );

            eprintln!("[Clipnova Bridge] 🔑 Pair request from {}", browser_info);
            (
                200,
                format!(r#"{{"request_id":"{}","status":"pending"}}"#, request_id),
            )
        }

        // Extension polls for pairing result
        ("GET", path) if path.starts_with("/pair/") => {
            let request_id = &path[6..];
            let result = PENDING_PAIRS
                .lock()
                .ok()
                .and_then(|pairs| pairs.get(request_id).cloned());

            match result {
                Some(pair) if pair.approved => {
                    // Remove the pair request after approval is consumed
                    if let Ok(mut pairs) = PENDING_PAIRS.lock() {
                        pairs.remove(request_id);
                    }
                    let token = pair.token.unwrap_or_default();
                    (
                        200,
                        format!(r#"{{"status":"approved","token":"{}"}}"#, token),
                    )
                }
                Some(_) => (200, r#"{"status":"pending"}"#.to_string()),
                None => (404, r#"{"error":"unknown request"}"#.to_string()),
            }
        }

        // Receive screenshot from extension
        ("POST", "/screenshot") => match read_request_body_large(request, 10 * 1024 * 1024) {
            Ok(body_str) => match serde_json::from_str::<serde_json::Value>(&body_str) {
                Ok(json) => {
                    let image_b64 = json["image"].as_str().unwrap_or("");
                    let url = json["url"].as_str();
                    let title = json["title"].as_str();

                    if image_b64.is_empty() {
                        return (400, r#"{"error":"image is required"}"#.to_string());
                    }

                    let content = format!("data:image/png;base64,{}", image_b64);
                    let id = uuid::Uuid::new_v4().to_string();
                    let hash = {
                        use sha2::Digest;
                        let mut hasher = sha2::Sha256::new();
                        hasher.update(image_b64.as_bytes());
                        hex::encode(hasher.finalize())
                    };

                    let auto_ocr_images = app_handle
                        .path()
                        .app_data_dir()
                        .ok()
                        .map(|dir| crate::general_config::load_general_config(&dir).auto_ocr_images)
                        .unwrap_or(false);

                    let new_clip = crate::database::Clip {
                        id: id.clone(),
                        content,
                        content_type: "image".to_string(),
                        content_hash: hash,
                        created_at: chrono::Utc::now().timestamp_millis(),
                        updated_at: chrono::Utc::now().timestamp_millis(),
                        pinned: false,
                        favorited: false,
                        privacy_flag: false,
                        deleted: false,
                        source_app: Some("Browser Extension".to_string()),
                        source_url: url.map(|s| s.to_string()),
                        source_title: title.map(|s| s.to_string()),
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
                        source_project_name: None,
                        source_project_path: None,
                        ocr_text: None,
                        ocr_status: Some(if auto_ocr_images {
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

                    match db.insert_clip(&new_clip) {
                        Ok(_) => {
                            if auto_ocr_images {
                                if let Some(queue) = app_handle
                                    .try_state::<crate::image_ocr_queue::ImageOcrQueueManager>(
                                ) {
                                    if let Err(error) = queue.enqueue_clip(id.clone()) {
                                        eprintln!(
                                            "[Clipnova OCR] extension screenshot enqueue failed for {}: {}",
                                            id, error
                                        );
                                    }
                                }
                            }
                            use tauri::Emitter;
                            let _ = app_handle.emit(
                                "clip:saved-from-extension",
                                serde_json::json!({ "clip_id": id }),
                            );
                            eprintln!("[Clipnova] 📸 Screenshot saved as clip {}", id);
                            (200, format!(r#"{{"ok":true,"clip_id":"{}"}}"#, id))
                        }
                        Err(e) => (500, format!(r#"{{"error":"{}"}}"#, e)),
                    }
                }
                Err(e) => (400, format!(r#"{{"error":"Invalid JSON: {}"}}"#, e)),
            },
            Err(e) => (400, format!(r#"{{"error":"{}"}}"#, e)),
        },

        _ => (404, r#"{"error":"not found"}"#.to_string()),
    }
}

fn read_request_body(request: &mut tiny_http::Request) -> Result<String, String> {
    read_request_body_large(request, 1024 * 1024)
}

fn read_request_body_large(
    request: &mut tiny_http::Request,
    max_size: usize,
) -> Result<String, String> {
    let content_length = request.body_length().unwrap_or(0);
    if content_length > max_size {
        return Err("Body too large".to_string());
    }
    let mut buf = Vec::with_capacity(content_length.min(65536));
    let reader = request.as_reader();
    std::io::Read::read_to_end(reader, &mut buf).map_err(|e| e.to_string())?;
    String::from_utf8(buf).map_err(|e| e.to_string())
}

/// Approve a pending pair request. Called from Tauri command when user clicks "Allow".
pub fn approve_pair(request_id: &str, token: &str) -> bool {
    if let Ok(mut pairs) = PENDING_PAIRS.lock() {
        if let Some(pair) = pairs.get_mut(request_id) {
            pair.approved = true;
            pair.token = Some(token.to_string());
            eprintln!("[Clipnova Bridge] ✅ Pair request {} approved", request_id);
            return true;
        }
    }
    false
}

/// Deny/remove a pending pair request.
pub fn deny_pair(request_id: &str) -> bool {
    if let Ok(mut pairs) = PENDING_PAIRS.lock() {
        pairs.remove(request_id).is_some()
    } else {
        false
    }
}
