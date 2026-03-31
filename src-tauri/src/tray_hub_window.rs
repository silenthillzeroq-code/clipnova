//! Tray Hub popup window for custom right-click tray actions.
//! Uses a reusable show/hide window so the menu feels instant.

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};

use tauri::{Emitter, Manager, PhysicalPosition, Rect, WebviewUrl};

static TRAY_HUB_OPEN: AtomicBool = AtomicBool::new(false);
static FOCUS_GEN: AtomicU64 = AtomicU64::new(0);

const TRAY_HUB_WIDTH: f64 = 360.0;
const TRAY_HUB_HEIGHT: f64 = 520.0;

pub fn toggle_popup(app_handle: &tauri::AppHandle, position: PhysicalPosition<f64>, rect: Rect) {
    if TRAY_HUB_OPEN.load(Ordering::SeqCst) {
        close_popup(app_handle);
    } else {
        open_popup(app_handle, position, rect);
    }
}

pub fn is_popup_open() -> bool {
    TRAY_HUB_OPEN.load(Ordering::SeqCst)
}

pub fn close_popup(app_handle: &tauri::AppHandle) {
    TRAY_HUB_OPEN.store(false, Ordering::SeqCst);
    if let Some(window) = app_handle.get_webview_window("tray-hub") {
        let _ = window.hide();
    }
}

pub fn open_popup(app_handle: &tauri::AppHandle, position: PhysicalPosition<f64>, rect: Rect) {
    let cursor_x = position.x.round() as i32;
    let cursor_y = position.y.round() as i32;
    let (sx, sy, sw, sh, scale) = get_work_area(cursor_x, cursor_y);

    let popup_w = (TRAY_HUB_WIDTH * scale) as i32;
    let popup_h = (TRAY_HUB_HEIGHT * scale) as i32;

    let rect_position = rect.position.to_physical::<i32>(scale);
    let rect_size = rect.size.to_physical::<i32>(scale);
    let anchor_left = rect_position.x;
    let anchor_top = rect_position.y;
    let anchor_right = anchor_left + rect_size.width as i32;
    let anchor_bottom = anchor_top + rect_size.height as i32;

    let mut x = anchor_right - popup_w;
    let mut y = anchor_top - popup_h - 8;

    if y < sy {
        y = anchor_bottom + 8;
    }

    if y + popup_h > sy + sh {
        y = sy + sh - popup_h - 8;
    }
    if x < sx {
        x = sx + 8;
    }
    if x + popup_w > sx + sw {
        x = sx + sw - popup_w - 8;
    }

    let logical_x = x as f64 / scale;
    let logical_y = y as f64 / scale;

    if let Some(window) = app_handle.get_webview_window("tray-hub") {
        let _ = window.set_position(tauri::Position::Logical(tauri::LogicalPosition::new(
            logical_x, logical_y,
        )));
        let _ = window.show();
        let _ = window.set_focus();
        TRAY_HUB_OPEN.store(true, Ordering::SeqCst);
        let _ = window.emit("tray-hub:open", ());
        start_focus_monitor(app_handle);
        return;
    }

    let popup = tauri::WebviewWindowBuilder::new(
        app_handle,
        "tray-hub",
        WebviewUrl::App("index.html".into()),
    )
    .title("Tray Hub")
    .inner_size(TRAY_HUB_WIDTH, TRAY_HUB_HEIGHT)
    .position(logical_x, logical_y)
    .decorations(false)
    .transparent(true)
    .always_on_top(true)
    .skip_taskbar(true)
    .resizable(false)
    .focused(true)
    .visible(false)
    .build();

    match popup {
        Ok(window) => {
            TRAY_HUB_OPEN.store(true, Ordering::SeqCst);
            let _ = window.emit("tray-hub:open", ());

            let event_app = app_handle.clone();
            window.on_window_event(move |event| match event {
                tauri::WindowEvent::Focused(false) => close_popup(&event_app),
                tauri::WindowEvent::Destroyed => {
                    TRAY_HUB_OPEN.store(false, Ordering::SeqCst);
                }
                _ => {}
            });

            let window_clone = window.clone();
            let monitor_app = app_handle.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(80));
                let _ = window_clone.show();
                let _ = window_clone.set_focus();
                start_focus_monitor(&monitor_app);
            });
        }
        Err(error) => {
            eprintln!("[Clipnova] Failed to create tray hub window: {}", error);
        }
    }
}

fn start_focus_monitor(app_handle: &tauri::AppHandle) {
    let gen = FOCUS_GEN.fetch_add(1, Ordering::SeqCst) + 1;
    let app = app_handle.clone();

    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(160));

        let tray_hwnd = {
            let Some(window) = app.get_webview_window("tray-hub") else {
                return;
            };
            match window.hwnd() {
                Ok(hwnd) => hwnd.0 as isize,
                Err(_) => return,
            }
        };

        loop {
            std::thread::sleep(std::time::Duration::from_millis(100));

            if !TRAY_HUB_OPEN.load(Ordering::SeqCst) {
                return;
            }
            if FOCUS_GEN.load(Ordering::SeqCst) != gen {
                return;
            }

            #[cfg(target_os = "windows")]
            {
                extern "system" {
                    fn GetForegroundWindow() -> isize;
                }

                let fg = unsafe { GetForegroundWindow() };
                if fg != tray_hwnd && fg != 0 {
                    close_popup(&app);
                    return;
                }
            }
        }
    });
}

fn get_work_area(x: i32, y: i32) -> (i32, i32, i32, i32, f64) {
    #[cfg(target_os = "windows")]
    {
        #[repr(C)]
        #[derive(Default)]
        struct RectRaw {
            left: i32,
            top: i32,
            right: i32,
            bottom: i32,
        }

        #[repr(C)]
        struct PointRaw {
            x: i32,
            y: i32,
        }

        #[repr(C)]
        struct MonitorInfo {
            cb_size: u32,
            rc_monitor: RectRaw,
            rc_work: RectRaw,
            dw_flags: u32,
        }

        extern "system" {
            fn MonitorFromPoint(pt: PointRaw, dw_flags: u32) -> isize;
            fn GetMonitorInfoW(h_monitor: isize, lpmi: *mut MonitorInfo) -> i32;
            fn LoadLibraryW(name: *const u16) -> isize;
            fn GetProcAddress(module: isize, name: *const u8) -> *const ();
        }

        type GetDpiForMonitorFn = unsafe extern "system" fn(
            h_monitor: isize,
            dpi_type: u32,
            dpi_x: *mut u32,
            dpi_y: *mut u32,
        ) -> i32;

        const MONITOR_DEFAULTTONEAREST: u32 = 2;

        unsafe {
            let monitor = MonitorFromPoint(PointRaw { x, y }, MONITOR_DEFAULTTONEAREST);
            if monitor != 0 {
                let mut info = MonitorInfo {
                    cb_size: std::mem::size_of::<MonitorInfo>() as u32,
                    rc_monitor: RectRaw::default(),
                    rc_work: RectRaw::default(),
                    dw_flags: 0,
                };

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
                        let mut dpi_x = 96u32;
                        let mut dpi_y = 96u32;
                        if get_dpi(monitor, 0, &mut dpi_x, &mut dpi_y) == 0 {
                            scale = dpi_x as f64 / 96.0;
                        }
                    }
                }

                if GetMonitorInfoW(monitor, &mut info) != 0 {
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

        (0, 0, 1920, 1080, 1.0)
    }
    #[cfg(not(target_os = "windows"))]
    {
        (0, 0, 1920, 1080, 1.0)
    }
}
