mod ai;
mod clipboard;
mod commands;
mod crypto;
pub mod database;
mod file_copy;
mod form_memory;
pub mod general_config;
mod hotkeys;
mod http_bridge;
mod image_ocr_queue;
mod keyboard_hook;
mod local_ai;
mod local_ai_benchmark;
mod local_ai_models;
mod local_ai_queue;
mod local_ai_router;
mod local_ai_runtime;
mod local_ai_runtime_packages;
mod paste_stack;
mod quick_paste_window;
mod session_lock;
pub mod source_file;
mod tray_hub_window;
mod vault;
pub mod ws_bridge;

use database::Database;
use std::sync::Arc;
use tauri::{Emitter, Manager};

#[derive(Debug, Clone, Copy)]
pub(crate) struct LaunchContext {
    pub(crate) launched_by_autostart: bool,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let launched_by_autostart = std::env::args_os()
        .any(|arg| arg.to_string_lossy().eq_ignore_ascii_case("--autostart"));

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_mcp_bridge::init())
        .setup(move |app| {
            let app_data = app
                .path()
                .app_data_dir()
                .expect("Failed to get app data directory");
            let db = Arc::new(Database::new(app_data).expect("Failed to initialize database"));
            let ws_state = ws_bridge::start_ws_bridge(db.clone(), app.handle().clone());

            app.manage(ws_state.clone());
            app.manage(db.clone());
            app.manage(LaunchContext {
                launched_by_autostart,
            });
            app.manage(std::sync::Mutex::new(vault::VaultSession::new()));
            app.manage(hotkeys::HotkeyRegistry::default());
            app.manage(std::sync::Mutex::new(
                local_ai_models::LocalAiModelManager::default(),
            ));
            app.manage(local_ai_queue::LocalAiQueueManager::new(
                app.handle().clone(),
            ));
            app.manage(image_ocr_queue::ImageOcrQueueManager::new(
                app.handle().clone(),
                db.clone(),
            ));
            app.manage(std::sync::Mutex::new(
                local_ai_runtime::LocalAiRuntimeManager::default(),
            ));
            app.manage(std::sync::Mutex::new(
                local_ai_runtime_packages::LocalAiRuntimePackageManager::default(),
            ));
            app.manage(std::sync::Mutex::new(
                local_ai_benchmark::LocalAiBenchmarkManager::default(),
            ));
            app.manage(std::sync::Mutex::new(
                local_ai::LocalAiSetupOrchestrator::default(),
            ));
            local_ai_runtime::start_watchdog(app.handle().clone());

            clipboard::start_monitor(app.handle().clone(), db.clone(), ws_state.clone());
            session_lock::start_lock_listener(app.handle().clone(), db.clone());
            http_bridge::start_bridge(db.clone(), app.handle().clone());

            // Restore Win+V hook from saved config
            {
                let app_data = app
                    .path()
                    .app_data_dir()
                    .expect("Failed to get app data directory");
                let gc = general_config::load_general_config(&app_data);
                if gc.replace_win_v {
                    let _ = keyboard_hook::set_windows_clipboard_history(false);
                    let _ = keyboard_hook::install_win_v_hook(&app.handle().clone());
                } else if gc.disable_win_clipboard_history {
                    let _ = keyboard_hook::set_windows_clipboard_history(false);
                }
            }

            // Background file move tracker — checks cut-file clips every 30s
            {
                let db_move = db.clone();
                std::thread::spawn(move || loop {
                    std::thread::sleep(std::time::Duration::from_secs(30));
                    let updated = file_copy::check_pending_moves(&db_move);
                    if updated > 0 {
                        eprintln!("[file_copy] move tracker: {} clips updated", updated);
                    }
                });
            }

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
                                    if let Some(window) =
                                        tray.app_handle().get_webview_window("main")
                                    {
                                        let _ = window.show();
                                        let _ = window.set_focus();
                                        let _ = window.emit("app:shown", ());
                                    }
                                }
                                tauri::tray::MouseButton::Right => {
                                    tray_hub_window::toggle_popup(
                                        &tray.app_handle(),
                                        position,
                                        rect,
                                    );
                                }
                                _ => {}
                            }
                        }
                    })
                    .build(app)?;
            }

            #[cfg(desktop)]
            {
                use tauri_plugin_global_shortcut::ShortcutState;
                app.handle().plugin(
                    tauri_plugin_global_shortcut::Builder::new()
                        .with_handler(move |app_handle, shortcut, event| {
                            if event.state() != ShortcutState::Pressed {
                                return;
                            }
                            hotkeys::handle_shortcut_event(app_handle, shortcut);
                        })
                        .build(),
                )?;

                if let Ok(config) = hotkeys::load_hotkey_config_from_disk(&app.handle().clone()) {
                    if let Err(error) = hotkeys::apply_hotkey_config(&app.handle().clone(), &config)
                    {
                        eprintln!("Warning: Failed to register hotkeys: {}", error);
                    }
                }

                let app_data = app
                    .path()
                    .app_data_dir()
                    .expect("Failed to get app data directory");
                let gc = general_config::load_general_config(&app_data);
                if let Err(error) =
                    hotkeys::sync_quickpaste_hotkey_policy(&app.handle().clone(), gc.replace_win_v)
                {
                    eprintln!("Warning: Failed to sync Win+V hotkey policy: {}", error);
                }
            }

            #[cfg(desktop)]
            {
                use tauri_plugin_autostart::ManagerExt;

                app.handle().plugin(
                    tauri_plugin_autostart::Builder::new()
                        .args(["--autostart"])
                        .build(),
                )?;

                if app.autolaunch().is_enabled().unwrap_or(false) {
                    let _ = app.autolaunch().enable();
                }
            }

            // Intercept Ctrl+F on the main window to prevent the native
            // WebView2 find bar and instead open our custom Spotlight.
            // All other accelerator keys (F12, Ctrl+P, etc.) pass through.
            #[cfg(target_os = "windows")]
            {
                let app_handle = app.handle().clone();
                if let Some(main_win) = app.get_webview_window("main") {
                    let _ = main_win.with_webview(move |webview| unsafe {
                        use webview2_com::AcceleratorKeyPressedEventHandler;
                        use webview2_com::Microsoft::Web::WebView2::Win32::{
                            ICoreWebView2AcceleratorKeyPressedEventArgs, ICoreWebView2Controller,
                        };

                        let controller: ICoreWebView2Controller = webview.controller();
                        let mut token: i64 = 0;

                        let handler = AcceleratorKeyPressedEventHandler::create(Box::new(
                            move |_sender, args| {
                                if let Some(args) = args {
                                    let args: &ICoreWebView2AcceleratorKeyPressedEventArgs = &args;
                                    let mut vkey: u32 = 0;
                                    let _ = args.VirtualKey(&mut vkey);

                                    // 0x46 = VK_F
                                    // Check if Ctrl is held via GetKeyState
                                    if vkey == 0x46 {
                                        let ctrl_state = windows_sys::Win32::UI::Input::KeyboardAndMouse::GetKeyState(0x11); // VK_CONTROL
                                        if ctrl_state < 0 {
                                            // Ctrl+F detected — suppress native find bar
                                            let _ = args.SetHandled(true);
                                            // Emit event to frontend
                                            let _ = app_handle.emit("spotlight:open", ());
                                        }
                                    }
                                }
                                Ok(())
                            },
                        ));

                        let _ = controller.add_AcceleratorKeyPressed(&handler, &mut token);
                    });
                }
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_clips,
            commands::get_clips_predictive,
            commands::get_clips_by_source_file,
            commands::search_clips_by_source_file,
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
            commands::save_local_ai_config,
            commands::load_local_ai_config,
            commands::get_local_ai_status,
            commands::get_local_ai_setup_plan,
            commands::advance_local_ai_setup,
            commands::cancel_local_ai_setup,
            commands::probe_local_ai_hardware,
            commands::list_local_ai_profiles,
            commands::clear_local_ai_benchmark_cache,
            commands::get_local_ai_benchmark_status,
            commands::run_local_ai_benchmark,
            commands::cancel_local_ai_benchmark,
            commands::reset_local_ai_safe_mode,
            commands::get_local_ai_runtime_status,
            commands::get_local_ai_queue_status,
            commands::cancel_local_ai_queue_job,
            commands::clear_local_ai_queue,
            commands::get_local_ai_runtime_catalog,
            commands::get_local_ai_runtime_download_status,
            commands::download_local_ai_runtime,
            commands::cancel_local_ai_runtime_download,
            commands::activate_local_ai_runtime,
            commands::delete_local_ai_runtime,
            commands::get_local_ai_model_catalog,
            commands::get_local_ai_model_download_status,
            commands::download_local_ai_model,
            commands::cancel_local_ai_model_download,
            commands::delete_local_ai_model,
            commands::local_ai_start_lane,
            commands::local_ai_ping_lane,
            commands::local_ai_request_lane_status,
            commands::local_ai_load_model,
            commands::local_ai_unload_model,
            commands::local_ai_generate_text,
            commands::local_ai_embed_texts,
            commands::local_ai_stop_lane,
            commands::local_ai_cancel_lane_job,
            commands::pick_local_ai_model_file,
            commands::ai_process_clip,
            commands::record_clip_ai_action,
            commands::list_clip_ai_actions,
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
            commands::save_edited_image,
            commands::get_image_edited,
            commands::has_edited_image,
            commands::discard_edited_image,
            commands::load_hotkey_config,
            commands::save_hotkey_config,
            commands::re_register_hotkey,
            commands::ocr_image,
            commands::reindex_image_ocr,
            commands::get_image_ocr_queue_status,
            commands::set_pin,
            commands::verify_pin,
            commands::has_pin,
            commands::remove_pin,
            commands::consume_bootstrapper_setup,
            commands::get_update_overview,
            commands::pick_update_package,
            commands::inspect_update_package,
            commands::launch_update_package,
            commands::sync_extension_prefs,
            commands::paste_and_close,
            commands::close_quickpaste,
            commands::show_quickpaste_window,
            commands::set_quickpaste_drag_mode,
            commands::show_main_window,
            commands::show_main_window_target,
            commands::was_launched_by_autostart,
            commands::copy_clip_to_clipboard,
            commands::get_monitoring_status,
            commands::toggle_monitoring,
            commands::quit_app,
            commands::focus_main_and_edit_image,
            commands::get_transforms,
            commands::apply_transform,
            commands::paste_as_plain_text,
            commands::load_general_config,
            commands::save_general_config,
            commands::get_win_clipboard_history_status,
            commands::get_winv_status,
            commands::set_winv_mode,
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
            commands::create_seeded_compose_document,
            commands::add_compose_block,
            commands::get_compose_blocks,
            commands::update_compose_block,
            commands::apply_compose_layout,
            commands::seed_compose_document_blocks,
            commands::delete_compose_block,
            commands::compose_ai_transform,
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
            paste_stack::stack_resume,
            paste_stack::stack_restart,
            paste_stack::stack_dismiss,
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
            vault::vault_hardening_status,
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
            commands::probe_source_file_actions,
            commands::open_folder_in_explorer,
            commands::reveal_in_explorer,
            commands::open_source_file,
            commands::copy_source_file_path,
            commands::dismiss_source_file,
            commands::submit_source_file_correction,
            commands::re_copy_files,
            commands::create_clip_from_text,
            commands::approve_extension_pair,
            commands::deny_extension_pair,
            commands::get_file_entries,
            commands::check_file_move_status,
            commands::read_file_content,
            commands::file_browser::list_directory,
            commands::file_browser::get_directory_tree,
            commands::file_browser::get_file_info,
            commands::file_browser::get_quick_access_dirs,
            commands::file_browser::open_file_default,
            commands::file_browser::open_file_with,
            commands::file_browser::get_file_clip_count,
            commands::file_browser::get_batch_clip_counts,
            commands::file_browser::delete_to_trash,
            commands::file_browser::get_file_ai_summary,
            commands::web_viewer::open_url_in_browser,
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
