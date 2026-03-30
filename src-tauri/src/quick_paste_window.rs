//! Quick Paste Popup Window — Win+V replacement
//! A compact floating window near the cursor for instant clipboard paste.
//! Uses show/hide pattern (not create/destroy) for instant popup appearance.

use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU64, Ordering};
use tauri::{Emitter, Manager, WebviewUrl};

static POPUP_OPEN: AtomicBool = AtomicBool::new(false);
/// Generation counter — incremented each time the popup is opened.
/// Focus monitor threads compare their generation to this; if they differ
/// (a newer open happened), the old monitor exits.
static FOCUS_GEN: AtomicU64 = AtomicU64::new(0);
/// When true, blur events are ignored so the window stays open during drag-and-drop.
static DRAG_IN_PROGRESS: AtomicBool = AtomicBool::new(false);
/// HWND of the external window that had focus right before QuickPaste opened.
static LAST_TARGET_HWND: AtomicIsize = AtomicIsize::new(0);

const POPUP_WIDTH: f64 = 450.0;
const POPUP_HEIGHT: f64 = 500.0;

/// Set drag mode on/off. While active, blur-to-close is suppressed.
pub fn set_drag_mode(active: bool) {
    DRAG_IN_PROGRESS.store(active, Ordering::SeqCst);
}

/// Toggle the quick paste popup open/closed (called from lib.rs shortcut handler)
pub fn toggle_popup(app_handle: &tauri::AppHandle) {
    if POPUP_OPEN.load(Ordering::SeqCst) {
        close_popup(app_handle);
    } else {
        open_popup(app_handle);
    }
}

pub fn open_popup(app_handle: &tauri::AppHandle) {
    // Reset drag mode on every open
    DRAG_IN_PROGRESS.store(false, Ordering::SeqCst);
    remember_target_window(app_handle);

    // Get cursor position and screen bounds (all in physical pixels)
    let (cx, cy) = get_cursor_position();
    let (sx, sy, sw, sh, scale) = get_work_area(cx, cy);

    // Physical popup size (POPUP_WIDTH/HEIGHT are logical, scale up for clamping)
    let popup_w = (POPUP_WIDTH * scale) as i32;
    let popup_h = (POPUP_HEIGHT * scale) as i32;

    let mut x = cx - popup_w / 2; // Center on cursor
    let mut y = cy - popup_h - 10; // Above cursor

    // If popup would go above screen, show below cursor instead
    if y < sy {
        y = cy + 20;
    }

    // Clamp to work area bounds (all physical pixels)
    if x + popup_w > sx + sw {
        x = sx + sw - popup_w - 8;
    }
    if x < sx {
        x = sx + 8;
    }
    if y + popup_h > sy + sh {
        y = sy + sh - popup_h - 8;
    }

    // Convert physical pixels to logical for the builder's .position()
    let logical_x = x as f64 / scale;
    let logical_y = y as f64 / scale;

    // Try to reuse existing window (instant show) or create new one
    if let Some(window) = app_handle.get_webview_window("quickpaste") {
        // Window exists — just reposition, show, and focus
        let _ = window.set_position(tauri::Position::Logical(tauri::LogicalPosition::new(
            logical_x, logical_y,
        )));
        let _ = window.show();
        let _ = window.set_focus();
        POPUP_OPEN.store(true, Ordering::SeqCst);
        // Tell React to refresh data and focus search
        let _ = window.emit("quickpaste:open", ());
        // Force webview focus after a tiny delay (Windows needs this)
        let w2 = window.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(50));
            let _ = w2.set_focus();
            let _ = w2.eval("document.querySelector('.qp-search')?.focus()");
            release_modifier_keys();
        });
        // Start focus monitor for blur-to-close
        start_focus_monitor(app_handle);
    } else {
        // First launch — create the window (will be reused after this)
        let popup = tauri::WebviewWindowBuilder::new(
            app_handle,
            "quickpaste",
            WebviewUrl::App("index.html".into()),
        )
        .title("Quick Paste")
        .inner_size(POPUP_WIDTH, POPUP_HEIGHT)
        .position(logical_x, logical_y)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .focused(true)
        .visible(false) // Start hidden — show after React mounts
        .build();

        match popup {
            Ok(window) => {
                POPUP_OPEN.store(true, Ordering::SeqCst);
                let _ = window.emit("quickpaste:open", ());

                // Listen for window blur (focus lost) → close (unless drag is in progress)
                let app_clone = app_handle.clone();
                window.on_window_event(move |event| {
                    match event {
                        tauri::WindowEvent::Focused(false) => {
                            // Skip close when user is dragging a clip to an external app
                            if !DRAG_IN_PROGRESS.load(Ordering::SeqCst) {
                                close_popup(&app_clone);
                            }
                        }
                        tauri::WindowEvent::Destroyed => {
                            // Sync state if window is destroyed externally
                            POPUP_OPEN.store(false, Ordering::SeqCst);
                            DRAG_IN_PROGRESS.store(false, Ordering::SeqCst);
                        }
                        _ => {}
                    }
                });

                // Show window after a brief delay for React to mount
                let w2 = window.clone();
                let app_c = app_handle.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(120));
                    let _ = w2.show();
                    let _ = w2.set_focus();
                    // Focus the search input in the webview
                    let _ = w2.eval("document.querySelector('.qp-search')?.focus()");
                    release_modifier_keys();
                    // Start focus monitor for blur-to-close
                    start_focus_monitor(&app_c);
                });
            }
            Err(e) => {
                eprintln!("[Clipnova] Failed to create quick paste window: {}", e);
            }
        }
    }
}

/// Polls GetForegroundWindow every 100ms. If the foreground window is no longer
/// the QuickPaste window (i.e., the user clicked elsewhere), close the popup.
/// Uses FOCUS_GEN so that only the latest monitor thread stays active.
fn start_focus_monitor(app_handle: &tauri::AppHandle) {
    let gen = FOCUS_GEN.fetch_add(1, Ordering::SeqCst) + 1;
    let app = app_handle.clone();

    std::thread::spawn(move || {
        // Wait for the window to actually gain focus
        std::thread::sleep(std::time::Duration::from_millis(200));

        // Get the QuickPaste window HWND
        let qp_hwnd = {
            let Some(win) = app.get_webview_window("quickpaste") else {
                return;
            };
            match win.hwnd() {
                Ok(h) => h.0 as isize,
                Err(_) => return,
            }
        };

        loop {
            std::thread::sleep(std::time::Duration::from_millis(100));

            // Exit if popup was closed or a newer monitor took over
            if !POPUP_OPEN.load(Ordering::SeqCst) {
                return;
            }
            if FOCUS_GEN.load(Ordering::SeqCst) != gen {
                return;
            }

            // Check if QuickPaste still has foreground focus
            #[cfg(target_os = "windows")]
            {
                extern "system" {
                    fn GetForegroundWindow() -> isize;
                }
                let fg = unsafe { GetForegroundWindow() };
                if fg != qp_hwnd && fg != 0 {
                    // Skip if drag is in progress
                    if DRAG_IN_PROGRESS.load(Ordering::SeqCst) {
                        continue;
                    }
                    close_popup(&app);
                    return;
                }
            }
        }
    });
}

pub fn close_popup(app_handle: &tauri::AppHandle) {
    POPUP_OPEN.store(false, Ordering::SeqCst);
    DRAG_IN_PROGRESS.store(false, Ordering::SeqCst);
    if let Some(window) = app_handle.get_webview_window("quickpaste") {
        // Hide instead of close — so we can reuse it instantly next time
        let _ = window.hide();
    }
}

#[cfg(target_os = "windows")]
fn get_window_hwnd(app_handle: &tauri::AppHandle, label: &str) -> Option<isize> {
    app_handle
        .get_webview_window(label)
        .and_then(|window| window.hwnd().ok().map(|hwnd| hwnd.0 as isize))
}

#[cfg(target_os = "windows")]
fn is_clipnova_window(app_handle: &tauri::AppHandle, hwnd: isize) -> bool {
    ["main", "quickpaste", "tray-hub", "stack-indicator"]
        .iter()
        .filter_map(|label| get_window_hwnd(app_handle, label))
        .any(|known| known == hwnd)
}

pub fn remember_target_window(app_handle: &tauri::AppHandle) {
    #[cfg(target_os = "windows")]
    {
        let hwnd = crate::clipboard::get_foreground_hwnd();
        if hwnd != 0 && !is_clipnova_window(app_handle, hwnd) {
            LAST_TARGET_HWND.store(hwnd, Ordering::SeqCst);
        }
    }
}

pub fn restore_target_window() {
    #[cfg(target_os = "windows")]
    {
        extern "system" {
            fn IsWindow(hwnd: isize) -> i32;
            fn IsIconic(hwnd: isize) -> i32;
            fn ShowWindow(hwnd: isize, n_cmd_show: i32) -> i32;
            fn BringWindowToTop(hwnd: isize) -> i32;
            fn SetForegroundWindow(hwnd: isize) -> i32;
        }

        const SW_SHOW: i32 = 5;
        const SW_RESTORE: i32 = 9;

        let hwnd = LAST_TARGET_HWND.load(Ordering::SeqCst);
        if hwnd == 0 {
            return;
        }

        unsafe {
            if IsWindow(hwnd) == 0 {
                LAST_TARGET_HWND.store(0, Ordering::SeqCst);
                return;
            }

            if IsIconic(hwnd) != 0 {
                let _ = ShowWindow(hwnd, SW_RESTORE);
            } else {
                let _ = ShowWindow(hwnd, SW_SHOW);
            }

            let _ = BringWindowToTop(hwnd);
            let _ = SetForegroundWindow(hwnd);
        }
    }
}

/// Get current cursor position using Windows API (returns physical pixels)
fn get_cursor_position() -> (i32, i32) {
    #[cfg(target_os = "windows")]
    {
        #[repr(C)]
        struct POINT {
            x: i32,
            y: i32,
        }
        extern "system" {
            fn GetCursorPos(lp: *mut POINT) -> i32;
        }
        unsafe {
            let mut pt = POINT { x: 0, y: 0 };
            GetCursorPos(&mut pt);
            (pt.x, pt.y)
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        (100, 100)
    }
}

/// Get the work area (usable screen rect excluding taskbar) and DPI scale factor
/// for the monitor at the given point. All coordinates are in physical pixels.
fn get_work_area(x: i32, y: i32) -> (i32, i32, i32, i32, f64) {
    #[cfg(target_os = "windows")]
    {
        #[repr(C)]
        #[derive(Default)]
        struct RECT {
            left: i32,
            top: i32,
            right: i32,
            bottom: i32,
        }

        #[repr(C)]
        struct POINT {
            x: i32,
            y: i32,
        }

        #[repr(C)]
        struct MONITORINFO {
            cb_size: u32,
            rc_monitor: RECT,
            rc_work: RECT,
            dw_flags: u32,
        }

        extern "system" {
            fn MonitorFromPoint(pt: POINT, dw_flags: u32) -> isize;
            fn GetMonitorInfoW(h_monitor: isize, lpmi: *mut MONITORINFO) -> i32;
        }

        // GetDpiForMonitor from Shcore.dll — dynamically loaded for compatibility
        type GetDpiForMonitorFn = unsafe extern "system" fn(
            h_monitor: isize,
            dpi_type: u32,
            dpi_x: *mut u32,
            dpi_y: *mut u32,
        ) -> i32;

        extern "system" {
            fn LoadLibraryW(name: *const u16) -> isize;
            fn GetProcAddress(module: isize, name: *const u8) -> *const ();
        }

        const MONITOR_DEFAULTTONEAREST: u32 = 2;

        unsafe {
            let pt = POINT { x, y };
            let monitor = MonitorFromPoint(pt, MONITOR_DEFAULTTONEAREST);
            if monitor != 0 {
                let mut info = MONITORINFO {
                    cb_size: std::mem::size_of::<MONITORINFO>() as u32,
                    rc_monitor: RECT::default(),
                    rc_work: RECT::default(),
                    dw_flags: 0,
                };

                let has_work_area = GetMonitorInfoW(monitor, &mut info) != 0;

                // Get DPI scale factor via dynamic loading of Shcore.dll
                let mut scale = 1.0_f64;
                let shcore_name: [u16; 11] = [
                    b'S' as u16,
                    b'h' as u16,
                    b'c' as u16,
                    b'o' as u16,
                    b'r' as u16,
                    b'e' as u16,
                    b'.' as u16,
                    b'd' as u16,
                    b'l' as u16,
                    b'l' as u16,
                    0,
                ];
                let shcore = LoadLibraryW(shcore_name.as_ptr());
                if shcore != 0 {
                    let proc = GetProcAddress(shcore, b"GetDpiForMonitor\0".as_ptr());
                    if !proc.is_null() {
                        let get_dpi: GetDpiForMonitorFn = std::mem::transmute(proc);
                        let mut dpi_x: u32 = 96;
                        let mut dpi_y: u32 = 96;
                        if get_dpi(monitor, 0, &mut dpi_x, &mut dpi_y) == 0 {
                            scale = dpi_x as f64 / 96.0;
                        }
                    }
                }

                if has_work_area {
                    let wa = &info.rc_work;
                    return (
                        wa.left,
                        wa.top,
                        wa.right - wa.left,
                        wa.bottom - wa.top,
                        scale,
                    );
                }
            }
        }
        // Fallback
        (0, 0, 1920, 1080, 1.0)
    }
    #[cfg(not(target_os = "windows"))]
    {
        (0, 0, 1920, 1080, 1.0)
    }
}

/// Simulate Ctrl+V keypress to paste into the active application
pub fn simulate_paste() {
    #[cfg(target_os = "windows")]
    {
        const INPUT_KEYBOARD: u32 = 1;
        const KEYEVENTF_KEYUP: u32 = 0x0002;
        const VK_CONTROL: u16 = 0x11;
        const VK_V: u16 = 0x56;

        #[repr(C)]
        struct KEYBDINPUT {
            w_vk: u16,
            w_scan: u16,
            dw_flags: u32,
            time: u32,
            dw_extra_info: usize,
        }

        #[repr(C)]
        struct INPUT {
            input_type: u32,
            ki: KEYBDINPUT,
            _padding: [u8; 8],
        }

        extern "system" {
            fn SendInput(c_inputs: u32, p_inputs: *const INPUT, cb_size: i32) -> u32;
        }

        release_modifier_keys();

        let inputs = [
            // Ctrl down
            INPUT {
                input_type: INPUT_KEYBOARD,
                ki: KEYBDINPUT {
                    w_vk: VK_CONTROL,
                    w_scan: 0,
                    dw_flags: 0,
                    time: 0,
                    dw_extra_info: 0,
                },
                _padding: [0u8; 8],
            },
            // V down
            INPUT {
                input_type: INPUT_KEYBOARD,
                ki: KEYBDINPUT {
                    w_vk: VK_V,
                    w_scan: 0,
                    dw_flags: 0,
                    time: 0,
                    dw_extra_info: 0,
                },
                _padding: [0u8; 8],
            },
            // V up
            INPUT {
                input_type: INPUT_KEYBOARD,
                ki: KEYBDINPUT {
                    w_vk: VK_V,
                    w_scan: 0,
                    dw_flags: KEYEVENTF_KEYUP,
                    time: 0,
                    dw_extra_info: 0,
                },
                _padding: [0u8; 8],
            },
            // Ctrl up
            INPUT {
                input_type: INPUT_KEYBOARD,
                ki: KEYBDINPUT {
                    w_vk: VK_CONTROL,
                    w_scan: 0,
                    dw_flags: KEYEVENTF_KEYUP,
                    time: 0,
                    dw_extra_info: 0,
                },
                _padding: [0u8; 8],
            },
        ];

        unsafe {
            let sent = SendInput(4, inputs.as_ptr(), std::mem::size_of::<INPUT>() as i32);
            if sent != 4 {
                eprintln!("[Clipnova] simulate_paste sent {} keyboard events", sent);
            }
        }

        release_modifier_keys();
    }
}

#[cfg(target_os = "windows")]
pub fn release_modifier_keys() {
    const INPUT_KEYBOARD: u32 = 1;
    const KEYEVENTF_KEYUP: u32 = 0x0002;
    const VK_CONTROL: u16 = 0x11;
    const VK_SHIFT: u16 = 0x10;
    const VK_MENU: u16 = 0x12;
    const VK_LWIN: u16 = 0x5B;
    const VK_RWIN: u16 = 0x5C;

    #[repr(C)]
    struct KEYBDINPUT {
        w_vk: u16,
        w_scan: u16,
        dw_flags: u32,
        time: u32,
        dw_extra_info: usize,
    }

    #[repr(C)]
    struct INPUT {
        input_type: u32,
        ki: KEYBDINPUT,
        _padding: [u8; 8],
    }

    extern "system" {
        fn SendInput(c_inputs: u32, p_inputs: *const INPUT, cb_size: i32) -> u32;
    }

    let release_key = |vk: u16| INPUT {
        input_type: INPUT_KEYBOARD,
        ki: KEYBDINPUT {
            w_vk: vk,
            w_scan: 0,
            dw_flags: KEYEVENTF_KEYUP,
            time: 0,
            dw_extra_info: 0,
        },
        _padding: [0u8; 8],
    };

    let inputs = [
        release_key(VK_CONTROL),
        release_key(VK_SHIFT),
        release_key(VK_MENU),
        release_key(VK_LWIN),
        release_key(VK_RWIN),
    ];

    unsafe {
        let _ = SendInput(
            inputs.len() as u32,
            inputs.as_ptr(),
            std::mem::size_of::<INPUT>() as i32,
        );
    }
}

#[cfg(not(target_os = "windows"))]
pub fn release_modifier_keys() {}
