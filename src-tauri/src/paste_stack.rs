//! Paste Stack — multi-paste queue mode
//! Select clips → build queue → each Alt+V pastes the next item.
//!
//! Stack lives in memory only (not persisted between restarts).

use std::sync::Mutex;
use once_cell::sync::Lazy;
use serde::Serialize;

use crate::database::Database;
use crate::commands::resolve_image_bytes;
use crate::quick_paste_window::simulate_paste;

static PASTE_STACK: Lazy<Mutex<PasteStack>> = Lazy::new(|| Mutex::new(PasteStack::default()));

#[derive(Default)]
struct PasteStack {
    items: Vec<StackItem>,
    pointer: usize,
    active: bool,
}

struct StackItem {
    content: String,
    content_type: String,
    _clip_id: String,
}

#[derive(Serialize, Clone)]
pub struct StackStatus {
    pub active: bool,
    /// Internal 0-based pointer (which item is NEXT to paste)
    pub pointer: usize,
    pub total: usize,
    /// 1-based display pointer for the UI: "Pasting 2/5"
    pub display_pointer: usize,
}

/// Check if paste stack is currently active (called from lib.rs hotkey handler)
pub fn is_active() -> bool {
    PASTE_STACK.lock().map(|s| s.active).unwrap_or(false)
}

/// Execute the next paste in the stack (called from lib.rs hotkey handler)
pub fn do_stack_next(app_handle: &tauri::AppHandle) {
    use tauri::{Manager, Emitter};

    let (status, should_paste) = {
        let mut stack = match PASTE_STACK.lock() {
            Ok(s) => s,
            Err(_) => return,
        };

        if !stack.active || stack.pointer >= stack.items.len() {
            stack.active = false;
            (StackStatus { active: false, pointer: 0, total: 0, display_pointer: 0 }, false)
        } else {
            let item = &stack.items[stack.pointer];

            // Write to system clipboard — graceful failure (skip item, don't abort stack)
            let clipboard_ok = if let Ok(mut clipboard) = arboard::Clipboard::new() {
                if item.content_type == "image" {
                    // Resolve image bytes and set as image
                    let mut ok = false;
                    if let Some(db) = app_handle.try_state::<std::sync::Arc<Database>>() {
                        let images_dir = db.app_data_dir.join("images");
                        if let Ok(bytes) = resolve_image_bytes(&item.content, &images_dir) {
                            if let Ok(img) = image::load_from_memory(&bytes) {
                                let rgba = img.into_rgba8();
                                let (w, h) = rgba.dimensions();
                                let img_data = arboard::ImageData {
                                    width: w as usize,
                                    height: h as usize,
                                    bytes: std::borrow::Cow::Owned(rgba.into_raw()),
                                };
                                if clipboard.set_image(img_data).is_ok() {
                                    ok = true;
                                }
                            }
                        }
                    }
                    ok
                } else {
                    clipboard.set_text(&item.content).is_ok()
                }
            } else {
                false
            };

            if !clipboard_ok {
                eprintln!("[PasteStack] Failed to set clipboard for item {}, skipping", stack.pointer);
            }

            stack.pointer += 1;
            let done = stack.pointer >= stack.items.len();
            if done {
                stack.active = false;
            }

            let status = StackStatus {
                active: stack.active,
                pointer: stack.pointer,
                total: stack.items.len(),
                display_pointer: stack.pointer, // already 1-indexed after increment
            };
            (status, clipboard_ok)
        }
    };

    // Simulate Ctrl+V paste (only if clipboard was set successfully)
    if should_paste {
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(50));
            simulate_paste();
        });
    }

    // Emit status update to indicator window
    let _ = app_handle.emit("stack-update", &status);

    // If stack is now done, close indicator window
    if !status.active {
        let _ = app_handle.emit("stack-complete", ());
        if let Some(win) = app_handle.get_webview_window("stack-indicator") {
            let _ = win.close();
        }
    }
}

// ── Tauri Commands ──────────────────────────────────────

#[tauri::command]
pub fn stack_start(
    app: tauri::AppHandle,
    clip_ids: Vec<String>,
    db: tauri::State<'_, std::sync::Arc<Database>>,
) -> Result<StackStatus, String> {
    use tauri::{Manager, Emitter, WebviewUrl};

    if clip_ids.is_empty() {
        return Err("No clips selected".to_string());
    }

    // Load clips from DB — efficient per-ID lookup instead of fetching all
    let mut items = Vec::new();
    let mut skipped = 0usize;
    for id in &clip_ids {
        match db.get_clip_by_id(id) {
            Ok(clip) => {
                items.push(StackItem {
                    content: clip.content.clone(),
                    content_type: clip.content_type.clone(),
                    _clip_id: clip.id.clone(),
                });
            }
            Err(_) => {
                eprintln!("[PasteStack] Clip {} not found in DB, skipping", id);
                skipped += 1;
            }
        }
    }

    if items.is_empty() {
        return Err(format!("No matching clips found ({} skipped)", skipped));
    }

    let total = items.len();

    // Set the stack
    {
        let mut stack = PASTE_STACK.lock().map_err(|e| e.to_string())?;
        stack.items = items;
        stack.pointer = 0;
        stack.active = true;
    }

    // Close the quick paste popup
    crate::quick_paste_window::close_popup(&app);

    // Create the floating indicator window
    let indicator_url = WebviewUrl::App("index.html".into());
    if app.get_webview_window("stack-indicator").is_none() {
        let _ = tauri::WebviewWindowBuilder::new(&app, "stack-indicator", indicator_url)
            .title("Stack")
            .decorations(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .inner_size(220.0, 44.0)
            .transparent(true)
            .resizable(false)
            .build();
    }

    // 1-indexed: display_pointer=1 means "ready to paste item 1"
    let status = StackStatus { active: true, pointer: 0, total, display_pointer: 1 };
    let _ = app.emit("stack-update", &status);

    Ok(status)
}

#[tauri::command]
pub fn stack_next(app: tauri::AppHandle) -> Result<StackStatus, String> {
    if !is_active() {
        return Err("Stack not active".to_string());
    }
    do_stack_next(&app);
    stack_status()
}

/// Step back in the stack (called from lib.rs hotkey handler)
pub fn do_stack_prev(app_handle: &tauri::AppHandle) {
    use tauri::Emitter;

    let status = {
        let mut stack = match PASTE_STACK.lock() {
            Ok(s) => s,
            Err(_) => return,
        };
        if !stack.active {
            return;
        }
        stack.pointer = stack.pointer.saturating_sub(1);
        StackStatus {
            active: stack.active,
            pointer: stack.pointer,
            total: stack.items.len(),
            display_pointer: stack.pointer + 1,
        }
    };
    // Emit update so indicator reflects the step-back
    let _ = app_handle.emit("stack-update", &status);
}

#[tauri::command]
pub fn stack_prev(app: tauri::AppHandle) -> Result<StackStatus, String> {
    if !is_active() {
        return Err("Stack not active".to_string());
    }
    do_stack_prev(&app);
    stack_status()
}

#[tauri::command]
pub fn stack_cancel(app: tauri::AppHandle) -> Result<(), String> {
    use tauri::{Manager, Emitter};

    {
        let mut stack = PASTE_STACK.lock().map_err(|e| e.to_string())?;
        stack.active = false;
        stack.items.clear();
        stack.pointer = 0;
    }

    let _ = app.emit("stack-complete", ());
    if let Some(win) = app.get_webview_window("stack-indicator") {
        let _ = win.close();
    }

    Ok(())
}

#[tauri::command]
pub fn stack_status() -> Result<StackStatus, String> {
    let stack = PASTE_STACK.lock().map_err(|e| e.to_string())?;
    Ok(StackStatus {
        active: stack.active,
        pointer: stack.pointer,
        total: stack.items.len(),
        display_pointer: if stack.active { stack.pointer + 1 } else { 0 },
    })
}

// ── Tests ───────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    fn reset_stack() {
        let mut stack = PASTE_STACK.lock().unwrap();
        stack.items.clear();
        stack.pointer = 0;
        stack.active = false;
    }

    fn setup_stack(n: usize) {
        let mut stack = PASTE_STACK.lock().unwrap();
        stack.items = (0..n)
            .map(|i| StackItem {
                content: format!("clip_{}", i),
                content_type: "text".to_string(),
                _clip_id: format!("id_{}", i),
            })
            .collect();
        stack.pointer = 0;
        stack.active = true;
    }

    #[test]
    fn test_inactive_by_default() {
        reset_stack();
        assert!(!is_active());
    }

    #[test]
    fn test_start_makes_active() {
        reset_stack();
        setup_stack(3);
        assert!(is_active());
        let status = stack_status().unwrap();
        assert!(status.active);
        assert_eq!(status.pointer, 0);
        assert_eq!(status.total, 3);
        assert_eq!(status.display_pointer, 1);
    }

    #[test]
    fn test_pointer_advances() {
        reset_stack();
        setup_stack(3);
        // Simulate advancing pointer manually (without clipboard/paste)
        {
            let mut stack = PASTE_STACK.lock().unwrap();
            stack.pointer = 1;
        }
        let status = stack_status().unwrap();
        assert_eq!(status.pointer, 1);
        assert_eq!(status.display_pointer, 2);
    }

    #[test]
    fn test_prev_at_zero() {
        reset_stack();
        setup_stack(3);
        // Pointer is at 0, prev should stay at 0
        {
            let mut stack = PASTE_STACK.lock().unwrap();
            stack.pointer = stack.pointer.saturating_sub(1);
        }
        let status = stack_status().unwrap();
        assert_eq!(status.pointer, 0);
        assert_eq!(status.display_pointer, 1);
    }

    #[test]
    fn test_prev_decrements() {
        reset_stack();
        setup_stack(3);
        {
            let mut stack = PASTE_STACK.lock().unwrap();
            stack.pointer = 2;
        }
        {
            let mut stack = PASTE_STACK.lock().unwrap();
            stack.pointer = stack.pointer.saturating_sub(1);
        }
        let status = stack_status().unwrap();
        assert_eq!(status.pointer, 1);
        assert_eq!(status.display_pointer, 2);
    }

    #[test]
    fn test_complete_at_end() {
        reset_stack();
        setup_stack(2);
        {
            let mut stack = PASTE_STACK.lock().unwrap();
            stack.pointer = 2; // past end
            stack.active = false;
        }
        let status = stack_status().unwrap();
        assert!(!status.active);
        assert_eq!(status.display_pointer, 0);
    }

    #[test]
    fn test_cancel_clears() {
        reset_stack();
        setup_stack(3);
        {
            let mut stack = PASTE_STACK.lock().unwrap();
            stack.active = false;
            stack.items.clear();
            stack.pointer = 0;
        }
        assert!(!is_active());
        let status = stack_status().unwrap();
        assert_eq!(status.total, 0);
    }
}
