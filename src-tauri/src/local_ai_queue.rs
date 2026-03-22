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
    JobFinished {
        id: String,
        result: Result<(), LocalAiQueueFailure>,
    },
}

pub struct LocalAiQueueManager {
    app: tauri::AppHandle,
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

        Self { app, state, sender }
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

    pub fn cancel_pending_job(&self, id: &str) -> Result<LocalAiQueueStatus, String> {
        let status = {
            let mut current = self
                .state
                .lock()
                .map_err(|_| "Local AI queue lock poisoned".to_string())?;
            let Some(index) = current.pending.iter().position(|job| job.id == id) else {
                return Err("Only pending local AI jobs can be cancelled".to_string());
            };
            current.pending.remove(index);
            build_queue_status(&current)
        };
        emit_queue_status(&self.app, &status);
        Ok(status)
    }

    pub fn clear_pending_jobs(&self) -> LocalAiQueueStatus {
        let status = self
            .state
            .lock()
            .map(|mut current| {
                current.pending.clear();
                build_queue_status(&current)
            })
            .unwrap_or_else(|_| self.snapshot());
        emit_queue_status(&self.app, &status);
        status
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

    pub fn enqueue_clip_embedding(&self, clip_id: String, text: String) {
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
                payload: LocalAiBackgroundJobPayload::EmbedClip { text },
            }));
    }
}

fn run_queue_loop(
    app: tauri::AppHandle,
    sender: mpsc::Sender<LocalAiQueueCommand>,
    receiver: mpsc::Receiver<LocalAiQueueCommand>,
    state: Arc<Mutex<LocalAiQueueState>>,
) {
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
            Ok(LocalAiQueueCommand::JobFinished { id, result }) => {
                let mut retry_event: Option<LocalAiQueueEvent> = None;
                let mut completion_event: Option<(&'static str, LocalAiQueueEvent)> = None;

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
                                if should_retry_job(&finished, failure.error_type) {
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

        maybe_dispatch_next_job(&app, &sender, &state);
    }
}

fn maybe_dispatch_next_job(
    app: &tauri::AppHandle,
    sender: &mpsc::Sender<LocalAiQueueCommand>,
    state: &Arc<Mutex<LocalAiQueueState>>,
) {
    let job = {
        let mut current = match state.lock() {
            Ok(guard) => guard,
            Err(_) => return,
        };

        if current.running.is_some() {
            return;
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
            return;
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
    tauri::async_runtime::spawn(async move {
        let result = execute_background_job(&app_handle, &job).await;
        let _ = finish_sender.send(LocalAiQueueCommand::JobFinished {
            id: job.id.clone(),
            result,
        });
    });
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

            let meta = crate::local_ai_router::process_clip(
                app,
                content,
                content_type,
                &cloud_config,
                *privacy_sensitive,
            )
            .await;
            db.update_ai_meta(
                &job.clip_id,
                meta.category.as_deref(),
                meta.summary.as_deref(),
                &meta.suggested_tags,
            )
            .map_err(queue_failure_from_message)?;
            let updated = db
                .get_clip_by_id(&job.clip_id)
                .map_err(queue_failure_from_message)?;
            let _ = app.emit("clip:updated", updated);
            Ok(())
        }
        LocalAiBackgroundJobPayload::EmbedClip { text } => {
            let clip = db
                .get_clip_by_id(&job.clip_id)
                .map_err(queue_failure_from_message)?;
            if clip.deleted {
                return Ok(());
            }

            let (embedding, model_name) =
                crate::local_ai_router::generate_embedding(app, text, &cloud_config, false)
                    .await
                    .map_err(queue_failure_from_message)?;
            db.save_embedding(&job.clip_id, &embedding, &model_name)
                .map_err(queue_failure_from_message)?;
            Ok(())
        }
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
    LocalAiQueueFailure {
        error_type: classify_queue_error_type(&message),
        message,
    }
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

fn should_retry_job(job: &LocalAiBackgroundJob, error_type: LocalAiQueueErrorType) -> bool {
    if job.retry_count >= job.max_retries {
        return false;
    }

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
        build_queue_status, classify_queue_error_type, default_max_retries, retry_backoff,
        should_retry_job, sort_pending_jobs, LocalAiBackgroundJob, LocalAiBackgroundJobKind,
        LocalAiBackgroundJobPayload, LocalAiQueueErrorType, LocalAiQueuePriority,
        LocalAiQueueState, HOT_PATH_IDLE_DELAY,
    };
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
            LocalAiQueueErrorType::InferenceError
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
        assert!(!should_retry_job(&job, LocalAiQueueErrorType::OutOfMemory));
        job.retry_count = job.max_retries;
        assert!(!should_retry_job(&job, LocalAiQueueErrorType::Timeout));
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
