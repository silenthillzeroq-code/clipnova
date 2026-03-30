use once_cell::sync::Lazy;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{Emitter, Manager};

#[cfg(target_os = "windows")]
use std::collections::HashSet;
#[cfg(target_os = "windows")]
use std::ffi::OsStr;
#[cfg(target_os = "windows")]
use std::os::windows::ffi::OsStrExt;
#[cfg(target_os = "windows")]
use windows_sys::Win32::Foundation::{ERROR_FILE_NOT_FOUND, ERROR_NO_MORE_ITEMS};
#[cfg(target_os = "windows")]
use windows_sys::Win32::System::Registry::{
    RegCloseKey, RegEnumKeyExW, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_LOCAL_MACHINE,
    KEY_READ, REG_BINARY, REG_DWORD, REG_EXPAND_SZ, REG_QWORD, REG_SZ,
};
#[cfg(target_os = "windows")]
use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};

use crate::local_ai_models::{
    LocalAiModelCatalog, LocalAiModelCatalogEntry, LocalAiModelDownloadState, LocalAiModelLane,
};
use crate::local_ai_runtime_packages::{
    LocalAiRuntimeBackend, LocalAiRuntimeCatalog, LocalAiRuntimeCatalogEntry,
    LocalAiRuntimeDownloadState,
};

const LOCAL_AI_CONFIG_FILE: &str = "local_ai_config.json";
const LOCAL_AI_BENCHMARK_CACHE_FILE: &str = "benchmark_cache.json";
const LOCAL_AI_CRASH_LOG_FILE: &str = "crash_log.json";
const SAFE_MODE_CRASH_LIMIT: usize = 5;
const CRASH_RETENTION_HOURS: i64 = 24;
const SETUP_ORCHESTRATION_STEP_LIMIT: usize = 8;
const SETUP_DOWNLOAD_STALL_TIMEOUT: Duration = Duration::from_secs(120);
const HARDWARE_FALLBACK_CACHE_TTL: Duration = Duration::from_secs(300);
const HARDWARE_PROBE_FAILURE_LOG_TTL: Duration = Duration::from_secs(60);

#[derive(Debug, Clone)]
struct CachedHardwareProbe {
    probe: LocalAiHardwareProbe,
    captured_at: Instant,
}

static HARDWARE_PROBE_CACHE: Lazy<Mutex<Option<CachedHardwareProbe>>> =
    Lazy::new(|| Mutex::new(None));
static LAST_HARDWARE_PROBE_FAILURE_LOG: Lazy<Mutex<Option<(String, Instant)>>> =
    Lazy::new(|| Mutex::new(None));

#[cfg(target_os = "windows")]
const WORKER_BINARY_NAME: &str = "clipnova-ai-worker.exe";

#[cfg(not(target_os = "windows"))]
const WORKER_BINARY_NAME: &str = "clipnova-ai-worker";

#[cfg(target_os = "windows")]
const LLAMA_SERVER_BINARY_NAME: &str = "llama-server.exe";

#[cfg(not(target_os = "windows"))]
const LLAMA_SERVER_BINARY_NAME: &str = "llama-server";

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LocalAiMode {
    NoAi,
    LocalOnly,
    Hybrid,
    CloudOnly,
}

impl Default for LocalAiMode {
    fn default() -> Self {
        Self::CloudOnly
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SensitiveDataPolicy {
    NeverSend,
    AskEveryTime,
    AllowCloud,
}

impl Default for SensitiveDataPolicy {
    fn default() -> Self {
        Self::NeverSend
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LocalAiProfileMode {
    Auto,
    Manual,
}

impl Default for LocalAiProfileMode {
    fn default() -> Self {
        Self::Auto
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum LocalAiProfileId {
    #[serde(rename = "cpu_first")]
    CpuFirst,
    #[serde(rename = "d_gpu_4gb", alias = "dgpu4_gb")]
    Dgpu4Gb,
    #[serde(rename = "baseline_6gb", alias = "baseline6_gb")]
    Baseline6Gb,
    #[serde(rename = "performance_8gb", alias = "performance8_gb")]
    Performance8Gb,
    #[serde(rename = "workstation_16gb", alias = "workstation16_gb")]
    Workstation16Gb,
}

impl LocalAiProfileId {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::CpuFirst => "cpu_first",
            Self::Dgpu4Gb => "d_gpu_4gb",
            Self::Baseline6Gb => "baseline_6gb",
            Self::Performance8Gb => "performance_8gb",
            Self::Workstation16Gb => "workstation_16gb",
        }
    }
}

impl Default for LocalAiProfileId {
    fn default() -> Self {
        Self::Baseline6Gb
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LocalAiBenchmarkState {
    NotRun,
    Ready,
    Unavailable,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LocalAiEngineStatus {
    Bundled,
    Missing,
    SafeMode,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum LocalAiLaneId {
    Generation,
    Embedding,
    Vision,
}

impl LocalAiLaneId {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Generation => "generation",
            Self::Embedding => "embedding",
            Self::Vision => "vision",
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LocalAiRuntimeState {
    Stopped,
    Starting,
    Ready,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LocalAiConfig {
    pub mode: LocalAiMode,
    pub sensitive_policy: SensitiveDataPolicy,
    pub profile_mode: LocalAiProfileMode,
    pub selected_profile: Option<LocalAiProfileId>,
    pub selected_generation_model_id: Option<String>,
    pub selected_embedding_model_id: Option<String>,
    pub selected_vision_model_id: Option<String>,
    pub keep_embedding_warm: bool,
    pub keep_generation_warm: bool,
    pub enable_vision_lane: bool,
    pub safe_mode: bool,
    pub crash_count_24h: u32,
    #[serde(default)]
    pub context_size: Option<u32>,
    #[serde(default)]
    pub gpu_layers: Option<i32>,
    #[serde(default)]
    pub flash_attention: Option<bool>,
    #[serde(default)]
    pub cache_type_k: Option<String>,
    #[serde(default)]
    pub cache_type_v: Option<String>,
}

impl Default for LocalAiConfig {
    fn default() -> Self {
        Self {
            mode: LocalAiMode::CloudOnly,
            sensitive_policy: SensitiveDataPolicy::NeverSend,
            profile_mode: LocalAiProfileMode::Auto,
            selected_profile: None,
            selected_generation_model_id: None,
            selected_embedding_model_id: None,
            selected_vision_model_id: None,
            keep_embedding_warm: true,
            keep_generation_warm: false,
            enable_vision_lane: false,
            safe_mode: false,
            crash_count_24h: 0,
            context_size: None,
            gpu_layers: None,
            flash_attention: None,
            cache_type_k: None,
            cache_type_v: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LocalAiProfile {
    pub id: LocalAiProfileId,
    pub label: String,
    pub description: String,
    pub min_system_ram_gb: u64,
    pub recommended_vram_gb: Option<u64>,
    pub generation_default_model: Option<String>,
    pub generation_alternatives: Vec<String>,
    pub embedding_default_model: String,
    pub embedding_alternatives: Vec<String>,
    pub ocr_default_model: Option<String>,
    pub ocr_alternatives: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LocalAiBenchmarkCache {
    pub state: LocalAiBenchmarkState,
    pub cpu_tps: Option<f64>,
    pub vulkan_tps: Option<f64>,
    pub cuda_tps: Option<f64>,
    pub best_backend: Option<String>,
    pub recommended_profile: Option<LocalAiProfileId>,
    pub generation_ok: Option<bool>,
    pub vision_ok: Option<bool>,
    pub timestamp: Option<String>,
    pub note: Option<String>,
}

impl Default for LocalAiBenchmarkCache {
    fn default() -> Self {
        Self {
            state: LocalAiBenchmarkState::NotRun,
            cpu_tps: None,
            vulkan_tps: None,
            cuda_tps: None,
            best_backend: None,
            recommended_profile: None,
            generation_ok: None,
            vision_ok: None,
            timestamp: None,
            note: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
struct LocalAiCrashRecord {
    at: String,
    lane: Option<LocalAiLaneId>,
    reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LocalAiGpuAdapter {
    pub name: String,
    pub vendor: String,
    pub dedicated_vram_mb: Option<u64>,
    pub shared_vram_mb: Option<u64>,
    pub is_integrated: bool,
    pub is_discrete: bool,
    pub backend_candidates: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LocalAiHardwareProbe {
    pub platform: String,
    pub arch: String,
    pub system_ram_mb: u64,
    pub gpu_adapters: Vec<LocalAiGpuAdapter>,
    pub has_discrete_gpu: bool,
    pub best_backend_hint: String,
    pub recommended_profile: LocalAiProfileId,
    pub benchmark_required: bool,
    pub benchmark_reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LocalAiWorkerInfo {
    pub status: LocalAiEngineStatus,
    pub worker_path: Option<String>,
    pub runtime_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LocalAiLaneRuntimeStatus {
    pub lane: LocalAiLaneId,
    pub state: LocalAiRuntimeState,
    pub pid: Option<u32>,
    pub protocol_version: Option<u32>,
    pub worker_version: Option<String>,
    pub capabilities: Vec<String>,
    pub backends: Vec<String>,
    pub backend: Option<String>,
    pub model_loaded: bool,
    pub memory_mb: Option<u64>,
    pub loaded_model_path: Option<String>,
    pub current_job_id: Option<String>,
    pub last_error: Option<String>,
    pub last_event_at: Option<String>,
    pub last_pong_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LocalAiRuntimeStatus {
    pub generation: LocalAiLaneRuntimeStatus,
    pub embedding: LocalAiLaneRuntimeStatus,
    pub vision: LocalAiLaneRuntimeStatus,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LocalAiStatus {
    pub config: LocalAiConfig,
    pub profiles: Vec<LocalAiProfile>,
    pub hardware: LocalAiHardwareProbe,
    pub benchmark_cache: LocalAiBenchmarkCache,
    pub worker: LocalAiWorkerInfo,
    pub runtime: LocalAiRuntimeStatus,
    pub setup_orchestration: LocalAiSetupOrchestrationStatus,
    pub effective_profile: LocalAiProfileId,
    pub using_recommended_profile: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LocalAiSetupPlanRuntime {
    pub runtime_id: String,
    pub label: String,
    pub backend: LocalAiRuntimeBackend,
    pub description: String,
    pub installed: bool,
    pub active: bool,
    pub install_dir: Option<String>,
    pub server_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LocalAiSetupPlanModel {
    pub model_id: String,
    pub lane: LocalAiModelLane,
    pub name: String,
    pub variant: String,
    pub license_name: String,
    pub installed: bool,
    pub installed_path: Option<String>,
    pub required: bool,
    pub loaded_on_lane: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LocalAiSetupPlan {
    pub effective_profile: LocalAiProfileId,
    pub using_recommended_profile: bool,
    pub benchmark_required: bool,
    pub benchmark_reason: String,
    pub benchmark_state: LocalAiBenchmarkState,
    pub blocked_by_safe_mode: bool,
    pub runtime_ready: bool,
    pub generation_ready: bool,
    pub embedding_ready: bool,
    pub ready_for_local_tasks: bool,
    pub next_action: LocalAiSetupNextAction,
    pub runtime: Option<LocalAiSetupPlanRuntime>,
    pub generation_model: Option<LocalAiSetupPlanModel>,
    pub embedding_model: Option<LocalAiSetupPlanModel>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LocalAiSetupNextAction {
    BlockedBySafeMode,
    RuntimeDownloadInProgress,
    ModelDownloadInProgress,
    DownloadRuntime,
    ActivateRuntime,
    DownloadEmbeddingModel,
    DownloadGenerationModel,
    Ready,
    ManualAttention,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LocalAiSetupAdvanceResult {
    pub action: LocalAiSetupNextAction,
    pub plan: LocalAiSetupPlan,
    pub orchestration: LocalAiSetupOrchestrationStatus,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LocalAiSetupOrchestrationState {
    Idle,
    Running,
    WaitingForDownload,
    WaitingForUser,
    Completed,
    Cancelled,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LocalAiSetupOrchestrationStatus {
    pub state: LocalAiSetupOrchestrationState,
    pub current_action: Option<LocalAiSetupNextAction>,
    pub started_at: Option<String>,
    pub updated_at: Option<String>,
    pub steps_completed: u32,
    pub message: Option<String>,
    pub last_error: Option<String>,
}

impl Default for LocalAiSetupOrchestrationStatus {
    fn default() -> Self {
        Self {
            state: LocalAiSetupOrchestrationState::Idle,
            current_action: None,
            started_at: None,
            updated_at: None,
            steps_completed: 0,
            message: None,
            last_error: None,
        }
    }
}

#[derive(Debug, Default)]
pub struct LocalAiSetupOrchestrator {
    status: LocalAiSetupOrchestrationStatus,
    config: Option<LocalAiConfig>,
    busy: bool,
    run_id: u64,
    cancel_requested: bool,
}

pub fn default_lane_runtime_status(lane: LocalAiLaneId) -> LocalAiLaneRuntimeStatus {
    LocalAiLaneRuntimeStatus {
        lane,
        state: LocalAiRuntimeState::Stopped,
        pid: None,
        protocol_version: None,
        worker_version: None,
        capabilities: Vec::new(),
        backends: Vec::new(),
        backend: None,
        model_loaded: false,
        memory_mb: None,
        loaded_model_path: None,
        current_job_id: None,
        last_error: None,
        last_event_at: None,
        last_pong_at: None,
    }
}

pub fn empty_runtime_status() -> LocalAiRuntimeStatus {
    LocalAiRuntimeStatus {
        generation: default_lane_runtime_status(LocalAiLaneId::Generation),
        embedding: default_lane_runtime_status(LocalAiLaneId::Embedding),
        vision: default_lane_runtime_status(LocalAiLaneId::Vision),
    }
}

fn ensure_app_dir(storage_dir: &Path) -> Result<(), String> {
    if !storage_dir.exists() {
        std::fs::create_dir_all(storage_dir).map_err(|error| error.to_string())?;
    }
    Ok(())
}

fn config_path(storage_dir: &Path) -> PathBuf {
    storage_dir.join(LOCAL_AI_CONFIG_FILE)
}

fn benchmark_cache_path(storage_dir: &Path) -> PathBuf {
    storage_dir.join(LOCAL_AI_BENCHMARK_CACHE_FILE)
}

fn crash_log_path(storage_dir: &Path) -> PathBuf {
    storage_dir.join(LOCAL_AI_CRASH_LOG_FILE)
}

fn local_ai_storage_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_local_data_dir()
        .map_err(|error| error.to_string())
}

pub fn load_config_for_app(app: &tauri::AppHandle) -> Result<LocalAiConfig, String> {
    sync_config_with_crash_log(&local_ai_storage_dir(app)?)
}

pub fn resolve_effective_profile_for_app(
    app: &tauri::AppHandle,
) -> Result<LocalAiProfileId, String> {
    let storage_dir = local_ai_storage_dir(app)?;
    let config = load_config(&storage_dir);
    let hardware = probe_hardware()?;
    let benchmark_cache = load_benchmark_cache(&storage_dir);
    Ok(resolve_effective_profile(
        &config,
        &hardware,
        &benchmark_cache,
    ))
}

pub fn lane_should_stay_warm(config: &LocalAiConfig, lane: LocalAiLaneId) -> bool {
    match lane {
        LocalAiLaneId::Generation => config.keep_generation_warm,
        LocalAiLaneId::Embedding => config.keep_embedding_warm,
        LocalAiLaneId::Vision => false,
    }
}

pub fn selected_model_override_for_lane(
    config: &LocalAiConfig,
    lane: LocalAiModelLane,
) -> Option<&str> {
    match lane {
        LocalAiModelLane::Generation => config.selected_generation_model_id.as_deref(),
        LocalAiModelLane::Embedding => config.selected_embedding_model_id.as_deref(),
        LocalAiModelLane::Vision => config.selected_vision_model_id.as_deref(),
    }
    .map(str::trim)
    .filter(|value| !value.is_empty())
}

pub fn clear_model_override(config: &mut LocalAiConfig, model_id: &str) -> bool {
    let mut changed = false;
    if config.selected_generation_model_id.as_deref() == Some(model_id) {
        config.selected_generation_model_id = None;
        changed = true;
    }
    if config.selected_embedding_model_id.as_deref() == Some(model_id) {
        config.selected_embedding_model_id = None;
        changed = true;
    }
    changed
}

pub fn clear_model_override_for_app(
    app: &tauri::AppHandle,
    model_id: &str,
) -> Result<bool, String> {
    let storage_dir = local_ai_storage_dir(app)?;
    let mut config = load_config(&storage_dir);
    let changed = clear_model_override(&mut config, model_id);
    if changed {
        save_config(&config, &storage_dir)?;
    }
    Ok(changed)
}

pub fn validate_config(config: &LocalAiConfig) -> Result<(), String> {
    if config.mode == LocalAiMode::LocalOnly
        && config.sensitive_policy != SensitiveDataPolicy::NeverSend
    {
        return Err("Local AI Only mode requires never_send sensitive policy".to_string());
    }

    if config.profile_mode == LocalAiProfileMode::Manual && config.selected_profile.is_none() {
        return Err("Manual profile mode requires a selected profile".to_string());
    }

    if let Some(model_id) = selected_model_override_for_lane(config, LocalAiModelLane::Generation) {
        crate::local_ai_models::validate_model_override(model_id, LocalAiModelLane::Generation)?;
    }

    if let Some(model_id) = selected_model_override_for_lane(config, LocalAiModelLane::Embedding) {
        crate::local_ai_models::validate_model_override(model_id, LocalAiModelLane::Embedding)?;
    }

    Ok(())
}

pub fn save_config(config: &LocalAiConfig, storage_dir: &Path) -> Result<(), String> {
    validate_config(config)?;
    ensure_app_dir(storage_dir)?;
    let path = config_path(storage_dir);
    let json = serde_json::to_string_pretty(config).map_err(|error| error.to_string())?;
    std::fs::write(path, json).map_err(|error| error.to_string())
}

pub fn load_config(storage_dir: &Path) -> LocalAiConfig {
    let path = config_path(storage_dir);
    match std::fs::read_to_string(path) {
        Ok(json) => serde_json::from_str::<LocalAiConfig>(&json).unwrap_or_default(),
        Err(_) => LocalAiConfig::default(),
    }
}

pub fn load_benchmark_cache(storage_dir: &Path) -> LocalAiBenchmarkCache {
    let path = benchmark_cache_path(storage_dir);
    match std::fs::read_to_string(path) {
        Ok(json) => serde_json::from_str::<LocalAiBenchmarkCache>(&json).unwrap_or_default(),
        Err(_) => LocalAiBenchmarkCache::default(),
    }
}

pub fn save_benchmark_cache(
    cache: &LocalAiBenchmarkCache,
    storage_dir: &Path,
) -> Result<(), String> {
    ensure_app_dir(storage_dir)?;
    let path = benchmark_cache_path(storage_dir);
    let json = serde_json::to_string_pretty(cache).map_err(|error| error.to_string())?;
    std::fs::write(path, json).map_err(|error| error.to_string())
}

fn load_crash_log(storage_dir: &Path) -> Result<Vec<LocalAiCrashRecord>, String> {
    let path = crash_log_path(storage_dir);
    match std::fs::read_to_string(path) {
        Ok(json) => serde_json::from_str::<Vec<LocalAiCrashRecord>>(&json)
            .map_err(|error| error.to_string()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(error) => Err(error.to_string()),
    }
}

fn save_crash_log(storage_dir: &Path, records: &[LocalAiCrashRecord]) -> Result<(), String> {
    ensure_app_dir(storage_dir)?;
    let path = crash_log_path(storage_dir);
    let json = serde_json::to_string_pretty(records).map_err(|error| error.to_string())?;
    std::fs::write(path, json).map_err(|error| error.to_string())
}

fn persist_crash_log(storage_dir: &Path, records: &[LocalAiCrashRecord]) -> Result<(), String> {
    if records.is_empty() {
        let path = crash_log_path(storage_dir);
        return match std::fs::remove_file(path) {
            Ok(_) => Ok(()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(error) => Err(error.to_string()),
        };
    }

    save_crash_log(storage_dir, records)
}

fn prune_recent_crash_records(
    records: Vec<LocalAiCrashRecord>,
    now: chrono::DateTime<chrono::Utc>,
) -> Vec<LocalAiCrashRecord> {
    let cutoff = now - chrono::Duration::hours(CRASH_RETENTION_HOURS);
    records
        .into_iter()
        .filter(|record| {
            chrono::DateTime::parse_from_rfc3339(&record.at)
                .map(|timestamp| timestamp.with_timezone(&chrono::Utc) >= cutoff)
                .unwrap_or(false)
        })
        .collect()
}

fn sync_config_with_crash_log(storage_dir: &Path) -> Result<LocalAiConfig, String> {
    let mut config = load_config(storage_dir);
    let records = load_crash_log(storage_dir)?;
    let pruned = prune_recent_crash_records(records.clone(), chrono::Utc::now());
    if pruned.len() != records.len() {
        persist_crash_log(storage_dir, &pruned)?;
    }

    let crash_count_24h = pruned.len() as u32;
    let safe_mode = pruned.len() >= SAFE_MODE_CRASH_LIMIT;
    if config.crash_count_24h != crash_count_24h || config.safe_mode != safe_mode {
        config.crash_count_24h = crash_count_24h;
        config.safe_mode = safe_mode;
        save_config(&config, storage_dir)?;
    }

    Ok(config)
}

pub fn record_runtime_crash(
    app: &tauri::AppHandle,
    lane: LocalAiLaneId,
    reason: &str,
) -> Result<LocalAiConfig, String> {
    let storage_dir = local_ai_storage_dir(app)?;
    let mut records = load_crash_log(&storage_dir)?;
    records.push(LocalAiCrashRecord {
        at: chrono::Utc::now().to_rfc3339(),
        lane: Some(lane),
        reason: reason.to_string(),
    });
    let pruned = prune_recent_crash_records(records, chrono::Utc::now());
    persist_crash_log(&storage_dir, &pruned)?;
    sync_config_with_crash_log(&storage_dir)
}

pub fn reset_safe_mode_for_app(app: &tauri::AppHandle) -> Result<LocalAiConfig, String> {
    let storage_dir = local_ai_storage_dir(app)?;
    let mut config = load_config(&storage_dir);
    config.safe_mode = false;
    config.crash_count_24h = 0;
    save_config(&config, &storage_dir)?;
    persist_crash_log(&storage_dir, &[])?;
    Ok(config)
}

pub fn clear_benchmark_cache(storage_dir: &Path) -> Result<(), String> {
    let path = benchmark_cache_path(storage_dir);
    match std::fs::remove_file(path) {
        Ok(_) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error.to_string()),
    }
}

fn emit_setup_orchestration_refresh(app: &tauri::AppHandle) {
    let _ = app.emit(crate::local_ai_runtime::LOCAL_AI_STATUS_REFRESH_EVENT, ());
}

fn setup_orchestrator_state<'a>(
    app: &'a tauri::AppHandle,
) -> tauri::State<'a, Mutex<LocalAiSetupOrchestrator>> {
    app.state::<Mutex<LocalAiSetupOrchestrator>>()
}

fn snapshot_setup_orchestration_status(app: &tauri::AppHandle) -> LocalAiSetupOrchestrationStatus {
    setup_orchestrator_state(app)
        .lock()
        .map(|guard| guard.status.clone())
        .unwrap_or_default()
}

fn next_setup_run_id(current: u64) -> u64 {
    current.wrapping_add(1).max(1)
}

fn should_abort_setup_run(
    app: &tauri::AppHandle,
    run_id: u64,
) -> Result<Option<LocalAiSetupOrchestrationStatus>, String> {
    let orchestrator = setup_orchestrator_state(app);
    let guard = orchestrator
        .lock()
        .map_err(|_| "Local AI setup orchestrator lock poisoned".to_string())?;
    if guard.run_id != run_id || guard.cancel_requested {
        return Ok(Some(guard.status.clone()));
    }
    Ok(None)
}

fn set_setup_orchestration_status(
    app: &tauri::AppHandle,
    status: LocalAiSetupOrchestrationStatus,
    config: Option<LocalAiConfig>,
    busy: bool,
) -> Result<LocalAiSetupOrchestrationStatus, String> {
    let orchestrator = setup_orchestrator_state(app);
    let mut guard = orchestrator
        .lock()
        .map_err(|_| "Local AI setup orchestrator lock poisoned".to_string())?;
    guard.status = status.clone();
    guard.config = config;
    guard.busy = busy;
    drop(guard);
    emit_setup_orchestration_refresh(app);
    Ok(status)
}

fn snapshot_setup_inputs(
    app: &tauri::AppHandle,
) -> Result<
    (
        LocalAiRuntimeStatus,
        LocalAiRuntimeCatalog,
        LocalAiModelCatalog,
    ),
    String,
> {
    let runtime_snapshot = {
        let runtime = app.state::<Mutex<crate::local_ai_runtime::LocalAiRuntimeManager>>();
        let snapshot = runtime
            .lock()
            .map_err(|_| "Local AI runtime lock poisoned".to_string())?
            .snapshot();
        snapshot
    };

    let runtime_catalog = {
        let runtimes =
            app.state::<Mutex<crate::local_ai_runtime_packages::LocalAiRuntimePackageManager>>();
        let mut runtimes = runtimes
            .lock()
            .map_err(|_| "Local AI runtime packages lock poisoned".to_string())?;
        runtimes.get_catalog(app)?
    };

    let model_catalog = {
        let models = app.state::<Mutex<crate::local_ai_models::LocalAiModelManager>>();
        let mut models = models
            .lock()
            .map_err(|_| "Local AI models lock poisoned".to_string())?;
        models.get_catalog(app)?
    };

    Ok((runtime_snapshot, runtime_catalog, model_catalog))
}

fn build_setup_waiting_status(
    previous: &LocalAiSetupOrchestrationStatus,
    state: LocalAiSetupOrchestrationState,
    action: LocalAiSetupNextAction,
    message: Option<String>,
) -> LocalAiSetupOrchestrationStatus {
    let mut next = previous.clone();
    next.state = state;
    next.current_action = Some(action);
    next.updated_at = Some(chrono::Utc::now().to_rfc3339());
    next.message = message;
    next.last_error = None;
    next
}

fn build_setup_terminal_status(
    previous: &LocalAiSetupOrchestrationStatus,
    state: LocalAiSetupOrchestrationState,
    action: Option<LocalAiSetupNextAction>,
    message: Option<String>,
    error: Option<String>,
) -> LocalAiSetupOrchestrationStatus {
    let mut next = previous.clone();
    next.state = state;
    next.current_action = action;
    next.updated_at = Some(chrono::Utc::now().to_rfc3339());
    next.message = message;
    next.last_error = error;
    next
}

fn parse_utc_timestamp(value: Option<&str>) -> Option<chrono::DateTime<chrono::Utc>> {
    value
        .and_then(|value| chrono::DateTime::parse_from_rfc3339(value).ok())
        .map(|value| value.with_timezone(&chrono::Utc))
}

fn status_update_stalled(
    updated_at: Option<&str>,
    now: chrono::DateTime<chrono::Utc>,
    limit: Duration,
) -> bool {
    parse_utc_timestamp(updated_at)
        .and_then(|updated_at| {
            chrono::Duration::from_std(limit)
                .ok()
                .map(|limit| now - updated_at > limit)
        })
        .unwrap_or(false)
}

fn stop_all_local_ai_lanes(app: &tauri::AppHandle) -> Result<(), String> {
    let runtime = app.state::<Mutex<crate::local_ai_runtime::LocalAiRuntimeManager>>();
    let mut runtime = runtime
        .lock()
        .map_err(|_| "Local AI runtime lock poisoned".to_string())?;
    let snapshot = runtime.snapshot();
    if snapshot.generation.pid.is_some() {
        let _ = runtime.stop_lane(LocalAiLaneId::Generation)?;
    }
    if snapshot.embedding.pid.is_some() {
        let _ = runtime.stop_lane(LocalAiLaneId::Embedding)?;
    }
    if snapshot.vision.pid.is_some() {
        let _ = runtime.stop_lane(LocalAiLaneId::Vision)?;
    }
    Ok(())
}

fn perform_setup_action(
    app: &tauri::AppHandle,
    plan: &LocalAiSetupPlan,
    action: LocalAiSetupNextAction,
) -> Result<(), String> {
    match action {
        LocalAiSetupNextAction::DownloadRuntime => {
            let runtime_id = plan
                .runtime
                .as_ref()
                .map(|entry| entry.runtime_id.clone())
                .ok_or_else(|| {
                    "No recommended runtime available for the current setup".to_string()
                })?;
            let runtimes = app
                .state::<Mutex<crate::local_ai_runtime_packages::LocalAiRuntimePackageManager>>();
            let mut runtimes = runtimes
                .lock()
                .map_err(|_| "Local AI runtime packages lock poisoned".to_string())?;
            let _ = runtimes.start_download(app, &runtime_id)?;
        }
        LocalAiSetupNextAction::ActivateRuntime => {
            stop_all_local_ai_lanes(app)?;
            let runtime_id = plan
                .runtime
                .as_ref()
                .map(|entry| entry.runtime_id.clone())
                .ok_or_else(|| {
                    "No recommended runtime available for the current setup".to_string()
                })?;
            let runtimes = app
                .state::<Mutex<crate::local_ai_runtime_packages::LocalAiRuntimePackageManager>>();
            let mut runtimes = runtimes
                .lock()
                .map_err(|_| "Local AI runtime packages lock poisoned".to_string())?;
            runtimes.activate_runtime(app, &runtime_id)?;
        }
        LocalAiSetupNextAction::DownloadEmbeddingModel => {
            let model_id = plan
                .embedding_model
                .as_ref()
                .map(|entry| entry.model_id.clone())
                .ok_or_else(|| {
                    "No recommended embedding model available for the current setup".to_string()
                })?;
            let models = app.state::<Mutex<crate::local_ai_models::LocalAiModelManager>>();
            let mut models = models
                .lock()
                .map_err(|_| "Local AI models lock poisoned".to_string())?;
            let _ = models.start_download(app, &model_id, true)?;
        }
        LocalAiSetupNextAction::DownloadGenerationModel => {
            let model_id = plan
                .generation_model
                .as_ref()
                .map(|entry| entry.model_id.clone())
                .ok_or_else(|| {
                    "No recommended generation model available for the current setup".to_string()
                })?;
            let models = app.state::<Mutex<crate::local_ai_models::LocalAiModelManager>>();
            let mut models = models
                .lock()
                .map_err(|_| "Local AI models lock poisoned".to_string())?;
            let _ = models.start_download(app, &model_id, true)?;
        }
        LocalAiSetupNextAction::BlockedBySafeMode
        | LocalAiSetupNextAction::RuntimeDownloadInProgress
        | LocalAiSetupNextAction::ModelDownloadInProgress
        | LocalAiSetupNextAction::Ready
        | LocalAiSetupNextAction::ManualAttention => {}
    }

    Ok(())
}

pub fn start_setup_orchestration_for_app(
    app: &tauri::AppHandle,
    config: LocalAiConfig,
) -> Result<LocalAiSetupOrchestrationStatus, String> {
    let storage_dir = local_ai_storage_dir(app)?;
    save_config(&config, &storage_dir)?;

    let now = chrono::Utc::now().to_rfc3339();
    let initial = LocalAiSetupOrchestrationStatus {
        state: LocalAiSetupOrchestrationState::Running,
        current_action: None,
        started_at: Some(now.clone()),
        updated_at: Some(now),
        steps_completed: 0,
        message: None,
        last_error: None,
    };
    {
        let orchestrator = setup_orchestrator_state(app);
        let mut guard = orchestrator
            .lock()
            .map_err(|_| "Local AI setup orchestrator lock poisoned".to_string())?;
        guard.run_id = next_setup_run_id(guard.run_id);
        guard.cancel_requested = false;
        guard.status = initial.clone();
        guard.config = Some(config.clone());
        guard.busy = false;
    }
    emit_setup_orchestration_refresh(app);
    resume_setup_orchestration_for_app(app)
}

pub fn cancel_setup_orchestration_for_app(
    app: &tauri::AppHandle,
) -> Result<LocalAiSetupOrchestrationStatus, String> {
    let current = {
        let orchestrator = setup_orchestrator_state(app);
        let mut guard = orchestrator
            .lock()
            .map_err(|_| "Local AI setup orchestrator lock poisoned".to_string())?;
        guard.cancel_requested = true;
        guard.status.clone()
    };
    {
        let runtimes =
            app.state::<Mutex<crate::local_ai_runtime_packages::LocalAiRuntimePackageManager>>();
        if let Ok(mut runtimes) = runtimes.lock() {
            let _ = runtimes.cancel_download();
        };
    }
    {
        let models = app.state::<Mutex<crate::local_ai_models::LocalAiModelManager>>();
        if let Ok(mut models) = models.lock() {
            let _ = models.cancel_download();
        };
    }
    set_setup_orchestration_status(
        app,
        build_setup_terminal_status(
            &current,
            LocalAiSetupOrchestrationState::Cancelled,
            current.current_action,
            Some("Setup cancelled".to_string()),
            None,
        ),
        None,
        false,
    )
}

pub fn resume_setup_orchestration_for_app(
    app: &tauri::AppHandle,
) -> Result<LocalAiSetupOrchestrationStatus, String> {
    let (config, mut status, run_id) = {
        let orchestrator = setup_orchestrator_state(app);
        let mut guard = orchestrator
            .lock()
            .map_err(|_| "Local AI setup orchestrator lock poisoned".to_string())?;
        if guard.busy {
            return Ok(guard.status.clone());
        }
        let Some(config) = guard.config.clone() else {
            return Ok(guard.status.clone());
        };
        guard.busy = true;
        (config, guard.status.clone(), guard.run_id)
    };

    let result = (|| {
        for _ in 0..SETUP_ORCHESTRATION_STEP_LIMIT {
            if let Some(aborted) = should_abort_setup_run(app, run_id)? {
                return Ok(aborted);
            }
            let (runtime_snapshot, runtime_catalog, model_catalog) = snapshot_setup_inputs(app)?;
            let now = chrono::Utc::now();
            let plan = get_setup_plan(
                app,
                Some(config.clone()),
                runtime_snapshot,
                runtime_catalog.clone(),
                model_catalog.clone(),
            )?;

            let waiting_for_runtime_download = status.state
                == LocalAiSetupOrchestrationState::WaitingForDownload
                && matches!(
                    status.current_action,
                    Some(
                        LocalAiSetupNextAction::DownloadRuntime
                            | LocalAiSetupNextAction::RuntimeDownloadInProgress
                    )
                );
            let waiting_for_model_download = status.state
                == LocalAiSetupOrchestrationState::WaitingForDownload
                && matches!(
                    status.current_action,
                    Some(
                        LocalAiSetupNextAction::DownloadEmbeddingModel
                            | LocalAiSetupNextAction::DownloadGenerationModel
                            | LocalAiSetupNextAction::ModelDownloadInProgress
                    )
                );

            if waiting_for_runtime_download {
                if let Some(error) = runtime_catalog.download.error.clone() {
                    return Ok(build_setup_terminal_status(
                        &status,
                        LocalAiSetupOrchestrationState::Error,
                        Some(LocalAiSetupNextAction::DownloadRuntime),
                        None,
                        Some(error),
                    ));
                }
                if matches!(
                    runtime_catalog.download.state,
                    LocalAiRuntimeDownloadState::Downloading
                        | LocalAiRuntimeDownloadState::Verifying
                        | LocalAiRuntimeDownloadState::Extracting
                ) && status_update_stalled(
                    runtime_catalog.download.updated_at.as_deref(),
                    now,
                    SETUP_DOWNLOAD_STALL_TIMEOUT,
                ) {
                    return Ok(build_setup_terminal_status(
                        &status,
                        LocalAiSetupOrchestrationState::Error,
                        Some(LocalAiSetupNextAction::RuntimeDownloadInProgress),
                        None,
                        Some("Runtime download stalled during setup orchestration".to_string()),
                    ));
                }
            }
            if waiting_for_model_download {
                if let Some(error) = model_catalog.download.error.clone() {
                    return Ok(build_setup_terminal_status(
                        &status,
                        LocalAiSetupOrchestrationState::Error,
                        Some(LocalAiSetupNextAction::ModelDownloadInProgress),
                        None,
                        Some(error),
                    ));
                }
                if matches!(
                    model_catalog.download.state,
                    LocalAiModelDownloadState::Downloading | LocalAiModelDownloadState::Verifying
                ) && status_update_stalled(
                    model_catalog.download.updated_at.as_deref(),
                    now,
                    SETUP_DOWNLOAD_STALL_TIMEOUT,
                ) {
                    return Ok(build_setup_terminal_status(
                        &status,
                        LocalAiSetupOrchestrationState::Error,
                        Some(LocalAiSetupNextAction::ModelDownloadInProgress),
                        None,
                        Some("Model download stalled during setup orchestration".to_string()),
                    ));
                }
            }
            if waiting_for_runtime_download
                && matches!(
                    runtime_catalog.download.state,
                    LocalAiRuntimeDownloadState::Cancelled
                )
                || waiting_for_model_download
                    && matches!(
                        model_catalog.download.state,
                        LocalAiModelDownloadState::Cancelled
                    )
            {
                return Ok(build_setup_terminal_status(
                    &status,
                    LocalAiSetupOrchestrationState::Cancelled,
                    status.current_action,
                    Some("Setup cancelled".to_string()),
                    None,
                ));
            }

            match plan.next_action {
                LocalAiSetupNextAction::BlockedBySafeMode => {
                    return Ok(build_setup_waiting_status(
                        &status,
                        LocalAiSetupOrchestrationState::WaitingForUser,
                        plan.next_action,
                        Some("Safe mode blocks Local AI setup".to_string()),
                    ));
                }
                LocalAiSetupNextAction::RuntimeDownloadInProgress
                | LocalAiSetupNextAction::ModelDownloadInProgress => {
                    return Ok(build_setup_waiting_status(
                        &status,
                        LocalAiSetupOrchestrationState::WaitingForDownload,
                        plan.next_action,
                        None,
                    ));
                }
                LocalAiSetupNextAction::ManualAttention => {
                    return Ok(build_setup_waiting_status(
                        &status,
                        LocalAiSetupOrchestrationState::WaitingForUser,
                        plan.next_action,
                        Some("The recommended setup needs manual attention".to_string()),
                    ));
                }
                LocalAiSetupNextAction::Ready => {
                    return Ok(build_setup_terminal_status(
                        &status,
                        LocalAiSetupOrchestrationState::Completed,
                        Some(LocalAiSetupNextAction::Ready),
                        Some("Local AI setup is ready".to_string()),
                        None,
                    ));
                }
                LocalAiSetupNextAction::DownloadRuntime
                | LocalAiSetupNextAction::ActivateRuntime
                | LocalAiSetupNextAction::DownloadEmbeddingModel
                | LocalAiSetupNextAction::DownloadGenerationModel => {
                    perform_setup_action(app, &plan, plan.next_action)?;
                    if let Some(aborted) = should_abort_setup_run(app, run_id)? {
                        return Ok(aborted);
                    }
                    status.state = LocalAiSetupOrchestrationState::Running;
                    status.current_action = Some(plan.next_action);
                    status.updated_at = Some(chrono::Utc::now().to_rfc3339());
                    status.steps_completed += 1;
                    status.message = None;
                    status.last_error = None;
                }
            }
        }

        Ok(build_setup_terminal_status(
            &status,
            LocalAiSetupOrchestrationState::Error,
            status.current_action,
            None,
            Some("Setup orchestration exceeded the safe step limit".to_string()),
        ))
    })();

    let final_status = match result {
        Ok(status) => status,
        Err(error) => build_setup_terminal_status(
            &status,
            LocalAiSetupOrchestrationState::Error,
            status.current_action,
            None,
            Some(error),
        ),
    };

    let keep_config = matches!(
        final_status.state,
        LocalAiSetupOrchestrationState::Running
            | LocalAiSetupOrchestrationState::WaitingForDownload
            | LocalAiSetupOrchestrationState::WaitingForUser
    );

    if let Some(aborted) = should_abort_setup_run(app, run_id)? {
        return Ok(aborted);
    }

    set_setup_orchestration_status(app, final_status, keep_config.then_some(config), false)
}

pub fn builtin_profiles() -> Vec<LocalAiProfile> {
    vec![
        LocalAiProfile {
            id: LocalAiProfileId::CpuFirst,
            label: "CPU-FIRST / IGP".to_string(),
            description: "Embedding-first profile for systems without a stable discrete GPU. Generation and OCR stay benchmark-gated.".to_string(),
            min_system_ram_gb: 8,
            recommended_vram_gb: None,
            generation_default_model: None,
            generation_alternatives: vec![
                "Qwen3-4B-Instruct-2507".to_string(),
                "Phi-4-mini-instruct".to_string(),
            ],
            embedding_default_model: "nomic-embed-text-v2-moe".to_string(),
            embedding_alternatives: vec!["BGE-M3".to_string()],
            ocr_default_model: Some("InternVL3-1B-Instruct".to_string()),
            ocr_alternatives: vec!["SmolVLM2-2.2B-Instruct".to_string()],
        },
        LocalAiProfile {
            id: LocalAiProfileId::Dgpu4Gb,
            label: "4 GB DGPU".to_string(),
            description: "Compact local generation for weaker GPUs. Embeddings stay the main always-on win; OCR is off by default.".to_string(),
            min_system_ram_gb: 8,
            recommended_vram_gb: Some(4),
            generation_default_model: Some("Phi-4-mini-instruct".to_string()),
            generation_alternatives: vec![
                "SmolLM3-3B".to_string(),
                "Qwen3-4B-Instruct-2507".to_string(),
            ],
            embedding_default_model: "nomic-embed-text-v2-moe".to_string(),
            embedding_alternatives: vec!["BGE-M3".to_string()],
            ocr_default_model: Some("InternVL3-1B-Instruct".to_string()),
            ocr_alternatives: vec!["SmolVLM2-2.2B-Instruct".to_string()],
        },
        LocalAiProfile {
            id: LocalAiProfileId::Baseline6Gb,
            label: "6 GB BASELINE".to_string(),
            description: "Recommended baseline for ClipNova. Balanced local generation plus always-on embeddings.".to_string(),
            min_system_ram_gb: 12,
            recommended_vram_gb: Some(6),
            generation_default_model: Some("Qwen3-4B-Instruct-2507".to_string()),
            generation_alternatives: vec![
                "Phi-4-mini-instruct".to_string(),
                "Gemma 3 4B IT".to_string(),
            ],
            embedding_default_model: "nomic-embed-text-v2-moe".to_string(),
            embedding_alternatives: vec!["BGE-M3".to_string()],
            ocr_default_model: Some("SmolVLM2-2.2B-Instruct".to_string()),
            ocr_alternatives: vec!["InternVL3-1B-Instruct".to_string()],
        },
        LocalAiProfile {
            id: LocalAiProfileId::Performance8Gb,
            label: "8+ GB PERFORMANCE".to_string(),
            description: "Higher-quality local generation with more headroom for OCR and longer prompts.".to_string(),
            min_system_ram_gb: 16,
            recommended_vram_gb: Some(8),
            generation_default_model: Some("Qwen3-8B".to_string()),
            generation_alternatives: vec![
                "Qwen3-4B-Instruct-2507".to_string(),
                "Gemma 3 4B IT".to_string(),
            ],
            embedding_default_model: "nomic-embed-text-v2-moe".to_string(),
            embedding_alternatives: vec!["BGE-M3".to_string()],
            ocr_default_model: Some("SmolVLM2-2.2B-Instruct".to_string()),
            ocr_alternatives: vec!["MiniCPM-V-2.6".to_string(), "InternVL3-1B-Instruct".to_string()],
        },
        LocalAiProfile {
            id: LocalAiProfileId::Workstation16Gb,
            label: "16+ GB WORKSTATION".to_string(),
            description: "High-end profile with optional heavy generation models and advanced vision candidates.".to_string(),
            min_system_ram_gb: 24,
            recommended_vram_gb: Some(16),
            generation_default_model: Some("Qwen3-8B".to_string()),
            generation_alternatives: vec![
                "Qwen3-30B-A3B-Instruct-2507".to_string(),
                "Qwen3-4B-Instruct-2507".to_string(),
            ],
            embedding_default_model: "nomic-embed-text-v2-moe".to_string(),
            embedding_alternatives: vec!["BGE-M3".to_string()],
            ocr_default_model: Some("MiniCPM-V-2.6".to_string()),
            ocr_alternatives: vec!["SmolVLM2-2.2B-Instruct".to_string(), "InternVL3-1B-Instruct".to_string()],
        },
    ]
}

pub fn get_status(
    app: &tauri::AppHandle,
    runtime: LocalAiRuntimeStatus,
) -> Result<LocalAiStatus, String> {
    let storage_dir = local_ai_storage_dir(app)?;
    let config = sync_config_with_crash_log(&storage_dir)?;
    let profiles = builtin_profiles();
    let hardware = probe_hardware()?;
    let benchmark_cache = load_benchmark_cache(&storage_dir);
    let worker = detect_worker(app);
    let recommended_profile = recommended_profile(&hardware, &benchmark_cache);
    let effective_profile = resolve_effective_profile(&config, &hardware, &benchmark_cache);

    Ok(LocalAiStatus {
        config,
        profiles,
        hardware: hardware.clone(),
        benchmark_cache,
        worker: worker.clone(),
        runtime,
        setup_orchestration: snapshot_setup_orchestration_status(app),
        effective_profile,
        using_recommended_profile: effective_profile == recommended_profile,
    })
}

pub fn get_setup_plan(
    app: &tauri::AppHandle,
    config_override: Option<LocalAiConfig>,
    runtime_status: LocalAiRuntimeStatus,
    runtime_catalog: LocalAiRuntimeCatalog,
    model_catalog: LocalAiModelCatalog,
) -> Result<LocalAiSetupPlan, String> {
    let storage_dir = local_ai_storage_dir(app)?;
    let hardware = probe_hardware()?;
    let benchmark_cache = load_benchmark_cache(&storage_dir);
    let config = match config_override {
        Some(config) => {
            validate_config(&config)?;
            config
        }
        None => sync_config_with_crash_log(&storage_dir)?,
    };
    let effective_profile = resolve_effective_profile(&config, &hardware, &benchmark_cache);
    let using_recommended_profile =
        effective_profile == recommended_profile(&hardware, &benchmark_cache);

    let runtime = select_setup_runtime(
        &runtime_catalog.runtimes,
        &hardware,
        &benchmark_cache,
        effective_profile,
    )
    .map(|entry| LocalAiSetupPlanRuntime {
        runtime_id: entry.runtime.id.clone(),
        label: entry.runtime.label.clone(),
        backend: entry.runtime.backend,
        description: entry.runtime.description.clone(),
        installed: entry.installed,
        active: entry.active,
        install_dir: entry.install_dir.clone(),
        server_path: entry.server_path.clone(),
    });

    let generation_model = select_setup_model(
        &model_catalog.models,
        LocalAiModelLane::Generation,
        effective_profile,
        &runtime_status,
        selected_model_override_for_lane(&config, LocalAiModelLane::Generation),
    );
    let embedding_model = select_setup_model(
        &model_catalog.models,
        LocalAiModelLane::Embedding,
        effective_profile,
        &runtime_status,
        selected_model_override_for_lane(&config, LocalAiModelLane::Embedding),
    );

    let runtime_ready = runtime
        .as_ref()
        .map(|entry| entry.installed && entry.active)
        .unwrap_or(false);
    let generation_ready = generation_model
        .as_ref()
        .map(|entry| entry.installed || !entry.required)
        .unwrap_or(true);
    let embedding_ready = embedding_model
        .as_ref()
        .map(|entry| entry.installed)
        .unwrap_or(false);
    let ready_for_local_tasks =
        !config.safe_mode && runtime_ready && generation_ready && embedding_ready;
    let next_action = determine_setup_next_action(
        config.safe_mode,
        &runtime_catalog.download.state,
        &model_catalog.download.state,
        runtime.as_ref(),
        generation_model.as_ref(),
        embedding_model.as_ref(),
        runtime_ready,
        generation_ready,
        embedding_ready,
        ready_for_local_tasks,
    );

    Ok(LocalAiSetupPlan {
        effective_profile,
        using_recommended_profile,
        benchmark_required: hardware.benchmark_required,
        benchmark_reason: hardware.benchmark_reason,
        benchmark_state: benchmark_cache.state,
        blocked_by_safe_mode: config.safe_mode,
        runtime_ready,
        generation_ready,
        embedding_ready,
        ready_for_local_tasks,
        next_action,
        runtime,
        generation_model,
        embedding_model,
    })
}

fn determine_setup_next_action(
    blocked_by_safe_mode: bool,
    runtime_download_state: &LocalAiRuntimeDownloadState,
    model_download_state: &LocalAiModelDownloadState,
    runtime: Option<&LocalAiSetupPlanRuntime>,
    generation_model: Option<&LocalAiSetupPlanModel>,
    embedding_model: Option<&LocalAiSetupPlanModel>,
    runtime_ready: bool,
    generation_ready: bool,
    embedding_ready: bool,
    ready_for_local_tasks: bool,
) -> LocalAiSetupNextAction {
    if blocked_by_safe_mode {
        return LocalAiSetupNextAction::BlockedBySafeMode;
    }

    if matches!(
        runtime_download_state,
        LocalAiRuntimeDownloadState::Downloading
            | LocalAiRuntimeDownloadState::Verifying
            | LocalAiRuntimeDownloadState::Extracting
    ) {
        return LocalAiSetupNextAction::RuntimeDownloadInProgress;
    }

    if matches!(
        model_download_state,
        LocalAiModelDownloadState::Downloading | LocalAiModelDownloadState::Verifying
    ) {
        return LocalAiSetupNextAction::ModelDownloadInProgress;
    }

    let Some(runtime) = runtime else {
        return LocalAiSetupNextAction::ManualAttention;
    };

    if !runtime_ready {
        if !runtime.installed {
            return LocalAiSetupNextAction::DownloadRuntime;
        }
        if !runtime.active {
            return LocalAiSetupNextAction::ActivateRuntime;
        }
    }

    if !embedding_ready {
        if let Some(model) = embedding_model {
            if !model.installed {
                return LocalAiSetupNextAction::DownloadEmbeddingModel;
            }
        }
        return LocalAiSetupNextAction::ManualAttention;
    }

    if !generation_ready {
        if let Some(model) = generation_model {
            if model.required && !model.installed {
                return LocalAiSetupNextAction::DownloadGenerationModel;
            }
        }
        return LocalAiSetupNextAction::ManualAttention;
    }

    if ready_for_local_tasks {
        return LocalAiSetupNextAction::Ready;
    }

    LocalAiSetupNextAction::ManualAttention
}

fn fallback_hardware_probe(reason: &str) -> LocalAiHardwareProbe {
    LocalAiHardwareProbe {
        platform: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        system_ram_mb: 0,
        gpu_adapters: Vec::new(),
        has_discrete_gpu: false,
        best_backend_hint: "cpu".to_string(),
        recommended_profile: LocalAiProfileId::CpuFirst,
        benchmark_required: true,
        benchmark_reason: format!(
            "Hardware probe unavailable; continuing with safe CPU-first fallback ({})",
            reason
        ),
    }
}

fn is_fallback_hardware_probe(probe: &LocalAiHardwareProbe) -> bool {
    probe.system_ram_mb == 0
        && probe.gpu_adapters.is_empty()
        && !probe.has_discrete_gpu
        && probe.best_backend_hint.eq_ignore_ascii_case("cpu")
        && probe.recommended_profile == LocalAiProfileId::CpuFirst
}

fn can_reuse_cached_hardware_probe(entry: &CachedHardwareProbe, force_refresh: bool) -> bool {
    if force_refresh {
        return false;
    }

    if !is_fallback_hardware_probe(&entry.probe) {
        return true;
    }

    entry.captured_at.elapsed() < HARDWARE_FALLBACK_CACHE_TTL
}

fn cache_hardware_probe(probe: &LocalAiHardwareProbe) {
    if let Ok(mut guard) = HARDWARE_PROBE_CACHE.lock() {
        *guard = Some(CachedHardwareProbe {
            probe: probe.clone(),
            captured_at: Instant::now(),
        });
    }
}

fn should_log_hardware_probe_failure(error: &str) -> bool {
    let Ok(mut guard) = LAST_HARDWARE_PROBE_FAILURE_LOG.lock() else {
        return true;
    };

    match guard.as_ref() {
        Some((last_error, captured_at))
            if last_error == error && captured_at.elapsed() < HARDWARE_PROBE_FAILURE_LOG_TTL =>
        {
            false
        }
        _ => {
            *guard = Some((error.to_string(), Instant::now()));
            true
        }
    }
}

pub fn clear_hardware_probe_cache() {
    if let Ok(mut guard) = HARDWARE_PROBE_CACHE.lock() {
        *guard = None;
    }
}

fn probe_hardware_uncached() -> Result<LocalAiHardwareProbe, String> {
    let platform = std::env::consts::OS.to_string();
    let arch = std::env::consts::ARCH.to_string();
    let system_ram_mb = detect_system_ram_mb()?;
    let gpu_adapters = detect_gpu_adapters().unwrap_or_default();
    let has_discrete_gpu = gpu_adapters.iter().any(|adapter| adapter.is_discrete);
    let best_backend_hint = detect_best_backend_hint(&gpu_adapters);
    let recommended_profile = recommend_profile(system_ram_mb, &arch, &gpu_adapters);
    let benchmark_required = benchmark_required(&arch, has_discrete_gpu, &gpu_adapters);
    let benchmark_reason =
        benchmark_reason(&arch, has_discrete_gpu, &gpu_adapters, recommended_profile);

    Ok(LocalAiHardwareProbe {
        platform,
        arch,
        system_ram_mb,
        gpu_adapters,
        has_discrete_gpu,
        best_backend_hint,
        recommended_profile,
        benchmark_required,
        benchmark_reason,
    })
}

pub fn probe_hardware() -> Result<LocalAiHardwareProbe, String> {
    probe_hardware_with_options(false)
}

pub fn probe_hardware_refresh() -> Result<LocalAiHardwareProbe, String> {
    probe_hardware_with_options(true)
}

fn probe_hardware_with_options(force_refresh: bool) -> Result<LocalAiHardwareProbe, String> {
    let cached = HARDWARE_PROBE_CACHE
        .lock()
        .ok()
        .and_then(|guard| guard.clone());

    if let Some(cached_probe) = cached.as_ref() {
        if can_reuse_cached_hardware_probe(cached_probe, force_refresh) {
            return Ok(cached_probe.probe.clone());
        }
    }

    let probe = match probe_hardware_uncached() {
        Ok(probe) => probe,
        Err(error) => {
            if should_log_hardware_probe_failure(&error) {
                eprintln!(
                    "[local_ai] hardware probe failed, using safe fallback: {}",
                    error
                );
            }
            if let Some(cached_probe) = cached.as_ref() {
                if !is_fallback_hardware_probe(&cached_probe.probe) {
                    return Ok(cached_probe.probe.clone());
                }
            }
            fallback_hardware_probe(&error)
        }
    };

    cache_hardware_probe(&probe);
    Ok(probe)
}

fn detect_worker(app: &tauri::AppHandle) -> LocalAiWorkerInfo {
    let storage_dir = local_ai_storage_dir(app).unwrap_or_else(|_| PathBuf::from("."));
    let config =
        sync_config_with_crash_log(&storage_dir).unwrap_or_else(|_| load_config(&storage_dir));

    if config.safe_mode {
        return LocalAiWorkerInfo {
            status: LocalAiEngineStatus::SafeMode,
            worker_path: None,
            runtime_path: None,
        };
    }

    let worker_path = resolve_worker_path(app).map(|path| path.display().to_string());
    let runtime_path = resolve_llama_server_path(app).map(|path| path.display().to_string());

    LocalAiWorkerInfo {
        status: if worker_path.is_some() {
            LocalAiEngineStatus::Bundled
        } else {
            LocalAiEngineStatus::Missing
        },
        worker_path,
        runtime_path,
    }
}

fn recommended_profile(
    hardware: &LocalAiHardwareProbe,
    benchmark_cache: &LocalAiBenchmarkCache,
) -> LocalAiProfileId {
    valid_benchmark_profile(hardware, benchmark_cache).unwrap_or(hardware.recommended_profile)
}

fn resolve_effective_profile(
    config: &LocalAiConfig,
    hardware: &LocalAiHardwareProbe,
    benchmark_cache: &LocalAiBenchmarkCache,
) -> LocalAiProfileId {
    let recommended = recommended_profile(hardware, benchmark_cache);
    if config.profile_mode == LocalAiProfileMode::Manual {
        config.selected_profile.unwrap_or(recommended)
    } else {
        recommended
    }
}

fn normalize_arch_label(arch: &str) -> &str {
    match arch {
        "x86_64" | "amd64" => "x64",
        "aarch64" => "arm64",
        other => other,
    }
}

fn runtime_score(
    entry: &LocalAiRuntimeCatalogEntry,
    profile: LocalAiProfileId,
    preferred_backend: &str,
) -> i32 {
    let mut score = 0;
    if !entry.runtime.recommended_profiles.contains(&profile) {
        score += 50;
    }
    if entry.runtime.backend != backend_from_hint(preferred_backend) {
        score += 20;
    }
    if !entry.installed {
        score += 10;
    }
    if !entry.active {
        score += 3;
    }
    score
}

fn benchmark_has_measurement_for_backend(
    hardware: &LocalAiHardwareProbe,
    benchmark_cache: &LocalAiBenchmarkCache,
) -> bool {
    match hardware.best_backend_hint.as_str() {
        "cuda" => benchmark_cache.cuda_tps.is_some(),
        "vulkan" => benchmark_cache.vulkan_tps.is_some(),
        _ => benchmark_cache.cpu_tps.is_some(),
    }
}

fn valid_benchmark_backend<'a>(
    hardware: &LocalAiHardwareProbe,
    benchmark_cache: &'a LocalAiBenchmarkCache,
) -> Option<&'a str> {
    if benchmark_cache.state != LocalAiBenchmarkState::Ready {
        return None;
    }

    let best_backend = benchmark_cache.best_backend.as_deref()?;
    if hardware.has_discrete_gpu
        && best_backend.eq_ignore_ascii_case("cpu")
        && !benchmark_has_measurement_for_backend(hardware, benchmark_cache)
    {
        return None;
    }

    Some(best_backend)
}

fn valid_benchmark_profile(
    hardware: &LocalAiHardwareProbe,
    benchmark_cache: &LocalAiBenchmarkCache,
) -> Option<LocalAiProfileId> {
    let profile = benchmark_cache.recommended_profile?;
    if valid_benchmark_backend(hardware, benchmark_cache).is_none() {
        return None;
    }
    Some(profile)
}

fn backend_from_hint(hint: &str) -> LocalAiRuntimeBackend {
    match hint {
        "cuda" => LocalAiRuntimeBackend::Cuda,
        "vulkan" => LocalAiRuntimeBackend::Vulkan,
        _ => LocalAiRuntimeBackend::Cpu,
    }
}

fn select_setup_runtime<'a>(
    runtimes: &'a [LocalAiRuntimeCatalogEntry],
    hardware: &LocalAiHardwareProbe,
    benchmark_cache: &LocalAiBenchmarkCache,
    profile: LocalAiProfileId,
) -> Option<&'a LocalAiRuntimeCatalogEntry> {
    let preferred_backend = valid_benchmark_backend(hardware, benchmark_cache)
        .unwrap_or(hardware.best_backend_hint.as_str());
    let platform = hardware.platform.as_str();
    let arch = normalize_arch_label(hardware.arch.as_str());

    let mut candidates = runtimes
        .iter()
        .filter(|entry| {
            entry.runtime.platform.eq_ignore_ascii_case(platform)
                && normalize_arch_label(entry.runtime.arch.as_str()).eq_ignore_ascii_case(arch)
        })
        .collect::<Vec<_>>();

    if candidates.is_empty() {
        return None;
    }

    candidates.sort_by_key(|entry| runtime_score(entry, profile, preferred_backend));
    candidates.first().copied()
}

fn profile_model_names(profile: &LocalAiProfile, lane: LocalAiModelLane) -> (Vec<String>, bool) {
    match lane {
        LocalAiModelLane::Generation => {
            let required = profile.generation_default_model.is_some();
            let names = profile
                .generation_default_model
                .iter()
                .cloned()
                .chain(profile.generation_alternatives.iter().cloned())
                .collect::<Vec<_>>();
            (names, required)
        }
        LocalAiModelLane::Embedding => (
            std::iter::once(profile.embedding_default_model.clone())
                .chain(profile.embedding_alternatives.iter().cloned())
                .collect(),
            true,
        ),
        LocalAiModelLane::Vision => (
            profile
                .ocr_default_model
                .iter()
                .cloned()
                .chain(profile.ocr_alternatives.iter().cloned())
                .collect(),
            profile.ocr_default_model.is_some(),
        ),
    }
}

fn model_score(
    entry: &LocalAiModelCatalogEntry,
    profile: LocalAiProfileId,
    name_rank: usize,
) -> i32 {
    let mut score = (name_rank as i32) * 10;
    if !entry.model.recommended_profiles.contains(&profile) {
        score += 15;
    }
    if entry.installed_path.is_some() {
        score -= 20;
    }
    score
}

fn select_setup_model(
    models: &[LocalAiModelCatalogEntry],
    lane: LocalAiModelLane,
    profile_id: LocalAiProfileId,
    runtime_status: &LocalAiRuntimeStatus,
    override_model_id: Option<&str>,
) -> Option<LocalAiSetupPlanModel> {
    let profile = builtin_profiles()
        .into_iter()
        .find(|candidate| candidate.id == profile_id)?;

    let loaded_model_path = match lane {
        LocalAiModelLane::Generation => runtime_status.generation.loaded_model_path.as_deref(),
        LocalAiModelLane::Embedding => runtime_status.embedding.loaded_model_path.as_deref(),
        LocalAiModelLane::Vision => None,
    };

    if let Some(model_id) = override_model_id {
        let entry = models.iter().find(|entry| {
            entry.model.id == model_id && entry.model.lane == lane && !entry.revoked
        })?;
        let installed_path = entry.installed_path.clone();
        let loaded_on_lane = installed_path
            .as_deref()
            .zip(loaded_model_path)
            .map(|(installed, loaded)| installed == loaded)
            .unwrap_or(false);

        return Some(LocalAiSetupPlanModel {
            model_id: entry.model.id.clone(),
            lane,
            name: entry.model.name.clone(),
            variant: entry.model.variant.clone(),
            license_name: entry.model.license_name.clone(),
            installed: entry.installed_path.is_some(),
            installed_path,
            required: true,
            loaded_on_lane,
        });
    }

    let (preferred_names, required) = profile_model_names(&profile, lane.clone());
    if preferred_names.is_empty() {
        return None;
    }

    let mut candidates = models
        .iter()
        .filter(|entry| entry.model.lane == lane && !entry.revoked)
        .filter_map(|entry| {
            let rank = preferred_names
                .iter()
                .position(|name| name == &entry.model.name)?;
            Some((model_score(entry, profile_id, rank), entry))
        })
        .collect::<Vec<_>>();

    if candidates.is_empty() {
        return None;
    }

    candidates.sort_by_key(|(score, entry)| (*score, entry.model.size_bytes));
    let entry = candidates.first()?.1;
    let installed_path = entry.installed_path.clone();
    let loaded_on_lane = installed_path
        .as_deref()
        .zip(loaded_model_path)
        .map(|(installed, loaded)| installed == loaded)
        .unwrap_or(false);

    Some(LocalAiSetupPlanModel {
        model_id: entry.model.id.clone(),
        lane,
        name: entry.model.name.clone(),
        variant: entry.model.variant.clone(),
        license_name: entry.model.license_name.clone(),
        installed: entry.installed_path.is_some(),
        installed_path,
        required,
        loaded_on_lane,
    })
}

pub fn worker_candidate_paths(app: &tauri::AppHandle) -> Vec<PathBuf> {
    let mut paths = Vec::new();

    if let Some(dev_target_dir) = option_env!("CLIPNOVA_SIDECAR_DEV_TARGET") {
        let dev_target_dir = PathBuf::from(dev_target_dir);
        paths.push(dev_target_dir.join("debug").join(WORKER_BINARY_NAME));
        paths.push(dev_target_dir.join("release").join(WORKER_BINARY_NAME));
    }

    if let Ok(current_exe) = std::env::current_exe() {
        if let Some(parent) = current_exe.parent() {
            paths.push(parent.join(WORKER_BINARY_NAME));
            paths.push(parent.join("sidecar").join(WORKER_BINARY_NAME));
        }
    }

    if let Ok(resource_dir) = app.path().resource_dir() {
        paths.push(resource_dir.join(WORKER_BINARY_NAME));
        paths.push(resource_dir.join("sidecar").join(WORKER_BINARY_NAME));
    }

    if let Ok(local_data_dir) = app.path().app_local_data_dir() {
        paths.push(local_data_dir.join("local-ai").join(WORKER_BINARY_NAME));
    }

    if let Ok(current_dir) = std::env::current_dir() {
        let target = std::env::var("TARGET").unwrap_or_default();
        if !target.is_empty() {
            paths.push(current_dir.join("src-tauri").join("binaries").join(format!(
                "clipnova-ai-worker-{}{}",
                target,
                std::env::consts::EXE_SUFFIX
            )));
        }
        paths.push(
            current_dir
                .join("src-tauri")
                .join("sidecar")
                .join("clipnova-ai-worker")
                .join("target")
                .join("debug")
                .join(WORKER_BINARY_NAME),
        );
        paths.push(
            current_dir
                .join("src-tauri")
                .join("sidecar")
                .join("clipnova-ai-worker")
                .join("target")
                .join("release")
                .join(WORKER_BINARY_NAME),
        );
        paths.push(
            current_dir
                .join("sidecar")
                .join("clipnova-ai-worker")
                .join("target")
                .join("debug")
                .join(WORKER_BINARY_NAME),
        );
        paths.push(
            current_dir
                .join("sidecar")
                .join("clipnova-ai-worker")
                .join("target")
                .join("release")
                .join(WORKER_BINARY_NAME),
        );
    }

    paths
}

pub fn resolve_worker_path(app: &tauri::AppHandle) -> Option<PathBuf> {
    worker_candidate_paths(app)
        .into_iter()
        .find(|path| path.exists())
}

pub fn runtime_candidate_paths(app: &tauri::AppHandle) -> Vec<PathBuf> {
    let mut paths = Vec::new();

    if let Ok(current_exe) = std::env::current_exe() {
        if let Some(parent) = current_exe.parent() {
            paths.push(parent.join(LLAMA_SERVER_BINARY_NAME));
            paths.push(parent.join("runtime").join(LLAMA_SERVER_BINARY_NAME));
        }
    }

    if let Ok(resource_dir) = app.path().resource_dir() {
        paths.push(resource_dir.join(LLAMA_SERVER_BINARY_NAME));
        paths.push(resource_dir.join("runtime").join(LLAMA_SERVER_BINARY_NAME));
    }

    if let Ok(local_data_dir) = app.path().app_local_data_dir() {
        paths.push(
            local_data_dir
                .join("local-ai")
                .join("runtime")
                .join(LLAMA_SERVER_BINARY_NAME),
        );
        paths.push(
            local_data_dir
                .join("local_ai")
                .join("runtime")
                .join(LLAMA_SERVER_BINARY_NAME),
        );
    }

    if let Ok(current_dir) = std::env::current_dir() {
        paths.push(
            current_dir
                .join("src-tauri")
                .join("binaries")
                .join(LLAMA_SERVER_BINARY_NAME),
        );
        paths.push(
            current_dir
                .join("src-tauri")
                .join("sidecar")
                .join("runtime")
                .join(LLAMA_SERVER_BINARY_NAME),
        );
    }

    paths
}

pub fn resolve_llama_server_path(app: &tauri::AppHandle) -> Option<PathBuf> {
    if let Some(active_runtime) =
        crate::local_ai_runtime_packages::resolve_active_runtime_binary(app)
    {
        return Some(active_runtime);
    }

    runtime_candidate_paths(app)
        .into_iter()
        .find(|path| path.exists())
}

fn benchmark_required(
    arch: &str,
    has_discrete_gpu: bool,
    gpu_adapters: &[LocalAiGpuAdapter],
) -> bool {
    arch.contains("arm") || !has_discrete_gpu || !gpu_adapters.is_empty()
}

fn benchmark_reason(
    arch: &str,
    has_discrete_gpu: bool,
    gpu_adapters: &[LocalAiGpuAdapter],
    recommended_profile: LocalAiProfileId,
) -> String {
    if arch.contains("arm") {
        return "Windows on ARM needs a runtime benchmark before enabling generation or vision."
            .to_string();
    }

    if !has_discrete_gpu && !gpu_adapters.is_empty() {
        return "Integrated graphics can outperform or underperform CPU depending on the model. Benchmark before enabling heavier lanes.".to_string();
    }

    if !gpu_adapters.is_empty() {
        return format!(
            "Detected GPU acceleration candidates for {:?}. Run the runtime benchmark after the local worker is installed.",
            recommended_profile.as_str()
        );
    }

    "CPU-first systems should confirm a compact local profile with the runtime benchmark before enabling generation.".to_string()
}

fn detect_best_backend_hint(gpu_adapters: &[LocalAiGpuAdapter]) -> String {
    if gpu_adapters
        .iter()
        .any(|adapter| adapter.vendor == "nvidia" && adapter.is_discrete)
    {
        return "cuda".to_string();
    }

    if !gpu_adapters.is_empty() {
        return "vulkan".to_string();
    }

    "cpu".to_string()
}

fn recommend_profile(
    system_ram_mb: u64,
    arch: &str,
    gpu_adapters: &[LocalAiGpuAdapter],
) -> LocalAiProfileId {
    if arch.contains("arm") {
        return LocalAiProfileId::CpuFirst;
    }

    let max_dedicated_vram_mb = gpu_adapters
        .iter()
        .filter(|adapter| adapter.is_discrete)
        .filter_map(|adapter| adapter.dedicated_vram_mb)
        .max()
        .unwrap_or(0);

    if max_dedicated_vram_mb >= 16 * 1024 && system_ram_mb >= 24 * 1024 {
        return LocalAiProfileId::Workstation16Gb;
    }

    if max_dedicated_vram_mb >= 8 * 1024 && system_ram_mb >= 16 * 1024 {
        return LocalAiProfileId::Performance8Gb;
    }

    if max_dedicated_vram_mb >= 6 * 1024 && system_ram_mb >= 12 * 1024 {
        return LocalAiProfileId::Baseline6Gb;
    }

    if max_dedicated_vram_mb >= 4 * 1024 && system_ram_mb >= 8 * 1024 {
        return LocalAiProfileId::Dgpu4Gb;
    }

    LocalAiProfileId::CpuFirst
}

fn detect_system_ram_mb() -> Result<u64, String> {
    #[cfg(target_os = "windows")]
    {
        let mut status = MEMORYSTATUSEX {
            dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
            ..unsafe { std::mem::zeroed() }
        };

        let ok = unsafe { GlobalMemoryStatusEx(&mut status) };
        if ok == 0 {
            return Err("GlobalMemoryStatusEx failed".to_string());
        }

        return Ok(status.ullTotalPhys / (1024 * 1024));
    }

    #[cfg(not(target_os = "windows"))]
    {
        Ok(0)
    }
}

fn detect_gpu_adapters() -> Result<Vec<LocalAiGpuAdapter>, String> {
    #[cfg(target_os = "windows")]
    {
        let root = open_registry_key(
            HKEY_LOCAL_MACHINE,
            r"SYSTEM\CurrentControlSet\Control\Video",
        )?;
        let subkeys = enum_registry_subkeys(root.raw())?;
        let mut seen = HashSet::new();
        let mut adapters = Vec::new();

        for subkey in subkeys {
            let adapter_key_path =
                format!(r"SYSTEM\CurrentControlSet\Control\Video\{}\0000", subkey);
            let Ok(adapter_key) = open_registry_key(HKEY_LOCAL_MACHINE, &adapter_key_path) else {
                continue;
            };

            let name = read_registry_string(adapter_key.raw(), "DriverDesc")?
                .or_else(|| {
                    read_registry_string(adapter_key.raw(), "HardwareInformation.AdapterString")
                        .ok()
                        .flatten()
                })
                .unwrap_or_default()
                .trim()
                .to_string();
            if name.is_empty() {
                continue;
            }

            let provider_name = read_registry_string(adapter_key.raw(), "ProviderName")?;
            let pnp_device_id = read_registry_string(adapter_key.raw(), "MatchingDeviceId")?;
            let dedicated_vram_mb =
                read_registry_u64(adapter_key.raw(), "HardwareInformation.qwMemorySize")?
                    .or_else(|| {
                        read_registry_u64(adapter_key.raw(), "HardwareInformation.MemorySize")
                            .ok()
                            .flatten()
                    })
                    .map(|bytes| bytes / (1024 * 1024))
                    .filter(|value| *value > 0);

            let vendor =
                detect_gpu_vendor(&name, pnp_device_id.as_deref(), provider_name.as_deref());
            let is_integrated = is_integrated_gpu(&name, &vendor);
            let dedupe_key = format!(
                "{}|{}|{}",
                name,
                vendor,
                pnp_device_id.clone().unwrap_or_default()
            );
            if !seen.insert(dedupe_key) {
                continue;
            }

            let backend_candidates = backend_candidates_for_vendor(&vendor);
            adapters.push(LocalAiGpuAdapter {
                name,
                vendor: vendor.to_string(),
                dedicated_vram_mb,
                shared_vram_mb: None,
                is_integrated,
                is_discrete: !is_integrated,
                backend_candidates: backend_candidates
                    .into_iter()
                    .map(|value| value.to_string())
                    .collect(),
            });
        }

        Ok(adapters)
    }

    #[cfg(not(target_os = "windows"))]
    {
        Ok(Vec::new())
    }
}

#[cfg(target_os = "windows")]
fn detect_gpu_vendor(
    name: &str,
    pnp_device_id: Option<&str>,
    provider_name: Option<&str>,
) -> &'static str {
    let lower_name = name.to_ascii_lowercase();
    let lower_pnp = pnp_device_id.unwrap_or_default().to_ascii_lowercase();
    let lower_provider = provider_name.unwrap_or_default().to_ascii_lowercase();

    if lower_name.contains("nvidia")
        || lower_pnp.contains("ven_10de")
        || lower_provider.contains("nvidia")
    {
        return "nvidia";
    }

    if lower_name.contains("intel")
        || lower_pnp.contains("ven_8086")
        || lower_provider.contains("intel")
    {
        return "intel";
    }

    if lower_name.contains("amd")
        || lower_name.contains("radeon")
        || lower_pnp.contains("ven_1002")
        || lower_pnp.contains("ven_1022")
        || lower_provider.contains("amd")
        || lower_provider.contains("advanced micro devices")
    {
        return "amd";
    }

    "unknown"
}

#[cfg(target_os = "windows")]
fn is_integrated_gpu(name: &str, vendor: &str) -> bool {
    let lower = name.to_ascii_lowercase();

    if vendor == "intel" {
        return true;
    }

    if vendor == "amd" {
        if lower.contains("radeon(tm) graphics")
            || lower.contains("radeon graphics")
            || lower.contains("vega")
            || lower.contains("780m")
            || lower.contains("680m")
            || lower.contains("apu")
        {
            return true;
        }
    }

    false
}

#[cfg(target_os = "windows")]
fn backend_candidates_for_vendor(vendor: &str) -> Vec<&'static str> {
    match vendor {
        "nvidia" => vec!["cuda", "vulkan", "cpu"],
        "amd" | "intel" => vec!["vulkan", "cpu"],
        _ => vec!["cpu"],
    }
}

#[cfg(target_os = "windows")]
struct RegistryKey(HKEY);

#[cfg(target_os = "windows")]
impl RegistryKey {
    fn raw(&self) -> HKEY {
        self.0
    }
}

#[cfg(target_os = "windows")]
impl Drop for RegistryKey {
    fn drop(&mut self) {
        unsafe {
            RegCloseKey(self.0);
        }
    }
}

#[cfg(target_os = "windows")]
fn wide_string(value: &str) -> Vec<u16> {
    OsStr::new(value)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

#[cfg(target_os = "windows")]
fn open_registry_key(root: HKEY, subkey: &str) -> Result<RegistryKey, String> {
    let mut handle = std::ptr::null_mut();
    let subkey_wide = wide_string(subkey);
    let status = unsafe { RegOpenKeyExW(root, subkey_wide.as_ptr(), 0, KEY_READ, &mut handle) };
    if status != 0 {
        return Err(format!("RegOpenKeyExW({}) failed: {}", subkey, status));
    }
    Ok(RegistryKey(handle))
}

#[cfg(target_os = "windows")]
fn enum_registry_subkeys(key: HKEY) -> Result<Vec<String>, String> {
    let mut values = Vec::new();
    let mut index = 0;

    loop {
        let mut buffer = vec![0u16; 256];
        let mut len = (buffer.len() - 1) as u32;
        let status = unsafe {
            RegEnumKeyExW(
                key,
                index,
                buffer.as_mut_ptr(),
                &mut len,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            )
        };

        if status == ERROR_NO_MORE_ITEMS {
            break;
        }
        if status != 0 {
            return Err(format!("RegEnumKeyExW failed: {}", status));
        }

        values.push(String::from_utf16_lossy(&buffer[..len as usize]));
        index += 1;
    }

    Ok(values)
}

#[cfg(target_os = "windows")]
fn query_registry_value(key: HKEY, name: &str) -> Result<Option<(u32, Vec<u8>)>, String> {
    let name_wide = wide_string(name);
    let mut value_type = 0u32;
    let mut size = 0u32;
    let status = unsafe {
        RegQueryValueExW(
            key,
            name_wide.as_ptr(),
            std::ptr::null_mut(),
            &mut value_type,
            std::ptr::null_mut(),
            &mut size,
        )
    };

    if status == ERROR_FILE_NOT_FOUND {
        return Ok(None);
    }
    if status != 0 {
        return Err(format!(
            "RegQueryValueExW({}) size failed: {}",
            name, status
        ));
    }

    let mut data = vec![0u8; size as usize];
    let status = unsafe {
        RegQueryValueExW(
            key,
            name_wide.as_ptr(),
            std::ptr::null_mut(),
            &mut value_type,
            data.as_mut_ptr(),
            &mut size,
        )
    };
    if status != 0 {
        return Err(format!(
            "RegQueryValueExW({}) read failed: {}",
            name, status
        ));
    }

    data.truncate(size as usize);
    Ok(Some((value_type, data)))
}

#[cfg(target_os = "windows")]
fn decode_registry_utf16(data: &[u8]) -> Option<String> {
    if data.len() < 2 {
        return None;
    }

    let mut wide = Vec::with_capacity(data.len() / 2);
    for chunk in data.chunks_exact(2) {
        wide.push(u16::from_le_bytes([chunk[0], chunk[1]]));
    }

    while matches!(wide.last(), Some(0)) {
        wide.pop();
    }

    if wide.is_empty() {
        return None;
    }

    Some(String::from_utf16_lossy(&wide))
}

#[cfg(target_os = "windows")]
fn read_registry_string(key: HKEY, name: &str) -> Result<Option<String>, String> {
    let Some((value_type, data)) = query_registry_value(key, name)? else {
        return Ok(None);
    };

    match value_type {
        REG_SZ | REG_EXPAND_SZ => {
            Ok(decode_registry_utf16(&data).map(|value| value.trim().to_string()))
        }
        _ => Ok(None),
    }
}

#[cfg(target_os = "windows")]
fn parse_registry_u64(data: &[u8], value_type: u32) -> Option<u64> {
    match value_type {
        REG_QWORD if data.len() >= 8 => Some(u64::from_le_bytes([
            data[0], data[1], data[2], data[3], data[4], data[5], data[6], data[7],
        ])),
        REG_DWORD if data.len() >= 4 => {
            Some(u32::from_le_bytes([data[0], data[1], data[2], data[3]]) as u64)
        }
        REG_BINARY if data.len() >= 8 => Some(u64::from_le_bytes([
            data[0], data[1], data[2], data[3], data[4], data[5], data[6], data[7],
        ])),
        REG_BINARY if data.len() >= 4 => {
            Some(u32::from_le_bytes([data[0], data[1], data[2], data[3]]) as u64)
        }
        REG_SZ | REG_EXPAND_SZ => decode_registry_utf16(data).and_then(|value| {
            let trimmed = value.trim();
            if let Some(hex) = trimmed.strip_prefix("0x") {
                u64::from_str_radix(hex, 16).ok()
            } else {
                trimmed.parse::<u64>().ok()
            }
        }),
        _ => None,
    }
}

#[cfg(target_os = "windows")]
fn read_registry_u64(key: HKEY, name: &str) -> Result<Option<u64>, String> {
    let Some((value_type, data)) = query_registry_value(key, name)? else {
        return Ok(None);
    };

    Ok(parse_registry_u64(&data, value_type))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::local_ai_models::{
        LocalAiModelCatalogEntry, LocalAiModelDownloadState, LocalAiModelInstallState,
    };
    use crate::local_ai_runtime_packages::{
        LocalAiRuntimeArchive, LocalAiRuntimeCatalogEntry, LocalAiRuntimeDownloadState,
        LocalAiRuntimeInstallState,
    };
    use tempfile::tempdir;

    #[test]
    fn local_ai_config_roundtrip_works() {
        let dir = tempdir().expect("tempdir");
        let config = LocalAiConfig {
            mode: LocalAiMode::Hybrid,
            sensitive_policy: SensitiveDataPolicy::AskEveryTime,
            profile_mode: LocalAiProfileMode::Manual,
            selected_profile: Some(LocalAiProfileId::Performance8Gb),
            selected_generation_model_id: Some("qwen3_4b_instruct_2507_q4_k_m".to_string()),
            selected_embedding_model_id: Some("nomic_embed_text_v2_moe_q4_0".to_string()),
            selected_vision_model_id: Some("qwen2_5_vl_3b_q4_k_m".to_string()),
            keep_embedding_warm: true,
            keep_generation_warm: true,
            enable_vision_lane: true,
            safe_mode: false,
            crash_count_24h: 2,
            context_size: Some(4096),
            gpu_layers: Some(32),
            flash_attention: Some(true),
            cache_type_k: Some("q8_0".to_string()),
            cache_type_v: Some("q8_0".to_string()),
        };

        save_config(&config, dir.path()).expect("save");
        let loaded = load_config(dir.path());

        assert_eq!(loaded, config);
    }

    #[test]
    fn local_only_requires_never_send_policy() {
        let config = LocalAiConfig {
            mode: LocalAiMode::LocalOnly,
            sensitive_policy: SensitiveDataPolicy::AllowCloud,
            ..LocalAiConfig::default()
        };

        assert!(validate_config(&config).is_err());
    }

    #[test]
    fn validate_config_rejects_wrong_lane_model_override() {
        let config = LocalAiConfig {
            selected_generation_model_id: Some("nomic_embed_text_v2_moe_q4_0".to_string()),
            ..LocalAiConfig::default()
        };

        let error =
            validate_config(&config).expect_err("generation lane should reject embedding model");
        assert!(error.contains("does not belong to the 'generation' lane"));
    }

    #[test]
    fn recommends_6gb_profile_for_midrange_dgpu() {
        let profile = recommend_profile(
            16 * 1024,
            "x86_64",
            &[LocalAiGpuAdapter {
                name: "NVIDIA GeForce RTX 3060".to_string(),
                vendor: "nvidia".to_string(),
                dedicated_vram_mb: Some(6 * 1024),
                shared_vram_mb: None,
                is_integrated: false,
                is_discrete: true,
                backend_candidates: vec![
                    "cuda".to_string(),
                    "vulkan".to_string(),
                    "cpu".to_string(),
                ],
            }],
        );

        assert_eq!(profile, LocalAiProfileId::Baseline6Gb);
    }

    #[test]
    fn recommends_cpu_first_when_only_integrated_gpu_exists() {
        let profile = recommend_profile(
            16 * 1024,
            "x86_64",
            &[LocalAiGpuAdapter {
                name: "Intel Iris Xe Graphics".to_string(),
                vendor: "intel".to_string(),
                dedicated_vram_mb: Some(256),
                shared_vram_mb: None,
                is_integrated: true,
                is_discrete: false,
                backend_candidates: vec!["vulkan".to_string(), "cpu".to_string()],
            }],
        );

        assert_eq!(profile, LocalAiProfileId::CpuFirst);
    }

    #[test]
    fn sync_config_with_crash_log_enables_safe_mode_after_five_recent_crashes() {
        let dir = tempdir().expect("tempdir");
        let now = chrono::Utc::now();
        let records = (0..5)
            .map(|index| LocalAiCrashRecord {
                at: (now - chrono::Duration::minutes(index)).to_rfc3339(),
                lane: Some(LocalAiLaneId::Generation),
                reason: "worker crashed".to_string(),
            })
            .collect::<Vec<_>>();
        save_crash_log(dir.path(), &records).expect("save crash log");

        let config = sync_config_with_crash_log(dir.path()).expect("sync config");
        assert!(config.safe_mode);
        assert_eq!(config.crash_count_24h, 5);
    }

    #[test]
    fn sync_config_with_crash_log_prunes_old_entries() {
        let dir = tempdir().expect("tempdir");
        let now = chrono::Utc::now();
        let records = vec![
            LocalAiCrashRecord {
                at: (now - chrono::Duration::hours(30)).to_rfc3339(),
                lane: Some(LocalAiLaneId::Generation),
                reason: "old crash".to_string(),
            },
            LocalAiCrashRecord {
                at: now.to_rfc3339(),
                lane: Some(LocalAiLaneId::Embedding),
                reason: "fresh crash".to_string(),
            },
        ];
        save_crash_log(dir.path(), &records).expect("save crash log");

        let config = sync_config_with_crash_log(dir.path()).expect("sync config");
        let remaining = load_crash_log(dir.path()).expect("load crash log");

        assert!(!config.safe_mode);
        assert_eq!(config.crash_count_24h, 1);
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].reason, "fresh crash");
    }

    #[test]
    fn setup_plan_prefers_installed_profile_runtime_and_models() {
        let hardware = LocalAiHardwareProbe {
            platform: "windows".to_string(),
            arch: "x86_64".to_string(),
            system_ram_mb: 16 * 1024,
            gpu_adapters: Vec::new(),
            has_discrete_gpu: true,
            best_backend_hint: "cuda".to_string(),
            recommended_profile: LocalAiProfileId::Baseline6Gb,
            benchmark_required: false,
            benchmark_reason: "ready".to_string(),
        };
        let benchmark = LocalAiBenchmarkCache {
            state: LocalAiBenchmarkState::Ready,
            best_backend: Some("cuda".to_string()),
            recommended_profile: Some(LocalAiProfileId::Baseline6Gb),
            ..LocalAiBenchmarkCache::default()
        };

        let runtime_entries = vec![
            LocalAiRuntimeCatalogEntry {
                runtime: crate::local_ai_runtime_packages::LocalAiRuntimeRegistryEntry {
                    id: "cpu".to_string(),
                    label: "CPU".to_string(),
                    backend: LocalAiRuntimeBackend::Cpu,
                    platform: "windows".to_string(),
                    arch: "x64".to_string(),
                    release_tag: "x".to_string(),
                    description: "cpu".to_string(),
                    min_system_ram_gb: 8,
                    min_vram_gb: None,
                    recommended_profiles: vec![LocalAiProfileId::CpuFirst],
                    archives: vec![LocalAiRuntimeArchive {
                        id: "runtime".to_string(),
                        label: "runtime".to_string(),
                        file_name: "cpu.zip".to_string(),
                        download_url: "https://example.invalid/cpu.zip".to_string(),
                        sha256: "abc".to_string(),
                        size_bytes: 1,
                    }],
                },
                state: LocalAiRuntimeInstallState::Installed,
                installed: true,
                active: true,
                install_dir: Some("cpu".to_string()),
                server_path: Some("cpu".to_string()),
            },
            LocalAiRuntimeCatalogEntry {
                runtime: crate::local_ai_runtime_packages::LocalAiRuntimeRegistryEntry {
                    id: "cuda".to_string(),
                    label: "CUDA".to_string(),
                    backend: LocalAiRuntimeBackend::Cuda,
                    platform: "windows".to_string(),
                    arch: "x64".to_string(),
                    release_tag: "x".to_string(),
                    description: "cuda".to_string(),
                    min_system_ram_gb: 12,
                    min_vram_gb: Some(6),
                    recommended_profiles: vec![LocalAiProfileId::Baseline6Gb],
                    archives: vec![LocalAiRuntimeArchive {
                        id: "runtime".to_string(),
                        label: "runtime".to_string(),
                        file_name: "cuda.zip".to_string(),
                        download_url: "https://example.invalid/cuda.zip".to_string(),
                        sha256: "def".to_string(),
                        size_bytes: 1,
                    }],
                },
                state: LocalAiRuntimeInstallState::Installed,
                installed: true,
                active: true,
                install_dir: Some("cuda".to_string()),
                server_path: Some("cuda".to_string()),
            },
        ];
        let runtime = select_setup_runtime(
            &runtime_entries,
            &hardware,
            &benchmark,
            LocalAiProfileId::Baseline6Gb,
        )
        .expect("runtime");

        assert_eq!(runtime.runtime.id, "cuda");

        let model = select_setup_model(
            &vec![
                LocalAiModelCatalogEntry {
                    model: crate::local_ai_models::LocalAiModelRegistryEntry {
                        id: "phi".to_string(),
                        lane: LocalAiModelLane::Generation,
                        name: "Phi-4-mini-instruct".to_string(),
                        variant: "Q4".to_string(),
                        repo_id: "phi".to_string(),
                        file_name: "phi.gguf".to_string(),
                        download_url: "https://example.invalid/phi.gguf".to_string(),
                        sha256: "ghi".to_string(),
                        size_bytes: 100,
                        license_id: "mit".to_string(),
                        license_name: "MIT".to_string(),
                        min_system_ram_gb: 8,
                        min_vram_gb: Some(4),
                        recommended_profiles: vec![LocalAiProfileId::Baseline6Gb],
                        mmproj_file_name: None,
                        mmproj_download_url: None,
                        mmproj_sha256: None,
                        mmproj_size_bytes: None,
                    },
                    state: LocalAiModelInstallState::Downloaded,
                    installed_path: Some("phi.gguf".to_string()),
                    installed_bytes: Some(100),
                    license_accepted: true,
                    revoked: false,
                },
                LocalAiModelCatalogEntry {
                    model: crate::local_ai_models::LocalAiModelRegistryEntry {
                        id: "qwen".to_string(),
                        lane: LocalAiModelLane::Generation,
                        name: "Qwen3-4B-Instruct-2507".to_string(),
                        variant: "Q4".to_string(),
                        repo_id: "qwen".to_string(),
                        file_name: "qwen.gguf".to_string(),
                        download_url: "https://example.invalid/qwen.gguf".to_string(),
                        sha256: "jkl".to_string(),
                        size_bytes: 120,
                        license_id: "apache".to_string(),
                        license_name: "Apache-2.0".to_string(),
                        min_system_ram_gb: 12,
                        min_vram_gb: Some(6),
                        recommended_profiles: vec![LocalAiProfileId::Baseline6Gb],
                        mmproj_file_name: None,
                        mmproj_download_url: None,
                        mmproj_sha256: None,
                        mmproj_size_bytes: None,
                    },
                    state: LocalAiModelInstallState::NotDownloaded,
                    installed_path: None,
                    installed_bytes: None,
                    license_accepted: false,
                    revoked: false,
                },
            ],
            LocalAiModelLane::Generation,
            LocalAiProfileId::Baseline6Gb,
            &LocalAiRuntimeStatus {
                generation: default_lane_runtime_status(LocalAiLaneId::Generation),
                embedding: default_lane_runtime_status(LocalAiLaneId::Embedding),
                vision: default_lane_runtime_status(LocalAiLaneId::Vision),
            },
            None,
        )
        .expect("model");

        assert_eq!(model.model_id, "phi");
        assert!(model.installed);
    }

    #[test]
    fn select_setup_model_prefers_override_model() {
        let models = vec![
            LocalAiModelCatalogEntry {
                model: crate::local_ai_models::LocalAiModelRegistryEntry {
                    id: "phi".to_string(),
                    lane: LocalAiModelLane::Generation,
                    name: "Phi-4-mini-instruct".to_string(),
                    variant: "Q4".to_string(),
                    repo_id: "phi".to_string(),
                    file_name: "phi.gguf".to_string(),
                    download_url: "https://example.invalid/phi.gguf".to_string(),
                    sha256: "ghi".to_string(),
                    size_bytes: 100,
                    license_id: "mit".to_string(),
                    license_name: "MIT".to_string(),
                    min_system_ram_gb: 8,
                    min_vram_gb: Some(4),
                    recommended_profiles: vec![LocalAiProfileId::Dgpu4Gb],
                    mmproj_file_name: None,
                    mmproj_download_url: None,
                    mmproj_sha256: None,
                    mmproj_size_bytes: None,
                },
                state: LocalAiModelInstallState::Downloaded,
                installed_path: Some("phi.gguf".to_string()),
                installed_bytes: Some(100),
                license_accepted: true,
                revoked: false,
            },
            LocalAiModelCatalogEntry {
                model: crate::local_ai_models::LocalAiModelRegistryEntry {
                    id: "qwen".to_string(),
                    lane: LocalAiModelLane::Generation,
                    name: "Qwen3-4B-Instruct-2507".to_string(),
                    variant: "Q4".to_string(),
                    repo_id: "qwen".to_string(),
                    file_name: "qwen.gguf".to_string(),
                    download_url: "https://example.invalid/qwen.gguf".to_string(),
                    sha256: "jkl".to_string(),
                    size_bytes: 120,
                    license_id: "apache".to_string(),
                    license_name: "Apache-2.0".to_string(),
                    min_system_ram_gb: 12,
                    min_vram_gb: Some(6),
                    recommended_profiles: vec![LocalAiProfileId::Baseline6Gb],
                    mmproj_file_name: None,
                    mmproj_download_url: None,
                    mmproj_sha256: None,
                    mmproj_size_bytes: None,
                },
                state: LocalAiModelInstallState::Downloaded,
                installed_path: Some("qwen.gguf".to_string()),
                installed_bytes: Some(120),
                license_accepted: true,
                revoked: false,
            },
        ];

        let selected = select_setup_model(
            &models,
            LocalAiModelLane::Generation,
            LocalAiProfileId::Baseline6Gb,
            &LocalAiRuntimeStatus {
                generation: default_lane_runtime_status(LocalAiLaneId::Generation),
                embedding: default_lane_runtime_status(LocalAiLaneId::Embedding),
                vision: default_lane_runtime_status(LocalAiLaneId::Vision),
            },
            Some("phi"),
        )
        .expect("override model");

        assert_eq!(selected.model_id, "phi");
        assert!(selected.installed);
        assert!(selected.required);
    }

    #[test]
    fn setup_plan_requests_runtime_download_when_runtime_is_missing() {
        let action = determine_setup_next_action(
            false,
            &LocalAiRuntimeDownloadState::Idle,
            &LocalAiModelDownloadState::Idle,
            Some(&LocalAiSetupPlanRuntime {
                runtime_id: "cuda".to_string(),
                label: "CUDA".to_string(),
                backend: LocalAiRuntimeBackend::Cuda,
                description: "cuda".to_string(),
                installed: false,
                active: false,
                install_dir: None,
                server_path: None,
            }),
            None,
            None,
            false,
            true,
            true,
            false,
        );

        assert_eq!(action, LocalAiSetupNextAction::DownloadRuntime);
    }

    #[test]
    fn setup_plan_prioritizes_embedding_download_once_runtime_is_ready() {
        let action = determine_setup_next_action(
            false,
            &LocalAiRuntimeDownloadState::Idle,
            &LocalAiModelDownloadState::Idle,
            Some(&LocalAiSetupPlanRuntime {
                runtime_id: "cuda".to_string(),
                label: "CUDA".to_string(),
                backend: LocalAiRuntimeBackend::Cuda,
                description: "cuda".to_string(),
                installed: true,
                active: true,
                install_dir: Some("runtime".to_string()),
                server_path: Some("runtime".to_string()),
            }),
            Some(&LocalAiSetupPlanModel {
                model_id: "qwen".to_string(),
                lane: LocalAiModelLane::Generation,
                name: "Qwen".to_string(),
                variant: "Q4".to_string(),
                license_name: "Apache-2.0".to_string(),
                installed: false,
                installed_path: None,
                required: true,
                loaded_on_lane: false,
            }),
            Some(&LocalAiSetupPlanModel {
                model_id: "embed".to_string(),
                lane: LocalAiModelLane::Embedding,
                name: "Embed".to_string(),
                variant: "Q8".to_string(),
                license_name: "Apache-2.0".to_string(),
                installed: false,
                installed_path: None,
                required: true,
                loaded_on_lane: false,
            }),
            true,
            false,
            false,
            false,
        );

        assert_eq!(action, LocalAiSetupNextAction::DownloadEmbeddingModel);
    }

    #[test]
    fn setup_stall_detection_flags_old_timestamp() {
        let now = chrono::Utc::now();
        let stale = (now - chrono::Duration::seconds(180)).to_rfc3339();

        assert!(status_update_stalled(
            Some(&stale),
            now,
            Duration::from_secs(120)
        ));
    }

    #[test]
    fn setup_stall_detection_ignores_recent_timestamp() {
        let now = chrono::Utc::now();
        let recent = (now - chrono::Duration::seconds(15)).to_rfc3339();

        assert!(!status_update_stalled(
            Some(&recent),
            now,
            Duration::from_secs(120)
        ));
    }

    #[test]
    fn fallback_hardware_probe_is_safe_and_cpu_first() {
        let probe = fallback_hardware_probe("timeout");

        assert_eq!(probe.best_backend_hint, "cpu");
        assert_eq!(probe.recommended_profile, LocalAiProfileId::CpuFirst);
        assert!(probe.benchmark_required);
        assert!(probe.benchmark_reason.contains("timeout"));
    }

    #[test]
    fn stale_cached_fallback_probe_is_not_reused() {
        let cached = CachedHardwareProbe {
            probe: fallback_hardware_probe("timeout"),
            captured_at: Instant::now() - HARDWARE_FALLBACK_CACHE_TTL - Duration::from_secs(1),
        };

        assert!(!can_reuse_cached_hardware_probe(&cached, false));
    }

    #[test]
    fn recent_cached_fallback_probe_is_reused_briefly() {
        let cached = CachedHardwareProbe {
            probe: fallback_hardware_probe("timeout"),
            captured_at: Instant::now(),
        };

        assert!(can_reuse_cached_hardware_probe(&cached, false));
    }

    #[test]
    fn repeated_hardware_probe_failure_logs_are_throttled() {
        if let Ok(mut guard) = LAST_HARDWARE_PROBE_FAILURE_LOG.lock() {
            *guard = None;
        }

        assert!(should_log_hardware_probe_failure("timeout"));
        assert!(!should_log_hardware_probe_failure("timeout"));
        assert!(should_log_hardware_probe_failure("different-timeout"));

        if let Ok(mut guard) = LAST_HARDWARE_PROBE_FAILURE_LOG.lock() {
            *guard = None;
        }
    }

    #[test]
    fn force_refresh_bypasses_even_valid_cached_probe() {
        let cached = CachedHardwareProbe {
            probe: LocalAiHardwareProbe {
                platform: "windows".to_string(),
                arch: "x86_64".to_string(),
                system_ram_mb: 16 * 1024,
                gpu_adapters: Vec::new(),
                has_discrete_gpu: false,
                best_backend_hint: "cpu".to_string(),
                recommended_profile: LocalAiProfileId::CpuFirst,
                benchmark_required: false,
                benchmark_reason: "ok".to_string(),
            },
            captured_at: Instant::now(),
        };

        assert!(!can_reuse_cached_hardware_probe(&cached, true));
    }

    #[test]
    fn stale_cpu_only_benchmark_does_not_override_detected_cuda_profile() {
        let hardware = LocalAiHardwareProbe {
            platform: "windows".to_string(),
            arch: "x86_64".to_string(),
            system_ram_mb: 16 * 1024,
            gpu_adapters: vec![LocalAiGpuAdapter {
                name: "NVIDIA GeForce GTX 1660 Ti".to_string(),
                vendor: "nvidia".to_string(),
                dedicated_vram_mb: Some(6 * 1024),
                shared_vram_mb: None,
                is_integrated: false,
                is_discrete: true,
                backend_candidates: vec![
                    "cuda".to_string(),
                    "vulkan".to_string(),
                    "cpu".to_string(),
                ],
            }],
            has_discrete_gpu: true,
            best_backend_hint: "cuda".to_string(),
            recommended_profile: LocalAiProfileId::Baseline6Gb,
            benchmark_required: true,
            benchmark_reason: "benchmark recommended".to_string(),
        };
        let stale_cpu_only = LocalAiBenchmarkCache {
            state: LocalAiBenchmarkState::Ready,
            cpu_tps: Some(11.0),
            cuda_tps: None,
            vulkan_tps: None,
            best_backend: Some("cpu".to_string()),
            recommended_profile: Some(LocalAiProfileId::CpuFirst),
            generation_ok: Some(true),
            ..LocalAiBenchmarkCache::default()
        };

        assert_eq!(
            recommended_profile(&hardware, &stale_cpu_only),
            LocalAiProfileId::Baseline6Gb
        );
        assert_eq!(valid_benchmark_backend(&hardware, &stale_cpu_only), None);
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn parse_registry_u64_reads_qword_values() {
        let bytes = 6_442_450_944u64.to_le_bytes();
        assert_eq!(parse_registry_u64(&bytes, REG_QWORD), Some(6_442_450_944));
    }
}
