use crate::local_ai::LocalAiProfileId;
use once_cell::sync::Lazy;
use reqwest::blocking::Client;
use reqwest::header::{CONTENT_LENGTH, CONTENT_RANGE, RANGE};
use reqwest::StatusCode;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};
use tauri::{Emitter, Manager};
use zip::ZipArchive;

#[cfg(target_os = "windows")]
const LLAMA_SERVER_BINARY_NAME: &str = "llama-server.exe";

#[cfg(not(target_os = "windows"))]
const LLAMA_SERVER_BINARY_NAME: &str = "llama-server";

const RUNTIME_MANIFEST_FILE: &str = "runtime_install.json";
const RUNTIME_TMP_DIR_SUFFIX: &str = ".tmp";
const DOWNLOAD_TMP_SUFFIX: &str = ".part";
const INSTALLS_DIR: &str = "installs";
const DOWNLOADS_DIR: &str = "downloads";
const TMP_RETENTION_DAYS: i64 = 7;
const BUFFER_SIZE: usize = 256 * 1024;
pub const LOCAL_AI_RUNTIME_DOWNLOAD_STATUS_EVENT: &str = "local-ai-runtime-download-status";
pub const LOCAL_AI_RUNTIME_CATALOG_REFRESH_EVENT: &str = "local-ai-runtime-catalog-refresh";

static BUILTIN_RUNTIME_REGISTRY: Lazy<LocalAiRuntimeRegistryManifest> = Lazy::new(|| {
    serde_json::from_str(include_str!("../resources/local_ai_runtime_registry.json"))
        .expect("local_ai_runtime_registry.json must be valid")
});

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LocalAiRuntimeBackend {
    Cpu,
    Vulkan,
    Cuda,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LocalAiRuntimeArchive {
    pub id: String,
    pub label: String,
    pub file_name: String,
    pub download_url: String,
    pub sha256: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LocalAiRuntimeRegistryEntry {
    pub id: String,
    pub label: String,
    pub backend: LocalAiRuntimeBackend,
    pub platform: String,
    pub arch: String,
    pub release_tag: String,
    pub description: String,
    pub min_system_ram_gb: u64,
    pub min_vram_gb: Option<u64>,
    #[serde(default)]
    pub recommended_profiles: Vec<LocalAiProfileId>,
    pub archives: Vec<LocalAiRuntimeArchive>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LocalAiRuntimeRegistryManifest {
    pub version: u32,
    pub runtimes: Vec<LocalAiRuntimeRegistryEntry>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LocalAiRuntimeInstallState {
    NotInstalled,
    Downloading,
    Installed,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LocalAiRuntimeDownloadState {
    Idle,
    Downloading,
    Verifying,
    Extracting,
    Completed,
    Cancelled,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LocalAiRuntimeDownloadStatus {
    pub state: LocalAiRuntimeDownloadState,
    pub runtime_id: Option<String>,
    pub archive_id: Option<String>,
    pub received_bytes: u64,
    pub total_bytes: Option<u64>,
    pub progress: Option<f64>,
    pub speed_bytes_per_sec: Option<f64>,
    pub started_at: Option<String>,
    pub updated_at: Option<String>,
    pub install_dir: Option<String>,
    pub error: Option<String>,
}

impl Default for LocalAiRuntimeDownloadStatus {
    fn default() -> Self {
        Self {
            state: LocalAiRuntimeDownloadState::Idle,
            runtime_id: None,
            archive_id: None,
            received_bytes: 0,
            total_bytes: None,
            progress: None,
            speed_bytes_per_sec: None,
            started_at: None,
            updated_at: None,
            install_dir: None,
            error: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LocalAiRuntimeInstallManifest {
    pub runtime_id: String,
    pub backend: LocalAiRuntimeBackend,
    pub release_tag: String,
    pub install_dir: String,
    pub server_binary_rel_path: String,
    pub installed_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LocalAiRuntimeCatalogEntry {
    #[serde(flatten)]
    pub runtime: LocalAiRuntimeRegistryEntry,
    pub state: LocalAiRuntimeInstallState,
    pub installed: bool,
    pub active: bool,
    pub install_dir: Option<String>,
    pub server_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LocalAiRuntimeCatalog {
    pub version: u32,
    pub storage_dir: String,
    pub active_runtime_id: Option<String>,
    pub active_server_path: Option<String>,
    pub download: LocalAiRuntimeDownloadStatus,
    pub runtimes: Vec<LocalAiRuntimeCatalogEntry>,
}

pub struct LocalAiRuntimePackageManager {
    status: Arc<Mutex<LocalAiRuntimeDownloadStatus>>,
    cancel_flag: Option<Arc<AtomicBool>>,
    worker: Option<JoinHandle<()>>,
}

impl Default for LocalAiRuntimePackageManager {
    fn default() -> Self {
        Self {
            status: Arc::new(Mutex::new(LocalAiRuntimeDownloadStatus::default())),
            cancel_flag: None,
            worker: None,
        }
    }
}

impl LocalAiRuntimePackageManager {
    pub fn get_catalog(&mut self, app: &tauri::AppHandle) -> Result<LocalAiRuntimeCatalog, String> {
        self.reap_finished_worker();

        let root = runtime_root_dir(app)?;
        ensure_dir(&root)?;
        cleanup_stale_tmp_dirs(&root)?;
        let active_manifest = load_active_runtime_manifest(&root)?;
        let status = self.current_status();
        let manifest = &*BUILTIN_RUNTIME_REGISTRY;

        let runtimes = manifest
            .runtimes
            .iter()
            .cloned()
            .map(|runtime| {
                let install_dir = install_dir_for_runtime(&root, &runtime);
                let installed = install_dir.exists();
                let active = active_manifest
                    .as_ref()
                    .map(|entry| entry.runtime_id == runtime.id)
                    .unwrap_or(false);
                let server_path = active_manifest
                    .as_ref()
                    .filter(|entry| entry.runtime_id == runtime.id)
                    .map(|entry| {
                        PathBuf::from(&entry.install_dir).join(&entry.server_binary_rel_path)
                    })
                    .filter(|path| path.exists())
                    .map(|path| path.display().to_string());
                let is_downloading = status.runtime_id.as_deref() == Some(runtime.id.as_str())
                    && matches!(
                        status.state,
                        LocalAiRuntimeDownloadState::Downloading
                            | LocalAiRuntimeDownloadState::Verifying
                            | LocalAiRuntimeDownloadState::Extracting
                    );

                LocalAiRuntimeCatalogEntry {
                    runtime,
                    state: if is_downloading {
                        LocalAiRuntimeInstallState::Downloading
                    } else if installed {
                        LocalAiRuntimeInstallState::Installed
                    } else {
                        LocalAiRuntimeInstallState::NotInstalled
                    },
                    installed,
                    active,
                    install_dir: install_dir
                        .exists()
                        .then(|| install_dir.display().to_string()),
                    server_path,
                }
            })
            .collect();

        Ok(LocalAiRuntimeCatalog {
            version: manifest.version,
            storage_dir: root.display().to_string(),
            active_runtime_id: active_manifest
                .as_ref()
                .map(|entry| entry.runtime_id.clone()),
            active_server_path: active_manifest
                .as_ref()
                .map(|entry| PathBuf::from(&entry.install_dir).join(&entry.server_binary_rel_path))
                .filter(|path| path.exists())
                .map(|path| path.display().to_string()),
            download: status,
            runtimes,
        })
    }

    pub fn current_status(&self) -> LocalAiRuntimeDownloadStatus {
        self.status
            .lock()
            .map(|guard| guard.clone())
            .unwrap_or_default()
    }

    pub fn start_download(
        &mut self,
        app: &tauri::AppHandle,
        runtime_id: &str,
    ) -> Result<LocalAiRuntimeDownloadStatus, String> {
        self.reap_finished_worker();
        if self.is_download_active() {
            return Err("Another runtime download is already in progress".to_string());
        }

        let runtime = BUILTIN_RUNTIME_REGISTRY
            .runtimes
            .iter()
            .find(|entry| entry.id == runtime_id)
            .cloned()
            .ok_or_else(|| format!("Unknown local AI runtime '{}'", runtime_id))?;

        let root = runtime_root_dir(app)?;
        ensure_dir(&root)?;
        cleanup_stale_tmp_dirs(&root)?;

        let install_dir = install_dir_for_runtime(&root, &runtime);
        let total_bytes = runtime
            .archives
            .iter()
            .map(|archive| archive.size_bytes)
            .sum::<u64>();

        if install_dir.exists() {
            let binary = find_runtime_binary(&install_dir)?
                .ok_or_else(|| "Installed runtime is missing llama-server".to_string())?;
            save_active_runtime_manifest(
                &root,
                &LocalAiRuntimeInstallManifest {
                    runtime_id: runtime.id.clone(),
                    backend: runtime.backend,
                    release_tag: runtime.release_tag.clone(),
                    install_dir: install_dir.display().to_string(),
                    server_binary_rel_path: path_relative_to(&install_dir, &binary)?,
                    installed_at: chrono::Utc::now().to_rfc3339(),
                },
            )?;

            let completed = LocalAiRuntimeDownloadStatus {
                state: LocalAiRuntimeDownloadState::Completed,
                runtime_id: Some(runtime.id.clone()),
                archive_id: None,
                received_bytes: total_bytes,
                total_bytes: Some(total_bytes),
                progress: Some(1.0),
                speed_bytes_per_sec: None,
                started_at: Some(chrono::Utc::now().to_rfc3339()),
                updated_at: Some(chrono::Utc::now().to_rfc3339()),
                install_dir: Some(install_dir.display().to_string()),
                error: None,
            };
            self.set_status(completed.clone());
            emit_runtime_download_status(app, &completed);
            emit_runtime_catalog_refresh(app);
            let _ = crate::local_ai::resume_setup_orchestration_for_app(app);
            return Ok(completed);
        }

        let cancel_flag = Arc::new(AtomicBool::new(false));
        let status = Arc::clone(&self.status);
        let worker_cancel_flag = Arc::clone(&cancel_flag);
        let root_for_thread = root.clone();
        let runtime_for_thread = runtime.clone();
        let app_handle = app.clone();

        let started_status = LocalAiRuntimeDownloadStatus {
            state: LocalAiRuntimeDownloadState::Downloading,
            runtime_id: Some(runtime.id.clone()),
            archive_id: runtime.archives.first().map(|archive| archive.id.clone()),
            received_bytes: 0,
            total_bytes: Some(total_bytes),
            progress: Some(0.0),
            speed_bytes_per_sec: None,
            started_at: Some(chrono::Utc::now().to_rfc3339()),
            updated_at: Some(chrono::Utc::now().to_rfc3339()),
            install_dir: Some(install_dir.display().to_string()),
            error: None,
        };
        self.set_status(started_status.clone());
        emit_runtime_download_status(app, &started_status);

        let worker = std::thread::spawn(move || {
            if let Err(error) = perform_runtime_install(
                &app_handle,
                runtime_for_thread.clone(),
                &root_for_thread,
                &status,
                &worker_cancel_flag,
            ) {
                let _ = cleanup_runtime_artifacts(&root_for_thread, &runtime_for_thread);
                let final_status = if worker_cancel_flag.load(Ordering::SeqCst) {
                    LocalAiRuntimeDownloadStatus {
                        state: LocalAiRuntimeDownloadState::Cancelled,
                        updated_at: Some(chrono::Utc::now().to_rfc3339()),
                        error: None,
                        ..status.lock().map(|guard| guard.clone()).unwrap_or_default()
                    }
                } else {
                    LocalAiRuntimeDownloadStatus {
                        state: LocalAiRuntimeDownloadState::Error,
                        updated_at: Some(chrono::Utc::now().to_rfc3339()),
                        error: Some(error),
                        ..status.lock().map(|guard| guard.clone()).unwrap_or_default()
                    }
                };
                if let Ok(mut guard) = status.lock() {
                    *guard = final_status;
                }
                emit_runtime_download_status(
                    &app_handle,
                    &status.lock().map(|guard| guard.clone()).unwrap_or_default(),
                );
                emit_runtime_catalog_refresh(&app_handle);
                let _ = crate::local_ai::resume_setup_orchestration_for_app(&app_handle);
            }
        });

        self.cancel_flag = Some(cancel_flag);
        self.worker = Some(worker);
        Ok(self.current_status())
    }

    pub fn cancel_download(&mut self) -> Result<LocalAiRuntimeDownloadStatus, String> {
        self.reap_finished_worker();
        let cancel_flag = self
            .cancel_flag
            .as_ref()
            .ok_or_else(|| "No active runtime download".to_string())?;
        cancel_flag.store(true, Ordering::SeqCst);
        Ok(self.current_status())
    }

    pub fn activate_runtime(
        &mut self,
        app: &tauri::AppHandle,
        runtime_id: &str,
    ) -> Result<(), String> {
        self.reap_finished_worker();
        let runtime = BUILTIN_RUNTIME_REGISTRY
            .runtimes
            .iter()
            .find(|entry| entry.id == runtime_id)
            .cloned()
            .ok_or_else(|| format!("Unknown local AI runtime '{}'", runtime_id))?;
        let root = runtime_root_dir(app)?;
        let install_dir = install_dir_for_runtime(&root, &runtime);
        if !install_dir.exists() {
            return Err("Runtime is not installed".to_string());
        }

        let server_binary = find_runtime_binary(&install_dir)?
            .ok_or_else(|| "Installed runtime is missing llama-server".to_string())?;

        save_active_runtime_manifest(
            &root,
            &LocalAiRuntimeInstallManifest {
                runtime_id: runtime.id,
                backend: runtime.backend,
                release_tag: runtime.release_tag,
                install_dir: install_dir.display().to_string(),
                server_binary_rel_path: path_relative_to(&install_dir, &server_binary)?,
                installed_at: chrono::Utc::now().to_rfc3339(),
            },
        )?;
        emit_runtime_catalog_refresh(app);
        let _ = crate::local_ai::resume_setup_orchestration_for_app(app);
        Ok(())
    }

    pub fn delete_runtime(
        &mut self,
        app: &tauri::AppHandle,
        runtime_id: &str,
    ) -> Result<(), String> {
        self.reap_finished_worker();
        let runtime = BUILTIN_RUNTIME_REGISTRY
            .runtimes
            .iter()
            .find(|entry| entry.id == runtime_id)
            .cloned()
            .ok_or_else(|| format!("Unknown local AI runtime '{}'", runtime_id))?;
        let root = runtime_root_dir(app)?;

        if self.is_download_active()
            && self.current_status().runtime_id.as_deref() == Some(runtime_id)
        {
            return Err("Cancel the active runtime download before deleting it".to_string());
        }

        let active_manifest = load_active_runtime_manifest(&root)?;
        if active_manifest
            .as_ref()
            .map(|manifest| manifest.runtime_id.as_str())
            == Some(runtime_id)
        {
            clear_active_runtime_manifest(&root)?;
        }

        cleanup_runtime_artifacts(&root, &runtime)?;
        emit_runtime_catalog_refresh(app);
        let _ = crate::local_ai::resume_setup_orchestration_for_app(app);
        Ok(())
    }

    fn is_download_active(&self) -> bool {
        self.status
            .lock()
            .map(|guard| {
                matches!(
                    guard.state,
                    LocalAiRuntimeDownloadState::Downloading
                        | LocalAiRuntimeDownloadState::Verifying
                        | LocalAiRuntimeDownloadState::Extracting
                )
            })
            .unwrap_or(false)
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

    fn set_status(&self, status: LocalAiRuntimeDownloadStatus) {
        if let Ok(mut guard) = self.status.lock() {
            *guard = status;
        }
    }
}

pub fn resolve_active_runtime_binary(app: &tauri::AppHandle) -> Option<PathBuf> {
    let root = runtime_root_dir(app).ok()?;
    let manifest = load_active_runtime_manifest(&root).ok()??;
    let install_dir = PathBuf::from(&manifest.install_dir);
    let configured = install_dir.join(&manifest.server_binary_rel_path);
    if configured.exists() {
        return Some(configured);
    }
    find_runtime_binary(&install_dir).ok().flatten()
}

pub fn resolve_active_runtime_backend(app: &tauri::AppHandle) -> Option<LocalAiRuntimeBackend> {
    let root = runtime_root_dir(app).ok()?;
    load_active_runtime_manifest(&root)
        .ok()
        .flatten()
        .map(|manifest| manifest.backend)
}

pub fn runtime_root_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_local_data_dir()
        .map_err(|error| error.to_string())?
        .join("local-ai")
        .join("runtime"))
}

fn installs_root(root: &Path) -> PathBuf {
    root.join(INSTALLS_DIR)
}

fn downloads_root(root: &Path) -> PathBuf {
    root.join(DOWNLOADS_DIR)
}

fn active_manifest_path(root: &Path) -> PathBuf {
    root.join(RUNTIME_MANIFEST_FILE)
}

fn install_dir_for_runtime(root: &Path, runtime: &LocalAiRuntimeRegistryEntry) -> PathBuf {
    installs_root(root).join(&runtime.id)
}

fn tmp_install_dir_for_runtime(root: &Path, runtime: &LocalAiRuntimeRegistryEntry) -> PathBuf {
    installs_root(root).join(format!("{}{}", runtime.id, RUNTIME_TMP_DIR_SUFFIX))
}

fn runtime_download_dir(root: &Path, runtime: &LocalAiRuntimeRegistryEntry) -> PathBuf {
    downloads_root(root).join(&runtime.id)
}

fn runtime_download_path(
    root: &Path,
    runtime: &LocalAiRuntimeRegistryEntry,
    archive: &LocalAiRuntimeArchive,
) -> PathBuf {
    runtime_download_dir(root, runtime)
        .join(format!("{}{}", archive.file_name, DOWNLOAD_TMP_SUFFIX))
}

fn ensure_dir(path: &Path) -> Result<(), String> {
    if !path.exists() {
        fs::create_dir_all(path).map_err(|error| error.to_string())?;
    }
    Ok(())
}

fn load_active_runtime_manifest(
    root: &Path,
) -> Result<Option<LocalAiRuntimeInstallManifest>, String> {
    let path = active_manifest_path(root);
    match fs::read_to_string(path) {
        Ok(json) => serde_json::from_str::<LocalAiRuntimeInstallManifest>(&json)
            .map(Some)
            .map_err(|error| error.to_string()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.to_string()),
    }
}

fn save_active_runtime_manifest(
    root: &Path,
    manifest: &LocalAiRuntimeInstallManifest,
) -> Result<(), String> {
    ensure_dir(root)?;
    let path = active_manifest_path(root);
    let json = serde_json::to_string_pretty(manifest).map_err(|error| error.to_string())?;
    fs::write(path, json).map_err(|error| error.to_string())
}

fn clear_active_runtime_manifest(root: &Path) -> Result<(), String> {
    match fs::remove_file(active_manifest_path(root)) {
        Ok(_) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error.to_string()),
    }
}

fn perform_runtime_install(
    app: &tauri::AppHandle,
    runtime: LocalAiRuntimeRegistryEntry,
    root: &Path,
    status: &Arc<Mutex<LocalAiRuntimeDownloadStatus>>,
    cancel_flag: &Arc<AtomicBool>,
) -> Result<(), String> {
    ensure_dir(root)?;
    ensure_dir(&installs_root(root))?;
    ensure_dir(&downloads_root(root))?;

    let install_dir = install_dir_for_runtime(root, &runtime);
    let tmp_install_dir = tmp_install_dir_for_runtime(root, &runtime);
    let download_dir = runtime_download_dir(root, &runtime);
    let total_bytes = runtime
        .archives
        .iter()
        .map(|archive| archive.size_bytes)
        .sum::<u64>();
    let started_at = status
        .lock()
        .ok()
        .and_then(|guard| guard.started_at.clone());

    if tmp_install_dir.exists() {
        fs::remove_dir_all(&tmp_install_dir).map_err(|error| error.to_string())?;
    }
    ensure_dir(&tmp_install_dir)?;

    let mut completed_bytes = 0_u64;
    for archive in &runtime.archives {
        if cancel_flag.load(Ordering::SeqCst) {
            return Err("download cancelled".to_string());
        }

        let archive_path = download_archive(
            app,
            root,
            &runtime,
            archive,
            status,
            cancel_flag,
            completed_bytes,
            total_bytes,
        )?;

        update_runtime_status(
            app,
            status,
            LocalAiRuntimeDownloadStatus {
                state: LocalAiRuntimeDownloadState::Extracting,
                runtime_id: Some(runtime.id.clone()),
                archive_id: Some(archive.id.clone()),
                received_bytes: completed_bytes + archive.size_bytes,
                total_bytes: Some(total_bytes),
                progress: Some(progress_ratio(
                    completed_bytes + archive.size_bytes,
                    total_bytes,
                )),
                speed_bytes_per_sec: None,
                started_at: started_at.clone(),
                updated_at: Some(chrono::Utc::now().to_rfc3339()),
                install_dir: Some(install_dir.display().to_string()),
                error: None,
            },
        );

        extract_archive(&archive_path, &tmp_install_dir, cancel_flag)?;
        let _ = fs::remove_file(&archive_path);
        completed_bytes += archive.size_bytes;
    }

    let server_binary = find_runtime_binary(&tmp_install_dir)?
        .ok_or_else(|| "llama-server was not found in the extracted runtime package".to_string())?;
    let server_rel_path = path_relative_to(&tmp_install_dir, &server_binary)?;

    if install_dir.exists() {
        fs::remove_dir_all(&install_dir).map_err(|error| error.to_string())?;
    }
    fs::rename(&tmp_install_dir, &install_dir).map_err(|error| error.to_string())?;
    let _ = fs::remove_dir_all(&download_dir);

    save_active_runtime_manifest(
        root,
        &LocalAiRuntimeInstallManifest {
            runtime_id: runtime.id.clone(),
            backend: runtime.backend,
            release_tag: runtime.release_tag,
            install_dir: install_dir.display().to_string(),
            server_binary_rel_path: server_rel_path,
            installed_at: chrono::Utc::now().to_rfc3339(),
        },
    )?;

    update_runtime_status(
        app,
        status,
        LocalAiRuntimeDownloadStatus {
            state: LocalAiRuntimeDownloadState::Completed,
            runtime_id: Some(runtime.id),
            archive_id: None,
            received_bytes: total_bytes,
            total_bytes: Some(total_bytes),
            progress: Some(1.0),
            speed_bytes_per_sec: None,
            started_at,
            updated_at: Some(chrono::Utc::now().to_rfc3339()),
            install_dir: Some(install_dir.display().to_string()),
            error: None,
        },
    );
    let _ = crate::local_ai::resume_setup_orchestration_for_app(app);

    Ok(())
}

fn download_archive(
    app: &tauri::AppHandle,
    root: &Path,
    runtime: &LocalAiRuntimeRegistryEntry,
    archive: &LocalAiRuntimeArchive,
    status: &Arc<Mutex<LocalAiRuntimeDownloadStatus>>,
    cancel_flag: &Arc<AtomicBool>,
    completed_before_archive: u64,
    total_runtime_bytes: u64,
) -> Result<PathBuf, String> {
    validate_runtime_url(&archive.download_url)?;
    let download_dir = runtime_download_dir(root, runtime);
    ensure_dir(&download_dir)?;

    let archive_path = runtime_download_path(root, runtime, archive);
    let mut resumed_bytes = archive_path
        .metadata()
        .map(|metadata| metadata.len())
        .unwrap_or(0);
    let started_at = status
        .lock()
        .ok()
        .and_then(|guard| guard.started_at.clone());
    let started = Instant::now();
    let mut last_tick = Instant::now();
    let mut last_bytes = resumed_bytes;

    update_runtime_status(
        app,
        status,
        LocalAiRuntimeDownloadStatus {
            state: LocalAiRuntimeDownloadState::Downloading,
            runtime_id: Some(runtime.id.clone()),
            archive_id: Some(archive.id.clone()),
            received_bytes: completed_before_archive + resumed_bytes,
            total_bytes: Some(total_runtime_bytes),
            progress: Some(progress_ratio(
                completed_before_archive + resumed_bytes,
                total_runtime_bytes,
            )),
            speed_bytes_per_sec: None,
            started_at: started_at.clone(),
            updated_at: Some(chrono::Utc::now().to_rfc3339()),
            install_dir: Some(install_dir_for_runtime(root, runtime).display().to_string()),
            error: None,
        },
    );

    let client = Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .build()
        .map_err(|error| error.to_string())?;

    let mut request = client.get(&archive.download_url);
    if resumed_bytes > 0 {
        request = request.header(RANGE, format!("bytes={}-", resumed_bytes));
    }

    let mut response = request.send().map_err(|error| error.to_string())?;

    if resumed_bytes > 0 && response.status() == StatusCode::OK {
        remove_file_if_exists(&archive_path)?;
        resumed_bytes = 0;
        response = client
            .get(&archive.download_url)
            .send()
            .map_err(|error| error.to_string())?;
    }

    if response.status() != StatusCode::OK && response.status() != StatusCode::PARTIAL_CONTENT {
        return Err(format!(
            "Runtime download failed with HTTP {}",
            response.status()
        ));
    }

    let per_archive_total = response
        .headers()
        .get(CONTENT_RANGE)
        .and_then(|value| value.to_str().ok())
        .and_then(parse_total_size_from_content_range)
        .or_else(|| {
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
        })
        .unwrap_or(archive.size_bytes);

    let mut file = if resumed_bytes > 0 {
        OpenOptions::new()
            .append(true)
            .open(&archive_path)
            .map_err(|error| error.to_string())?
    } else {
        File::create(&archive_path).map_err(|error| error.to_string())?
    };

    let mut received_bytes = resumed_bytes;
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
        received_bytes += read as u64;

        if last_tick.elapsed() >= Duration::from_millis(200) {
            let elapsed = started.elapsed().as_secs_f64().max(0.001);
            let recent_elapsed = last_tick.elapsed().as_secs_f64().max(0.001);
            let speed = (received_bytes.saturating_sub(last_bytes)) as f64 / recent_elapsed;
            update_runtime_status(
                app,
                status,
                LocalAiRuntimeDownloadStatus {
                    state: LocalAiRuntimeDownloadState::Downloading,
                    runtime_id: Some(runtime.id.clone()),
                    archive_id: Some(archive.id.clone()),
                    received_bytes: completed_before_archive + received_bytes,
                    total_bytes: Some(total_runtime_bytes),
                    progress: Some(progress_ratio(
                        completed_before_archive + received_bytes,
                        total_runtime_bytes,
                    )),
                    speed_bytes_per_sec: Some(
                        speed.max((received_bytes as f64 / elapsed).max(0.0)),
                    ),
                    started_at: started_at.clone(),
                    updated_at: Some(chrono::Utc::now().to_rfc3339()),
                    install_dir: Some(install_dir_for_runtime(root, runtime).display().to_string()),
                    error: None,
                },
            );
            last_tick = Instant::now();
            last_bytes = received_bytes;
        }
    }

    file.flush().map_err(|error| error.to_string())?;

    update_runtime_status(
        app,
        status,
        LocalAiRuntimeDownloadStatus {
            state: LocalAiRuntimeDownloadState::Verifying,
            runtime_id: Some(runtime.id.clone()),
            archive_id: Some(archive.id.clone()),
            received_bytes: completed_before_archive + received_bytes,
            total_bytes: Some(total_runtime_bytes),
            progress: Some(progress_ratio(
                completed_before_archive + received_bytes,
                total_runtime_bytes,
            )),
            speed_bytes_per_sec: None,
            started_at,
            updated_at: Some(chrono::Utc::now().to_rfc3339()),
            install_dir: Some(install_dir_for_runtime(root, runtime).display().to_string()),
            error: None,
        },
    );

    verify_sha256(&archive_path, &archive.sha256, cancel_flag)?;
    if per_archive_total != archive.size_bytes && archive.size_bytes > 0 {
        return Err(format!(
            "Runtime archive size mismatch for {}: registry says {}, server reported {}",
            archive.file_name, archive.size_bytes, per_archive_total
        ));
    }

    Ok(archive_path)
}

fn extract_archive(
    archive_path: &Path,
    target_root: &Path,
    cancel_flag: &Arc<AtomicBool>,
) -> Result<(), String> {
    let file = File::open(archive_path).map_err(|error| error.to_string())?;
    let mut zip = ZipArchive::new(file).map_err(|error| error.to_string())?;

    for index in 0..zip.len() {
        if cancel_flag.load(Ordering::SeqCst) {
            return Err("download cancelled".to_string());
        }

        let mut entry = zip.by_index(index).map_err(|error| error.to_string())?;
        let relative = sanitize_archive_path(Path::new(entry.name()))?;
        if relative.as_os_str().is_empty() {
            continue;
        }

        let output_path = target_root.join(&relative);
        if entry.is_dir() || entry.name().ends_with('/') {
            ensure_dir(&output_path)?;
            continue;
        }

        if let Some(parent) = output_path.parent() {
            ensure_dir(parent)?;
        }
        let mut output = File::create(&output_path).map_err(|error| error.to_string())?;
        std::io::copy(&mut entry, &mut output).map_err(|error| error.to_string())?;
        output.flush().map_err(|error| error.to_string())?;
    }

    Ok(())
}

fn sanitize_archive_path(path: &Path) -> Result<PathBuf, String> {
    let mut sanitized = PathBuf::new();
    for component in path.components() {
        match component {
            Component::CurDir => {}
            Component::Normal(part) => sanitized.push(part),
            Component::ParentDir | Component::Prefix(_) | Component::RootDir => {
                return Err(format!(
                    "Runtime archive contains an unsafe path: {}",
                    path.display()
                ));
            }
        }
    }
    Ok(sanitized)
}

fn find_runtime_binary(root: &Path) -> Result<Option<PathBuf>, String> {
    if !root.exists() {
        return Ok(None);
    }

    for entry in fs::read_dir(root).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let path = entry.path();
        let file_type = entry.file_type().map_err(|error| error.to_string())?;
        if file_type.is_file() {
            let matches = path
                .file_name()
                .and_then(|value| value.to_str())
                .map(|value| value.eq_ignore_ascii_case(LLAMA_SERVER_BINARY_NAME))
                .unwrap_or(false);
            if matches {
                return Ok(Some(path));
            }
        } else if file_type.is_dir() {
            if let Some(found) = find_runtime_binary(&path)? {
                return Ok(Some(found));
            }
        }
    }

    Ok(None)
}

fn path_relative_to(root: &Path, path: &Path) -> Result<String, String> {
    let relative = path
        .strip_prefix(root)
        .map_err(|_| format!("{} is not inside {}", path.display(), root.display()))?;
    Ok(relative
        .components()
        .map(|component| component.as_os_str().to_string_lossy().into_owned())
        .collect::<Vec<_>>()
        .join("/"))
}

fn validate_runtime_url(url: &str) -> Result<(), String> {
    let parsed = reqwest::Url::parse(url).map_err(|error| error.to_string())?;
    if parsed.scheme() != "https" {
        return Err("Only HTTPS runtime download URLs are allowed".to_string());
    }

    let host = parsed.host_str().unwrap_or_default().to_ascii_lowercase();
    if !matches!(
        host.as_str(),
        "github.com"
            | "objects.githubusercontent.com"
            | "github-releases.githubusercontent.com"
            | "release-assets.githubusercontent.com"
    ) {
        return Err("Only official GitHub runtime download URLs are allowed".to_string());
    }

    Ok(())
}

fn parse_total_size_from_content_range(value: &str) -> Option<u64> {
    value
        .rsplit('/')
        .next()
        .and_then(|part| part.parse::<u64>().ok())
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

fn cleanup_runtime_artifacts(
    root: &Path,
    runtime: &LocalAiRuntimeRegistryEntry,
) -> Result<(), String> {
    let install_dir = install_dir_for_runtime(root, runtime);
    let tmp_install_dir = tmp_install_dir_for_runtime(root, runtime);
    let download_dir = runtime_download_dir(root, runtime);

    remove_dir_if_exists(&tmp_install_dir)?;
    remove_dir_if_exists(&download_dir)?;
    remove_dir_if_exists(&install_dir)?;
    Ok(())
}

fn update_runtime_status(
    app: &tauri::AppHandle,
    status: &Arc<Mutex<LocalAiRuntimeDownloadStatus>>,
    next: LocalAiRuntimeDownloadStatus,
) {
    if let Ok(mut guard) = status.lock() {
        *guard = next;
        emit_runtime_download_status(app, &guard);
    }
}

fn emit_runtime_download_status(app: &tauri::AppHandle, status: &LocalAiRuntimeDownloadStatus) {
    let _ = app.emit(LOCAL_AI_RUNTIME_DOWNLOAD_STATUS_EVENT, status);
}

fn emit_runtime_catalog_refresh(app: &tauri::AppHandle) {
    let _ = app.emit(LOCAL_AI_RUNTIME_CATALOG_REFRESH_EVENT, ());
}

fn cleanup_stale_tmp_dirs(root: &Path) -> Result<(), String> {
    if !root.exists() {
        return Ok(());
    }

    let cutoff = chrono::Utc::now() - chrono::Duration::days(TMP_RETENTION_DAYS);
    for base in [installs_root(root), downloads_root(root)] {
        if !base.exists() {
            continue;
        }

        for entry in fs::read_dir(&base).map_err(|error| error.to_string())? {
            let entry = entry.map_err(|error| error.to_string())?;
            let path = entry.path();
            let metadata = entry.metadata().map_err(|error| error.to_string())?;
            let modified = metadata
                .modified()
                .ok()
                .map(chrono::DateTime::<chrono::Utc>::from);

            if metadata.is_dir() {
                let ends_with_tmp = path
                    .file_name()
                    .and_then(|value| value.to_str())
                    .map(|value| value.ends_with(RUNTIME_TMP_DIR_SUFFIX))
                    .unwrap_or(false);
                if ends_with_tmp && modified.map(|value| value < cutoff).unwrap_or(false) {
                    let _ = fs::remove_dir_all(path);
                }
            } else {
                let ends_with_part = path
                    .file_name()
                    .and_then(|value| value.to_str())
                    .map(|value| value.ends_with(DOWNLOAD_TMP_SUFFIX))
                    .unwrap_or(false);
                if ends_with_part && modified.map(|value| value < cutoff).unwrap_or(false) {
                    let _ = fs::remove_file(path);
                }
            }
        }
    }

    Ok(())
}

fn remove_file_if_exists(path: &Path) -> Result<(), String> {
    match fs::remove_file(path) {
        Ok(_) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error.to_string()),
    }
}

fn remove_dir_if_exists(path: &Path) -> Result<(), String> {
    match fs::remove_dir_all(path) {
        Ok(_) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error.to_string()),
    }
}

fn progress_ratio(received: u64, total: u64) -> f64 {
    if total == 0 {
        0.0
    } else {
        (received as f64 / total as f64).clamp(0.0, 1.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn builtin_runtime_registry_contains_required_backends() {
        let manifest = &*BUILTIN_RUNTIME_REGISTRY;
        assert!(manifest.version >= 1);
        assert!(manifest
            .runtimes
            .iter()
            .any(|runtime| runtime.backend == LocalAiRuntimeBackend::Cpu));
        assert!(manifest
            .runtimes
            .iter()
            .any(|runtime| runtime.backend == LocalAiRuntimeBackend::Vulkan));
        assert!(manifest
            .runtimes
            .iter()
            .any(|runtime| runtime.backend == LocalAiRuntimeBackend::Cuda));
    }

    #[test]
    fn runtime_url_validation_only_allows_official_github_hosts() {
        assert!(validate_runtime_url(
            "https://github.com/ggml-org/llama.cpp/releases/download/b8461/llama.zip"
        )
        .is_ok());
        assert!(validate_runtime_url(
            "https://objects.githubusercontent.com/github-production-release-asset.zip"
        )
        .is_ok());
        assert!(validate_runtime_url("https://example.com/llama.zip").is_err());
        assert!(validate_runtime_url("http://github.com/llama.zip").is_err());
    }

    #[test]
    fn active_runtime_manifest_roundtrip_works() {
        let dir = tempdir().expect("tempdir");
        let manifest = LocalAiRuntimeInstallManifest {
            runtime_id: "windows_x64_cpu_b8461".to_string(),
            backend: LocalAiRuntimeBackend::Cpu,
            release_tag: "b8461".to_string(),
            install_dir: "E:/Clipnova/runtime/installs/windows_x64_cpu_b8461".to_string(),
            server_binary_rel_path: "build/bin/llama-server.exe".to_string(),
            installed_at: "2026-03-21T12:00:00Z".to_string(),
        };

        save_active_runtime_manifest(dir.path(), &manifest).expect("save manifest");
        let loaded = load_active_runtime_manifest(dir.path())
            .expect("load manifest")
            .expect("manifest present");

        assert_eq!(loaded, manifest);
    }

    #[test]
    fn find_runtime_binary_detects_nested_llama_server() {
        let dir = tempdir().expect("tempdir");
        let nested = dir.path().join("llama-b8461-bin-win-cpu-x64").join("bin");
        fs::create_dir_all(&nested).expect("create nested dir");
        let binary_path = nested.join(LLAMA_SERVER_BINARY_NAME);
        fs::write(&binary_path, b"fake-binary").expect("write fake binary");

        let found = find_runtime_binary(dir.path())
            .expect("find runtime binary")
            .expect("binary should exist");

        assert_eq!(found, binary_path);
    }
}
