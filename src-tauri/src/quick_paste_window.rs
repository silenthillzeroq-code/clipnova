//! Quick Paste Popup Window — Win+V replacement
//! A compact floating window near the cursor for instant clipboard paste.
//! Uses show/hide pattern (not create/destroy) for instant popup appearance.

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Emitter, Manager, WebviewUrl};

static POPUP_OPEN: AtomicBool = AtomicBool::new(false);

const POPUP_WIDTH: f64 = 450.0;
const POPUP_HEIGHT: f64 = 500.0;

/// Toggle the quick paste popup open/closed (called from lib.rs shortcut handler)
pub fn toggle_popup(app_handle: &tauri::AppHandle) {
    if POPUP_OPEN.load(Ordering::SeqCst) {
        close_popup(app_handle);
    } else {
        open_popup(app_handle);
    }
}

pub fn open_popup(app_handle: &tauri::AppHandle) {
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
        });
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

                // Listen for window blur (focus lost) → close
                let app_clone = app_handle.clone();
                window.on_window_event(move |event| {
                    match event {
                        tauri::WindowEvent::Focused(false) => {
                            close_popup(&app_clone);
                        }
                        tauri::WindowEvent::Destroyed => {
                            // Sync state if window is destroyed externally
                            POPUP_OPEN.store(false, Ordering::SeqCst);
                        }
                        _ => {}
                    }
                });

                // Show window after a brief delay for React to mount
                let w2 = window.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(120));
                    let _ = w2.show();
                    let _ = w2.set_focus();
                    // Focus the search input in the webview
                    let _ = w2.eval("document.querySelector('.qp-search')?.focus()");
                });
            }
            Err(e) => {
                eprintln!("[Clipnova] Failed to create quick paste window: {}", e);
            }
        }
    }
}

pub fn close_popup(app_handle: &tauri::AppHandle) {
    POPUP_OPEN.store(false, Ordering::SeqCst);
    if let Some(window) = app_handle.get_webview_window("quickpaste") {
        // Hide instead of close — so we can reuse it instantly next time
        let _ = window.hide();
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
            SendInput(4, inputs.as_ptr(), std::mem::size_of::<INPUT>() as i32);
        }
    }
}
