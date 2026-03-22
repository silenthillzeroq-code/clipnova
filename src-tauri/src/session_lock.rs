use crate::database::Database;
use std::sync::Arc;

/// Configuration for clear-on-lock behavior
#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
pub struct ClearOnLockConfig {
    pub enabled: bool,
    pub clear_clipboard: bool,
    pub clear_history: bool,
}

impl Default for ClearOnLockConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            clear_clipboard: true,
            clear_history: false,
        }
    }
}

pub fn load_config(app_data_dir: &std::path::Path) -> ClearOnLockConfig {
    let path = app_data_dir.join("clear_on_lock.json");
    if let Ok(data) = std::fs::read_to_string(&path) {
        serde_json::from_str(&data).unwrap_or_default()
    } else {
        ClearOnLockConfig::default()
    }
}

pub fn save_config(
    config: &ClearOnLockConfig,
    app_data_dir: &std::path::Path,
) -> Result<(), String> {
    let path = app_data_dir.join("clear_on_lock.json");
    let json = serde_json::to_string_pretty(config).map_err(|e| e.to_string())?;
    std::fs::write(&path, json).map_err(|e| e.to_string())
}

// WTS constants (avoid needing Win32_System_RemoteDesktop feature)
#[cfg(target_os = "windows")]
const NOTIFY_FOR_THIS_SESSION: u32 = 0;

#[cfg(target_os = "windows")]
extern "system" {
    fn WTSRegisterSessionNotification(
        hwnd: windows_sys::Win32::Foundation::HWND,
        flags: u32,
    ) -> i32;
}

/// Start a background thread that listens for Windows session lock events.
#[cfg(target_os = "windows")]
pub fn start_lock_listener(app: tauri::AppHandle, db: Arc<Database>) {
    use windows_sys::Win32::UI::WindowsAndMessaging::*;

    std::thread::spawn(move || {
        unsafe {
            let class_name: Vec<u16> = "ClipnovaLockListener\0".encode_utf16().collect();
            let wc = WNDCLASSW {
                lpfnWndProc: Some(lock_wnd_proc),
                lpszClassName: class_name.as_ptr(),
                hInstance: std::ptr::null_mut(),
                style: 0,
                cbClsExtra: 0,
                cbWndExtra: 0,
                hIcon: std::ptr::null_mut(),
                hCursor: std::ptr::null_mut(),
                hbrBackground: std::ptr::null_mut(),
                lpszMenuName: std::ptr::null(),
            };
            RegisterClassW(&wc);

            let hwnd = CreateWindowExW(
                0,
                class_name.as_ptr(),
                class_name.as_ptr(),
                0,
                0,
                0,
                0,
                0,
                HWND_MESSAGE,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null(),
            );

            if hwnd.is_null() {
                eprintln!("[Clipnova] Failed to create lock listener window");
                return;
            }

            // Register for session notifications
            WTSRegisterSessionNotification(hwnd, NOTIFY_FOR_THIS_SESSION);

            // Store context in thread-local storage
            LOCK_LISTENER_APP.with(|cell| cell.replace(Some(app)));
            LOCK_LISTENER_DB.with(|cell| cell.replace(Some(db)));

            // Message loop
            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0 {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
    });
}

#[cfg(not(target_os = "windows"))]
pub fn start_lock_listener(_app: tauri::AppHandle, _db: Arc<Database>) {
    // No-op on non-Windows platforms
}

#[cfg(target_os = "windows")]
thread_local! {
    static LOCK_LISTENER_APP: std::cell::RefCell<Option<tauri::AppHandle>> = std::cell::RefCell::new(None);
    static LOCK_LISTENER_DB: std::cell::RefCell<Option<Arc<Database>>> = std::cell::RefCell::new(None);
}

#[cfg(target_os = "windows")]
unsafe extern "system" fn lock_wnd_proc(
    hwnd: windows_sys::Win32::Foundation::HWND,
    msg: u32,
    wparam: windows_sys::Win32::Foundation::WPARAM,
    lparam: windows_sys::Win32::Foundation::LPARAM,
) -> windows_sys::Win32::Foundation::LRESULT {
    use windows_sys::Win32::UI::WindowsAndMessaging::DefWindowProcW;

    const WM_WTSSESSION_CHANGE: u32 = 0x02B1;
    const WTS_SESSION_LOCK: usize = 0x7;

    if msg == WM_WTSSESSION_CHANGE && wparam == WTS_SESSION_LOCK {
        handle_session_lock();
    }

    DefWindowProcW(hwnd, msg, wparam, lparam)
}

#[cfg(target_os = "windows")]
fn handle_session_lock() {
    use tauri::Manager;

    LOCK_LISTENER_APP.with(|cell| {
        if let Some(ref app) = *cell.borrow() {
            let app_data_dir = match app.path().app_data_dir() {
                Ok(d) => d,
                Err(_) => return,
            };
            let config = load_config(&app_data_dir);
            if !config.enabled {
                return;
            }

            // Clear system clipboard
            if config.clear_clipboard {
                if let Ok(mut clipboard) = arboard::Clipboard::new() {
                    let _ = clipboard.set_text("");
                }
            }

            // Clear clip history from DB
            if config.clear_history {
                LOCK_LISTENER_DB.with(|db_cell| {
                    if let Some(ref db) = *db_cell.borrow() {
                        let _ = db.clear_history(None);
                    }
                });
            }

            eprintln!(
                "[Clipnova] Session locked — clipboard cleared (clear_history={})",
                config.clear_history
            );
        }
    });
}
