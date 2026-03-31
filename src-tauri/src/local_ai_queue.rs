use crate::ai;
use crate::database::Database;
use serde::Serialize;
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{Emitter, Manager};

const QUEUE_POLL_INTERVAL: Duration = Duration::from_millis(250);
const HOT_PATH_IDLE_DELAY: Duration = Duration::from_secs(3);

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum LocalAiQueuePriority {
    Medium,
    Low,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum LocalAiBackgroundJobKind {
    ProcessClip,
    EmbedClip,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum LocalAiQueueErrorType {
    ModelNotFound,
    OutOfMemory,
    Timeout,
    EngineCrashed,
    ModelBusy,
    InferenceError,
}

#[derive(Debug, Clone, Serialize)]
pub struct LocalAiQueueEvent {
    pub id: String,
    pub clip_id: String,
    pub kind: LocalAiBackgroundJobKind,
    pub stage: String,
    pub queue_depth: usize,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct LocalAiQueueJobStatus {
    pub id: String,
    pub clip_id: String,
    pub kind: LocalAiBackgroundJobKind,
    pub priority: LocalAiQueuePriority,
    pub requires_idle: bool,
    pub queued_at: String,
    pub retry_count: u8,
    pub max_retries: u8,
    pub next_retry_at: Option<String>,
    pub last_error_type: Option<LocalAiQueueErrorType>,
    pub last_error_message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct LocalAiQueueStatus {
    pub pending_count: usize,
    pub idle_ready: bool,
    pub last_hot_path_activity_at: String,
    pub running: Option<LocalAiQueueJobStatus>,
    pub pending: Vec<LocalAiQueueJobStatus>,
}

#[derive(Debug, Clone)]
enum LocalAiBackgroundJobPayload {
    ProcessClip {
        content: String,
        content_type: String,
        privacy_sensitive: bool,
    },
    EmbedClip {
        text: String,
        privacy_sensitive: bool,
    },
}

#[derive(Debug, Clone)]
struct LocalAiBackgroundJob {
    id: String,
    clip_id: String,
    kind: LocalAiBackgroundJobKind,
    priority: LocalAiQueuePriority,
    requires_idle: bool,
    created_at: Instant,
    queued_at: String,
    retry_count: u8,
    max_retries: u8,
    next_retry_deadline: Option<Instant>,
    next_retry_at: Option<String>,
    last_error_type: Option<LocalAiQueueErrorType>,
    last_error_message: Option<String>,
    payload: LocalAiBackgroundJobPayload,
}

#[derive(Debug, Clone)]
struct LocalAiQueueFailure {
    error_type: LocalAiQueueErrorType,
    message: String,
    retryable: bool,
}

#[derive(Debug)]
struct LocalAiQueueState {
    pending: Vec<LocalAiBackgroundJob>,
    running: Option<LocalAiBackgroundJob>,
    last_hot_path_activity: Instant,
    last_hot_path_activity_at: String,
}

impl Default for LocalAiQueueState {
    fn default() -> Self {
        Self {
            pending: Vec::new(),
            running: None,
            last_hot_path_activity: Instant::now() - HOT_PATH_IDLE_DELAY,
            last_hot_path_activity_at: chrono::Utc::now().to_rfc3339(),
        }
    }
}

enum LocalAiQueueCommand {
    Enqueue(LocalAiBackgroundJob),
    MarkHotPathActivity,
    CancelJob {
        id: String,
        response: mpsc::Sender<Result<LocalAiQueueStatus, String>>,
    },
    ClearJobs {
        response: mpsc::Sender<LocalAiQueueStatus>,
    },
    JobFinished {
        id: String,
        result: Result<(), LocalAiQueueFailure>,
    },
}

pub struct LocalAiQueueManager {
    state: Arc<Mutex<LocalAiQueueState>>,
    sender: mpsc::Sender<LocalAiQueueCommand>,
}

impl LocalAiQueueManager {
    pub fn new(app: tauri::AppHandle) -> Self {
        let (sender, receiver) = mpsc::channel::<LocalAiQueueCommand>();
        let state = Arc::new(Mutex::new(LocalAiQueueState::default()));
        let loop_sender = sender.clone();
        let loop_app = app.clone();
        let loop_state = Arc::clone(&state);

        thread::spawn(move || {
            run_queue_loop(loop_app, loop_sender, receiver, loop_state);
        });

        Self { state, sender }
    }

    pub fn mark_hot_path_activity(&self) {
        let _ = self.sender.send(LocalAiQueueCommand::MarkHotPathActivity);
    }

    pub fn snapshot(&self) -> LocalAiQueueStatus {
        self.state
            .lock()
            .map(|current| build_queue_status(&current))
            .unwrap_or_else(|_| LocalAiQueueStatus {
                pending_count: 0,
                idle_ready: true,
                last_hot_path_activity_at: chrono::Utc::now().to_rfc3339(),
                running: None,
                pending: Vec::new(),
            })
    }

    pub fn cancel_job(&self, id: &str) -> Result<LocalAiQueueStatus, String> {
        let (response_tx, response_rx) = mpsc::channel();
        self.sender
            .send(LocalAiQueueCommand::CancelJob {
                id: id.to_string(),
                response: response_tx,
            })
            .map_err(|_| "Local AI queue worker is unavailable".to_string())?;
        response_rx
            .recv()
            .map_err(|_| "Local AI queue worker did not respond".to_string())?
    }

    pub fn clear_jobs(&self) -> Result<LocalAiQueueStatus, String> {
        let (response_tx, response_rx) = mpsc::channel();
        self.sender
            .send(LocalAiQueueCommand::ClearJobs {
                response: response_tx,
            })
            .map_err(|_| "Local AI queue worker is unavailable".to_string())?;
        response_rx
            .recv()
            .map_err(|_| "Local AI queue worker did not respond".to_string())
    }

    pub fn enqueue_clip_processing(
        &self,
        clip_id: String,
        content: String,
        content_type: String,
        privacy_sensitive: bool,
    ) {
        let _ = self
            .sender
            .send(LocalAiQueueCommand::Enqueue(LocalAiBackgroundJob {
                id: format!("clip-process-{}", uuid::Uuid::new_v4()),
                clip_id,
                kind: LocalAiBackgroundJobKind::ProcessClip,
                priority: LocalAiQueuePriority::Medium,
                requires_idle: true,
                created_at: Instant::now(),
                queued_at: chrono::Utc::now().to_rfc3339(),
                retry_count: 0,
                max_retries: default_max_retries(LocalAiBackgroundJobKind::ProcessClip),
                next_retry_deadline: None,
                next_retry_at: None,
                last_error_type: None,
                last_error_message: None,
                payload: LocalAiBackgroundJobPayload::ProcessClip {
                    content,
                    content_type,
                    privacy_sensitive,
                },
            }));
    }

    pub fn enqueue_clip_embedding(&self, clip_id: String, text: String, privacy_sensitive: bool) {
        let _ = self
            .sender
            .send(LocalAiQueueCommand::Enqueue(LocalAiBackgroundJob {
                id: format!("clip-embed-{}", uuid::Uuid::new_v4()),
                clip_id,
                kind: LocalAiBackgroundJobKind::EmbedClip,
                priority: LocalAiQueuePriority::Low,
                requires_idle: true,
                created_at: Instant::now(),
                queued_at: chrono::Utc::now().to_rfc3339(),
                retry_count: 0,
                max_retries: default_max_retries(LocalAiBackgroundJobKind::EmbedClip),
                next_retry_deadline: None,
                next_retry_at: None,
                last_error_type: None,
                last_error_message: None,
                payload: LocalAiBackgroundJobPayload::EmbedClip {
                    text,
                    privacy_sensitive,
                },
            }));
    }
}

fn run_queue_loop(
    app: tauri::AppHandle,
    sender: mpsc::Sender<LocalAiQueueCommand>,
    receiver: mpsc::Receiver<LocalAiQueueCommand>,
    state: Arc<Mutex<LocalAiQueueState>>,
) {
    let mut running_task: Option<(String, tauri::async_runtime::JoinHandle<()>)> = None;

    loop {
        match receiver.recv_timeout(QUEUE_POLL_INTERVAL) {
            Ok(LocalAiQueueCommand::Enqueue(job)) => {
                let queue_depth = {
                    let mut current = match state.lock() {
                        Ok(guard) => guard,
                        Err(_) => continue,
                    };

                    let duplicate_pending = current
                        .pending
                        .iter()
                        .any(|pending| pending.clip_id == job.clip_id && pending.kind == job.kind);
                    let duplicate_running = current
                        .running
                        .as_ref()
                        .map(|running| running.clip_id == job.clip_id && running.kind == job.kind)
                        .unwrap_or(false);

                    if duplicate_pending || duplicate_running {
                        current.pending.len()
                    } else {
                        current.pending.push(job.clone());
                        sort_pending_jobs(&mut current.pending);
                        current.pending.len() + usize::from(current.running.is_some())
                    }
                };

                let _ = app.emit(
                    "local-ai-progress",
                    LocalAiQueueEvent {
                        id: job.id.clone(),
                        clip_id: job.clip_id.clone(),
                        kind: job.kind,
                        stage: "queued".to_string(),
                        queue_depth,
                        message: None,
                    },
                );
                if let Ok(current) = state.lock() {
                    emit_queue_status(&app, &build_queue_status(&current));
                }
            }
            Ok(LocalAiQueueCommand::MarkHotPathActivity) => {
                if let Ok(mut current) = state.lock() {
                    current.last_hot_path_activity = Instant::now();
                    current.last_hot_path_activity_at = chrono::Utc::now().to_rfc3339();
                    emit_queue_status(&app, &build_queue_status(&current));
                }
            }
            Ok(LocalAiQueueCommand::CancelJob { id, response }) => {
                let result = cancel_job_in_queue_loop(&app, &state, &mut running_task, &id);
                let _ = response.send(result);
            }
            Ok(LocalAiQueueCommand::ClearJobs { response }) => {
                let status = clear_jobs_in_queue_loop(&app, &state, &mut running_task);
                let _ = response.send(status);
            }
            Ok(LocalAiQueueCommand::JobFinished { id, result }) => {
                let mut retry_event: Option<LocalAiQueueEvent> = None;
                let mut completion_event: Option<(&'static str, LocalAiQueueEvent)> = None;
                let matches_running_task = running_task
                    .as_ref()
                    .map(|(job_id, _)| job_id == &id)
                    .unwrap_or(false);

                if let Ok(mut current) = state.lock() {
                    if current
                        .running
                        .as_ref()
                        .map(|job| job.id == id)
                        .unwrap_or(false)
                    {
                        let mut finished = current.running.take().expect("running job vanished");
                        match result {
                            Ok(()) => {
                                completion_event = Some((
                                    "local-ai-complete",
                                    LocalAiQueueEvent {
                                        id: finished.id.clone(),
                                        clip_id: finished.clip_id.clone(),
                                        kind: finished.kind,
                                        stage: "complete".to_string(),
                                        queue_depth: current.pending.len(),
                                        message: None,
                                    },
                                ));
                            }
                            Err(failure) => {
                                if should_retry_job(&finished, &failure) {
                                    finished.retry_count += 1;
                                    finished.next_retry_deadline =
                                        Some(Instant::now() + retry_backoff(finished.retry_count));
                                    finished.next_retry_at = Some(
                                        (chrono::Utc::now()
                                            + chrono::Duration::from_std(retry_backoff(
                                                finished.retry_count,
                                            ))
                                            .unwrap_or_else(|_| chrono::Duration::seconds(0)))
                                        .to_rfc3339(),
                                    );
                                    finished.last_error_type = Some(failure.error_type);
                                    finished.last_error_message = Some(failure.message.clone());
                                    current.pending.push(finished.clone());
                                    sort_pending_jobs(&mut current.pending);
                                    retry_event = Some(LocalAiQueueEvent {
                                        id: finished.id.clone(),
                                        clip_id: finished.clip_id.clone(),
                                        kind: finished.kind,
                                        stage: "retrying".to_string(),
                                        queue_depth: current.pending.len(),
                                        message: Some(format!(
                                            "{} (attempt {}/{})",
                                            failure.message,
                                            finished.retry_count,
                                            finished.max_retries
                                        )),
                                    });
                                } else {
                                    completion_event = Some((
                                        "local-ai-error",
                                        LocalAiQueueEvent {
                                            id: finished.id.clone(),
                                            clip_id: finished.clip_id.clone(),
                                            kind: finished.kind,
                                            stage: "error".to_string(),
                                            queue_depth: current.pending.len(),
                                            message: Some(failure.message.clone()),
                                        },
                                    ));
                                }
                            }
                        }
                    }
                    emit_queue_status(&app, &build_queue_status(&current));
                }
                if matches_running_task {
                    running_task = None;
                }

                if let Some(event) = retry_event {
                    let _ = app.emit("local-ai-progress", event);
                }
                if let Some((event_name, event)) = completion_event {
                    let _ = app.emit(event_name, event);
                }
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {}
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
        }

        if running_task.is_none() {
            if let Some(task) = maybe_dispatch_next_job(&app, &sender, &state) {
                running_task = Some(task);
            }
        }
    }
}

fn maybe_dispatch_next_job(
    app: &tauri::AppHandle,
    sender: &mpsc::Sender<LocalAiQueueCommand>,
    state: &Arc<Mutex<LocalAiQueueState>>,
) -> Option<(String, tauri::async_runtime::JoinHandle<()>)> {
    let job = {
        let mut current = match state.lock() {
            Ok(guard) => guard,
            Err(_) => return None,
        };

        if current.running.is_some() {
            return None;
        }

        let idle_ready = current.last_hot_path_activity.elapsed() >= HOT_PATH_IDLE_DELAY;
        let next_index = current.pending.iter().position(|job| {
            let retry_ready = job
                .next_retry_deadline
                .map(|deadline| Instant::now() >= deadline)
                .unwrap_or(true);
            retry_ready && (!job.requires_idle || idle_ready)
        });
        let Some(index) = next_index else {
            return None;
        };
        let job = current.pending.remove(index);
        current.running = Some(job.clone());
        job
    };

    let queue_depth = state
        .lock()
        .map(|current| current.pending.len() + usize::from(current.running.is_some()))
        .unwrap_or(0);
    let _ = app.emit(
        "local-ai-progress",
        LocalAiQueueEvent {
            id: job.id.clone(),
            clip_id: job.clip_id.clone(),
            kind: job.kind,
            stage: "started".to_string(),
            queue_depth,
            message: None,
        },
    );
    if let Ok(current) = state.lock() {
        emit_queue_status(app, &build_queue_status(&current));
    }

    let app_handle = app.clone();
    let finish_sender = sender.clone();
    let job_id = job.id.clone();
    let handle = tauri::async_runtime::spawn(async move {
        let result = execute_background_job(&app_handle, &job).await;
        let _ = finish_sender.send(LocalAiQueueCommand::JobFinished {
            id: job.id.clone(),
            result,
        });
    });
    Some((job_id, handle))
}

fn cancel_job_in_queue_loop(
    app: &tauri::AppHandle,
    state: &Arc<Mutex<LocalAiQueueState>>,
    running_task: &mut Option<(String, tauri::async_runtime::JoinHandle<()>)>,
    id: &str,
) -> Result<LocalAiQueueStatus, String> {
    let cancelled = {
        let mut current = state
            .lock()
            .map_err(|_| "Local AI queue lock poisoned".to_string())?;
        take_cancelled_job(&mut current, id)
    };

    let Some(job) = cancelled else {
        return Err("Local AI queue job not found".to_string());
    };

    if matches_running_task(running_task, &job.id) {
        abort_running_task(running_task, &job.id);
        best_effort_cancel_runtime_job(app, &job);
    }

    let status = state
        .lock()
        .map(|current| build_queue_status(&current))
        .unwrap_or_else(|_| LocalAiQueueStatus {
            pending_count: 0,
            idle_ready: true,
            last_hot_path_activity_at: chrono::Utc::now().to_rfc3339(),
            running: None,
            pending: Vec::new(),
        });
    emit_queue_status(app, &status);

    let queue_depth = status.pending_count + usize::from(status.running.is_some());
    let _ = app.emit(
        "local-ai-progress",
        LocalAiQueueEvent {
            id: job.id,
            clip_id: job.clip_id,
            kind: job.kind,
            stage: "cancelled".to_string(),
            queue_depth,
            message: None,
        },
    );

    Ok(status)
}

fn clear_jobs_in_queue_loop(
    app: &tauri::AppHandle,
    state: &Arc<Mutex<LocalAiQueueState>>,
    running_task: &mut Option<(String, tauri::async_runtime::JoinHandle<()>)>,
) -> LocalAiQueueStatus {
    let cancelled_running = state
        .lock()
        .ok()
        .and_then(|mut current| clear_queue_state(&mut current));

    if let Some(job) = cancelled_running.as_ref() {
        abort_running_task(running_task, &job.id);
        best_effort_cancel_runtime_job(app, job);
    }

    let status = state
        .lock()
        .map(|current| build_queue_status(&current))
        .unwrap_or_else(|_| LocalAiQueueStatus {
            pending_count: 0,
            idle_ready: true,
            last_hot_path_activity_at: chrono::Utc::now().to_rfc3339(),
            running: None,
            pending: Vec::new(),
        });
    emit_queue_status(app, &status);

    if let Some(job) = cancelled_running {
        let _ = app.emit(
            "local-ai-progress",
            LocalAiQueueEvent {
                id: job.id,
                clip_id: job.clip_id,
                kind: job.kind,
                stage: "cancelled".to_string(),
                queue_depth: status.pending_count,
                message: None,
            },
        );
    }

    status
}

fn take_cancelled_job(state: &mut LocalAiQueueState, id: &str) -> Option<LocalAiBackgroundJob> {
    if let Some(index) = state.pending.iter().position(|job| job.id == id) {
        Some(state.pending.remove(index))
    } else if state
        .running
        .as_ref()
        .map(|job| job.id == id)
        .unwrap_or(false)
    {
        state.running.take()
    } else {
        None
    }
}

fn clear_queue_state(state: &mut LocalAiQueueState) -> Option<LocalAiBackgroundJob> {
    state.pending.clear();
    state.running.take()
}

fn matches_running_task(
    running_task: &Option<(String, tauri::async_runtime::JoinHandle<()>)>,
    id: &str,
) -> bool {
    running_task
        .as_ref()
        .map(|(task_id, _)| task_id == id)
        .unwrap_or(false)
}

fn abort_running_task(
    running_task: &mut Option<(String, tauri::async_runtime::JoinHandle<()>)>,
    id: &str,
) {
    if matches_running_task(running_task, id) {
        if let Some((_, handle)) = running_task.take() {
            handle.abort();
        }
    }
}

fn best_effort_cancel_runtime_job(app: &tauri::AppHandle, job: &LocalAiBackgroundJob) {
    let lane = match job.kind {
        LocalAiBackgroundJobKind::ProcessClip => crate::local_ai::LocalAiLaneId::Generation,
        LocalAiBackgroundJobKind::EmbedClip => crate::local_ai::LocalAiLaneId::Embedding,
    };
    let state = app.state::<Mutex<crate::local_ai_runtime::LocalAiRuntimeManager>>();
    let _ = crate::local_ai_runtime::request_lane_job_cancel(&state, lane);
}

fn sort_pending_jobs(jobs: &mut [LocalAiBackgroundJob]) {
    jobs.sort_by(|left, right| {
        left.priority
            .cmp(&right.priority)
            .then_with(|| left.created_at.cmp(&right.created_at))
    });
}

fn build_queue_status(state: &LocalAiQueueState) -> LocalAiQueueStatus {
    let running = state.running.as_ref().map(job_to_status);
    let pending = state.pending.iter().map(job_to_status).collect::<Vec<_>>();
    LocalAiQueueStatus {
        pending_count: pending.len(),
        idle_ready: state.last_hot_path_activity.elapsed() >= HOT_PATH_IDLE_DELAY,
        last_hot_path_activity_at: state.last_hot_path_activity_at.clone(),
        running,
        pending,
    }
}

fn job_to_status(job: &LocalAiBackgroundJob) -> LocalAiQueueJobStatus {
    LocalAiQueueJobStatus {
        id: job.id.clone(),
        clip_id: job.clip_id.clone(),
        kind: job.kind,
        priority: job.priority,
        requires_idle: job.requires_idle,
        queued_at: job.queued_at.clone(),
        retry_count: job.retry_count,
        max_retries: job.max_retries,
        next_retry_at: job.next_retry_at.clone(),
        last_error_type: job.last_error_type,
        last_error_message: job.last_error_message.clone(),
    }
}

fn emit_queue_status(app: &tauri::AppHandle, status: &LocalAiQueueStatus) {
    let _ = app.emit("local-ai-queue-status", status);
}

async fn execute_background_job(
    app: &tauri::AppHandle,
    job: &LocalAiBackgroundJob,
) -> Result<(), LocalAiQueueFailure> {
    let db = app.state::<Arc<Database>>().inner().clone();
    let dir = app
        .path()
        .app_data_dir()
        .map_err(queue_failure_from_message)?;
    let cloud_config = ai::load_config(&dir);

    match &job.payload {
        LocalAiBackgroundJobPayload::ProcessClip {
            content,
            content_type,
            privacy_sensitive,
        } => {
            let clip = db
                .get_clip_by_id(&job.clip_id)
                .map_err(queue_failure_from_message)?;
            if clip.deleted {
                return Ok(());
            }
            if !clip_auto_processing_requested(&cloud_config) {
                return Ok(());
            }

            let meta = crate::local_ai_router::process_clip(
                app,
                content,
                content_type,
                &cloud_config,
                *privacy_sensitive || clip.privacy_flag,
            )
            .await;
            let Some((category, summary, tags)) = merge_auto_clip_meta(&clip, meta, &cloud_config)
            else {
                return Ok(());
            };
            db.update_ai_meta(&job.clip_id, category.as_deref(), summary.as_deref(), &tags)
                .map_err(queue_failure_from_message)?;
            let updated = db
                .get_clip_by_id(&job.clip_id)
                .map_err(queue_failure_from_message)?;
            let _ = app.emit("clip:updated", updated);
            Ok(())
        }
        LocalAiBackgroundJobPayload::EmbedClip {
            text,
            privacy_sensitive,
        } => {
            let clip = db
                .get_clip_by_id(&job.clip_id)
                .map_err(queue_failure_from_message)?;
            if clip.deleted {
                return Ok(());
            }

            let (embedding, model_name) = crate::local_ai_router::generate_embedding(
                app,
                text,
                &cloud_config,
                *privacy_sensitive || clip.privacy_flag,
            )
            .await
            .map_err(queue_failure_from_route_error)?;
            db.save_embedding(&job.clip_id, &embedding, &model_name)
                .map_err(queue_failure_from_message)?;
            Ok(())
        }
    }
}

fn clip_auto_processing_requested(config: &ai::AiConfig) -> bool {
    config.auto_categorize || config.auto_summary
}

fn merge_auto_clip_meta(
    clip: &crate::database::Clip,
    meta: ai::AiClipMeta,
    config: &ai::AiConfig,
) -> Option<(Option<String>, Option<String>, Vec<String>)> {
    if !clip_auto_processing_requested(config) {
        return None;
    }

    let next_category = if config.auto_categorize {
        meta.category.or_else(|| clip.ai_category.clone())
    } else {
        clip.ai_category.clone()
    };

    let next_summary = if config.auto_summary {
        meta.summary.or_else(|| clip.ai_summary.clone())
    } else {
        clip.ai_summary.clone()
    };

    let next_tags = if config.auto_categorize {
        let mut merged_tags = clip.tags.clone();
        for tag in meta.suggested_tags {
            let normalized = tag.trim();
            if normalized.is_empty() {
                continue;
            }
            if !merged_tags.iter().any(|existing| existing == normalized) {
                merged_tags.push(normalized.to_string());
            }
        }
        merged_tags
    } else {
        clip.tags.clone()
    };

    if next_category == clip.ai_category
        && next_summary == clip.ai_summary
        && next_tags == clip.tags
    {
        None
    } else {
        Some((next_category, next_summary, next_tags))
    }
}

fn default_max_retries(kind: LocalAiBackgroundJobKind) -> u8 {
    match kind {
        LocalAiBackgroundJobKind::ProcessClip => 2,
        LocalAiBackgroundJobKind::EmbedClip => 2,
    }
}

fn retry_backoff(retry_count: u8) -> Duration {
    match retry_count {
        0 | 1 => Duration::from_secs(2),
        _ => Duration::from_secs(5),
    }
}

fn queue_failure_from_message(message: impl ToString) -> LocalAiQueueFailure {
    let message = message.to_string();
    let error_type = classify_queue_error_type(&message);
    LocalAiQueueFailure {
        error_type,
        retryable: retryable_for_error_type(error_type),
        message,
    }
}

fn queue_failure_from_route_error(message: impl ToString) -> LocalAiQueueFailure {
    let message = message.to_string();
    if is_non_retryable_route_block(message.as_str()) {
        return LocalAiQueueFailure {
            error_type: LocalAiQueueErrorType::InferenceError,
            message,
            retryable: false,
        };
    }

    queue_failure_from_message(message)
}

fn classify_queue_error_type(message: &str) -> LocalAiQueueErrorType {
    let normalized = message.to_ascii_lowercase();
    if normalized.contains("timed out") || normalized.contains("timeout") {
        LocalAiQueueErrorType::Timeout
    } else if normalized.contains("out of memory")
        || normalized.contains("not enough memory")
        || normalized.contains("oom")
    {
        LocalAiQueueErrorType::OutOfMemory
    } else if normalized.contains("model not installed")
        || normalized.contains("no installed local")
        || normalized.contains("model file does not exist")
        || normalized.contains("runtime not installed")
        || normalized.contains("no model loaded")
    {
        LocalAiQueueErrorType::ModelNotFound
    } else if normalized.contains("already running")
        || normalized.contains("model busy")
        || normalized.contains("busy")
    {
        LocalAiQueueErrorType::ModelBusy
    } else if normalized.contains("worker exited")
        || normalized.contains("engine failed")
        || normalized.contains("crashed")
    {
        LocalAiQueueErrorType::EngineCrashed
    } else {
        LocalAiQueueErrorType::InferenceError
    }
}

fn should_retry_job(job: &LocalAiBackgroundJob, failure: &LocalAiQueueFailure) -> bool {
    if job.retry_count >= job.max_retries {
        return false;
    }

    failure.retryable
}

fn is_non_retryable_route_block(message: &str) -> bool {
    let normalized = message.to_ascii_lowercase();
    normalized.contains("cloud fallback is blocked")
        || normalized.contains("blocked by privacy policy")
        || normalized.contains("ask every time")
        || normalized.contains("ask_every_time")
        || normalized.contains("does not support embeddings")
        || normalized.contains("does not support ocr")
}

fn retryable_for_error_type(error_type: LocalAiQueueErrorType) -> bool {
    matches!(
        error_type,
        LocalAiQueueErrorType::Timeout
            | LocalAiQueueErrorType::EngineCrashed
            | LocalAiQueueErrorType::ModelBusy
            | LocalAiQueueErrorType::InferenceError
    )
}

#[cfg(test)]
mod tests {
    use super::{
        build_queue_status, classify_queue_error_type, clear_queue_state,
        clip_auto_processing_requested, default_max_retries, merge_auto_clip_meta,
        queue_failure_from_route_error, retry_backoff, should_retry_job, sort_pending_jobs,
        take_cancelled_job, LocalAiBackgroundJob, LocalAiBackgroundJobKind,
        LocalAiBackgroundJobPayload, LocalAiQueueErrorType, LocalAiQueuePriority,
        LocalAiQueueState, HOT_PATH_IDLE_DELAY,
    };
    use crate::ai::{AiClipMeta, AiConfig, AiProvider};
    use crate::database::Clip;
    use std::time::{Duration, Instant};

    fn test_job(
        id: &str,
        clip_id: &str,
        kind: LocalAiBackgroundJobKind,
        priority: LocalAiQueuePriority,
        created_at: Instant,
    ) -> LocalAiBackgroundJob {
        LocalAiBackgroundJob {
            id: id.to_string(),
            clip_id: clip_id.to_string(),
            kind,
            priority,
            requires_idle: true,
            created_at,
            queued_at: "2026-03-21T12:00:00Z".to_string(),
            retry_count: 0,
            max_retries: default_max_retries(kind),
            next_retry_deadline: None,
            next_retry_at: None,
            last_error_type: None,
            last_error_message: None,
            payload: LocalAiBackgroundJobPayload::EmbedClip {
                text: "sample".to_string(),
                privacy_sensitive: false,
            },
        }
    }

    #[test]
    fn pending_jobs_are_sorted_by_priority_then_created_at() {
        let now = Instant::now();
        let mut jobs = vec![
            test_job(
                "low-new",
                "clip-b",
                LocalAiBackgroundJobKind::EmbedClip,
                LocalAiQueuePriority::Low,
                now,
            ),
            test_job(
                "medium-old",
                "clip-a",
                LocalAiBackgroundJobKind::ProcessClip,
                LocalAiQueuePriority::Medium,
                now - Duration::from_secs(10),
            ),
            test_job(
                "medium-new",
                "clip-c",
                LocalAiBackgroundJobKind::ProcessClip,
                LocalAiQueuePriority::Medium,
                now - Duration::from_secs(5),
            ),
        ];

        sort_pending_jobs(&mut jobs);

        assert_eq!(jobs[0].id, "medium-old");
        assert_eq!(jobs[1].id, "medium-new");
        assert_eq!(jobs[2].id, "low-new");
    }

    #[test]
    fn queue_status_reports_idle_and_running_job() {
        let running_job = test_job(
            "running",
            "clip-1",
            LocalAiBackgroundJobKind::ProcessClip,
            LocalAiQueuePriority::Medium,
            Instant::now() - Duration::from_secs(4),
        );
        let pending_job = test_job(
            "pending",
            "clip-2",
            LocalAiBackgroundJobKind::EmbedClip,
            LocalAiQueuePriority::Low,
            Instant::now() - Duration::from_secs(3),
        );

        let state = LocalAiQueueState {
            pending: vec![pending_job],
            running: Some(running_job),
            last_hot_path_activity: Instant::now()
                - HOT_PATH_IDLE_DELAY
                - Duration::from_millis(10),
            last_hot_path_activity_at: "2026-03-21T12:00:00Z".to_string(),
        };

        let status = build_queue_status(&state);
        assert!(status.idle_ready);
        assert_eq!(status.pending_count, 1);
        assert_eq!(
            status.running.as_ref().map(|job| job.id.as_str()),
            Some("running")
        );
        assert_eq!(
            status.pending.first().map(|job| job.id.as_str()),
            Some("pending")
        );
    }

    #[test]
    fn take_cancelled_job_removes_pending_job_without_touching_running() {
        let now = Instant::now();
        let running_job = test_job(
            "running",
            "clip-1",
            LocalAiBackgroundJobKind::ProcessClip,
            LocalAiQueuePriority::Medium,
            now - Duration::from_secs(4),
        );
        let pending_job = test_job(
            "pending",
            "clip-2",
            LocalAiBackgroundJobKind::EmbedClip,
            LocalAiQueuePriority::Low,
            now - Duration::from_secs(3),
        );
        let mut state = LocalAiQueueState {
            pending: vec![pending_job],
            running: Some(running_job),
            last_hot_path_activity: Instant::now(),
            last_hot_path_activity_at: "2026-03-21T12:00:00Z".to_string(),
        };

        let cancelled = take_cancelled_job(&mut state, "pending").expect("pending job removed");
        assert_eq!(cancelled.id, "pending");
        assert!(state.pending.is_empty());
        assert_eq!(
            state.running.as_ref().map(|job| job.id.as_str()),
            Some("running")
        );
    }

    #[test]
    fn take_cancelled_job_can_remove_running_job() {
        let now = Instant::now();
        let running_job = test_job(
            "running",
            "clip-1",
            LocalAiBackgroundJobKind::ProcessClip,
            LocalAiQueuePriority::Medium,
            now - Duration::from_secs(4),
        );
        let pending_job = test_job(
            "pending",
            "clip-2",
            LocalAiBackgroundJobKind::EmbedClip,
            LocalAiQueuePriority::Low,
            now - Duration::from_secs(3),
        );
        let mut state = LocalAiQueueState {
            pending: vec![pending_job],
            running: Some(running_job),
            last_hot_path_activity: Instant::now(),
            last_hot_path_activity_at: "2026-03-21T12:00:00Z".to_string(),
        };

        let cancelled = take_cancelled_job(&mut state, "running").expect("running job removed");
        assert_eq!(cancelled.id, "running");
        assert!(state.running.is_none());
        assert_eq!(
            state.pending.first().map(|job| job.id.as_str()),
            Some("pending")
        );
    }

    #[test]
    fn clear_queue_state_removes_pending_and_running_jobs() {
        let now = Instant::now();
        let running_job = test_job(
            "running",
            "clip-1",
            LocalAiBackgroundJobKind::ProcessClip,
            LocalAiQueuePriority::Medium,
            now - Duration::from_secs(4),
        );
        let pending_job = test_job(
            "pending",
            "clip-2",
            LocalAiBackgroundJobKind::EmbedClip,
            LocalAiQueuePriority::Low,
            now - Duration::from_secs(3),
        );
        let mut state = LocalAiQueueState {
            pending: vec![pending_job],
            running: Some(running_job),
            last_hot_path_activity: Instant::now(),
            last_hot_path_activity_at: "2026-03-21T12:00:00Z".to_string(),
        };

        let cancelled_running = clear_queue_state(&mut state).expect("running job removed");
        assert_eq!(cancelled_running.id, "running");
        assert!(state.running.is_none());
        assert!(state.pending.is_empty());
    }

    fn test_ai_config(auto_categorize: bool, auto_summary: bool) -> AiConfig {
        AiConfig {
            provider: AiProvider::OpenAI,
            api_key: String::new(),
            auto_categorize,
            auto_summary,
            model: None,
            base_url: None,
        }
    }

    fn test_clip() -> Clip {
        Clip {
            id: "clip-1".to_string(),
            content: "sample".to_string(),
            content_type: "text".to_string(),
            content_hash: "hash".to_string(),
            created_at: 0,
            updated_at: 0,
            pinned: false,
            favorited: false,
            privacy_flag: false,
            deleted: false,
            source_app: None,
            source_url: None,
            source_title: None,
            ai_category: Some("Existing".to_string()),
            ai_summary: Some("Existing summary".to_string()),
            code_language: None,
            file_name: None,
            file_size: None,
            favicon: None,
            og_image: None,
            og_description: None,
            page_language: None,
            via_extension: false,
            tags: vec!["manual".to_string()],
            source_file_name: None,
            source_file_path: None,
            source_file_kind: None,
            source_file_meta: None,
            source_project_name: None,
            source_project_path: None,
            ocr_text: None,
            ocr_status: Some("none".to_string()),
            ocr_updated_at: None,
            ocr_error: None,
            file_operation: None,
            file_source_dir: None,
            file_count: None,
            move_status: None,
        }
    }

    #[test]
    fn clip_auto_processing_requested_respects_ai_flags() {
        assert!(!clip_auto_processing_requested(&test_ai_config(
            false, false
        )));
        assert!(clip_auto_processing_requested(&test_ai_config(true, false)));
        assert!(clip_auto_processing_requested(&test_ai_config(false, true)));
    }

    #[test]
    fn merge_auto_clip_meta_preserves_manual_tags_when_auto_categorize_disabled() {
        let clip = test_clip();
        let meta = AiClipMeta {
            category: Some("AI".to_string()),
            summary: Some("AI summary".to_string()),
            suggested_tags: vec!["generated".to_string()],
            intent: None,
        };

        let merged = merge_auto_clip_meta(&clip, meta, &test_ai_config(false, true))
            .expect("summary update expected");

        assert_eq!(merged.0, clip.ai_category);
        assert_eq!(merged.1, Some("AI summary".to_string()));
        assert_eq!(merged.2, vec!["manual"]);
    }

    #[test]
    fn merge_auto_clip_meta_merges_new_tags_without_erasing_existing_ones() {
        let clip = test_clip();
        let meta = AiClipMeta {
            category: Some("AI".to_string()),
            summary: None,
            suggested_tags: vec!["manual".to_string(), "generated".to_string()],
            intent: None,
        };

        let merged = merge_auto_clip_meta(&clip, meta, &test_ai_config(true, false))
            .expect("category update expected");

        assert_eq!(merged.0, Some("AI".to_string()));
        assert_eq!(merged.1, clip.ai_summary);
        assert_eq!(merged.2, vec!["manual", "generated"]);
    }

    #[test]
    fn queue_error_classification_detects_retryable_timeouts() {
        assert_eq!(
            classify_queue_error_type("Timed out waiting for local generation to finish"),
            LocalAiQueueErrorType::Timeout
        );
    }

    #[test]
    fn queue_error_classification_detects_fatal_model_errors() {
        assert_eq!(
            classify_queue_error_type("No installed local generation model matches profile"),
            LocalAiQueueErrorType::ModelNotFound
        );
    }

    #[test]
    fn retry_policy_allows_transient_errors_until_limit() {
        let now = Instant::now();
        let job = test_job(
            "retryable",
            "clip-r",
            LocalAiBackgroundJobKind::ProcessClip,
            LocalAiQueuePriority::Medium,
            now,
        );
        assert!(should_retry_job(
            &job,
            &super::LocalAiQueueFailure {
                error_type: LocalAiQueueErrorType::InferenceError,
                message: "transient inference failure".to_string(),
                retryable: true,
            }
        ));
        assert_eq!(retry_backoff(1), Duration::from_secs(2));
        assert_eq!(retry_backoff(2), Duration::from_secs(5));
    }

    #[test]
    fn retry_policy_blocks_fatal_or_exhausted_jobs() {
        let now = Instant::now();
        let mut job = test_job(
            "non-retryable",
            "clip-x",
            LocalAiBackgroundJobKind::EmbedClip,
            LocalAiQueuePriority::Low,
            now,
        );
        assert!(!should_retry_job(
            &job,
            &super::LocalAiQueueFailure {
                error_type: LocalAiQueueErrorType::OutOfMemory,
                message: "out of memory".to_string(),
                retryable: false,
            }
        ));
        job.retry_count = job.max_retries;
        assert!(!should_retry_job(
            &job,
            &super::LocalAiQueueFailure {
                error_type: LocalAiQueueErrorType::Timeout,
                message: "timeout".to_string(),
                retryable: true,
            }
        ));
    }

    #[test]
    fn retry_policy_blocks_non_retryable_policy_failures() {
        let job = test_job(
            "policy-blocked",
            "clip-p",
            LocalAiBackgroundJobKind::EmbedClip,
            LocalAiQueuePriority::Low,
            Instant::now(),
        );
        let failure = queue_failure_from_route_error(
            "Local embedding is unavailable and cloud fallback is blocked",
        );
        assert!(!failure.retryable);
        assert!(!should_retry_job(&job, &failure));
    }

    #[test]
    fn retry_policy_blocks_non_retryable_provider_capability_failures() {
        let job = test_job(
            "provider-limit",
            "clip-c",
            LocalAiBackgroundJobKind::EmbedClip,
            LocalAiQueuePriority::Low,
            Instant::now(),
        );
        let failure = queue_failure_from_route_error(
            "Configured AI provider 'Anthropic' does not support embeddings",
        );
        assert!(!failure.retryable);
        assert!(!should_retry_job(&job, &failure));
    }

    #[test]
    fn queue_status_preserves_retry_metadata() {
        let now = Instant::now();
        let mut pending_job = test_job(
            "pending",
            "clip-2",
            LocalAiBackgroundJobKind::EmbedClip,
            LocalAiQueuePriority::Low,
            now,
        );
        pending_job.retry_count = 1;
        pending_job.max_retries = 2;
        pending_job.next_retry_at = Some("2026-03-21T12:01:00Z".to_string());
        pending_job.last_error_type = Some(LocalAiQueueErrorType::EngineCrashed);
        pending_job.last_error_message = Some("worker exited unexpectedly".to_string());

        let state = LocalAiQueueState {
            pending: vec![pending_job],
            running: None,
            last_hot_path_activity: Instant::now()
                - HOT_PATH_IDLE_DELAY
                - Duration::from_millis(10),
            last_hot_path_activity_at: "2026-03-21T12:00:00Z".to_string(),
        };

        let status = build_queue_status(&state);
        let pending = status.pending.first().expect("missing pending job");
        assert_eq!(pending.retry_count, 1);
        assert_eq!(pending.max_retries, 2);
        assert_eq!(
            pending.next_retry_at.as_deref(),
            Some("2026-03-21T12:01:00Z")
        );
        assert_eq!(
            pending.last_error_type,
            Some(LocalAiQueueErrorType::EngineCrashed)
        );
        assert_eq!(
            pending.last_error_message.as_deref(),
            Some("worker exited unexpectedly")
        );
    }
}
