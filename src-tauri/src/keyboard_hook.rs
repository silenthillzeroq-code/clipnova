//! Win+V keyboard hook — intercepts the Win+V system shortcut and redirects
//! it to open ClipNova's QuickPaste popup instead of Windows Clipboard History.
//!
//! Uses a low-level keyboard hook (WH_KEYBOARD_LL) which sees keystrokes
//! before the Shell processes them, allowing us to suppress the Win+V key pair
//! while leaving the Win modifier state untouched.
//!
//! IMPORTANT: The hook callback must return within ~300ms (LowLevelHooksTimeout).
//! If it takes longer, Windows silently removes the hook. Therefore, we NEVER
//! call heavy operations (Tauri window management, IPC) from the callback.
//! Instead, we spawn a detached thread to open the popup asynchronously.
//!
//! Also provides registry helpers to disable Windows Clipboard History.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;

static HOOK_ACTIVE: AtomicBool = AtomicBool::new(false);
static APP_HANDLE: OnceLock<tauri::AppHandle> = OnceLock::new();

#[cfg(target_os = "windows")]
mod win {
    use super::*;
    use std::ffi::c_void;
    use std::sync::atomic::{AtomicPtr, AtomicU32};
    use windows_sys::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
    use windows_sys::Win32::System::Threading::GetCurrentThreadId;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CallNextHookEx, PostThreadMessageW, SetWindowsHookExW, UnhookWindowsHookEx,
        KBDLLHOOKSTRUCT, WH_KEYBOARD_LL, WM_KEYDOWN, WM_KEYUP, WM_QUIT, WM_SYSKEYDOWN, WM_SYSKEYUP,
    };

    const VK_LWIN: i32 = 0x5B;
    const VK_RWIN: i32 = 0x5C;
    const VK_V: u32 = 0x56;

    static HOOK_HANDLE: AtomicPtr<c_void> = AtomicPtr::new(std::ptr::null_mut());
    static HOOK_THREAD_ID: AtomicU32 = AtomicU32::new(0);
    static HOTKEY_REGISTERED: AtomicBool = AtomicBool::new(false);
    /// Set after we eat Win+V so we also eat the corresponding V key release.
    /// We intentionally do NOT swallow Win key release events because that can
    /// leave the OS behaving as if the Win key is still held down.
    static SUPPRESS_V_KEYUP: AtomicBool = AtomicBool::new(false);

    /// Check if either Win key is currently physically held down.
    /// Uses GetAsyncKeyState which queries the hardware state directly,
    /// avoiding the fragile manual tracking that can get out of sync.
    fn is_win_key_held() -> bool {
        unsafe { GetAsyncKeyState(VK_LWIN) < 0 || GetAsyncKeyState(VK_RWIN) < 0 }
    }

    fn trigger_quickpaste_async() {
        if let Some(app) = APP_HANDLE.get() {
            let app = app.clone();
            std::thread::spawn(move || {
                if crate::paste_stack::is_active() {
                    crate::paste_stack::do_stack_next(&app);
                } else {
                    crate::quick_paste_window::open_popup(&app);
                }
            });
        }
    }

    unsafe extern "system" fn ll_keyboard_proc(
        n_code: i32,
        w_param: WPARAM,
        l_param: LPARAM,
    ) -> LRESULT {
        if n_code >= 0 {
            let kb = &*(l_param as *const KBDLLHOOKSTRUCT);
            let vk = kb.vkCode;
            let msg = w_param as u32;

            // Eat the matching V key release after we handled Win+V so no stray
            // keyup reaches the foreground application.
            if vk == VK_V
                && (msg == WM_KEYUP || msg == WM_SYSKEYUP)
                && SUPPRESS_V_KEYUP.swap(false, Ordering::SeqCst)
            {
                return 1;
            }

            // Reset the suppression marker if a different key starts a new sequence.
            if vk != VK_V
                && vk != VK_LWIN as u32
                && vk != VK_RWIN as u32
                && (msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN)
            {
                SUPPRESS_V_KEYUP.store(false, Ordering::SeqCst);
            }

            // --- Intercept Win+V ---
            // Prefer the registered WM_HOTKEY path when available because Windows
            // then treats Win+V as a real hotkey instead of a lone Win tap.
            // The low-level hook only acts as a fallback when RegisterHotKey
            // could not claim the combination.
            if vk == VK_V
                && (msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN)
                && is_win_key_held()
                && HOOK_ACTIVE.load(Ordering::SeqCst)
            {
                if HOTKEY_REGISTERED.load(Ordering::SeqCst) {
                    return CallNextHookEx(std::ptr::null_mut(), n_code, w_param, l_param);
                }

                // Swallow the Win+V key pair, but let the actual Win release
                // propagate normally so Windows never ends up with a "stuck" Win state.
                SUPPRESS_V_KEYUP.store(true, Ordering::SeqCst);

                // CRITICAL: Do NOT call open_popup() here!
                // The LL hook callback must return within ~300ms or Windows
                // will silently remove the hook. Tauri window operations
                // (show, position, focus, JS eval) can easily exceed that.
                // Instead, fire-and-forget on a new thread.
                trigger_quickpaste_async();
                // Eat the keystroke — do not pass to next hook
                return 1;
            }
        }

        CallNextHookEx(std::ptr::null_mut(), n_code, w_param, l_param)
    }

    pub fn install_hook(app: &tauri::AppHandle) -> Result<(), String> {
        if !HOOK_HANDLE.load(Ordering::SeqCst).is_null() {
            // Already installed — just re-enable
            HOOK_ACTIVE.store(true, Ordering::SeqCst);
            return Ok(());
        }

        let _ = APP_HANDLE.set(app.clone());

        // Install the hook on a dedicated thread with its own message pump.
        // The thread MUST keep running and pumping messages for the hook to stay alive.
        std::thread::Builder::new()
            .name("clipnova-keyboard-hook".into())
            .spawn(|| unsafe {
                HOOK_THREAD_ID.store(GetCurrentThreadId(), Ordering::SeqCst);

                let hook = SetWindowsHookExW(
                    WH_KEYBOARD_LL,
                    Some(ll_keyboard_proc),
                    std::ptr::null_mut(), // hMod is ignored for WH_KEYBOARD_LL
                    0,
                );
                if hook.is_null() {
                    HOOK_THREAD_ID.store(0, Ordering::SeqCst);
                    eprintln!("[keyboard_hook] Failed to install WH_KEYBOARD_LL hook");
                    return;
                }
                HOOK_HANDLE.store(hook, Ordering::SeqCst);
                HOOK_ACTIVE.store(true, Ordering::SeqCst);
                eprintln!("[keyboard_hook] WH_KEYBOARD_LL hook installed (Win+V → ClipNova)");

                // Also register Win+V as a global hotkey.
                // This is the reliable way to claim Win+key combos on Windows.
                // DisabledHotkeys=V in registry makes Explorer not register its
                // own Win+V, so our RegisterHotKey call succeeds.
                const HOTKEY_ID_WIN_V: i32 = 0x0001;
                const MOD_WIN: u32 = 0x0008;
                const MOD_NOREPEAT: u32 = 0x4000;
                const VK_V_U32: u32 = 0x56;
                extern "system" {
                    fn RegisterHotKey(hwnd: isize, id: i32, modifiers: u32, vk: u32) -> i32;
                    fn UnregisterHotKey(hwnd: isize, id: i32) -> i32;
                }
                let hot_ok = RegisterHotKey(
                    0, // NULL = thread hotkey
                    HOTKEY_ID_WIN_V,
                    MOD_WIN | MOD_NOREPEAT,
                    VK_V_U32,
                );
                if hot_ok != 0 {
                    HOTKEY_REGISTERED.store(true, Ordering::SeqCst);
                    eprintln!("[keyboard_hook] RegisterHotKey(Win+V) succeeded");
                } else {
                    HOTKEY_REGISTERED.store(false, Ordering::SeqCst);
                    eprintln!("[keyboard_hook] RegisterHotKey(Win+V) failed — restart PC to apply");
                }

                // Message pump — keeps the hook alive and receives WM_HOTKEY.
                // GetMessageW blocks until a message arrives, so this
                // loop is idle-friendly (no CPU spin).
                const WM_HOTKEY: u32 = 0x0312;
                let mut msg: windows_sys::Win32::UI::WindowsAndMessaging::MSG = std::mem::zeroed();
                loop {
                    let ret = windows_sys::Win32::UI::WindowsAndMessaging::GetMessageW(
                        &mut msg,
                        std::ptr::null_mut(),
                        0,
                        0,
                    );
                    if ret <= 0 {
                        break;
                    }

                    // Handle our registered Win+V hotkey
                    if msg.message == WM_HOTKEY && msg.wParam as i32 == HOTKEY_ID_WIN_V {
                        trigger_quickpaste_async();
                        continue; // Don't dispatch — we handled it
                    }

                    windows_sys::Win32::UI::WindowsAndMessaging::TranslateMessage(&msg);
                    windows_sys::Win32::UI::WindowsAndMessaging::DispatchMessageW(&msg);
                }

                // Clean up
                UnregisterHotKey(0, HOTKEY_ID_WIN_V);
                HOTKEY_REGISTERED.store(false, Ordering::SeqCst);
                let handle = HOOK_HANDLE.swap(std::ptr::null_mut(), Ordering::SeqCst);
                if !handle.is_null() {
                    UnhookWindowsHookEx(handle);
                }
                HOOK_THREAD_ID.store(0, Ordering::SeqCst);
                HOOK_ACTIVE.store(false, Ordering::SeqCst);
                eprintln!("[keyboard_hook] Message pump exited, hook removed");
            })
            .map_err(|e| format!("Failed to spawn hook thread: {}", e))?;

        Ok(())
    }

    pub fn uninstall_hook() {
        HOOK_ACTIVE.store(false, Ordering::SeqCst);
        HOTKEY_REGISTERED.store(false, Ordering::SeqCst);
        let thread_id = HOOK_THREAD_ID.load(Ordering::SeqCst);
        if thread_id != 0 {
            unsafe {
                let _ = PostThreadMessageW(thread_id, WM_QUIT, 0, 0);
            }
            eprintln!("[keyboard_hook] Win+V hook shutdown requested");
            return;
        }

        let handle = HOOK_HANDLE.swap(std::ptr::null_mut(), Ordering::SeqCst);
        if !handle.is_null() {
            unsafe {
                UnhookWindowsHookEx(handle);
            }
            eprintln!("[keyboard_hook] WH_KEYBOARD_LL hook removed");
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod win {
    pub fn install_hook(_app: &tauri::AppHandle) -> Result<(), String> {
        Err("Win+V hook is only supported on Windows".to_string())
    }
    pub fn uninstall_hook() {}
}

/// Install the low-level keyboard hook to capture Win+V.
pub fn install_win_v_hook(app: &tauri::AppHandle) -> Result<(), String> {
    win::install_hook(app)
}

/// Remove the low-level keyboard hook.
pub fn uninstall_win_v_hook() {
    win::uninstall_hook();
}

pub fn is_win_v_hook_active() -> bool {
    HOOK_ACTIVE.load(Ordering::SeqCst)
}

/// Disable or enable Windows built-in Clipboard History via the registry.
/// Sets `HKCU\Software\Microsoft\Clipboard\EnableClipboardHistory` to 0 or 1.
/// Also manages `HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced\DisabledHotkeys`
/// to suppress the Shell's Win+V hotkey entirely (prevents the "enable clipboard?" panel).
#[cfg(target_os = "windows")]
pub fn set_windows_clipboard_history(enabled: bool) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    const CREATE_NO_WINDOW: u32 = 0x08000000;
    let value = if enabled { "1" } else { "0" };

    // 1. Set EnableClipboardHistory
    let output = Command::new("reg")
        .args([
            "add",
            r"HKCU\Software\Microsoft\Clipboard",
            "/v",
            "EnableClipboardHistory",
            "/t",
            "REG_DWORD",
            "/d",
            value,
            "/f",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Failed to run reg command: {}", e))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("Registry update failed: {}", stderr.trim()));
    }

    // 2. Manage DisabledHotkeys — add or remove 'V' to/from the Explorer hotkey blacklist.
    // This prevents the Shell from handling Win+V at all (avoids the "enable clipboard?" popup).
    if !enabled {
        // Read current value
        let query = Command::new("reg")
            .args([
                "query",
                r"HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced",
                "/v",
                "DisabledHotkeys",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output();

        let mut current = String::new();
        if let Ok(ref o) = query {
            if o.status.success() {
                let stdout = String::from_utf8_lossy(&o.stdout);
                // Extract value after REG_SZ
                if let Some(idx) = stdout.find("REG_SZ") {
                    current = stdout[idx + 6..].trim().to_string();
                }
            }
        }

        if !current.contains('V') {
            let new_val = format!("{}V", current);
            let _ = Command::new("reg")
                .args([
                    "add",
                    r"HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced",
                    "/v",
                    "DisabledHotkeys",
                    "/t",
                    "REG_SZ",
                    "/d",
                    &new_val,
                    "/f",
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
            eprintln!("[keyboard_hook] DisabledHotkeys updated: '{}'", new_val);
        }
    } else {
        // Re-enable: remove 'V' from DisabledHotkeys
        let query = Command::new("reg")
            .args([
                "query",
                r"HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced",
                "/v",
                "DisabledHotkeys",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output();

        if let Ok(ref o) = query {
            if o.status.success() {
                let stdout = String::from_utf8_lossy(&o.stdout);
                if let Some(idx) = stdout.find("REG_SZ") {
                    let current = stdout[idx + 6..].trim();
                    let cleaned: String = current.chars().filter(|c| *c != 'V').collect();
                    if cleaned != current {
                        let _ = Command::new("reg")
                            .args([
                                "add",
                                r"HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced",
                                "/v",
                                "DisabledHotkeys",
                                "/t",
                                "REG_SZ",
                                "/d",
                                &cleaned,
                                "/f",
                            ])
                            .creation_flags(CREATE_NO_WINDOW)
                            .output();
                        eprintln!("[keyboard_hook] DisabledHotkeys cleaned: '{}'", cleaned);
                    }
                }
            }
        }
    }

    eprintln!(
        "[keyboard_hook] Windows Clipboard History {}",
        if enabled { "enabled" } else { "disabled" }
    );
    Ok(())
}

#[cfg(not(target_os = "windows"))]
pub fn set_windows_clipboard_history(_enabled: bool) -> Result<(), String> {
    Err("Windows Clipboard History control is only supported on Windows".to_string())
}

/// Read the current state of the Windows Clipboard History registry key.
#[cfg(target_os = "windows")]
pub fn is_windows_clipboard_history_enabled() -> bool {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    const CREATE_NO_WINDOW: u32 = 0x08000000;
    let output = Command::new("reg")
        .args([
            "query",
            r"HKCU\Software\Microsoft\Clipboard",
            "/v",
            "EnableClipboardHistory",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    match output {
        Ok(o) if o.status.success() => {
            let stdout = String::from_utf8_lossy(&o.stdout);
            !stdout.contains("0x0")
        }
        _ => true,
    }
}

#[cfg(not(target_os = "windows"))]
pub fn is_windows_clipboard_history_enabled() -> bool {
    false
}

/// Restart Windows Explorer to apply registry changes (DisabledHotkeys).
/// Kills explorer.exe gracefully and waits for it to respawn.
#[cfg(target_os = "windows")]
pub fn restart_explorer() -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    const CREATE_NO_WINDOW: u32 = 0x08000000;

    let kill = Command::new("taskkill")
        .args(["/f", "/im", "explorer.exe"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Failed to stop explorer: {}", e))?;

    if !kill.status.success() {
        eprintln!(
            "[keyboard_hook] taskkill explorer warning: {}",
            String::from_utf8_lossy(&kill.stderr)
        );
    }

    // Wait briefly, then start explorer again
    std::thread::sleep(std::time::Duration::from_millis(800));

    let _ = Command::new("cmd")
        .args(["/c", "start", "explorer.exe"])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| format!("Failed to restart explorer: {}", e))?;

    eprintln!("[keyboard_hook] Explorer restarted to apply registry changes");
    Ok(())
}

#[cfg(not(target_os = "windows"))]
pub fn restart_explorer() -> Result<(), String> {
    Err("Explorer restart is only supported on Windows".to_string())
}
