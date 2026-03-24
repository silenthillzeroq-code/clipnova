//! Web Page Viewer — embedded child WebView commands.
//!
//! Uses Tauri's unstable multiwebview API to embed a browser
//! inside the main window's right panel.

use std::sync::Mutex;
use tauri::{webview::WebviewBuilder, LogicalPosition, LogicalSize, Manager, WebviewUrl};

/// Label used for the embedded web-viewer webview.
const WV_LABEL: &str = "web-viewer";

/// Store the current URL so the frontend can query it.
static CURRENT_URL: Mutex<String> = Mutex::new(String::new());

// ── open ──────────────────────────────────────────────────

/// Create (or re-use) the embedded web-viewer child webview.
#[tauri::command]
pub fn open_web_viewer(
    app: tauri::AppHandle,
    url: String,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
) -> Result<(), String> {
    // Validate URL
    let parsed: tauri::Url = url.parse().map_err(|e| format!("Invalid URL: {e}"))?;

    // If web-viewer already exists, just navigate it
    if let Some(wv) = app.get_webview(WV_LABEL) {
        let _ = wv.navigate(parsed);
        let _ = wv.set_position(LogicalPosition::new(x, y));
        let _ = wv.set_size(LogicalSize::new(w, h));
        if let Ok(mut u) = CURRENT_URL.lock() {
            *u = url;
        }
        return Ok(());
    }

    // Get the main window to add child webview
    let main_window = app
        .get_window("main")
        .ok_or("Main window not found")?;

    let builder = WebviewBuilder::new(WV_LABEL, WebviewUrl::External(parsed))
        .auto_resize();

    main_window
        .add_child(
            builder,
            LogicalPosition::new(x, y),
            LogicalSize::new(w, h),
        )
        .map_err(|e| format!("Failed to create web viewer: {e}"))?;

    if let Ok(mut u) = CURRENT_URL.lock() {
        *u = url;
    }

    Ok(())
}

// ── close ─────────────────────────────────────────────────

/// Destroy the embedded web-viewer webview.
#[tauri::command]
pub fn close_web_viewer(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(wv) = app.get_webview(WV_LABEL) {
        wv.close().map_err(|e| format!("Failed to close: {e}"))?;
    }
    if let Ok(mut u) = CURRENT_URL.lock() {
        u.clear();
    }
    Ok(())
}

// ── navigate ──────────────────────────────────────────────

/// Navigate the web viewer: "back", "forward", "reload".
#[tauri::command]
pub fn web_viewer_navigate(app: tauri::AppHandle, direction: String) -> Result<(), String> {
    let wv = app
        .get_webview(WV_LABEL)
        .ok_or("Web viewer not open")?;

    match direction.as_str() {
        "back" => {
            wv.eval("history.back()")
                .map_err(|e| format!("back failed: {e}"))?;
        }
        "forward" => {
            wv.eval("history.forward()")
                .map_err(|e| format!("forward failed: {e}"))?;
        }
        "reload" => {
            wv.eval("location.reload()")
                .map_err(|e| format!("reload failed: {e}"))?;
        }
        _ => return Err(format!("Unknown direction: {direction}")),
    }

    Ok(())
}

// ── load url ──────────────────────────────────────────────

/// Navigate the web viewer to a new URL.
#[tauri::command]
pub fn web_viewer_load_url(app: tauri::AppHandle, url: String) -> Result<(), String> {
    let parsed: tauri::Url = url.parse().map_err(|e| format!("Invalid URL: {e}"))?;
    let wv = app
        .get_webview(WV_LABEL)
        .ok_or("Web viewer not open")?;
    wv.navigate(parsed)
        .map_err(|e| format!("Navigation failed: {e}"))?;
    if let Ok(mut u) = CURRENT_URL.lock() {
        *u = url;
    }
    Ok(())
}

// ── inject CSS ────────────────────────────────────────────

/// Inject CSS into the currently loaded page in the web viewer.
#[tauri::command]
pub fn inject_web_viewer_css(app: tauri::AppHandle, css: String) -> Result<(), String> {
    let wv = app
        .get_webview(WV_LABEL)
        .ok_or("Web viewer not open")?;

    // Remove any previously injected ClipNova style, then inject new one
    let js = format!(
        r#"
        (function() {{
            var old = document.getElementById('clipnova-injected-css');
            if (old) old.remove();
            var s = document.createElement('style');
            s.id = 'clipnova-injected-css';
            s.textContent = {};
            document.head.appendChild(s);
        }})();
        "#,
        serde_json::to_string(&css).unwrap_or_else(|_| "''".to_string())
    );

    wv.eval(&js)
        .map_err(|e| format!("CSS injection failed: {e}"))?;

    Ok(())
}

// ── clear injected CSS ────────────────────────────────────

/// Remove any previously injected CSS from the web viewer.
#[tauri::command]
pub fn clear_web_viewer_css(app: tauri::AppHandle) -> Result<(), String> {
    let wv = app
        .get_webview(WV_LABEL)
        .ok_or("Web viewer not open")?;

    wv.eval(
        "var el = document.getElementById('clipnova-injected-css'); if (el) el.remove();"
    )
    .map_err(|e| format!("Clear CSS failed: {e}"))?;

    Ok(())
}

// ── resize ────────────────────────────────────────────────

/// Reposition/resize the embedded web viewer.
#[tauri::command]
pub fn resize_web_viewer(app: tauri::AppHandle, x: f64, y: f64, w: f64, h: f64) -> Result<(), String> {
    let wv = app
        .get_webview(WV_LABEL)
        .ok_or("Web viewer not open")?;
    wv.set_position(LogicalPosition::new(x, y))
        .map_err(|e| format!("set_position: {e}"))?;
    wv.set_size(LogicalSize::new(w, h))
        .map_err(|e| format!("set_size: {e}"))?;
    Ok(())
}

// ── zoom ───────────────────────────────────────────────

/// Set the zoom level of the web viewer page (1.0 = 100%).
#[tauri::command]
pub fn web_viewer_set_zoom(app: tauri::AppHandle, level: f64) -> Result<(), String> {
    let wv = app
        .get_webview(WV_LABEL)
        .ok_or("Web viewer not open")?;

    let js = format!(
        "document.body.style.zoom = '{}%';",
        (level * 100.0).round()
    );
    wv.eval(&js)
        .map_err(|e| format!("zoom failed: {e}"))?;
    Ok(())
}

// ── print ──────────────────────────────────────────────

/// Trigger the browser print dialog in the web viewer.
#[tauri::command]
pub fn web_viewer_print(app: tauri::AppHandle) -> Result<(), String> {
    let wv = app
        .get_webview(WV_LABEL)
        .ok_or("Web viewer not open")?;

    wv.eval("window.print()")
        .map_err(|e| format!("print failed: {e}"))?;
    Ok(())
}

// ── get URL ───────────────────────────────────────────

/// Get the current URL of the web viewer via the Webview API.
#[tauri::command]
pub fn web_viewer_get_url(app: tauri::AppHandle) -> Result<String, String> {
    let wv = app
        .get_webview(WV_LABEL)
        .ok_or("Web viewer not open")?;

    let url = wv.url().map_err(|e| format!("get url failed: {e}"))?;
    Ok(url.to_string())
}

// ── copy selection → clip ─────────────────────────────

/// Copy the currently selected text in the web viewer to the system clipboard.
/// The existing clipboard monitor will pick it up with the WebViewer's URL context.
#[tauri::command]
pub fn web_viewer_copy_selection(app: tauri::AppHandle) -> Result<(), String> {
    let wv = app
        .get_webview(WV_LABEL)
        .ok_or("Web viewer not open")?;

    wv.eval("document.execCommand('copy')")
        .map_err(|e| format!("copy failed: {e}"))?;
    Ok(())
}

