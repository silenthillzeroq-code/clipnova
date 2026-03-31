use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};

/// Monotonic counter bumped every time the config is saved.
/// The clipboard monitor thread reads this to know when to reload.
static CONFIG_GENERATION: AtomicU64 = AtomicU64::new(0);

pub fn bump_generation() {
    CONFIG_GENERATION.fetch_add(1, Ordering::SeqCst);
}

pub fn current_generation() -> u64 {
    CONFIG_GENERATION.load(Ordering::SeqCst)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GeneralConfig {
    /// Max clips kept in history (0 = unlimited)
    #[serde(default = "default_max_history")]
    pub max_history_clips: u32,

    /// Max raw image size in bytes before skipping (0 = unlimited)
    #[serde(default = "default_max_image_bytes")]
    pub max_image_bytes: u64,

    /// Max image dimension (width or height) in pixels (0 = unlimited)
    #[serde(default = "default_max_image_resolution")]
    pub max_image_resolution: u32,

    /// Clipboard polling interval in ms (200–2000)
    #[serde(default = "default_polling_interval")]
    pub polling_interval_ms: u32,

    /// Sound system master switch
    #[serde(default)]
    pub sounds_enabled: bool,

    /// Play sound on clipboard capture
    #[serde(default = "default_true")]
    pub sound_on_copy: bool,

    /// Play sound on paste action
    #[serde(default = "default_true")]
    pub sound_on_paste: bool,

    /// Sound volume 0.0–1.0
    #[serde(default = "default_volume")]
    pub sound_volume: f32,

    /// Disable Windows built-in Clipboard History (registry tweak, safe)
    #[serde(default)]
    pub disable_win_clipboard_history: bool,

    /// Replace Win+V with ClipNova via low-level keyboard hook (experimental)
    #[serde(default)]
    pub replace_win_v: bool,

    /// Run offline OCR for image clips in the background and index recognized text.
    #[serde(default)]
    pub auto_ocr_images: bool,
}

fn default_max_history() -> u32 {
    5000
}
fn default_max_image_bytes() -> u64 {
    10 * 1024 * 1024 // 10 MB
}
fn default_max_image_resolution() -> u32 {
    8192
}
fn default_polling_interval() -> u32 {
    800
}
fn default_true() -> bool {
    true
}
fn default_volume() -> f32 {
    0.5
}

impl Default for GeneralConfig {
    fn default() -> Self {
        Self {
            max_history_clips: default_max_history(),
            max_image_bytes: default_max_image_bytes(),
            max_image_resolution: default_max_image_resolution(),
            polling_interval_ms: default_polling_interval(),
            sounds_enabled: false,
            sound_on_copy: true,
            sound_on_paste: true,
            sound_volume: default_volume(),
            disable_win_clipboard_history: false,
            replace_win_v: false,
            auto_ocr_images: false,
        }
    }
}

impl GeneralConfig {
    /// Clamp values to valid ranges.
    pub fn sanitize(&mut self) {
        if self.polling_interval_ms < 200 {
            self.polling_interval_ms = 200;
        }
        if self.polling_interval_ms > 2000 {
            self.polling_interval_ms = 2000;
        }
        self.sound_volume = self.sound_volume.clamp(0.0, 1.0);
    }
}

const CONFIG_FILE: &str = "general_config.json";

pub fn load_general_config(app_data_dir: &Path) -> GeneralConfig {
    let path = app_data_dir.join(CONFIG_FILE);
    if let Ok(data) = std::fs::read_to_string(&path) {
        let mut config: GeneralConfig = serde_json::from_str(&data).unwrap_or_default();
        config.sanitize();
        config
    } else {
        GeneralConfig::default()
    }
}

pub fn save_general_config(config: &GeneralConfig, app_data_dir: &Path) -> Result<(), String> {
    let mut config = config.clone();
    config.sanitize();
    let path = app_data_dir.join(CONFIG_FILE);
    let json = serde_json::to_string_pretty(&config).map_err(|e| e.to_string())?;
    std::fs::write(&path, json).map_err(|e| e.to_string())?;
    bump_generation();
    Ok(())
}
