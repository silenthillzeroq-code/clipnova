use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Modifiers, Shortcut};

pub const ACTION_TOGGLE_MAIN_WINDOW: &str = "toggle_main_window";
pub const ACTION_OPEN_HOME: &str = "open_home";
pub const ACTION_OPEN_SEARCH: &str = "open_search";
pub const ACTION_SHOW_QUICKPASTE: &str = "show_quickpaste";
pub const ACTION_PASTE_PLAIN_TEXT: &str = "paste_plain_text";
pub const ACTION_PASTE_STACK_NEXT: &str = "paste_stack_next";
pub const ACTION_PASTE_STACK_PREVIOUS: &str = "paste_stack_previous";
pub const ACTION_PASTE_STACK_CANCEL: &str = "paste_stack_cancel";
pub const ACTION_PASTE_STACK_RESUME: &str = "paste_stack_resume";
pub const ACTION_PASTE_STACK_RESTART: &str = "paste_stack_restart";
pub const ACTION_PASTE_STACK_DISMISS: &str = "paste_stack_dismiss";
pub const ACTION_OPEN_NOTES: &str = "open_notes";
pub const ACTION_OPEN_COMPOSE: &str = "open_compose";
pub const ACTION_OPEN_TOOLS: &str = "open_tools";
pub const ACTION_OPEN_SETTINGS: &str = "open_settings";
pub const ACTION_OPEN_SETTINGS_APPEARANCE: &str = "open_settings_appearance";
pub const ACTION_OPEN_SETTINGS_LANGUAGE: &str = "open_settings_language";
pub const ACTION_OPEN_SETTINGS_AI: &str = "open_settings_ai";
pub const ACTION_OPEN_SETTINGS_SECURITY: &str = "open_settings_security";
pub const ACTION_OPEN_SETTINGS_HOTKEYS: &str = "open_settings_hotkeys";
pub const ACTION_OPEN_SETTINGS_STORAGE: &str = "open_settings_storage";
pub const ACTION_OPEN_SETTINGS_UPDATES: &str = "open_settings_updates";
pub const ACTION_OPEN_SETTINGS_SYNC: &str = "open_settings_sync";
pub const ACTION_OPEN_SETTINGS_EXCLUDED_APPS: &str = "open_settings_excluded_apps";
pub const ACTION_OPEN_SETTINGS_COLLECTIONS: &str = "open_settings_collections";
pub const ACTION_OPEN_SETTINGS_EXTENSION: &str = "open_settings_extension";
pub const ACTION_OPEN_STATS: &str = "open_stats";
pub const ACTION_OPEN_COLLECTIONS: &str = "open_collections";
pub const ACTION_OPEN_VAULT: &str = "open_vault";
pub const ACTION_TOGGLE_MONITORING: &str = "toggle_monitoring";
const RETIRED_STACK_ACTIONS: [&str; 6] = [
    ACTION_PASTE_STACK_NEXT,
    ACTION_PASTE_STACK_PREVIOUS,
    ACTION_PASTE_STACK_CANCEL,
    ACTION_PASTE_STACK_RESUME,
    ACTION_PASTE_STACK_RESTART,
    ACTION_PASTE_STACK_DISMISS,
];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct HotkeyBindingConfig {
    pub enabled: bool,
    pub modifiers: Vec<String>,
    pub key: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct HotkeyConfig {
    pub bindings: BTreeMap<String, HotkeyBindingConfig>,
}

#[derive(Default)]
pub struct HotkeyRegistry(pub Mutex<HashMap<u32, String>>);

#[derive(Deserialize)]
struct LegacyHotkeyConfig {
    modifiers: Vec<String>,
    key: String,
}

fn binding(enabled: bool, modifiers: &[&str], key: Option<&str>) -> HotkeyBindingConfig {
    HotkeyBindingConfig {
        enabled,
        modifiers: modifiers.iter().map(|part| (*part).to_string()).collect(),
        key: key.map(|part| part.to_string()),
    }
}

pub fn default_hotkey_config() -> HotkeyConfig {
    let bindings = [
        (
            ACTION_TOGGLE_MAIN_WINDOW,
            binding(true, &["Ctrl", "Shift"], Some("KeyA")),
        ),
        (ACTION_OPEN_HOME, binding(false, &[], None)),
        (ACTION_OPEN_SEARCH, binding(false, &[], None)),
        (
            ACTION_SHOW_QUICKPASTE,
            binding(true, &["Alt"], Some("KeyV")),
        ),
        (
            ACTION_PASTE_PLAIN_TEXT,
            binding(true, &["Alt", "Shift"], Some("KeyV")),
        ),
        (ACTION_PASTE_STACK_NEXT, binding(false, &[], None)),
        (ACTION_PASTE_STACK_PREVIOUS, binding(false, &[], None)),
        (ACTION_PASTE_STACK_CANCEL, binding(false, &[], None)),
        (ACTION_PASTE_STACK_RESUME, binding(false, &[], None)),
        (ACTION_PASTE_STACK_RESTART, binding(false, &[], None)),
        (ACTION_PASTE_STACK_DISMISS, binding(false, &[], None)),
        (ACTION_OPEN_NOTES, binding(false, &[], None)),
        (ACTION_OPEN_COMPOSE, binding(false, &[], None)),
        (ACTION_OPEN_TOOLS, binding(false, &[], None)),
        (ACTION_OPEN_SETTINGS, binding(false, &[], None)),
        (ACTION_OPEN_SETTINGS_APPEARANCE, binding(false, &[], None)),
        (ACTION_OPEN_SETTINGS_LANGUAGE, binding(false, &[], None)),
        (ACTION_OPEN_SETTINGS_AI, binding(false, &[], None)),
        (ACTION_OPEN_SETTINGS_SECURITY, binding(false, &[], None)),
        (ACTION_OPEN_SETTINGS_HOTKEYS, binding(false, &[], None)),
        (ACTION_OPEN_SETTINGS_STORAGE, binding(false, &[], None)),
        (ACTION_OPEN_SETTINGS_UPDATES, binding(false, &[], None)),
        (ACTION_OPEN_SETTINGS_SYNC, binding(false, &[], None)),
        (
            ACTION_OPEN_SETTINGS_EXCLUDED_APPS,
            binding(false, &[], None),
        ),
        (ACTION_OPEN_SETTINGS_COLLECTIONS, binding(false, &[], None)),
        (ACTION_OPEN_SETTINGS_EXTENSION, binding(false, &[], None)),
        (ACTION_OPEN_STATS, binding(false, &[], None)),
        (ACTION_OPEN_COLLECTIONS, binding(false, &[], None)),
        (ACTION_OPEN_VAULT, binding(false, &[], None)),
        (ACTION_TOGGLE_MONITORING, binding(false, &[], None)),
    ];

    HotkeyConfig {
        bindings: bindings
            .into_iter()
            .map(|(id, value)| (id.to_string(), value))
            .collect(),
    }
}

fn config_path(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    if !dir.exists() {
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    }
    Ok(dir.join("hotkey_config.json"))
}

fn normalize_modifier(modifier: &str) -> Option<&'static str> {
    match modifier.trim().to_ascii_lowercase().as_str() {
        "ctrl" | "control" => Some("Ctrl"),
        "shift" => Some("Shift"),
        "alt" => Some("Alt"),
        "meta" | "super" | "win" | "cmd" | "command" => Some("Meta"),
        _ => None,
    }
}

fn normalize_key(key: &str) -> Option<String> {
    let trimmed = key.trim();
    if trimmed.is_empty() {
        return None;
    }

    let upper = trimmed.to_ascii_uppercase();
    let normalized = match upper.as_str() {
        "A" => "KeyA",
        "B" => "KeyB",
        "C" => "KeyC",
        "D" => "KeyD",
        "E" => "KeyE",
        "F" => "KeyF",
        "G" => "KeyG",
        "H" => "KeyH",
        "I" => "KeyI",
        "J" => "KeyJ",
        "K" => "KeyK",
        "L" => "KeyL",
        "M" => "KeyM",
        "N" => "KeyN",
        "O" => "KeyO",
        "P" => "KeyP",
        "Q" => "KeyQ",
        "R" => "KeyR",
        "S" => "KeyS",
        "T" => "KeyT",
        "U" => "KeyU",
        "V" => "KeyV",
        "W" => "KeyW",
        "X" => "KeyX",
        "Y" => "KeyY",
        "Z" => "KeyZ",
        "0" | "DIGIT0" => "Digit0",
        "1" | "DIGIT1" => "Digit1",
        "2" | "DIGIT2" => "Digit2",
        "3" | "DIGIT3" => "Digit3",
        "4" | "DIGIT4" => "Digit4",
        "5" | "DIGIT5" => "Digit5",
        "6" | "DIGIT6" => "Digit6",
        "7" | "DIGIT7" => "Digit7",
        "8" | "DIGIT8" => "Digit8",
        "9" | "DIGIT9" => "Digit9",
        "F1" => "F1",
        "F2" => "F2",
        "F3" => "F3",
        "F4" => "F4",
        "F5" => "F5",
        "F6" => "F6",
        "F7" => "F7",
        "F8" => "F8",
        "F9" => "F9",
        "F10" => "F10",
        "F11" => "F11",
        "F12" => "F12",
        "SPACE" => "Space",
        "ENTER" => "Enter",
        "ESCAPE" | "ESC" => "Escape",
        "TAB" => "Tab",
        "BACKSPACE" => "Backspace",
        "DELETE" => "Delete",
        "INSERT" => "Insert",
        "HOME" => "Home",
        "END" => "End",
        "PAGEUP" => "PageUp",
        "PAGEDOWN" => "PageDown",
        "ARROWUP" | "UP" => "ArrowUp",
        "ARROWDOWN" | "DOWN" => "ArrowDown",
        "ARROWLEFT" | "LEFT" => "ArrowLeft",
        "ARROWRIGHT" | "RIGHT" => "ArrowRight",
        "MINUS" => "Minus",
        "EQUAL" => "Equal",
        "COMMA" => "Comma",
        "PERIOD" => "Period",
        "SLASH" => "Slash",
        "SEMICOLON" => "Semicolon",
        "QUOTE" => "Quote",
        "BRACKETLEFT" => "BracketLeft",
        "BRACKETRIGHT" => "BracketRight",
        "BACKSLASH" => "Backslash",
        "BACKQUOTE" => "Backquote",
        "NUMPAD0" => "Numpad0",
        "NUMPAD1" => "Numpad1",
        "NUMPAD2" => "Numpad2",
        "NUMPAD3" => "Numpad3",
        "NUMPAD4" => "Numpad4",
        "NUMPAD5" => "Numpad5",
        "NUMPAD6" => "Numpad6",
        "NUMPAD7" => "Numpad7",
        "NUMPAD8" => "Numpad8",
        "NUMPAD9" => "Numpad9",
        "NUMPADADD" => "NumpadAdd",
        "NUMPADSUBTRACT" => "NumpadSubtract",
        "NUMPADMULTIPLY" => "NumpadMultiply",
        "NUMPADDIVIDE" => "NumpadDivide",
        "NUMPADDECIMAL" => "NumpadDecimal",
        "NUMPADENTER" => "NumpadEnter",
        _ if trimmed.starts_with("Key")
            || trimmed.starts_with("Digit")
            || trimmed.starts_with("Arrow")
            || trimmed.starts_with("Numpad")
            || trimmed.starts_with("Bracket")
            || trimmed.starts_with("Page")
            || matches!(
                trimmed,
                "Space"
                    | "Enter"
                    | "Escape"
                    | "Tab"
                    | "Backspace"
                    | "Delete"
                    | "Insert"
                    | "Home"
                    | "End"
                    | "Minus"
                    | "Equal"
                    | "Comma"
                    | "Period"
                    | "Slash"
                    | "Semicolon"
                    | "Quote"
                    | "Backslash"
                    | "Backquote"
                    | "F1"
                    | "F2"
                    | "F3"
                    | "F4"
                    | "F5"
                    | "F6"
                    | "F7"
                    | "F8"
                    | "F9"
                    | "F10"
                    | "F11"
                    | "F12"
            ) =>
        {
            trimmed
        }
        _ => return None,
    };

    Some(normalized.to_string())
}

fn normalize_binding(binding: &HotkeyBindingConfig) -> HotkeyBindingConfig {
    let mut seen = HashSet::new();
    let modifiers = binding
        .modifiers
        .iter()
        .filter_map(|modifier| normalize_modifier(modifier))
        .filter(|modifier| seen.insert((*modifier).to_string()))
        .map(str::to_string)
        .collect::<Vec<_>>();

    let key = binding.key.as_deref().and_then(normalize_key);

    HotkeyBindingConfig {
        enabled: binding.enabled && key.is_some(),
        modifiers,
        key,
    }
}

fn migrated_config(value: serde_json::Value) -> HotkeyConfig {
    let defaults = default_hotkey_config();
    if value.get("bindings").is_some() {
        if let Ok(parsed) = serde_json::from_value::<HotkeyConfig>(value.clone()) {
            return merge_with_defaults(parsed);
        }
    }

    if let Ok(legacy) = serde_json::from_value::<LegacyHotkeyConfig>(value) {
        let mut migrated = defaults;
        migrated.bindings.insert(
            ACTION_TOGGLE_MAIN_WINDOW.to_string(),
            normalize_binding(&HotkeyBindingConfig {
                enabled: true,
                modifiers: legacy.modifiers,
                key: Some(legacy.key),
            }),
        );
        return migrated;
    }

    default_hotkey_config()
}

fn merge_with_defaults(config: HotkeyConfig) -> HotkeyConfig {
    let mut merged = default_hotkey_config();
    for (action, binding) in config.bindings {
        if merged.bindings.contains_key(&action) {
            merged.bindings.insert(action, normalize_binding(&binding));
        }
    }
    retire_stack_bindings(&mut merged);
    merged
}

fn retire_stack_bindings(config: &mut HotkeyConfig) {
    for action in RETIRED_STACK_ACTIONS {
        if let Some(binding) = config.bindings.get_mut(action) {
            binding.enabled = false;
        }
    }
}

pub fn load_hotkey_config_from_disk(app: &AppHandle) -> Result<HotkeyConfig, String> {
    let path = config_path(app)?;
    if !path.exists() {
        let defaults = default_hotkey_config();
        persist_hotkey_config(app, &defaults)?;
        return Ok(defaults);
    }

    let data = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
    let value = serde_json::from_str::<serde_json::Value>(&data).map_err(|e| e.to_string())?;
    let normalized = migrated_config(value);
    persist_hotkey_config(app, &normalized)?;
    Ok(normalized)
}

pub fn persist_hotkey_config(app: &AppHandle, config: &HotkeyConfig) -> Result<(), String> {
    let normalized = merge_with_defaults(config.clone());
    validate_hotkey_config(&normalized)?;
    let path = config_path(app)?;
    let data = serde_json::to_string_pretty(&normalized).map_err(|e| e.to_string())?;
    std::fs::write(path, data).map_err(|e| e.to_string())
}

fn binding_signature(binding: &HotkeyBindingConfig) -> Option<String> {
    if !binding.enabled {
        return None;
    }

    let key = binding.key.as_ref()?;
    let mut parts = binding
        .modifiers
        .iter()
        .map(|part| part.to_ascii_uppercase())
        .collect::<Vec<_>>();
    parts.push(key.to_ascii_uppercase());
    Some(parts.join("+"))
}

pub fn validate_hotkey_config(config: &HotkeyConfig) -> Result<(), String> {
    let merged = merge_with_defaults(config.clone());
    let mut seen = HashMap::<String, String>::new();

    for (action, binding) in &merged.bindings {
        let normalized = normalize_binding(binding);
        if normalized.enabled && normalized.key.is_none() {
            return Err(format!("Hotkey action `{}` has no key assigned", action));
        }

        if let Some(signature) = binding_signature(&normalized) {
            if let Some(existing) = seen.insert(signature.clone(), action.clone()) {
                return Err(format!(
                    "Hotkey conflict: `{}` and `{}` both use {}",
                    existing, action, signature
                ));
            }
        }
    }

    Ok(())
}

fn modifiers_from_strings(values: &[String]) -> Modifiers {
    let mut modifiers = Modifiers::empty();
    for modifier in values {
        match modifier.as_str() {
            "Ctrl" => modifiers |= Modifiers::CONTROL,
            "Shift" => modifiers |= Modifiers::SHIFT,
            "Alt" => modifiers |= Modifiers::ALT,
            "Meta" => modifiers |= Modifiers::META,
            _ => {}
        }
    }
    modifiers
}

fn key_to_code(key: &str) -> Option<tauri_plugin_global_shortcut::Code> {
    use tauri_plugin_global_shortcut::Code;

    Some(match key {
        "Backquote" => Code::Backquote,
        "Backslash" => Code::Backslash,
        "BracketLeft" => Code::BracketLeft,
        "BracketRight" => Code::BracketRight,
        "Comma" => Code::Comma,
        "Digit0" => Code::Digit0,
        "Digit1" => Code::Digit1,
        "Digit2" => Code::Digit2,
        "Digit3" => Code::Digit3,
        "Digit4" => Code::Digit4,
        "Digit5" => Code::Digit5,
        "Digit6" => Code::Digit6,
        "Digit7" => Code::Digit7,
        "Digit8" => Code::Digit8,
        "Digit9" => Code::Digit9,
        "Equal" => Code::Equal,
        "KeyA" => Code::KeyA,
        "KeyB" => Code::KeyB,
        "KeyC" => Code::KeyC,
        "KeyD" => Code::KeyD,
        "KeyE" => Code::KeyE,
        "KeyF" => Code::KeyF,
        "KeyG" => Code::KeyG,
        "KeyH" => Code::KeyH,
        "KeyI" => Code::KeyI,
        "KeyJ" => Code::KeyJ,
        "KeyK" => Code::KeyK,
        "KeyL" => Code::KeyL,
        "KeyM" => Code::KeyM,
        "KeyN" => Code::KeyN,
        "KeyO" => Code::KeyO,
        "KeyP" => Code::KeyP,
        "KeyQ" => Code::KeyQ,
        "KeyR" => Code::KeyR,
        "KeyS" => Code::KeyS,
        "KeyT" => Code::KeyT,
        "KeyU" => Code::KeyU,
        "KeyV" => Code::KeyV,
        "KeyW" => Code::KeyW,
        "KeyX" => Code::KeyX,
        "KeyY" => Code::KeyY,
        "KeyZ" => Code::KeyZ,
        "Minus" => Code::Minus,
        "Period" => Code::Period,
        "Quote" => Code::Quote,
        "Semicolon" => Code::Semicolon,
        "Slash" => Code::Slash,
        "Space" => Code::Space,
        "Enter" => Code::Enter,
        "Escape" => Code::Escape,
        "Tab" => Code::Tab,
        "Backspace" => Code::Backspace,
        "Delete" => Code::Delete,
        "End" => Code::End,
        "Home" => Code::Home,
        "Insert" => Code::Insert,
        "PageDown" => Code::PageDown,
        "PageUp" => Code::PageUp,
        "ArrowDown" => Code::ArrowDown,
        "ArrowLeft" => Code::ArrowLeft,
        "ArrowRight" => Code::ArrowRight,
        "ArrowUp" => Code::ArrowUp,
        "Numpad0" => Code::Numpad0,
        "Numpad1" => Code::Numpad1,
        "Numpad2" => Code::Numpad2,
        "Numpad3" => Code::Numpad3,
        "Numpad4" => Code::Numpad4,
        "Numpad5" => Code::Numpad5,
        "Numpad6" => Code::Numpad6,
        "Numpad7" => Code::Numpad7,
        "Numpad8" => Code::Numpad8,
        "Numpad9" => Code::Numpad9,
        "NumpadAdd" => Code::NumpadAdd,
        "NumpadSubtract" => Code::NumpadSubtract,
        "NumpadMultiply" => Code::NumpadMultiply,
        "NumpadDivide" => Code::NumpadDivide,
        "NumpadDecimal" => Code::NumpadDecimal,
        "NumpadEnter" => Code::NumpadEnter,
        "F1" => Code::F1,
        "F2" => Code::F2,
        "F3" => Code::F3,
        "F4" => Code::F4,
        "F5" => Code::F5,
        "F6" => Code::F6,
        "F7" => Code::F7,
        "F8" => Code::F8,
        "F9" => Code::F9,
        "F10" => Code::F10,
        "F11" => Code::F11,
        "F12" => Code::F12,
        _ => return None,
    })
}

fn shortcut_from_binding(binding: &HotkeyBindingConfig) -> Result<Option<Shortcut>, String> {
    let normalized = normalize_binding(binding);
    if !normalized.enabled {
        return Ok(None);
    }

    let Some(key) = normalized.key.as_deref() else {
        return Ok(None);
    };
    let Some(code) = key_to_code(key) else {
        return Err(format!("Unsupported hotkey key `{}`", key));
    };

    let shortcut = Shortcut::new(Some(modifiers_from_strings(&normalized.modifiers)), code);
    Ok(Some(shortcut))
}

pub fn apply_hotkey_config(app: &AppHandle, config: &HotkeyConfig) -> Result<HotkeyConfig, String> {
    let normalized = merge_with_defaults(config.clone());
    validate_hotkey_config(&normalized)?;

    let mut shortcuts = Vec::<(Shortcut, String)>::new();
    for (action, binding) in &normalized.bindings {
        if let Some(shortcut) = shortcut_from_binding(binding)? {
            shortcuts.push((shortcut, action.clone()));
        }
    }

    app.global_shortcut()
        .unregister_all()
        .map_err(|e| format!("Failed to clear registered shortcuts: {}", e))?;

    let mut registered = HashMap::<u32, String>::new();
    for (shortcut, action) in &shortcuts {
        app.global_shortcut()
            .register(*shortcut)
            .map_err(|e| format!("Failed to register {}: {}", action, e))?;
        registered.insert(shortcut.id(), action.clone());
    }

    if let Some(state) = app.try_state::<HotkeyRegistry>() {
        let mut guard = state
            .0
            .lock()
            .map_err(|_| "Failed to lock hotkey registry".to_string())?;
        *guard = registered;
    }

    persist_hotkey_config(app, &normalized)?;
    Ok(normalized)
}

pub fn sync_quickpaste_hotkey_policy(
    app: &AppHandle,
    replace_win_v: bool,
) -> Result<HotkeyConfig, String> {
    let mut config = load_hotkey_config_from_disk(app)?;

    let binding = config
        .bindings
        .entry(ACTION_SHOW_QUICKPASTE.to_string())
        .or_insert_with(|| HotkeyBindingConfig {
            enabled: true,
            modifiers: vec!["Alt".to_string()],
            key: Some("KeyV".to_string()),
        });

    if replace_win_v {
        binding.enabled = false;
    } else {
        if binding.key.is_none() {
            binding.modifiers = vec!["Alt".to_string()];
            binding.key = Some("KeyV".to_string());
        }
        binding.enabled = true;
    }

    apply_hotkey_config(app, &config)
}

pub fn handle_shortcut_event(app: &AppHandle, shortcut: &Shortcut) {
    let Some(state) = app.try_state::<HotkeyRegistry>() else {
        return;
    };
    let Ok(guard) = state.0.lock() else {
        return;
    };
    let Some(action) = guard.get(&shortcut.id()).cloned() else {
        return;
    };
    drop(guard);

    match action.as_str() {
        ACTION_TOGGLE_MAIN_WINDOW => toggle_main_window(app),
        ACTION_OPEN_HOME => show_main_window_target(app, Some("home")),
        ACTION_OPEN_SEARCH => show_main_window_target(app, Some("spotlight")),
        ACTION_SHOW_QUICKPASTE => {
            if crate::paste_stack::is_active() {
                crate::paste_stack::do_stack_next(app);
            } else {
                crate::quick_paste_window::toggle_popup(app);
            }
        }
        ACTION_PASTE_PLAIN_TEXT => {
            std::thread::spawn(|| {
                let _ = crate::commands::paste_as_plain_text();
            });
        }
        ACTION_PASTE_STACK_NEXT => {
            if crate::paste_stack::is_active() {
                crate::paste_stack::do_stack_next(app);
            }
        }
        ACTION_PASTE_STACK_PREVIOUS => {
            if crate::paste_stack::is_active() {
                crate::paste_stack::do_stack_prev(app);
            }
        }
        ACTION_PASTE_STACK_CANCEL => {
            if crate::paste_stack::is_active() {
                let _ = crate::paste_stack::stack_cancel(app.clone());
            }
        }
        ACTION_PASTE_STACK_RESUME => {
            let _ = crate::paste_stack::stack_resume(app.clone());
        }
        ACTION_PASTE_STACK_RESTART => {
            let _ = crate::paste_stack::stack_restart(app.clone());
        }
        ACTION_PASTE_STACK_DISMISS => {
            let _ = crate::paste_stack::stack_dismiss(app.clone());
        }
        ACTION_OPEN_NOTES => show_main_window_target(app, Some("notes")),
        ACTION_OPEN_COMPOSE => show_main_window_target(app, Some("compose")),
        ACTION_OPEN_TOOLS => show_main_window_target(app, Some("tools")),
        ACTION_OPEN_SETTINGS => show_main_window_target(app, Some("settings")),
        ACTION_OPEN_SETTINGS_APPEARANCE => {
            show_main_window_target(app, Some("settings:appearance"))
        }
        ACTION_OPEN_SETTINGS_LANGUAGE => show_main_window_target(app, Some("settings:language")),
        ACTION_OPEN_SETTINGS_AI => show_main_window_target(app, Some("settings:ai")),
        ACTION_OPEN_SETTINGS_SECURITY => show_main_window_target(app, Some("settings:security")),
        ACTION_OPEN_SETTINGS_HOTKEYS => show_main_window_target(app, Some("settings:hotkeys")),
        ACTION_OPEN_SETTINGS_STORAGE => show_main_window_target(app, Some("settings:storage")),
        ACTION_OPEN_SETTINGS_UPDATES => show_main_window_target(app, Some("settings:updates")),
        ACTION_OPEN_SETTINGS_SYNC => show_main_window_target(app, Some("settings:sync")),
        ACTION_OPEN_SETTINGS_EXCLUDED_APPS => {
            show_main_window_target(app, Some("settings:excluded_apps"))
        }
        ACTION_OPEN_SETTINGS_COLLECTIONS => {
            show_main_window_target(app, Some("settings:collections"))
        }
        ACTION_OPEN_SETTINGS_EXTENSION => show_main_window_target(app, Some("settings:extension")),
        ACTION_OPEN_STATS => show_main_window_target(app, Some("stats")),
        ACTION_OPEN_COLLECTIONS => show_main_window_target(app, Some("collections")),
        ACTION_OPEN_VAULT => show_main_window_target(app, Some("vault")),
        ACTION_TOGGLE_MONITORING => {
            let enabled = crate::clipboard::toggle_monitoring();
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.emit("monitoring:changed", enabled);
            }
        }
        _ => {}
    }
}

fn toggle_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if window.is_visible().unwrap_or(false) {
            let _ = window.emit("app:hidden", ());
            let _ = window.hide();
        } else {
            let _ = window.show();
            let _ = window.set_focus();
            let _ = window.emit("app:shown", ());
        }
    }
}

fn show_main_window_target(app: &AppHandle, target: Option<&str>) {
    crate::tray_hub_window::close_popup(app);
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.set_focus();
        let _ = window.emit("app:shown", ());
        if let Some(target) = target {
            let _ = window.emit("app:open-target", target.to_string());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn migrates_legacy_single_hotkey() {
        let config = migrated_config(json!({
            "modifiers": ["Ctrl", "Shift"],
            "key": "V"
        }));

        let binding = config.bindings.get(ACTION_TOGGLE_MAIN_WINDOW).unwrap();
        assert!(binding.enabled);
        assert_eq!(
            binding.modifiers,
            vec!["Ctrl".to_string(), "Shift".to_string()]
        );
        assert_eq!(binding.key.as_deref(), Some("KeyV"));

        let quickpaste = config.bindings.get(ACTION_SHOW_QUICKPASTE).unwrap();
        assert_eq!(quickpaste.key.as_deref(), Some("KeyV"));
        assert_eq!(quickpaste.modifiers, vec!["Alt".to_string()]);
    }

    #[test]
    fn keeps_defaults_for_missing_actions() {
        let config = merge_with_defaults(HotkeyConfig {
            bindings: BTreeMap::from([(
                ACTION_OPEN_SETTINGS.to_string(),
                HotkeyBindingConfig {
                    enabled: true,
                    modifiers: vec!["Ctrl".to_string(), "Shift".to_string()],
                    key: Some("Comma".to_string()),
                },
            )]),
        });

        assert!(config.bindings.contains_key(ACTION_SHOW_QUICKPASTE));
        assert!(config.bindings.contains_key(ACTION_TOGGLE_MAIN_WINDOW));
        assert!(config.bindings.contains_key(ACTION_OPEN_SETTINGS_AI));
        assert!(config.bindings.contains_key(ACTION_PASTE_STACK_CANCEL));
        assert_eq!(
            config
                .bindings
                .get(ACTION_OPEN_SETTINGS)
                .and_then(|binding| binding.key.as_deref()),
            Some("Comma")
        );
    }

    #[test]
    fn rejects_duplicate_enabled_bindings() {
        let mut config = default_hotkey_config();
        config.bindings.insert(
            ACTION_OPEN_SEARCH.to_string(),
            HotkeyBindingConfig {
                enabled: true,
                modifiers: vec!["Alt".to_string()],
                key: Some("KeyV".to_string()),
            },
        );

        let error = validate_hotkey_config(&config).unwrap_err();
        assert!(error.contains(ACTION_SHOW_QUICKPASTE));
        assert!(error.contains(ACTION_OPEN_SEARCH));
    }

    #[test]
    fn default_config_contains_settings_tab_actions() {
        let config = default_hotkey_config();
        assert!(config
            .bindings
            .contains_key(ACTION_OPEN_SETTINGS_APPEARANCE));
        assert!(config.bindings.contains_key(ACTION_OPEN_SETTINGS_LANGUAGE));
        assert!(config.bindings.contains_key(ACTION_OPEN_SETTINGS_AI));
        assert!(config.bindings.contains_key(ACTION_OPEN_SETTINGS_SECURITY));
        assert!(config.bindings.contains_key(ACTION_OPEN_SETTINGS_HOTKEYS));
        assert!(config.bindings.contains_key(ACTION_OPEN_SETTINGS_STORAGE));
        assert!(config.bindings.contains_key(ACTION_OPEN_SETTINGS_UPDATES));
        assert!(config.bindings.contains_key(ACTION_OPEN_SETTINGS_SYNC));
        assert!(config
            .bindings
            .contains_key(ACTION_OPEN_SETTINGS_EXCLUDED_APPS));
        assert!(config
            .bindings
            .contains_key(ACTION_OPEN_SETTINGS_COLLECTIONS));
        assert!(config.bindings.contains_key(ACTION_OPEN_SETTINGS_EXTENSION));
        assert!(config.bindings.contains_key(ACTION_PASTE_STACK_NEXT));
        assert!(config.bindings.contains_key(ACTION_PASTE_STACK_CANCEL));
        assert!(config.bindings.contains_key(ACTION_PASTE_STACK_RESUME));
        assert!(config.bindings.contains_key(ACTION_PASTE_STACK_RESTART));
        assert!(config.bindings.contains_key(ACTION_PASTE_STACK_DISMISS));
    }

    #[test]
    fn retired_stack_bindings_stay_disabled_after_merge() {
        let config = merge_with_defaults(HotkeyConfig {
            bindings: BTreeMap::from([(
                ACTION_PASTE_STACK_PREVIOUS.to_string(),
                HotkeyBindingConfig {
                    enabled: true,
                    modifiers: vec!["Alt".to_string(), "Shift".to_string()],
                    key: Some("KeyZ".to_string()),
                },
            )]),
        });

        let binding = config.bindings.get(ACTION_PASTE_STACK_PREVIOUS).unwrap();
        assert!(!binding.enabled);
        assert_eq!(binding.key.as_deref(), Some("KeyZ"));
    }
}
