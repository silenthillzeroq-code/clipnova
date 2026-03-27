//! Web Page Viewer — companion WebviewWindow approach.
//!
//! Creates a separate frameless WebviewWindow positioned over the right-panel area.
//! Uses the STABLE Tauri 2 API — any external URL works.
//! The companion window shows/hides with the main window.

use std::sync::Mutex;
use tauri::{Manager, WebviewUrl, LogicalPosition, LogicalSize};

/// Label used for the web-viewer companion window.
const WV_LABEL: &str = "web-viewer";

/// Store the current URL.
static CURRENT_URL: Mutex<String> = Mutex::new(String::new());

// ── open ──────────────────────────────────────────────────

/// Create (or navigate) the web-viewer companion window.
/// x, y, w, h are the spacer div's bounding rect in CSS px (viewport-relative).
#[tauri::command]
pub fn open_web_viewer(
    app: tauri::AppHandle,
    url: String,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
) -> Result<(), String> {
    let parsed: tauri::Url = url.parse().map_err(|e| format!("Invalid URL: {e}"))?;

    // If viewer window already exists, just navigate & reposition.
    if let Some(wv_win) = app.get_webview_window(WV_LABEL) {
        eprintln!("[WebViewer] reusing window, navigating to {url}");
        let _ = wv_win.navigate(parsed);
        reposition_to_main(&app, &wv_win, x, y, w, h);
        if let Ok(mut u) = CURRENT_URL.lock() {
            *u = url;
        }
        let _ = wv_win.show();
        let _ = wv_win.set_focus();
        return Ok(());
    }

    // Get the main window to compute absolute position.
    let main_window = app.get_window("main").ok_or("Main window not found")?;
    let main_pos = main_window.outer_position()
        .map_err(|e| format!("outer_position: {e}"))?;
    let scale = main_window.scale_factor().unwrap_or(1.0);

    // Convert viewport-relative CSS px -> absolute logical px
    let abs_x = main_pos.x as f64 / scale + x;
    let abs_y = main_pos.y as f64 / scale + y;

    eprintln!(
        "[WebViewer] creating window at logical ({abs_x:.0}, {abs_y:.0}) size ({w:.0}x{h:.0}) for {url}"
    );

    let wv_win = tauri::WebviewWindowBuilder::new(
        &app,
        WV_LABEL,
        WebviewUrl::External(parsed),
    )
    .title("ClipNova WebViewer")
    .inner_size(w, h)
    .position(abs_x, abs_y)
    .decorations(false)
    .resizable(false)
    .skip_taskbar(true)
    .always_on_top(false)
    .visible(true)
    .focused(false)
    .build()
    .map_err(|e| format!("Failed to create viewer window: {e}"))?;

    // Listen for main window events to sync visibility
    let app_handle = app.clone();
    let wv_label = WV_LABEL.to_string();
    if let Some(main_win) = app.get_window("main") {
        main_win.on_window_event(move |event| {
            let Some(wv) = app_handle.get_webview_window(&wv_label) else { return };
            match event {
                tauri::WindowEvent::Focused(true) => {
                    // Main window got focus — show and bring companion forward
                    let _ = wv.show();
                }
                tauri::WindowEvent::Focused(false) => {
                    // Main window lost focus — hide companion (unless it has focus)
                    // Small delay to avoid hiding when user clicks the companion itself
                }
                tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_) => {
                    // Main window moved/resized — companion needs repositioning
                    // (handled by frontend ResizeObserver via resize_web_viewer)
                }
                tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed => {
                    let _ = wv.close();
                }
                _ => {}
            }
        });
    }

    eprintln!("[WebViewer] companion window created");

    if let Ok(mut u) = CURRENT_URL.lock() {
        *u = url;
    }

    // Bring main window to front, then companion on top of it
    if let Some(main_win) = app.get_window("main") {
        let _ = main_win.set_focus();
    }
    let _ = wv_win.set_focus();

    Ok(())
}

/// Repositions the companion window relative to the main window.
fn reposition_to_main(
    app: &tauri::AppHandle,
    wv_win: &tauri::WebviewWindow,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
) {
    if let Some(main_win) = app.get_window("main") {
        if let Ok(main_pos) = main_win.outer_position() {
            let scale = main_win.scale_factor().unwrap_or(1.0);
            let abs_x = main_pos.x as f64 / scale + x;
            let abs_y = main_pos.y as f64 / scale + y;
            let _ = wv_win.set_position(LogicalPosition::new(abs_x, abs_y));
            let _ = wv_win.set_size(LogicalSize::new(w, h));
        }
    }
}

// ── close ─────────────────────────────────────────────────

#[tauri::command]
pub fn close_web_viewer(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(wv_win) = app.get_webview_window(WV_LABEL) {
        eprintln!("[WebViewer] closing companion window");
        let _ = wv_win.close();
    }
    if let Ok(mut u) = CURRENT_URL.lock() {
        u.clear();
    }
    Ok(())
}

// ── navigate ──────────────────────────────────────────────

#[tauri::command]
pub fn web_viewer_navigate(app: tauri::AppHandle, direction: String) -> Result<(), String> {
    let wv = app.get_webview_window(WV_LABEL).ok_or("Web viewer not open")?;
    match direction.as_str() {
        "back" => { wv.eval("history.back()").map_err(|e| format!("{e}"))?; }
        "forward" => { wv.eval("history.forward()").map_err(|e| format!("{e}"))?; }
        "reload" => { wv.eval("location.reload()").map_err(|e| format!("{e}"))?; }
        _ => return Err(format!("Unknown direction: {direction}")),
    }
    Ok(())
}

// ── load url ──────────────────────────────────────────────

#[tauri::command]
pub fn web_viewer_load_url(app: tauri::AppHandle, url: String) -> Result<(), String> {
    let parsed: tauri::Url = url.parse().map_err(|e| format!("Invalid URL: {e}"))?;
    let wv = app.get_webview_window(WV_LABEL).ok_or("Web viewer not open")?;
    eprintln!("[WebViewer] navigating to {url}");
    wv.navigate(parsed).map_err(|e| format!("navigate: {e}"))?;
    if let Ok(mut u) = CURRENT_URL.lock() {
        *u = url;
    }
    Ok(())
}

// ── resize ────────────────────────────────────────────────

#[tauri::command]
pub fn resize_web_viewer(app: tauri::AppHandle, x: f64, y: f64, w: f64, h: f64) -> Result<(), String> {
    let wv = app.get_webview_window(WV_LABEL).ok_or("Web viewer not open")?;
    reposition_to_main(&app, &wv, x, y, w, h);
    Ok(())
}

// ── inject CSS ────────────────────────────────────────────

#[tauri::command]
pub fn inject_web_viewer_css(app: tauri::AppHandle, css: String) -> Result<(), String> {
    let wv = app.get_webview_window(WV_LABEL).ok_or("Web viewer not open")?;
    let js = format!(
        r#"(function(){{var o=document.getElementById('clipnova-injected-css');if(o)o.remove();var s=document.createElement('style');s.id='clipnova-injected-css';s.textContent={};document.head.appendChild(s)}})();"#,
        serde_json::to_string(&css).unwrap_or_else(|_| "''".to_string())
    );
    wv.eval(&js).map_err(|e| format!("CSS inject: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn clear_web_viewer_css(app: tauri::AppHandle) -> Result<(), String> {
    let wv = app.get_webview_window(WV_LABEL).ok_or("Web viewer not open")?;
    wv.eval("var el=document.getElementById('clipnova-injected-css');if(el)el.remove();")
        .map_err(|e| format!("Clear CSS: {e}"))?;
    Ok(())
}

// ── zoom ──────────────────────────────────────────────────

#[tauri::command]
pub fn web_viewer_set_zoom(app: tauri::AppHandle, level: f64) -> Result<(), String> {
    let wv = app.get_webview_window(WV_LABEL).ok_or("Web viewer not open")?;
    let js = format!("document.body.style.zoom='{}%';", (level * 100.0).round());
    wv.eval(&js).map_err(|e| format!("zoom: {e}"))?;
    Ok(())
}

// ── print ─────────────────────────────────────────────────

#[tauri::command]
pub fn web_viewer_print(app: tauri::AppHandle) -> Result<(), String> {
    let wv = app.get_webview_window(WV_LABEL).ok_or("Web viewer not open")?;
    wv.eval("window.print()").map_err(|e| format!("print: {e}"))?;
    Ok(())
}

// ── get URL ───────────────────────────────────────────────

#[tauri::command]
pub fn web_viewer_get_url(app: tauri::AppHandle) -> Result<String, String> {
    let wv = app.get_webview_window(WV_LABEL).ok_or("Web viewer not open")?;
    let url = wv.url().map_err(|e| format!("get url: {e}"))?;
    Ok(url.to_string())
}

// ── copy selection ────────────────────────────────────────

#[tauri::command]
pub fn web_viewer_copy_selection(app: tauri::AppHandle) -> Result<(), String> {
    let wv = app.get_webview_window(WV_LABEL).ok_or("Web viewer not open")?;
    wv.eval("document.execCommand('copy')").map_err(|e| format!("copy: {e}"))?;
    Ok(())
}
