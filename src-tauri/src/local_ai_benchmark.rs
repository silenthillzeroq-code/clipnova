use crate::local_ai::{
    probe_hardware_refresh, resolve_effective_profile_for_app, resolve_llama_server_path,
    resolve_worker_path, save_benchmark_cache, LocalAiBenchmarkCache, LocalAiBenchmarkState,
    LocalAiHardwareProbe, LocalAiLaneId, LocalAiLaneRuntimeStatus, LocalAiProfileId,
    LocalAiRuntimeStatus,
};
use crate::local_ai_models::{resolve_preferred_model_for_profile, LocalAiModelLane};
use crate::local_ai_runtime::LocalAiRuntimeManager;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::Instant;
use tauri::{Emitter, Manager};

pub const LOCAL_AI_BENCHMARK_STATUS_EVENT: &str = "local-ai-benchmark-status";

const BENCHMARK_EMBED_TEXTS: [&str; 6] = [
    "ClipNova local benchmark: embeddings should stay fast and private.",
    "Summarize this clipboard clip in one sentence.",
    "Detect whether this note contains credentials or safe text.",
    "Return compact JSON for a short categorization task.",
    "Semantic search should rank similar clips together.",
    "Rewrite this text for quick paste without changing its meaning.",
];
const BENCHMARK_GENERATION_PROMPT: &str =
    "Return compact JSON with keys title and summary for a local AI benchmark.";

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LocalAiBenchmarkRunState {
    Idle,
    Running,
    Completed,
    Cancelled,
    Error,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LocalAiBenchmarkPhase {
    Idle,
    Preparing,
    StartingBackend,
    LoadingEmbedding,
    BenchmarkingEmbedding,
    LoadingGeneration,
    BenchmarkingGeneration,
    Restoring,
    Finalizing,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LocalAiBenchmarkBackendResult {
    pub backend: String,
    pub score_tps: f64,
    pub generation_tps: Option<f64>,
    pub embedding_tps: Option<f64>,
    pub generation_ok: Option<bool>,
    pub embedding_ok: Option<bool>,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LocalAiBenchmarkRunStatus {
    pub state: LocalAiBenchmarkRunState,
    pub phase: LocalAiBenchmarkPhase,
    pub backend: Option<String>,
    pub progress: Option<f64>,
    pub started_at: Option<String>,
    pub updated_at: Option<String>,
    pub error: Option<String>,
    pub generation_model_path: Option<String>,
    pub embedding_model_path: Option<String>,
    pub tested_backends: Vec<String>,
    pub completed_backends: Vec<String>,
    pub results: Vec<LocalAiBenchmarkBackendResult>,
}

impl Default for LocalAiBenchmarkRunStatus {
    fn default() -> Self {
        Self {
            state: LocalAiBenchmarkRunState::Idle,
            phase: LocalAiBenchmarkPhase::Idle,
            backend: None,
            progress: None,
            started_at: None,
            updated_at: None,
            error: None,
            generation_model_path: None,
            embedding_model_path: None,
            tested_backends: Vec::new(),
            completed_backends: Vec::new(),
            results: Vec::new(),
        }
    }
}

pub struct LocalAiBenchmarkManager {
    status: Arc<Mutex<LocalAiBenchmarkRunStatus>>,
    cancel_flag: Option<Arc<AtomicBool>>,
    worker: Option<JoinHandle<()>>,
}

impl Default for LocalAiBenchmarkManager {
    fn default() -> Self {
        Self {
            status: Arc::new(Mutex::new(LocalAiBenchmarkRunStatus::default())),
            cancel_flag: None,
            worker: None,
        }
    }
}

impl LocalAiBenchmarkManager {
    pub fn current_status(&mut self) -> LocalAiBenchmarkRunStatus {
        self.reap_finished_worker();
        self.status
            .lock()
            .map(|guard| guard.clone())
            .unwrap_or_default()
    }

    pub fn start_benchmark(
        &mut self,
        app: &tauri::AppHandle,
        generation_model_path: Option<String>,
        embedding_model_path: Option<String>,
    ) -> Result<LocalAiBenchmarkRunStatus, String> {
        self.reap_finished_worker();
        if self.is_running() {
            return Err("A Local AI benchmark is already running".to_string());
        }

        if resolve_worker_path(app).is_none() {
            return Err("Local AI worker binary is not available yet".to_string());
        }
        if resolve_llama_server_path(app).is_none() {
            return Err("llama.cpp runtime is not installed or not activated yet".to_string());
        }

        let plan = resolve_benchmark_plan(app, generation_model_path, embedding_model_path)?;

        let started_at = chrono::Utc::now().to_rfc3339();
        let initial_status = LocalAiBenchmarkRunStatus {
            state: LocalAiBenchmarkRunState::Running,
            phase: LocalAiBenchmarkPhase::Preparing,
            backend: None,
            progress: Some(0.0),
            started_at: Some(started_at.clone()),
            updated_at: Some(started_at),
            error: None,
            generation_model_path: plan
                .generation_model
                .as_ref()
                .map(|path| path.display().to_string()),
            embedding_model_path: plan
                .embedding_model
                .as_ref()
                .map(|path| path.display().to_string()),
            tested_backends: plan.backends.clone(),
            completed_backends: Vec::new(),
            results: Vec::new(),
        };
        set_status(&self.status, app, initial_status.clone());

        let status = Arc::clone(&self.status);
        let cancel_flag = Arc::new(AtomicBool::new(false));
        let worker_cancel_flag = Arc::clone(&cancel_flag);
        let app_handle = app.clone();

        let worker = std::thread::spawn(move || {
            let final_status =
                match perform_benchmark(&app_handle, &status, &worker_cancel_flag, plan) {
                    Ok(FinalBenchmarkOutcome::Completed(completed)) => completed,
                    Ok(FinalBenchmarkOutcome::Cancelled(cancelled)) => cancelled,
                    Err(error) => LocalAiBenchmarkRunStatus {
                        state: LocalAiBenchmarkRunState::Error,
                        phase: LocalAiBenchmarkPhase::Idle,
                        progress: None,
                        updated_at: Some(chrono::Utc::now().to_rfc3339()),
                        error: Some(error),
                        ..status.lock().map(|guard| guard.clone()).unwrap_or_default()
                    },
                };
            set_status(&status, &app_handle, final_status);
        });

        self.cancel_flag = Some(cancel_flag);
        self.worker = Some(worker);
        Ok(initial_status)
    }

    pub fn cancel_benchmark(&mut self) -> Result<LocalAiBenchmarkRunStatus, String> {
        self.reap_finished_worker();
        let cancel_flag = self
            .cancel_flag
            .as_ref()
            .ok_or_else(|| "No active Local AI benchmark".to_string())?;
        cancel_flag.store(true, Ordering::SeqCst);
        Ok(self.current_status())
    }

    fn is_running(&self) -> bool {
        self.status
            .lock()
            .map(|guard| guard.state == LocalAiBenchmarkRunState::Running)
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
}

enum FinalBenchmarkOutcome {
    Completed(LocalAiBenchmarkRunStatus),
    Cancelled(LocalAiBenchmarkRunStatus),
}

struct BenchmarkPlan {
    generation_model: Option<PathBuf>,
    embedding_model: Option<PathBuf>,
    backends: Vec<String>,
    hardware: LocalAiHardwareProbe,
}

fn perform_benchmark(
    app: &tauri::AppHandle,
    status: &Arc<Mutex<LocalAiBenchmarkRunStatus>>,
    cancel_flag: &Arc<AtomicBool>,
    plan: BenchmarkPlan,
) -> Result<FinalBenchmarkOutcome, String> {
    let runtime_state = app.state::<Mutex<LocalAiRuntimeManager>>();
    let original_runtime = {
        let runtime = runtime_state
            .lock()
            .map_err(|_| "Local AI runtime lock poisoned".to_string())?;
        let snapshot = runtime.snapshot();
        ensure_runtime_is_idle(&snapshot)?;
        snapshot
    };

    let benchmark_result = run_benchmark_backends(app, status, cancel_flag, &plan);
    update_progress(
        status,
        app,
        LocalAiBenchmarkPhase::Restoring,
        None,
        None,
        None,
    );
    let restore_result = restore_runtime_snapshot(app, &original_runtime);

    if cancel_flag.load(Ordering::SeqCst) {
        let cancelled = LocalAiBenchmarkRunStatus {
            state: LocalAiBenchmarkRunState::Cancelled,
            phase: LocalAiBenchmarkPhase::Idle,
            progress: None,
            updated_at: Some(chrono::Utc::now().to_rfc3339()),
            error: None,
            ..status.lock().map(|guard| guard.clone()).unwrap_or_default()
        };
        if let Err(error) = restore_result {
            return Err(format!(
                "Benchmark cancelled, but restoring the previous Local AI state failed: {}",
                error
            ));
        }
        return Ok(FinalBenchmarkOutcome::Cancelled(cancelled));
    }

    let outcome = benchmark_result?;
    update_progress(
        status,
        app,
        LocalAiBenchmarkPhase::Finalizing,
        None,
        Some(1.0),
        None,
    );
    let cache = build_benchmark_cache(&plan.hardware, &outcome.results)?;
    let storage_dir = app
        .path()
        .app_local_data_dir()
        .map_err(|error| error.to_string())?;
    save_benchmark_cache(&cache, &storage_dir)?;
    let _ = app.emit(crate::local_ai_runtime::LOCAL_AI_STATUS_REFRESH_EVENT, ());

    if let Err(error) = restore_result {
        return Err(format!(
            "Benchmark completed, but restoring the previous Local AI state failed: {}",
            error
        ));
    }

    let completed = LocalAiBenchmarkRunStatus {
        state: LocalAiBenchmarkRunState::Completed,
        phase: LocalAiBenchmarkPhase::Idle,
        progress: Some(1.0),
        updated_at: Some(chrono::Utc::now().to_rfc3339()),
        error: None,
        results: outcome.results,
        completed_backends: outcome.completed_backends,
        ..status.lock().map(|guard| guard.clone()).unwrap_or_default()
    };
    Ok(FinalBenchmarkOutcome::Completed(completed))
}

struct BenchmarkOutcome {
    results: Vec<LocalAiBenchmarkBackendResult>,
    completed_backends: Vec<String>,
}

fn run_benchmark_backends(
    app: &tauri::AppHandle,
    status: &Arc<Mutex<LocalAiBenchmarkRunStatus>>,
    cancel_flag: &Arc<AtomicBool>,
    plan: &BenchmarkPlan,
) -> Result<BenchmarkOutcome, String> {
    let total_backends = plan.backends.len().max(1) as f64;
    let mut results = Vec::new();
    let mut completed_backends = Vec::new();
    let mut errors = Vec::new();

    for (index, backend) in plan.backends.iter().enumerate() {
        if cancel_flag.load(Ordering::SeqCst) {
            break;
        }

        update_progress(
            status,
            app,
            LocalAiBenchmarkPhase::StartingBackend,
            Some(backend.clone()),
            Some(index as f64 / total_backends),
            None,
        );

        match benchmark_backend(app, status, cancel_flag, plan, backend) {
            Ok(result) => {
                completed_backends.push(backend.clone());
                results.push(result.clone());
                update_completed_backend(
                    status,
                    app,
                    backend,
                    result,
                    (index + 1) as f64 / total_backends,
                );
            }
            Err(error) => {
                errors.push(format!("{}: {}", backend, error));
            }
        }
    }

    if cancel_flag.load(Ordering::SeqCst) {
        return Ok(BenchmarkOutcome {
            results,
            completed_backends,
        });
    }

    if results.is_empty() {
        return Err(if errors.is_empty() {
            "No Local AI backend completed the benchmark".to_string()
        } else {
            format!(
                "No Local AI backend completed the benchmark. {}",
                errors.join(" | ")
            )
        });
    }

    Ok(BenchmarkOutcome {
        results,
        completed_backends,
    })
}

fn benchmark_backend(
    app: &tauri::AppHandle,
    status: &Arc<Mutex<LocalAiBenchmarkRunStatus>>,
    cancel_flag: &Arc<AtomicBool>,
    plan: &BenchmarkPlan,
    backend: &str,
) -> Result<LocalAiBenchmarkBackendResult, String> {
    let runtime_state = app.state::<Mutex<LocalAiRuntimeManager>>();
    let mut runtime = runtime_state
        .lock()
        .map_err(|_| "Local AI runtime lock poisoned".to_string())?;

    let mut generation_tps = None;
    let mut embedding_tps = None;
    let mut generation_ok = None;
    let mut embedding_ok = None;
    let mut note_parts = Vec::new();

    if let Some(embedding_model) = &plan.embedding_model {
        update_progress(
            status,
            app,
            LocalAiBenchmarkPhase::LoadingEmbedding,
            Some(backend.to_string()),
            None,
            None,
        );
        match runtime
            .start_lane(app, LocalAiLaneId::Embedding)
            .and_then(|_| {
                runtime.load_model(
                    app,
                    LocalAiLaneId::Embedding,
                    embedding_model.display().to_string(),
                    backend.to_string(),
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                )
            }) {
            Ok(_) => {
                if cancel_flag.load(Ordering::SeqCst) {
                    return Ok(LocalAiBenchmarkBackendResult {
                        backend: backend.to_string(),
                        score_tps: 0.0,
                        generation_tps,
                        embedding_tps,
                        generation_ok,
                        embedding_ok,
                        note: None,
                    });
                }

                update_progress(
                    status,
                    app,
                    LocalAiBenchmarkPhase::BenchmarkingEmbedding,
                    Some(backend.to_string()),
                    None,
                    None,
                );
                let started = Instant::now();
                let vectors = runtime.embed_texts(
                    app,
                    BENCHMARK_EMBED_TEXTS
                        .iter()
                        .map(|text| (*text).to_string())
                        .collect(),
                )?;
                let elapsed = started.elapsed().as_secs_f64().max(0.001);
                let items_per_second = vectors.len() as f64 / elapsed;
                embedding_tps = Some(items_per_second);
                embedding_ok = Some(true);
            }
            Err(error) => {
                embedding_ok = Some(false);
                note_parts.push(format!("embedding failed: {}", error));
            }
        }

        let _ = runtime.unload_model(LocalAiLaneId::Embedding);
        let _ = runtime.stop_lane(LocalAiLaneId::Embedding);
    }

    if let Some(generation_model) = &plan.generation_model {
        update_progress(
            status,
            app,
            LocalAiBenchmarkPhase::LoadingGeneration,
            Some(backend.to_string()),
            None,
            None,
        );
        match runtime
            .start_lane(app, LocalAiLaneId::Generation)
            .and_then(|_| {
                runtime.load_model(
                    app,
                    LocalAiLaneId::Generation,
                    generation_model.display().to_string(),
                    backend.to_string(),
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                )
            }) {
            Ok(_) => {
                if cancel_flag.load(Ordering::SeqCst) {
                    return Ok(LocalAiBenchmarkBackendResult {
                        backend: backend.to_string(),
                        score_tps: 0.0,
                        generation_tps,
                        embedding_tps,
                        generation_ok,
                        embedding_ok,
                        note: None,
                    });
                }

                update_progress(
                    status,
                    app,
                    LocalAiBenchmarkPhase::BenchmarkingGeneration,
                    Some(backend.to_string()),
                    None,
                    None,
                );
                let started = Instant::now();
                let output =
                    runtime.generate_text(app, BENCHMARK_GENERATION_PROMPT.to_string(), 48)?;
                let elapsed = started.elapsed().as_secs_f64().max(0.001);
                let token_count = approximate_output_tokens(&output) as f64;
                generation_tps = Some(token_count / elapsed);
                generation_ok = Some(true);
            }
            Err(error) => {
                generation_ok = Some(false);
                note_parts.push(format!("generation failed: {}", error));
            }
        }

        let _ = runtime.unload_model(LocalAiLaneId::Generation);
        let _ = runtime.stop_lane(LocalAiLaneId::Generation);
    }

    let score_tps = score_backend(generation_tps, embedding_tps);
    if score_tps <= 0.0 {
        return Err(if note_parts.is_empty() {
            "Neither generation nor embedding completed".to_string()
        } else {
            note_parts.join(" | ")
        });
    }

    Ok(LocalAiBenchmarkBackendResult {
        backend: backend.to_string(),
        score_tps,
        generation_tps,
        embedding_tps,
        generation_ok,
        embedding_ok,
        note: (!note_parts.is_empty()).then(|| note_parts.join(" | ")),
    })
}

fn resolve_benchmark_plan(
    app: &tauri::AppHandle,
    generation_model_path: Option<String>,
    embedding_model_path: Option<String>,
) -> Result<BenchmarkPlan, String> {
    let hardware = probe_hardware_refresh()?;
    let profile = resolve_effective_profile_for_app(app)?;
    let generation_model = resolve_model_path(
        app,
        generation_model_path,
        LocalAiModelLane::Generation,
        profile,
    )?;
    let embedding_model = resolve_model_path(
        app,
        embedding_model_path,
        LocalAiModelLane::Embedding,
        profile,
    )?;

    if generation_model.is_none() && embedding_model.is_none() {
        return Err(
            "Benchmark requires at least one installed or manually selected local model"
                .to_string(),
        );
    }

    let backends = backend_plan(&hardware);
    Ok(BenchmarkPlan {
        generation_model,
        embedding_model,
        backends,
        hardware,
    })
}

fn resolve_model_path(
    app: &tauri::AppHandle,
    provided_path: Option<String>,
    lane: LocalAiModelLane,
    profile: LocalAiProfileId,
) -> Result<Option<PathBuf>, String> {
    if let Some(path) = provided_path {
        let trimmed = path.trim();
        if trimmed.is_empty() {
            return Ok(None);
        }
        let path = PathBuf::from(trimmed);
        if !path.exists() {
            return Err(format!("Model file not found: {}", path.display()));
        }
        return Ok(Some(path));
    }

    Ok(resolve_preferred_model_for_profile(app, lane, profile, None)?.map(|model| model.path))
}

fn backend_plan(hardware: &LocalAiHardwareProbe) -> Vec<String> {
    let mut backends = Vec::new();

    let push_backend = |items: &mut Vec<String>, backend: &str| {
        if !items.iter().any(|value| value == backend) {
            items.push(backend.to_string());
        }
    };

    if !hardware.best_backend_hint.trim().is_empty() {
        push_backend(&mut backends, hardware.best_backend_hint.trim());
    }

    for adapter in &hardware.gpu_adapters {
        for backend in &adapter.backend_candidates {
            if backend != "cpu" {
                push_backend(&mut backends, backend);
            }
        }
    }

    push_backend(&mut backends, "cpu");
    backends
}

fn score_backend(generation_tps: Option<f64>, embedding_tps: Option<f64>) -> f64 {
    let generation_score = generation_tps.unwrap_or(0.0);
    let embedding_score = embedding_tps.unwrap_or(0.0);

    if generation_score > 0.0 {
        generation_score + embedding_score.min(8.0) * 0.25
    } else {
        embedding_score
    }
}

fn approximate_output_tokens(output: &str) -> usize {
    let trimmed = output.trim();
    if trimmed.is_empty() {
        return 1;
    }
    let words = trimmed.split_whitespace().count();
    let char_estimate = (trimmed.chars().count() / 4).max(1);
    words.max(char_estimate)
}

fn ensure_runtime_is_idle(snapshot: &LocalAiRuntimeStatus) -> Result<(), String> {
    for lane in [snapshot.generation.clone(), snapshot.embedding.clone()] {
        if lane.current_job_id.is_some() {
            return Err(format!(
                "Stop the current {} lane job before running the benchmark",
                lane.lane.as_str()
            ));
        }
    }
    Ok(())
}

fn restore_runtime_snapshot(
    app: &tauri::AppHandle,
    snapshot: &LocalAiRuntimeStatus,
) -> Result<(), String> {
    let runtime_state = app.state::<Mutex<LocalAiRuntimeManager>>();
    let mut runtime = runtime_state
        .lock()
        .map_err(|_| "Local AI runtime lock poisoned".to_string())?;

    for lane in [LocalAiLaneId::Generation, LocalAiLaneId::Embedding] {
        let _ = runtime.unload_model(lane);
        let _ = runtime.stop_lane(lane);
    }

    restore_lane(app, &mut runtime, &snapshot.embedding)?;
    restore_lane(app, &mut runtime, &snapshot.generation)?;
    Ok(())
}

fn restore_lane(
    app: &tauri::AppHandle,
    runtime: &mut LocalAiRuntimeManager,
    lane_status: &LocalAiLaneRuntimeStatus,
) -> Result<(), String> {
    if !lane_status.model_loaded && lane_status.pid.is_none() {
        return Ok(());
    }

    runtime.start_lane(app, lane_status.lane)?;
    if let Some(path) = lane_status.loaded_model_path.clone() {
        runtime.load_model(
            app,
            lane_status.lane,
            path,
            lane_status
                .backend
                .clone()
                .unwrap_or_else(|| "auto".to_string()),
            None,
            None,
            None,
            None,
            None,
            None,
        )?;
    }
    Ok(())
}

fn build_benchmark_cache(
    hardware: &LocalAiHardwareProbe,
    results: &[LocalAiBenchmarkBackendResult],
) -> Result<LocalAiBenchmarkCache, String> {
    let best_result = results
        .iter()
        .max_by(|left, right| left.score_tps.total_cmp(&right.score_tps))
        .ok_or_else(|| "Benchmark did not produce any successful backend result".to_string())?;

    let mut cache = LocalAiBenchmarkCache::default();
    cache.state = LocalAiBenchmarkState::Ready;
    cache.cpu_tps = results
        .iter()
        .find(|result| result.backend == "cpu")
        .map(|result| result.score_tps);
    cache.vulkan_tps = results
        .iter()
        .find(|result| result.backend == "vulkan")
        .map(|result| result.score_tps);
    cache.cuda_tps = results
        .iter()
        .find(|result| result.backend == "cuda")
        .map(|result| result.score_tps);
    cache.best_backend = Some(best_result.backend.clone());
    cache.recommended_profile = Some(recommend_profile_from_results(hardware, best_result));
    cache.generation_ok = Some(
        results
            .iter()
            .any(|result| result.generation_ok == Some(true)),
    );
    cache.vision_ok = None;
    cache.timestamp = Some(chrono::Utc::now().to_rfc3339());
    cache.note = collect_benchmark_notes(results);
    Ok(cache)
}

fn collect_benchmark_notes(results: &[LocalAiBenchmarkBackendResult]) -> Option<String> {
    let notes = results
        .iter()
        .filter_map(|result| {
            result
                .note
                .as_ref()
                .map(|note| format!("{}: {}", result.backend, note))
        })
        .collect::<Vec<_>>();

    (!notes.is_empty()).then(|| notes.join(" | "))
}

fn recommend_profile_from_results(
    hardware: &LocalAiHardwareProbe,
    best_result: &LocalAiBenchmarkBackendResult,
) -> LocalAiProfileId {
    let max_vram_mb = hardware
        .gpu_adapters
        .iter()
        .filter(|adapter| adapter.is_discrete)
        .filter_map(|adapter| adapter.dedicated_vram_mb)
        .max()
        .unwrap_or(0);

    if best_result.backend == "cpu" {
        return if hardware.has_discrete_gpu && max_vram_mb >= 4 * 1024 {
            LocalAiProfileId::Dgpu4Gb
        } else {
            LocalAiProfileId::CpuFirst
        };
    }

    let score = best_result.score_tps;
    match max_vram_mb {
        value if value >= 16 * 1024 && score >= 8.0 => LocalAiProfileId::Workstation16Gb,
        value if value >= 8 * 1024 && score >= 6.0 => LocalAiProfileId::Performance8Gb,
        value if value >= 6 * 1024 && score >= 4.0 => LocalAiProfileId::Baseline6Gb,
        value if value >= 4 * 1024 && score >= 2.0 => LocalAiProfileId::Dgpu4Gb,
        _ => LocalAiProfileId::CpuFirst,
    }
}

fn set_status(
    status: &Arc<Mutex<LocalAiBenchmarkRunStatus>>,
    app: &tauri::AppHandle,
    next: LocalAiBenchmarkRunStatus,
) {
    if let Ok(mut guard) = status.lock() {
        *guard = next.clone();
    }
    let _ = app.emit(LOCAL_AI_BENCHMARK_STATUS_EVENT, next);
}

fn update_progress(
    status: &Arc<Mutex<LocalAiBenchmarkRunStatus>>,
    app: &tauri::AppHandle,
    phase: LocalAiBenchmarkPhase,
    backend: Option<String>,
    progress: Option<f64>,
    error: Option<String>,
) {
    let mut next = status.lock().map(|guard| guard.clone()).unwrap_or_default();
    next.state = LocalAiBenchmarkRunState::Running;
    next.phase = phase;
    next.backend = backend;
    next.progress = progress;
    next.updated_at = Some(chrono::Utc::now().to_rfc3339());
    next.error = error;
    set_status(status, app, next);
}

fn update_completed_backend(
    status: &Arc<Mutex<LocalAiBenchmarkRunStatus>>,
    app: &tauri::AppHandle,
    backend: &str,
    result: LocalAiBenchmarkBackendResult,
    progress: f64,
) {
    let mut next = status.lock().map(|guard| guard.clone()).unwrap_or_default();
    next.completed_backends.push(backend.to_string());
    next.results.push(result);
    next.progress = Some(progress);
    next.updated_at = Some(chrono::Utc::now().to_rfc3339());
    set_status(status, app, next);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::local_ai::LocalAiGpuAdapter;

    #[test]
    fn backend_plan_prefers_hint_then_gpu_then_cpu() {
        let hardware = LocalAiHardwareProbe {
            platform: "windows".to_string(),
            arch: "x86_64".to_string(),
            system_ram_mb: 16 * 1024,
            gpu_adapters: vec![LocalAiGpuAdapter {
                name: "RTX".to_string(),
                vendor: "nvidia".to_string(),
                dedicated_vram_mb: Some(8 * 1024),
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
            recommended_profile: LocalAiProfileId::Performance8Gb,
            benchmark_required: true,
            benchmark_reason: String::new(),
        };

        assert_eq!(backend_plan(&hardware), vec!["cuda", "vulkan", "cpu"]);
    }

    #[test]
    fn approximate_output_tokens_uses_words_and_chars() {
        assert!(approximate_output_tokens("hello world") >= 2);
        assert_eq!(approximate_output_tokens(""), 1);
    }

    #[test]
    fn benchmark_profile_drops_to_cpu_first_on_cpu_only_results() {
        let hardware = LocalAiHardwareProbe {
            platform: "windows".to_string(),
            arch: "x86_64".to_string(),
            system_ram_mb: 16 * 1024,
            gpu_adapters: Vec::new(),
            has_discrete_gpu: false,
            best_backend_hint: "cpu".to_string(),
            recommended_profile: LocalAiProfileId::CpuFirst,
            benchmark_required: true,
            benchmark_reason: String::new(),
        };
        let result = LocalAiBenchmarkBackendResult {
            backend: "cpu".to_string(),
            score_tps: 3.0,
            generation_tps: Some(3.0),
            embedding_tps: Some(6.0),
            generation_ok: Some(true),
            embedding_ok: Some(true),
            note: None,
        };

        assert_eq!(
            recommend_profile_from_results(&hardware, &result),
            LocalAiProfileId::CpuFirst
        );
    }
}
