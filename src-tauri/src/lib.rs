pub mod database;
mod clipboard;
mod commands;
mod ai;
mod crypto;
mod http_bridge;
mod quick_paste_window;
mod tray_hub_window;
mod session_lock;
mod paste_stack;
mod vault;
mod form_memory;
pub mod ws_bridge;
pub mod source_file;

use database::Database;
use std::sync::Arc;
use tauri::{Emitter, Manager};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_mcp_bridge::init())
        .setup(|app| {
            let app_data = app
                .path()
                .app_data_dir()
                .expect("Failed to get app data directory");
            let db = Arc::new(Database::new(app_data).expect("Failed to initialize database"));

            let ws_state = ws_bridge::start_ws_bridge(db.clone(), app.handle().clone());
            clipboard::start_monitor(app.handle().clone(), db.clone(), ws_state.clone());
            session_lock::start_lock_listener(app.handle().clone(), db.clone());
            http_bridge::start_bridge(db.clone(), app.handle().clone());

            app.manage(ws_state);
            app.manage(db);
            app.manage(std::sync::Mutex::new(vault::VaultSession::new()));

            #[cfg(desktop)]
            {
                use tauri::tray::TrayIconBuilder;

                let _tray = TrayIconBuilder::new()
                    .icon(app.default_window_icon().cloned().unwrap())
                    .tooltip("Clipnova - Clipboard Manager")
                    .show_menu_on_left_click(false)
                    .on_tray_icon_event(|tray, event| {
                        if let tauri::tray::TrayIconEvent::Click {
                            button,
                            button_state,
                            position,
                            rect,
                            ..
                        } = event
                        {
                            if button_state != tauri::tray::MouseButtonState::Up {
                                return;
                            }

                            match button {
                                tauri::tray::MouseButton::Left => {
                                    tray_hub_window::close_popup(&tray.app_handle());
                                    if let Some(window) = tray.app_handle().get_webview_window("main") {
                                        let _ = window.show();
                                        let _ = window.set_focus();
                                        let _ = window.emit("app:shown", ());
                                    }
                                }
                                tauri::tray::MouseButton::Right => {
                                    tray_hub_window::toggle_popup(&tray.app_handle(), position, rect);
                                }
                                _ => {}
                            }
                        }
                    })
                    .build(app)?;
            }

            #[cfg(desktop)]
            {
                use tauri_plugin_global_shortcut::{
                    Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState,
                };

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
                let plain_paste_shortcut =
                    Shortcut::new(Some(Modifiers::ALT | Modifiers::SHIFT), Code::KeyV);
                let stack_prev_shortcut =
                    Shortcut::new(Some(Modifiers::ALT | Modifiers::SHIFT), Code::KeyZ);

                app.handle().plugin(
                    tauri_plugin_global_shortcut::Builder::new()
                        .with_handler(move |app_handle, shortcut, event| {
                            if event.state() != ShortcutState::Pressed {
                                return;
                            }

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

                            if shortcut == &winv_shortcut {
                                if paste_stack::is_active() {
                                    paste_stack::do_stack_next(app_handle);
                                } else {
                                    quick_paste_window::toggle_popup(app_handle);
                                }
                            }

                            if shortcut == &plain_paste_shortcut {
                                std::thread::spawn(|| {
                                    let _ = commands::paste_as_plain_text();
                                });
                            }

                            if shortcut == &stack_prev_shortcut && paste_stack::is_active() {
                                paste_stack::do_stack_prev(app_handle);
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
                if let Err(e) = app.global_shortcut().register(stack_prev_shortcut) {
                    eprintln!("Warning: Failed to register Shift+Alt+Z shortcut: {}", e);
                }
            }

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
            commands::show_quickpaste_window,
            commands::show_main_window,
            commands::show_main_window_target,
            commands::copy_clip_to_clipboard,
            commands::get_monitoring_status,
            commands::toggle_monitoring,
            commands::quit_app,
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
            commands::add_blacklisted_url,
            commands::remove_blacklisted_url,
            commands::get_smart_collections,
            commands::save_smart_collections,
            commands::get_clips_for_smart_collection,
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
            paste_stack::stack_start,
            paste_stack::stack_next,
            paste_stack::stack_prev,
            paste_stack::stack_cancel,
            paste_stack::stack_status,
            ws_bridge::get_ws_token,
            ws_bridge::regenerate_ws_token,
            vault::vault_list,
            vault::vault_get,
            vault::vault_search,
            vault::vault_create,
            vault::vault_update,
            vault::vault_delete,
            vault::vault_toggle_favorite,
            vault::vault_get_password,
            vault::vault_import_csv,
            vault::vault_import_bitwarden,
            vault::vault_generate_password,
            vault::vault_suggest,
            vault::vault_auto_type,
            vault::vault_detect_password,
            vault::vault_has_master_password,
            vault::vault_set_master_password,
            vault::vault_unlock,
            vault::vault_lock,
            vault::vault_is_unlocked,
            vault::vault_copy_password,
            form_memory::form_memory_list,
            form_memory::form_memory_get,
            form_memory::form_memory_delete,
            form_memory::form_memory_clear_domain,
            form_memory::form_memory_search,
            form_memory::form_memory_get_config,
            form_memory::form_memory_set_enabled,
            form_memory::form_memory_block_domain,
            form_memory::form_memory_unblock_domain,
            form_memory::form_memory_stats,
            commands::reveal_in_explorer,
            commands::open_source_file,
            commands::copy_source_file_path,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app_handle, event| {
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
