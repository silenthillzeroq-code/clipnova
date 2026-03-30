//! Paste Stack — multi-paste queue mode
//! Select clips → build queue → each Alt+V pastes the next item.
//!
//! Stack lives in memory only (not persisted between restarts).

use once_cell::sync::Lazy;
use serde::Serialize;
use std::sync::Mutex;
use tauri::Manager;

use crate::commands::resolve_image_bytes;
use crate::database::Database;
use crate::quick_paste_window::simulate_paste;

static PASTE_STACK: Lazy<Mutex<PasteStack>> = Lazy::new(|| Mutex::new(PasteStack::default()));

#[derive(Default)]
struct PasteStack {
    items: Vec<StackItem>,
    pointer: usize,
    mode: StackMode,
}

struct StackItem {
    content: String,
    content_type: String,
    _clip_id: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "snake_case")]
pub enum StackMode {
    Idle,
    Active,
    Paused,
    Completed,
}

impl Default for StackMode {
    fn default() -> Self {
        Self::Idle
    }
}

#[derive(Serialize, Clone)]
pub struct StackStatus {
    pub active: bool,
    /// Internal 0-based pointer (which item is NEXT to paste)
    pub pointer: usize,
    pub total: usize,
    /// 1-based display pointer for the UI: "Pasting 2/5"
    pub display_pointer: usize,
    pub mode: StackMode,
    pub can_resume: bool,
    pub can_restart: bool,
}

/// Check if paste stack is currently active (called from lib.rs hotkey handler)
pub fn is_active() -> bool {
    PASTE_STACK
        .lock()
        .map(|s| matches!(s.mode, StackMode::Active))
        .unwrap_or(false)
}

fn build_status(stack: &PasteStack) -> StackStatus {
    let total = stack.items.len();
    let display_pointer = match stack.mode {
        StackMode::Idle => 0,
        StackMode::Completed => total,
        StackMode::Active | StackMode::Paused => {
            if total == 0 {
                0
            } else {
                std::cmp::min(stack.pointer + 1, total)
            }
        }
    };

    StackStatus {
        active: matches!(stack.mode, StackMode::Active),
        pointer: stack.pointer,
        total,
        display_pointer,
        mode: stack.mode.clone(),
        can_resume: matches!(stack.mode, StackMode::Paused) && stack.pointer < total,
        can_restart: total > 0,
    }
}

fn ensure_indicator_window(app: &tauri::AppHandle) {
    use tauri::{Manager, WebviewUrl};

    if let Some(win) = app.get_webview_window("stack-indicator") {
        let _ = win.show();
        return;
    }

    let indicator_url = WebviewUrl::App("index.html".into());
    let _ = tauri::WebviewWindowBuilder::new(app, "stack-indicator", indicator_url)
        .title("Stack")
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .inner_size(340.0, 72.0)
        .transparent(true)
        .focused(false)
        .resizable(false)
        .visible(false)
        .build();
}

/// Execute the next paste in the stack (called from lib.rs hotkey handler)
pub fn do_stack_next(app_handle: &tauri::AppHandle) {
    use tauri::Emitter;

    let (status, should_paste) = {
        let mut stack = match PASTE_STACK.lock() {
            Ok(s) => s,
            Err(_) => return,
        };

        if !matches!(stack.mode, StackMode::Active) {
            (build_status(&stack), false)
        } else {
            if stack.pointer >= stack.items.len() {
                stack.mode = if stack.items.is_empty() {
                    StackMode::Idle
                } else {
                    StackMode::Completed
                };
                (build_status(&stack), false)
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
                    eprintln!(
                        "[PasteStack] Failed to set clipboard for item {}, skipping",
                        stack.pointer
                    );
                }

                stack.pointer += 1;
                let done = stack.pointer >= stack.items.len();
                if done {
                    stack.mode = StackMode::Completed;
                }

                let status = build_status(&stack);
                (status, clipboard_ok)
            }
        }
    };

    // Simulate Ctrl+V paste (only if clipboard was set successfully)
    if should_paste {
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(50));
            crate::quick_paste_window::restore_target_window();
            std::thread::sleep(std::time::Duration::from_millis(60));
            simulate_paste();
        });
    }

    // Emit status update to indicator window
    let _ = app_handle.emit("stack-update", &status);

    if matches!(status.mode, StackMode::Completed) {
        let _ = app_handle.emit("stack-complete", &status);
    }
}

// ── Tauri Commands ──────────────────────────────────────

#[tauri::command]
pub fn stack_start(
    app: tauri::AppHandle,
    clip_ids: Vec<String>,
    db: tauri::State<'_, std::sync::Arc<Database>>,
) -> Result<StackStatus, String> {
    use tauri::Emitter;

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
        stack.mode = StackMode::Active;
    }

    // Close the quick paste popup
    crate::quick_paste_window::close_popup(&app);
    crate::quick_paste_window::restore_target_window();

    ensure_indicator_window(&app);

    // 1-indexed: display_pointer=1 means "ready to paste item 1"
    let status = StackStatus {
        active: true,
        pointer: 0,
        total,
        display_pointer: 1,
        mode: StackMode::Active,
        can_resume: false,
        can_restart: true,
    };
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
        if !matches!(stack.mode, StackMode::Active) {
            return;
        }
        stack.pointer = stack.pointer.saturating_sub(1);
        build_status(&stack)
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
    use tauri::Emitter;

    let status = {
        let mut stack = PASTE_STACK.lock().map_err(|e| e.to_string())?;
        if stack.items.is_empty() {
            stack.pointer = 0;
            stack.mode = StackMode::Idle;
        } else {
            stack.mode = StackMode::Paused;
        }
        build_status(&stack)
    };

    ensure_indicator_window(&app);
    let _ = app.emit("stack-update", &status);

    Ok(())
}

#[tauri::command]
pub fn stack_resume(app: tauri::AppHandle) -> Result<StackStatus, String> {
    use tauri::Emitter;

    let status = {
        let mut stack = PASTE_STACK.lock().map_err(|e| e.to_string())?;
        if !matches!(stack.mode, StackMode::Paused) || stack.items.is_empty() {
            return Err("Stack is not paused".to_string());
        }
        stack.mode = StackMode::Active;
        build_status(&stack)
    };

    ensure_indicator_window(&app);
    let _ = app.emit("stack-update", &status);
    Ok(status)
}

#[tauri::command]
pub fn stack_restart(app: tauri::AppHandle) -> Result<StackStatus, String> {
    use tauri::Emitter;

    let status = {
        let mut stack = PASTE_STACK.lock().map_err(|e| e.to_string())?;
        if stack.items.is_empty() {
            return Err("Stack is empty".to_string());
        }
        stack.pointer = 0;
        stack.mode = StackMode::Active;
        build_status(&stack)
    };

    ensure_indicator_window(&app);
    let _ = app.emit("stack-update", &status);
    Ok(status)
}

#[tauri::command]
pub fn stack_dismiss(app: tauri::AppHandle) -> Result<(), String> {
    use tauri::Manager;

    {
        let mut stack = PASTE_STACK.lock().map_err(|e| e.to_string())?;
        stack.items.clear();
        stack.pointer = 0;
        stack.mode = StackMode::Idle;
    }

    if let Some(win) = app.get_webview_window("stack-indicator") {
        let _ = win.close();
    }

    Ok(())
}

#[tauri::command]
pub fn stack_status() -> Result<StackStatus, String> {
    let stack = PASTE_STACK.lock().map_err(|e| e.to_string())?;
    Ok(build_status(&stack))
}

// ── Tests ───────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    static TEST_LOCK: Lazy<Mutex<()>> = Lazy::new(|| Mutex::new(()));

    fn reset_stack() {
        let mut stack = PASTE_STACK.lock().unwrap();
        stack.items.clear();
        stack.pointer = 0;
        stack.mode = StackMode::Idle;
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
        stack.mode = StackMode::Active;
    }

    #[test]
    fn test_inactive_by_default() {
        let _guard = TEST_LOCK.lock().unwrap();
        reset_stack();
        assert!(!is_active());
    }

    #[test]
    fn test_start_makes_active() {
        let _guard = TEST_LOCK.lock().unwrap();
        reset_stack();
        setup_stack(3);
        assert!(is_active());
        let status = stack_status().unwrap();
        assert!(status.active);
        assert_eq!(status.pointer, 0);
        assert_eq!(status.total, 3);
        assert_eq!(status.display_pointer, 1);
        assert!(matches!(status.mode, StackMode::Active));
        assert!(!status.can_resume);
        assert!(status.can_restart);
    }

    #[test]
    fn test_pointer_advances() {
        let _guard = TEST_LOCK.lock().unwrap();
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
        assert!(matches!(status.mode, StackMode::Active));
    }

    #[test]
    fn test_prev_at_zero() {
        let _guard = TEST_LOCK.lock().unwrap();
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
        assert!(matches!(status.mode, StackMode::Active));
    }

    #[test]
    fn test_prev_decrements() {
        let _guard = TEST_LOCK.lock().unwrap();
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
        assert!(matches!(status.mode, StackMode::Active));
    }

    #[test]
    fn test_complete_at_end() {
        let _guard = TEST_LOCK.lock().unwrap();
        reset_stack();
        setup_stack(2);
        {
            let mut stack = PASTE_STACK.lock().unwrap();
            stack.pointer = 2; // past end
            stack.mode = StackMode::Completed;
        }
        let status = stack_status().unwrap();
        assert!(!status.active);
        assert_eq!(status.display_pointer, 2);
        assert!(matches!(status.mode, StackMode::Completed));
        assert!(status.can_restart);
    }

    #[test]
    fn test_cancel_pauses() {
        let _guard = TEST_LOCK.lock().unwrap();
        reset_stack();
        setup_stack(3);
        {
            let mut stack = PASTE_STACK.lock().unwrap();
            stack.mode = StackMode::Paused;
        }
        let status = stack_status().unwrap();
        assert_eq!(status.total, 3);
        assert!(!status.active);
        assert!(matches!(status.mode, StackMode::Paused));
        assert!(status.can_resume);
        assert!(status.can_restart);
    }

    #[test]
    fn test_idle_status_has_no_actions() {
        let _guard = TEST_LOCK.lock().unwrap();
        reset_stack();
        let status = stack_status().unwrap();
        assert!(matches!(status.mode, StackMode::Idle));
        assert_eq!(status.display_pointer, 0);
        assert!(!status.can_resume);
        assert!(!status.can_restart);
    }
}
