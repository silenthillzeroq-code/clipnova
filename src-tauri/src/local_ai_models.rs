use crate::local_ai::{LocalAiLaneId, LocalAiProfileId};
use once_cell::sync::Lazy;
use reqwest::blocking::Client;
use reqwest::header::{CONTENT_LENGTH, CONTENT_RANGE, RANGE};
use reqwest::StatusCode;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeSet;
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};
use tauri::{Emitter, Manager};

const MODEL_LICENSES_FILE: &str = "accepted_licenses.json";
const TMP_FILE_SUFFIX: &str = ".tmp";
const TMP_RETENTION_DAYS: i64 = 7;
const BUFFER_SIZE: usize = 256 * 1024;
pub const LOCAL_AI_MODEL_DOWNLOAD_STATUS_EVENT: &str = "local-ai-model-download-status";
pub const LOCAL_AI_MODEL_CATALOG_REFRESH_EVENT: &str = "local-ai-model-catalog-refresh";

static BUILTIN_MODEL_REGISTRY: Lazy<LocalAiModelRegistryManifest> = Lazy::new(|| {
    serde_json::from_str(include_str!("../resources/local_ai_model_registry.json"))
        .expect("local_ai_model_registry.json must be valid")
});

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LocalAiModelLane {
    Generation,
    Embedding,
    Vision,
}

impl From<LocalAiLaneId> for LocalAiModelLane {
    fn from(value: LocalAiLaneId) -> Self {
        match value {
            LocalAiLaneId::Generation => Self::Generation,
            LocalAiLaneId::Embedding => Self::Embedding,
            LocalAiLaneId::Vision => Self::Vision,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LocalAiModelRegistryEntry {
    pub id: String,
    pub lane: LocalAiModelLane,
    pub name: String,
    pub variant: String,
    pub repo_id: String,
    pub file_name: String,
    pub download_url: String,
    pub sha256: String,
    pub size_bytes: u64,
    pub license_id: String,
    pub license_name: String,
    pub min_system_ram_gb: u64,
    pub min_vram_gb: Option<u64>,
    #[serde(default)]
    pub recommended_profiles: Vec<LocalAiProfileId>,
    #[serde(default)]
    pub mmproj_file_name: Option<String>,
    #[serde(default)]
    pub mmproj_download_url: Option<String>,
    #[serde(default)]
    pub mmproj_sha256: Option<String>,
    #[serde(default)]
    pub mmproj_size_bytes: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LocalAiModelRegistryManifest {
    pub version: u32,
    #[serde(default)]
    pub revoked_models: Vec<String>,
    pub models: Vec<LocalAiModelRegistryEntry>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LocalAiModelInstallState {
    NotDownloaded,
    Downloading,
    Downloaded,
    Revoked,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LocalAiModelDownloadState {
    Idle,
    Downloading,
    Verifying,
    Completed,
    Cancelled,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LocalAiModelDownloadStatus {
    pub state: LocalAiModelDownloadState,
    pub model_id: Option<String>,
    pub received_bytes: u64,
    pub total_bytes: Option<u64>,
    pub progress: Option<f64>,
    pub speed_bytes_per_sec: Option<f64>,
    pub started_at: Option<String>,
    pub updated_at: Option<String>,
    pub final_path: Option<String>,
    pub error: Option<String>,
}

impl Default for LocalAiModelDownloadStatus {
    fn default() -> Self {
        Self {
            state: LocalAiModelDownloadState::Idle,
            model_id: None,
            received_bytes: 0,
            total_bytes: None,
            progress: None,
            speed_bytes_per_sec: None,
            started_at: None,
            updated_at: None,
            final_path: None,
            error: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LocalAiModelCatalogEntry {
    #[serde(flatten)]
    pub model: LocalAiModelRegistryEntry,
    pub state: LocalAiModelInstallState,
    pub installed_path: Option<String>,
    pub installed_bytes: Option<u64>,
    pub license_accepted: bool,
    pub revoked: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LocalAiModelCatalog {
    pub version: u32,
    pub storage_dir: String,
    pub revoked_models: Vec<String>,
    pub download: LocalAiModelDownloadStatus,
    pub models: Vec<LocalAiModelCatalogEntry>,
}

pub struct LocalAiModelManager {
    status: Arc<Mutex<LocalAiModelDownloadStatus>>,
    cancel_flag: Option<Arc<AtomicBool>>,
    worker: Option<JoinHandle<()>>,
}

impl Default for LocalAiModelManager {
    fn default() -> Self {
        Self {
            status: Arc::new(Mutex::new(LocalAiModelDownloadStatus::default())),
            cancel_flag: None,
            worker: None,
        }
    }
}

impl LocalAiModelManager {
    pub fn get_catalog(&mut self, app: &tauri::AppHandle) -> Result<LocalAiModelCatalog, String> {
        self.reap_finished_worker();

        let models_root = models_root_dir(app)?;
        ensure_dir(&models_root)?;
        cleanup_stale_tmp_files(&models_root)?;

        let accepted_licenses = load_accepted_licenses(&models_root)?;
        let status = self.current_status();
        let manifest = &*BUILTIN_MODEL_REGISTRY;

        let entries = manifest
            .models
            .iter()
            .cloned()
            .map(|model| {
                let license_accepted = accepted_licenses.contains(&model.license_id);
                let installed_path = final_model_path(&models_root, &model);
                let revoked = manifest.revoked_models.iter().any(|id| id == &model.id);
                let is_installed = installed_path.exists();
                let is_downloading = status.model_id.as_deref() == Some(model.id.as_str())
                    && matches!(
                        status.state,
                        LocalAiModelDownloadState::Downloading
                            | LocalAiModelDownloadState::Verifying
                    );
                let state = if revoked {
                    LocalAiModelInstallState::Revoked
                } else if is_downloading {
                    LocalAiModelInstallState::Downloading
                } else if is_installed {
                    LocalAiModelInstallState::Downloaded
                } else {
                    LocalAiModelInstallState::NotDownloaded
                };
                let installed_bytes = installed_path
                    .metadata()
                    .ok()
                    .map(|metadata| metadata.len());

                LocalAiModelCatalogEntry {
                    model,
                    state,
                    installed_path: installed_path
                        .exists()
                        .then(|| installed_path.display().to_string()),
                    installed_bytes,
                    license_accepted,
                    revoked,
                }
            })
            .collect();

        Ok(LocalAiModelCatalog {
            version: manifest.version,
            storage_dir: models_root.display().to_string(),
            revoked_models: manifest.revoked_models.clone(),
            download: status,
            models: entries,
        })
    }

    pub fn current_status(&self) -> LocalAiModelDownloadStatus {
        self.status
            .lock()
            .map(|guard| guard.clone())
            .unwrap_or_default()
    }

    pub fn start_download(
        &mut self,
        app: &tauri::AppHandle,
        model_id: &str,
        accept_license: bool,
    ) -> Result<LocalAiModelDownloadStatus, String> {
        self.reap_finished_worker();
        if self.is_download_active() {
            return Err("Another model download is already in progress".to_string());
        }

        let manifest = &*BUILTIN_MODEL_REGISTRY;
        let entry = manifest
            .models
            .iter()
            .find(|entry| entry.id == model_id)
            .cloned()
            .ok_or_else(|| format!("Unknown local AI model '{}'", model_id))?;

        if manifest.revoked_models.iter().any(|id| id == model_id) {
            return Err("This model has been revoked and cannot be installed".to_string());
        }

        validate_registry_url(&entry.download_url)?;

        let models_root = models_root_dir(app)?;
        ensure_dir(&models_root)?;
        let accepted_licenses = load_accepted_licenses(&models_root)?;
        if !accepted_licenses.contains(&entry.license_id) && !accept_license {
            return Err(format!(
                "License acceptance required for {} ({})",
                entry.name, entry.license_name
            ));
        }
        if !accepted_licenses.contains(&entry.license_id) && accept_license {
            let mut updated = accepted_licenses;
            updated.insert(entry.license_id.clone());
            save_accepted_licenses(&models_root, &updated)?;
        }

        let final_path = final_model_path(&models_root, &entry);
        if final_path.exists() {
            let completed = LocalAiModelDownloadStatus {
                state: LocalAiModelDownloadState::Completed,
                model_id: Some(entry.id.clone()),
                received_bytes: entry.size_bytes,
                total_bytes: Some(entry.size_bytes),
                progress: Some(1.0),
                speed_bytes_per_sec: None,
                started_at: Some(chrono::Utc::now().to_rfc3339()),
                updated_at: Some(chrono::Utc::now().to_rfc3339()),
                final_path: Some(final_path.display().to_string()),
                error: None,
            };
            self.set_status(completed.clone());
            emit_model_download_status(app, &completed);
            emit_model_catalog_refresh(app);
            let _ = crate::local_ai::resume_setup_orchestration_for_app(app);
            return Ok(completed);
        }

        let cancel_flag = Arc::new(AtomicBool::new(false));
        let status = Arc::clone(&self.status);
        let worker_cancel_flag = Arc::clone(&cancel_flag);
        let models_root_for_thread = models_root.clone();
        let app_handle = app.clone();

        let started_status = LocalAiModelDownloadStatus {
            state: LocalAiModelDownloadState::Downloading,
            model_id: Some(entry.id.clone()),
            received_bytes: 0,
            total_bytes: Some(entry.size_bytes),
            progress: Some(0.0),
            speed_bytes_per_sec: None,
            started_at: Some(chrono::Utc::now().to_rfc3339()),
            updated_at: Some(chrono::Utc::now().to_rfc3339()),
            final_path: Some(final_path.display().to_string()),
            error: None,
        };
        self.set_status(started_status.clone());
        emit_model_download_status(app, &started_status);

        let worker = std::thread::spawn(move || {
            if let Err(error) = perform_download(
                &app_handle,
                entry,
                &models_root_for_thread,
                &status,
                &worker_cancel_flag,
            ) {
                let final_status = if worker_cancel_flag.load(Ordering::SeqCst) {
                    LocalAiModelDownloadStatus {
                        state: LocalAiModelDownloadState::Cancelled,
                        updated_at: Some(chrono::Utc::now().to_rfc3339()),
                        error: None,
                        ..status.lock().map(|guard| guard.clone()).unwrap_or_default()
                    }
                } else {
                    LocalAiModelDownloadStatus {
                        state: LocalAiModelDownloadState::Error,
                        updated_at: Some(chrono::Utc::now().to_rfc3339()),
                        error: Some(error),
                        ..status.lock().map(|guard| guard.clone()).unwrap_or_default()
                    }
                };
                if let Ok(mut guard) = status.lock() {
                    *guard = final_status;
                }
                emit_model_download_status(
                    &app_handle,
                    &status.lock().map(|guard| guard.clone()).unwrap_or_default(),
                );
                emit_model_catalog_refresh(&app_handle);
                let _ = crate::local_ai::resume_setup_orchestration_for_app(&app_handle);
            }
        });

        self.cancel_flag = Some(cancel_flag);
        self.worker = Some(worker);
        Ok(self.current_status())
    }

    pub fn cancel_download(&mut self) -> Result<LocalAiModelDownloadStatus, String> {
        self.reap_finished_worker();
        let cancel_flag = self
            .cancel_flag
            .as_ref()
            .ok_or_else(|| "No active model download".to_string())?;
        cancel_flag.store(true, Ordering::SeqCst);
        Ok(self.current_status())
    }

    pub fn delete_model(&mut self, app: &tauri::AppHandle, model_id: &str) -> Result<(), String> {
        self.reap_finished_worker();

        let entry = BUILTIN_MODEL_REGISTRY
            .models
            .iter()
            .find(|entry| entry.id == model_id)
            .ok_or_else(|| format!("Unknown local AI model '{}'", model_id))?;
        let models_root = models_root_dir(app)?;
        let final_path = final_model_path(&models_root, entry);
        let tmp_path = tmp_model_path(&models_root, entry);

        if self.is_download_active() && self.current_status().model_id.as_deref() == Some(model_id)
        {
            return Err("Cancel the active download before deleting this model".to_string());
        }

        remove_if_exists(&final_path)?;
        remove_if_exists(&tmp_path)?;
        remove_empty_parent_dirs(models_root.join(&entry.id), &models_root)?;
        emit_model_catalog_refresh(app);
        let _ = crate::local_ai::resume_setup_orchestration_for_app(app);
        Ok(())
    }

    fn is_download_active(&self) -> bool {
        self.status
            .lock()
            .map(|guard| {
                matches!(
                    guard.state,
                    LocalAiModelDownloadState::Downloading | LocalAiModelDownloadState::Verifying
                )
            })
            .unwrap_or(false)
    }

    fn set_status(&self, status: LocalAiModelDownloadStatus) {
        if let Ok(mut guard) = self.status.lock() {
            *guard = status;
        }
    }

    fn reap_finished_worker(&mut self) {
        let is_finished = self
            .worker
            .as_ref()
            .map(|worker| worker.is_finished())
            .unwrap_or(false);
        if !is_finished {
            return;
        }

        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
        self.cancel_flag = None;
    }
}

pub fn installed_model_path(
    app: &tauri::AppHandle,
    model_id: &str,
) -> Result<Option<PathBuf>, String> {
    let entry = BUILTIN_MODEL_REGISTRY
        .models
        .iter()
        .find(|entry| entry.id == model_id)
        .ok_or_else(|| format!("Unknown local AI model '{}'", model_id))?;
    let path = final_model_path(&models_root_dir(app)?, entry);
    Ok(path.exists().then_some(path))
}

#[derive(Debug, Clone)]
pub struct InstalledLocalAiModel {
    pub entry: LocalAiModelRegistryEntry,
    pub path: PathBuf,
}

pub fn registry_entry(model_id: &str) -> Option<LocalAiModelRegistryEntry> {
    BUILTIN_MODEL_REGISTRY
        .models
        .iter()
        .find(|entry| entry.id == model_id)
        .cloned()
}

pub fn model_is_revoked(model_id: &str) -> bool {
    BUILTIN_MODEL_REGISTRY
        .revoked_models
        .iter()
        .any(|candidate| candidate == model_id)
}

pub fn validate_model_override(model_id: &str, lane: LocalAiModelLane) -> Result<(), String> {
    let Some(entry) = registry_entry(model_id) else {
        return Err(format!("Unknown local AI model '{}'", model_id));
    };

    if entry.lane != lane {
        return Err(format!(
            "Local AI model '{}' does not belong to the '{}' lane",
            model_id,
            match lane {
                LocalAiModelLane::Generation => "generation",
                LocalAiModelLane::Embedding => "embedding",
                LocalAiModelLane::Vision => "vision",
            }
        ));
    }

    if model_is_revoked(model_id) {
        return Err(format!("Local AI model '{}' has been revoked", model_id));
    }

    Ok(())
}

pub fn resolve_preferred_model_for_profile(
    app: &tauri::AppHandle,
    lane: LocalAiModelLane,
    profile_id: LocalAiProfileId,
    preferred_model_id: Option<&str>,
) -> Result<Option<InstalledLocalAiModel>, String> {
    if let Some(model_id) = preferred_model_id
        .map(str::trim)
        .filter(|model_id| !model_id.is_empty())
    {
        if let Some(entry) = registry_entry(model_id) {
            if entry.lane == lane && !model_is_revoked(model_id) {
                let path = installed_model_path(app, model_id)?;
                return Ok(path.map(|path| InstalledLocalAiModel { entry, path }));
            }
        }
    }

    let profile = crate::local_ai::builtin_profiles()
        .into_iter()
        .find(|candidate| candidate.id == profile_id);

    let preferred_names: Vec<String> = match (&lane, profile) {
        (LocalAiModelLane::Generation, Some(profile)) => profile
            .generation_default_model
            .into_iter()
            .chain(profile.generation_alternatives.into_iter())
            .collect(),
        (LocalAiModelLane::Embedding, Some(profile)) => {
            std::iter::once(profile.embedding_default_model)
                .chain(profile.embedding_alternatives.into_iter())
                .collect()
        }
        (LocalAiModelLane::Vision, Some(profile)) => profile
            .ocr_default_model
            .into_iter()
            .chain(profile.ocr_alternatives.into_iter())
            .collect(),
        _ => Vec::new(),
    };

    let mut candidates = Vec::new();
    for entry in BUILTIN_MODEL_REGISTRY
        .models
        .iter()
        .filter(|entry| entry.lane == lane)
    {
        let Some(path) = installed_model_path(app, &entry.id)? else {
            continue;
        };

        let preference_rank = preferred_names
            .iter()
            .position(|name| name == &entry.name)
            .unwrap_or(preferred_names.len() + 50);
        let profile_match_rank = if entry.recommended_profiles.contains(&profile_id) {
            0_usize
        } else {
            1_usize
        };
        let vram_rank = entry.min_vram_gb.map(|value| value as usize).unwrap_or(0);

        candidates.push((
            preference_rank,
            profile_match_rank,
            vram_rank,
            entry.clone(),
            path,
        ));
    }

    candidates.sort_by(|left, right| {
        left.0
            .cmp(&right.0)
            .then(left.1.cmp(&right.1))
            .then(left.2.cmp(&right.2))
            .then(left.3.name.cmp(&right.3.name))
    });

    Ok(candidates
        .into_iter()
        .next()
        .map(|(_, _, _, entry, path)| InstalledLocalAiModel { entry, path }))
}

/// Finds an installed generation model that has a multimodal projector (mmproj) file,
/// enabling it to be used for vision tasks (OCR) on the Vision lane.
/// Returns the model and the resolved path to its mmproj file.
pub fn find_vision_capable_model(
    app: &tauri::AppHandle,
) -> Result<Option<(InstalledLocalAiModel, PathBuf)>, String> {
    let models_root = models_root_dir(app)?;

    // Collect all models that have mmproj capability (Vision or Generation lane)
    let mut candidates: Vec<&LocalAiModelRegistryEntry> = BUILTIN_MODEL_REGISTRY
        .models
        .iter()
        .filter(|e| e.mmproj_file_name.is_some())
        .filter(|e| e.lane == LocalAiModelLane::Vision || e.lane == LocalAiModelLane::Generation)
        .collect();

    // Prefer dedicated Vision-lane models over Generation models with mmproj addon
    candidates.sort_by_key(|e| {
        if e.lane == LocalAiModelLane::Vision {
            0
        } else {
            1
        }
    });

    for entry in candidates {
        let model_path = final_model_path(&models_root, entry);
        if !model_path.exists() {
            continue;
        }

        let mmproj_name = entry.mmproj_file_name.as_deref().unwrap();
        let mmproj_path = models_root.join(&entry.id).join(mmproj_name);
        if !mmproj_path.exists() {
            continue;
        }

        return Ok(Some((
            InstalledLocalAiModel {
                entry: entry.clone(),
                path: model_path,
            },
            mmproj_path,
        )));
    }

    Ok(None)
}

fn perform_download(
    app: &tauri::AppHandle,
    entry: LocalAiModelRegistryEntry,
    models_root: &Path,
    status: &Arc<Mutex<LocalAiModelDownloadStatus>>,
    cancel_flag: &Arc<AtomicBool>,
) -> Result<(), String> {
    let install_dir = models_root.join(&entry.id);
    ensure_dir(&install_dir)?;

    let final_path = final_model_path(models_root, &entry);
    let tmp_path = tmp_model_path(models_root, &entry);
    let mut resumed_bytes = tmp_path
        .metadata()
        .map(|metadata| metadata.len())
        .unwrap_or(0);
    let started = Instant::now();
    let mut last_progress_tick = Instant::now();
    let mut last_progress_bytes = resumed_bytes;

    if let Ok(mut current) = status.lock() {
        current.received_bytes = resumed_bytes;
        current.total_bytes = Some(entry.size_bytes);
        current.progress = Some(progress_ratio(resumed_bytes, entry.size_bytes));
        current.updated_at = Some(chrono::Utc::now().to_rfc3339());
    }

    let client = Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .build()
        .map_err(|error| error.to_string())?;

    let mut request = client.get(&entry.download_url);
    if resumed_bytes > 0 {
        request = request.header(RANGE, format!("bytes={}-", resumed_bytes));
    }

    let mut response = request.send().map_err(|error| error.to_string())?;

    if resumed_bytes > 0 && response.status() == StatusCode::OK {
        remove_if_exists(&tmp_path)?;
        resumed_bytes = 0;
        response = client
            .get(&entry.download_url)
            .send()
            .map_err(|error| error.to_string())?;
    }

    if response.status() != StatusCode::OK && response.status() != StatusCode::PARTIAL_CONTENT {
        return Err(format!(
            "Model download failed with HTTP {}",
            response.status()
        ));
    }

    let total_bytes = parse_total_bytes(&response, resumed_bytes).or(Some(entry.size_bytes));
    let mut file = if resumed_bytes > 0 {
        OpenOptions::new()
            .append(true)
            .open(&tmp_path)
            .map_err(|error| error.to_string())?
    } else {
        File::create(&tmp_path).map_err(|error| error.to_string())?
    };

    let mut buffer = vec![0_u8; BUFFER_SIZE];
    let mut received_bytes = resumed_bytes;
    loop {
        if cancel_flag.load(Ordering::SeqCst) {
            return Err("download cancelled".to_string());
        }

        let read = response
            .read(&mut buffer)
            .map_err(|error| error.to_string())?;
        if read == 0 {
            break;
        }
        file.write_all(&buffer[..read])
            .map_err(|error| error.to_string())?;
        received_bytes += read as u64;

        if last_progress_tick.elapsed() >= Duration::from_millis(200) {
            let elapsed = started.elapsed().as_secs_f64().max(0.001);
            let recent_elapsed = last_progress_tick.elapsed().as_secs_f64().max(0.001);
            let speed =
                (received_bytes.saturating_sub(last_progress_bytes)) as f64 / recent_elapsed;
            update_progress_status(
                app,
                status,
                LocalAiModelDownloadStatus {
                    state: LocalAiModelDownloadState::Downloading,
                    model_id: Some(entry.id.clone()),
                    received_bytes,
                    total_bytes,
                    progress: total_bytes.map(|total| progress_ratio(received_bytes, total)),
                    speed_bytes_per_sec: Some(
                        speed.max((received_bytes as f64 / elapsed).max(0.0)),
                    ),
                    started_at: status
                        .lock()
                        .ok()
                        .and_then(|guard| guard.started_at.clone()),
                    updated_at: Some(chrono::Utc::now().to_rfc3339()),
                    final_path: Some(final_path.display().to_string()),
                    error: None,
                },
            );
            last_progress_tick = Instant::now();
            last_progress_bytes = received_bytes;
        }
    }

    file.flush().map_err(|error| error.to_string())?;
    update_progress_status(
        app,
        status,
        LocalAiModelDownloadStatus {
            state: LocalAiModelDownloadState::Verifying,
            model_id: Some(entry.id.clone()),
            received_bytes,
            total_bytes,
            progress: Some(1.0),
            speed_bytes_per_sec: None,
            started_at: status
                .lock()
                .ok()
                .and_then(|guard| guard.started_at.clone()),
            updated_at: Some(chrono::Utc::now().to_rfc3339()),
            final_path: Some(final_path.display().to_string()),
            error: None,
        },
    );

    if cancel_flag.load(Ordering::SeqCst) {
        return Err("download cancelled".to_string());
    }

    verify_sha256(&tmp_path, &entry.sha256, cancel_flag)?;
    if final_path.exists() {
        remove_if_exists(&final_path)?;
    }
    fs::rename(&tmp_path, &final_path).map_err(|error| error.to_string())?;

    // If the model has an mmproj addon (vision models), download it into the same directory
    if let (Some(mmproj_url), Some(mmproj_name), Some(mmproj_sha)) = (
        &entry.mmproj_download_url,
        &entry.mmproj_file_name,
        &entry.mmproj_sha256,
    ) {
        let mmproj_final = install_dir.join(mmproj_name);
        if !mmproj_final.exists() {
            let mmproj_tmp = install_dir.join(format!("{}.tmp", mmproj_name));
            download_file_simple(&client, mmproj_url, &mmproj_tmp, cancel_flag)?;
            verify_sha256(&mmproj_tmp, mmproj_sha, cancel_flag)?;
            if mmproj_final.exists() {
                remove_if_exists(&mmproj_final)?;
            }
            fs::rename(&mmproj_tmp, &mmproj_final).map_err(|error| error.to_string())?;
        }
    }

    update_progress_status(
        app,
        status,
        LocalAiModelDownloadStatus {
            state: LocalAiModelDownloadState::Completed,
            model_id: Some(entry.id),
            received_bytes,
            total_bytes,
            progress: Some(1.0),
            speed_bytes_per_sec: None,
            started_at: status
                .lock()
                .ok()
                .and_then(|guard| guard.started_at.clone()),
            updated_at: Some(chrono::Utc::now().to_rfc3339()),
            final_path: Some(final_path.display().to_string()),
            error: None,
        },
    );
    let _ = crate::local_ai::resume_setup_orchestration_for_app(app);

    Ok(())
}

fn progress_ratio(received: u64, total: u64) -> f64 {
    if total == 0 {
        0.0
    } else {
        (received as f64 / total as f64).clamp(0.0, 1.0)
    }
}

fn update_progress_status(
    app: &tauri::AppHandle,
    status: &Arc<Mutex<LocalAiModelDownloadStatus>>,
    next: LocalAiModelDownloadStatus,
) {
    if let Ok(mut guard) = status.lock() {
        *guard = next;
        emit_model_download_status(app, &guard);
    }
}

fn emit_model_download_status(app: &tauri::AppHandle, status: &LocalAiModelDownloadStatus) {
    let _ = app.emit(LOCAL_AI_MODEL_DOWNLOAD_STATUS_EVENT, status);
}

fn emit_model_catalog_refresh(app: &tauri::AppHandle) {
    let _ = app.emit(LOCAL_AI_MODEL_CATALOG_REFRESH_EVENT, ());
}

fn verify_sha256(
    path: &Path,
    expected_hex: &str,
    cancel_flag: &Arc<AtomicBool>,
) -> Result<(), String> {
    let mut file = File::open(path).map_err(|error| error.to_string())?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0_u8; BUFFER_SIZE];

    loop {
        if cancel_flag.load(Ordering::SeqCst) {
            return Err("download cancelled".to_string());
        }
        let read = file.read(&mut buffer).map_err(|error| error.to_string())?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }

    let actual = format!("{:x}", hasher.finalize());
    if actual != expected_hex.to_ascii_lowercase() {
        let _ = fs::remove_file(path);
        return Err(format!(
            "SHA-256 mismatch for {}: expected {}, got {}",
            path.display(),
            expected_hex,
            actual
        ));
    }
    Ok(())
}

fn download_file_simple(
    client: &Client,
    url: &str,
    dest: &Path,
    cancel_flag: &Arc<AtomicBool>,
) -> Result<(), String> {
    let mut response = client.get(url).send().map_err(|error| error.to_string())?;
    if !response.status().is_success() {
        return Err(format!(
            "mmproj download failed with HTTP {}",
            response.status()
        ));
    }
    let mut file = File::create(dest).map_err(|error| error.to_string())?;
    let mut buffer = vec![0_u8; BUFFER_SIZE];
    loop {
        if cancel_flag.load(Ordering::SeqCst) {
            return Err("download cancelled".to_string());
        }
        let read = response
            .read(&mut buffer)
            .map_err(|error| error.to_string())?;
        if read == 0 {
            break;
        }
        file.write_all(&buffer[..read])
            .map_err(|error| error.to_string())?;
    }
    file.flush().map_err(|error| error.to_string())?;
    Ok(())
}

fn parse_total_bytes(response: &reqwest::blocking::Response, resumed_bytes: u64) -> Option<u64> {
    if let Some(header) = response.headers().get(CONTENT_RANGE) {
        if let Ok(text) = header.to_str() {
            if let Some(total) = text
                .rsplit('/')
                .next()
                .and_then(|value| value.parse::<u64>().ok())
            {
                return Some(total);
            }
        }
    }

    response
        .headers()
        .get(CONTENT_LENGTH)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse::<u64>().ok())
        .map(|value| {
            if response.status() == StatusCode::PARTIAL_CONTENT {
                value + resumed_bytes
            } else {
                value
            }
        })
}

fn validate_registry_url(url: &str) -> Result<(), String> {
    let parsed = reqwest::Url::parse(url).map_err(|error| error.to_string())?;
    let host = parsed.host_str().unwrap_or_default().to_ascii_lowercase();
    if host != "huggingface.co" && host != "hf.co" {
        return Err("Only Hugging Face download URLs are allowed".to_string());
    }
    Ok(())
}

fn models_root_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_local_data_dir()
        .map_err(|error| error.to_string())?
        .join("local-ai")
        .join("models"))
}

fn final_model_path(models_root: &Path, entry: &LocalAiModelRegistryEntry) -> PathBuf {
    models_root.join(&entry.id).join(&entry.file_name)
}

fn tmp_model_path(models_root: &Path, entry: &LocalAiModelRegistryEntry) -> PathBuf {
    models_root
        .join(&entry.id)
        .join(format!("{}{}", entry.file_name, TMP_FILE_SUFFIX))
}

fn ensure_dir(path: &Path) -> Result<(), String> {
    if !path.exists() {
        fs::create_dir_all(path).map_err(|error| error.to_string())?;
    }
    Ok(())
}

fn remove_if_exists(path: &Path) -> Result<(), String> {
    match fs::remove_file(path) {
        Ok(_) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error.to_string()),
    }
}

fn remove_empty_parent_dirs(path: PathBuf, stop_at: &Path) -> Result<(), String> {
    let mut current = Some(path);
    while let Some(dir) = current {
        if dir == stop_at {
            break;
        }
        let is_empty = match fs::read_dir(&dir) {
            Ok(mut entries) => entries.next().is_none(),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => true,
            Err(error) => return Err(error.to_string()),
        };
        if !is_empty {
            break;
        }
        let parent = dir.parent().map(|parent| parent.to_path_buf());
        fs::remove_dir(&dir).ok();
        current = parent;
    }
    Ok(())
}

fn accepted_licenses_path(models_root: &Path) -> PathBuf {
    models_root.join(MODEL_LICENSES_FILE)
}

fn load_accepted_licenses(models_root: &Path) -> Result<BTreeSet<String>, String> {
    let path = accepted_licenses_path(models_root);
    match fs::read_to_string(path) {
        Ok(json) => {
            serde_json::from_str::<BTreeSet<String>>(&json).map_err(|error| error.to_string())
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(BTreeSet::new()),
        Err(error) => Err(error.to_string()),
    }
}

fn save_accepted_licenses(models_root: &Path, accepted: &BTreeSet<String>) -> Result<(), String> {
    ensure_dir(models_root)?;
    let path = accepted_licenses_path(models_root);
    let json = serde_json::to_string_pretty(accepted).map_err(|error| error.to_string())?;
    fs::write(path, json).map_err(|error| error.to_string())
}

fn cleanup_stale_tmp_files(models_root: &Path) -> Result<(), String> {
    if !models_root.exists() {
        return Ok(());
    }

    let cutoff = chrono::Utc::now() - chrono::Duration::days(TMP_RETENTION_DAYS);
    for entry in fs::read_dir(models_root).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        if !entry
            .file_type()
            .map_err(|error| error.to_string())?
            .is_dir()
        {
            continue;
        }
        for file in fs::read_dir(entry.path()).map_err(|error| error.to_string())? {
            let file = file.map_err(|error| error.to_string())?;
            let path = file.path();
            let has_tmp_suffix = path
                .file_name()
                .and_then(|value| value.to_str())
                .map(|value| value.ends_with(TMP_FILE_SUFFIX))
                .unwrap_or(false);
            if !has_tmp_suffix {
                continue;
            }

            let modified = file
                .metadata()
                .ok()
                .and_then(|metadata| metadata.modified().ok())
                .map(chrono::DateTime::<chrono::Utc>::from);
            if modified.map(|value| value < cutoff).unwrap_or(false) {
                let _ = fs::remove_file(path);
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn builtin_registry_contains_required_models() {
        let manifest = &*BUILTIN_MODEL_REGISTRY;
        assert!(manifest.version >= 1);
        assert!(manifest
            .models
            .iter()
            .any(|entry| entry.id == "qwen3_4b_instruct_2507_q4_k_m"));
        assert!(manifest
            .models
            .iter()
            .any(|entry| entry.id == "nomic_embed_text_v2_moe_q4_0"));
    }

    #[test]
    fn registry_url_validation_only_allows_hugging_face() {
        assert!(validate_registry_url(
            "https://huggingface.co/example/model/resolve/main/model.gguf?download=true"
        )
        .is_ok());
        assert!(validate_registry_url("https://example.com/model.gguf").is_err());
    }

    #[test]
    fn accepted_license_roundtrip_works() {
        let dir = tempdir().expect("tempdir");
        let models_root = dir.path().join("models");
        let mut accepted = BTreeSet::new();
        accepted.insert("apache-2.0".to_string());
        accepted.insert("mit".to_string());

        save_accepted_licenses(&models_root, &accepted).expect("save");
        let loaded = load_accepted_licenses(&models_root).expect("load");

        assert_eq!(loaded, accepted);
    }

    #[test]
    fn model_paths_use_model_id_directory() {
        let entry = BUILTIN_MODEL_REGISTRY
            .models
            .iter()
            .find(|entry| entry.id == "phi_4_mini_instruct_q4_k_m")
            .expect("phi-4 registry entry");
        let root = PathBuf::from("E:/Clipnova/local-ai/models");
        assert_eq!(
            final_model_path(&root, entry),
            root.join("phi_4_mini_instruct_q4_k_m")
                .join("Phi-4-mini-instruct-Q4_K_M.gguf")
        );
        assert_eq!(
            tmp_model_path(&root, entry),
            root.join("phi_4_mini_instruct_q4_k_m")
                .join("Phi-4-mini-instruct-Q4_K_M.gguf.tmp")
        );
    }
}
