pub mod database;
mod clipboard;
mod commands;
mod ai;
mod http_bridge;
mod quick_paste_window;
mod session_lock;
pub mod ws_bridge;

use database::Database;
use std::sync::Arc;
use tauri::{Manager, Emitter};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_mcp_bridge::init())
        .setup(|app| {
            // Initialize database in app data directory
            let app_data = app.path().app_data_dir()
                .expect("Failed to get app data directory");
            let db = Arc::new(
                Database::new(app_data).expect("Failed to initialize database")
            );

            // Start WebSocket bridge for real-time extension communication (before clipboard monitor)
            let ws_state = ws_bridge::start_ws_bridge(db.clone(), app.handle().clone());

            // Start clipboard monitor (with WS state for extension metadata correlation)
            clipboard::start_monitor(app.handle().clone(), db.clone(), ws_state.clone());

            // Start session lock listener (clear on lock)
            session_lock::start_lock_listener(app.handle().clone(), db.clone());

            // Start HTTP bridge for Chrome extension
            http_bridge::start_bridge(db.clone(), app.handle().clone());

            // Manage state for Tauri commands
            app.manage(ws_state);

            // Make DB accessible via Tauri state
            app.manage(db);

            // ──── System Tray ────
            #[cfg(desktop)]
            {
                use tauri::menu::{MenuBuilder, MenuItemBuilder, SubmenuBuilder};
                use tauri::tray::TrayIconBuilder;

                // Build recent clips submenu (populated dynamically)
                let recent_empty = MenuItemBuilder::with_id("recent_empty", "Нет клипов")
                    .enabled(false)
                    .build(app)?;
                let recent_submenu = SubmenuBuilder::new(app, "📋 Недавние клипы")
                    .item(&recent_empty)
                    .build()?;

                let show_item = MenuItemBuilder::with_id("show", "🚀 Открыть Clipnova")
                    .build(app)?;
                let monitoring_item = MenuItemBuilder::with_id("toggle_monitor", "⏸ Мониторинг буфера")
                    .build(app)?;
                let clear_item = MenuItemBuilder::with_id("clear_history", "🗑 Очистить историю")
                    .build(app)?;
                let quit_item = MenuItemBuilder::with_id("quit", "❌ Выход")
                    .build(app)?;

                let tray_menu = MenuBuilder::new(app)
                    .item(&show_item)
                    .separator()
                    .item(&recent_submenu)
                    .separator()
                    .item(&monitoring_item)
                    .item(&clear_item)
                    .separator()
                    .item(&quit_item)
                    .build()?;

                let db_for_tray = app.state::<std::sync::Arc<Database>>().inner().clone();

                let _tray = TrayIconBuilder::new()
                    .icon(app.default_window_icon().cloned().unwrap())
                    .menu(&tray_menu)
                    .tooltip("Clipnova — Clipboard Manager")
                    .show_menu_on_left_click(false)
                    .on_menu_event(move |app_handle, event| {
                        match event.id().as_ref() {
                            "show" => {
                                if let Some(window) = app_handle.get_webview_window("main") {
                                    let _ = window.show();
                                    let _ = window.set_focus();
                                    let _ = window.emit("app:shown", ());
                                }
                            }
                            "toggle_monitor" => {
                                // Emit event so frontend can toggle monitoring state
                                if let Some(window) = app_handle.get_webview_window("main") {
                                    let _ = window.emit("toggle-monitor", ());
                                }
                            }
                            "clear_history" => {
                                let _ = db_for_tray.clear_history(None);
                                if let Some(window) = app_handle.get_webview_window("main") {
                                    let _ = window.emit("clips-cleared", ());
                                }
                            }
                            "quit" => {
                                app_handle.exit(0);
                            }
                            id => {
                                // Handle recent clip click — copy its content
                                if id.starts_with("recent_") && id != "recent_empty" && id != "recent_clips" {
                                    let clip_id = id.strip_prefix("recent_").unwrap_or("").to_string();
                                    if let Ok(clips) = db_for_tray.get_clips(1, 0, None) {
                                        for clip in &clips {
                                            if clip.id.starts_with(&clip_id) || clip_id.starts_with(&clip.id) {
                                                if let Ok(mut clipboard) = arboard::Clipboard::new() {
                                                    if clip.content_type == "image" {
                                                        // Copy image as actual image data
                                                        let images_dir = db_for_tray.app_data_dir.join("images");
                                                        if let Ok(bytes) = commands::resolve_image_bytes(&clip.content, &images_dir) {
                                                            if let Ok(img) = image::load_from_memory(&bytes) {
                                                                let rgba = img.into_rgba8();
                                                                let (w, h) = rgba.dimensions();
                                                                let img_data = arboard::ImageData {
                                                                    width: w as usize,
                                                                    height: h as usize,
                                                                    bytes: std::borrow::Cow::Owned(rgba.into_raw()),
                                                                };
                                                                let _ = clipboard.set_image(img_data);
                                                            }
                                                        }
                                                    } else {
                                                        let _ = clipboard.set_text(&clip.content);
                                                    }
                                                }
                                                break;
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    })
                    .on_tray_icon_event(|tray, event| {
                        if let tauri::tray::TrayIconEvent::Click {
                            button: tauri::tray::MouseButton::Left,
                            button_state: tauri::tray::MouseButtonState::Up,
                            ..
                        } = event {
                            if let Some(window) = tray.app_handle().get_webview_window("main") {
                                let _ = window.show();
                                let _ = window.set_focus();
                                let _ = window.emit("app:shown", ());
                            }
                        }
                    })
                    .build(app)?;
            }

            // ──── Global Shortcuts (Ctrl+Shift+A toggle + Win+V quick paste) ────
            #[cfg(desktop)]
            {
                use tauri_plugin_global_shortcut::{GlobalShortcutExt, Modifiers, Shortcut, ShortcutState, Code};

                // Load saved hotkey config or use default
                let hotkey_config = {
                    let dir = app.path().app_data_dir().expect("app data dir");
                    let path = dir.join("hotkey_config.json");
                    if path.exists() {
                        let data = std::fs::read_to_string(&path).unwrap_or_default();
                        serde_json::from_str::<serde_json::Value>(&data).unwrap_or_default()
                    } else {
                        serde_json::json!({ "modifiers": ["Ctrl", "Shift"], "key": "A" })
                    }
                };

                let key_str = hotkey_config["key"].as_str().unwrap_or("A");
                let mods_arr = hotkey_config["modifiers"].as_array();

                let mut modifiers = Modifiers::empty();
                if let Some(mods) = mods_arr {
                    for m in mods {
                        match m.as_str().unwrap_or("") {
                            "Ctrl" | "Control" => modifiers |= Modifiers::CONTROL,
                            "Shift" => modifiers |= Modifiers::SHIFT,
                            "Alt" => modifiers |= Modifiers::ALT,
                            "Meta" | "Super" | "Win" => modifiers |= Modifiers::META,
                            _ => {}
                        }
                    }
                } else {
                    modifiers = Modifiers::CONTROL | Modifiers::SHIFT;
                }

                let code = commands::str_to_code(key_str);
                let toggle_shortcut = Shortcut::new(Some(modifiers), code);
                let winv_shortcut = Shortcut::new(Some(Modifiers::ALT), Code::KeyV);
                let plain_paste_shortcut = Shortcut::new(Some(Modifiers::ALT | Modifiers::SHIFT), Code::KeyV);

                app.handle().plugin(
                    tauri_plugin_global_shortcut::Builder::new()
                        .with_handler(move |app_handle, shortcut, event| {
                            if event.state() != ShortcutState::Pressed {
                                return;
                            }
                            // Ctrl+Shift+A (or custom) — toggle main window
                            if shortcut == &toggle_shortcut {
                                if let Some(window) = app_handle.get_webview_window("main") {
                                    if window.is_visible().unwrap_or(false) {
                                        let _ = window.emit("app:hidden", ());
                                        let _ = window.hide();
                                    } else {
                                        let _ = window.show();
                                        let _ = window.set_focus();
                                        let _ = window.emit("app:shown", ());
                                    }
                                }
                            }
                            // Alt+V — quick paste popup
                            if shortcut == &winv_shortcut {
                                quick_paste_window::toggle_popup(app_handle);
                            }
                            // Alt+Shift+V — paste as plain text
                            if shortcut == &plain_paste_shortcut {
                                std::thread::spawn(|| {
                                    let _ = commands::paste_as_plain_text();
                                });
                            }
                        })
                        .build(),
                )?;

                if let Err(e) = app.global_shortcut().register(toggle_shortcut) {
                    eprintln!("Warning: Failed to register toggle shortcut: {}", e);
                }
                if let Err(e) = app.global_shortcut().register(winv_shortcut) {
                    eprintln!("Warning: Failed to register Win+V shortcut: {}", e);
                }
                if let Err(e) = app.global_shortcut().register(plain_paste_shortcut) {
                    eprintln!("Warning: Failed to register Alt+Shift+V shortcut: {}", e);
                }
            }

            // ──── Autostart ────
            #[cfg(desktop)]
            {
                use tauri_plugin_autostart::MacosLauncher;
                app.handle().plugin(tauri_plugin_autostart::init(
                    MacosLauncher::LaunchAgent,
                    None,
                ))?;
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_clips,
            commands::get_clips_predictive,
            commands::search_clips,
            commands::search_clips_highlighted,
            commands::delete_clip,
            commands::toggle_pin,
            commands::toggle_favorite,
            commands::toggle_privacy,
            commands::update_tags,
            commands::update_clip_content,
            commands::clear_history,
            commands::get_stats,
            commands::cleanup_old_clips,
            commands::validate_ai_key,
            commands::find_duplicates,
            commands::get_insights,
            commands::list_collections,
            commands::create_collection,
            commands::delete_collection,
            commands::add_clip_to_collection,
            commands::get_collection_clips,
            commands::remove_clip_from_collection,
            commands::rename_collection,
            commands::update_collection_icon,
            commands::save_ai_config,
            commands::load_ai_config,
            commands::ai_process_clip,
            commands::get_daily_counts,
            commands::get_clips_for_date,
            commands::list_snippets,
            commands::create_snippet,
            commands::update_snippet,
            commands::delete_snippet,
            commands::use_snippet,
            commands::export_clips_json,
            commands::export_clips_csv,
            commands::import_clips_json,
            commands::ai_smart_search,
            commands::semantic_search,
            commands::embed_clips,
            commands::expire_sensitive_clips,
            commands::find_related_clips,
            commands::generate_snippet_from_clips,
            commands::tools::run_quick_tool,
            commands::screen::pick_screen_color,
            commands::quick_paste,
            commands::merge_clips,
            commands::get_weekly_stats,
            commands::save_sync_config,
            commands::load_sync_config,
            commands::run_workflow,
            commands::fetch_link_preview,
            commands::copy_image_to_clipboard,
            commands::get_image_thumbnail,
            commands::get_image_original,
            commands::load_hotkey_config,
            commands::save_hotkey_config,
            commands::re_register_hotkey,
            commands::ocr_image,
            commands::set_pin,
            commands::verify_pin,
            commands::has_pin,
            commands::remove_pin,
            commands::sync_extension_prefs,
            commands::paste_and_close,
            commands::close_quickpaste,
            commands::show_main_window,
            commands::focus_main_and_edit_image,
            commands::get_transforms,
            commands::apply_transform,
            commands::paste_as_plain_text,
            commands::get_clear_on_lock_config,
            commands::save_clear_on_lock_config,
            commands::get_excluded_apps_config,
            commands::save_excluded_apps_config,
            commands::add_excluded_app,
            commands::remove_excluded_app,
            commands::create_note,
            commands::get_note,
            commands::list_notes,
            commands::update_note,
            commands::delete_note,
            commands::toggle_note_favorite,
            commands::toggle_note_pinned,
            commands::save_note_version,
            commands::list_note_versions,
            commands::get_note_version,
            commands::restore_note_version,
            commands::create_compose_document,
            commands::list_compose_documents,
            commands::get_compose_document,
            commands::update_compose_document,
            commands::delete_compose_document,
            commands::add_compose_block,
            commands::get_compose_blocks,
            commands::update_compose_block,
            commands::delete_compose_block,
            commands::add_compose_connection,
            commands::get_compose_connections,
            commands::update_compose_connection,
            commands::delete_compose_connection,
            commands::compose_ai_transform,
            commands::compose_ai_suggest_connections,
            commands::create_compose_snapshot,
            commands::list_compose_snapshots,
            commands::delete_compose_snapshot,
            commands::create_workflow,
            commands::list_workflows,
            commands::update_workflow,
            commands::delete_workflow,
            commands::run_workflows_on_clip,
            commands::create_expander,
            commands::list_expanders,
            commands::update_expander,
            commands::delete_expander,
            commands::expand_trigger,
            commands::list_auto_tag_rules,
            commands::create_auto_tag_rule,
            commands::delete_auto_tag_rule,
            commands::get_extension_status,
            commands::broadcast_theme_to_extension,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app_handle, event| {
            // Intercept close → hide to tray
            if let tauri::RunEvent::WindowEvent {
                label,
                event: tauri::WindowEvent::CloseRequested { api, .. },
                ..
            } = &event
            {
                if label == "main" {
                    api.prevent_close();
                    if let Some(window) = app_handle.get_webview_window("main") {
                        let _ = window.emit("app:hidden", ());
                        let _ = window.hide();
                    }
                }
            }
        });
}
