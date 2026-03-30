use crate::local_ai::{
    default_lane_runtime_status, empty_runtime_status, LocalAiLaneId, LocalAiLaneRuntimeStatus,
    LocalAiRuntimeState, LocalAiRuntimeStatus,
};
use local_ai_protocol::{WorkerCommand, WorkerEvent, PROTOCOL_VERSION};
use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};
use tauri::{Emitter, Manager};
use uuid::Uuid;

pub const LOCAL_AI_STATUS_REFRESH_EVENT: &str = "local-ai-status-refresh";

const HANDSHAKE_TIMEOUT: Duration = Duration::from_secs(5);
const PING_TIMEOUT: Duration = Duration::from_secs(3);
const STATUS_TIMEOUT: Duration = Duration::from_secs(3);
const MODEL_TIMEOUT: Duration = Duration::from_secs(60);
const SHUTDOWN_TIMEOUT: Duration = Duration::from_secs(5);
const GENERATE_TIMEOUT: Duration = Duration::from_secs(180);
const EMBEDDING_TIMEOUT: Duration = Duration::from_secs(60);
const JOB_CANCEL_TIMEOUT: Duration = Duration::from_secs(5);
const CANCEL_POLL_INTERVAL: Duration = Duration::from_millis(250);
const WATCHDOG_INTERVAL: Duration = Duration::from_secs(5);
const STALE_LANE_THRESHOLD: Duration = Duration::from_secs(30);
const RESTART_COOLDOWN: Duration = Duration::from_secs(5);
const GENERATION_AUTO_RESTART_LIMIT: u8 = 1;

struct ManagedLane {
    lane: LocalAiLaneId,
    snapshot: Arc<Mutex<LocalAiLaneRuntimeStatus>>,
    expected_shutdown: Arc<AtomicBool>,
    cancel_requested: Arc<AtomicBool>,
    child: Option<Child>,
    stdin: Option<ChildStdin>,
    reader_thread: Option<JoinHandle<()>>,
    receiver: Option<Receiver<WorkerEvent>>,
}

impl ManagedLane {
    fn new(lane: LocalAiLaneId, cancel_requested: Arc<AtomicBool>) -> Self {
        Self {
            lane,
            snapshot: Arc::new(Mutex::new(default_lane_runtime_status(lane))),
            expected_shutdown: Arc::new(AtomicBool::new(false)),
            cancel_requested,
            child: None,
            stdin: None,
            reader_thread: None,
            receiver: None,
        }
    }

    fn snapshot(&self) -> LocalAiLaneRuntimeStatus {
        self.snapshot
            .lock()
            .map(|guard| guard.clone())
            .unwrap_or_else(|_| default_lane_runtime_status(self.lane))
    }

    fn reset_snapshot(&self, state: LocalAiRuntimeState, error: Option<String>) {
        if let Ok(mut snapshot) = self.snapshot.lock() {
            *snapshot = default_lane_runtime_status(self.lane);
            snapshot.state = state;
            snapshot.last_error = error;
            snapshot.last_event_at = Some(chrono::Utc::now().to_rfc3339());
        }
    }

    fn current_job_id(&self) -> Option<String> {
        self.snapshot
            .lock()
            .ok()
            .and_then(|snapshot| snapshot.current_job_id.clone())
    }

    fn mark_current_job(&self, job_id: &str) {
        if let Ok(mut snapshot) = self.snapshot.lock() {
            snapshot.current_job_id = Some(job_id.to_string());
            snapshot.last_event_at = Some(chrono::Utc::now().to_rfc3339());
            snapshot.last_error = None;
        }
    }

    fn fail_current(&mut self, message: String) -> String {
        self.force_cleanup();
        self.reset_snapshot(LocalAiRuntimeState::Error, Some(message.clone()));
        message
    }

    fn ensure_started(&mut self, app: &tauri::AppHandle) -> Result<(), String> {
        let status = self.snapshot();
        if self.child.is_some()
            && matches!(
                status.state,
                LocalAiRuntimeState::Ready | LocalAiRuntimeState::Starting
            )
        {
            return Ok(());
        }
        self.start(app)
    }

    fn start(&mut self, app: &tauri::AppHandle) -> Result<(), String> {
        if self.child.is_some() {
            self.force_cleanup();
        }

        let worker_path = crate::local_ai::resolve_worker_path(app)
            .ok_or_else(|| self.fail_current("Local AI worker binary not found".to_string()))?;

        self.reset_snapshot(LocalAiRuntimeState::Starting, None);
        self.expected_shutdown.store(false, Ordering::SeqCst);
        self.cancel_requested.store(false, Ordering::SeqCst);

        let mut command = Command::new(&worker_path);
        command
            .arg("--lane")
            .arg(self.lane.as_str())
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());

        if let Some(runtime_path) = crate::local_ai::resolve_llama_server_path(app) {
            command.env("CLIPNOVA_LLAMA_SERVER_PATH", runtime_path);
        }

        let mut child = command
            .spawn()
            .map_err(|error| self.fail_current(error.to_string()))?;
        let pid = child.id();
        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| self.fail_current("Failed to acquire worker stdin".to_string()))?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| self.fail_current("Failed to acquire worker stdout".to_string()))?;

        if let Ok(mut snapshot) = self.snapshot.lock() {
            snapshot.pid = Some(pid);
        }

        let (tx, rx) = mpsc::channel::<WorkerEvent>();
        let snapshot = Arc::clone(&self.snapshot);
        let expected_shutdown = Arc::clone(&self.expected_shutdown);
        let app_handle = app.clone();
        let lane = self.lane;
        let reader_thread = std::thread::spawn(move || {
            let reader = BufReader::new(stdout);
            for line in reader.lines() {
                let line = match line {
                    Ok(line) => line,
                    Err(error) => {
                        update_error(&snapshot, lane, format!("Worker read failed: {}", error));
                        break;
                    }
                };

                if line.trim().is_empty() {
                    continue;
                }

                match serde_json::from_str::<WorkerEvent>(&line) {
                    Ok(event) => {
                        apply_event(&snapshot, lane, &event);
                        let _ = tx.send(event);
                        emit_status_refresh(&app_handle);
                    }
                    Err(error) => {
                        update_error(&snapshot, lane, format!("Invalid worker event: {}", error));
                        break;
                    }
                }
            }

            let expected_exit = expected_shutdown.swap(false, Ordering::SeqCst);
            let mut should_record_crash = false;
            let mut crash_reason = None;
            if let Ok(mut current) = snapshot.lock() {
                current.pid = None;
                current.last_event_at = Some(chrono::Utc::now().to_rfc3339());
                if expected_exit {
                    current.state = LocalAiRuntimeState::Stopped;
                    current.current_job_id = None;
                } else if matches!(
                    current.state,
                    LocalAiRuntimeState::Starting
                        | LocalAiRuntimeState::Ready
                        | LocalAiRuntimeState::Error
                ) {
                    current.state = LocalAiRuntimeState::Error;
                    if current.last_error.is_none() {
                        current.last_error = Some(if current.protocol_version.is_none() {
                            "Worker exited before handshake".to_string()
                        } else {
                            "Worker exited unexpectedly".to_string()
                        });
                    }
                    crash_reason = current.last_error.clone();
                    should_record_crash = true;
                }
            }

            if should_record_crash {
                let _ = crate::local_ai::record_runtime_crash(
                    &app_handle,
                    lane,
                    crash_reason
                        .as_deref()
                        .unwrap_or("Local AI worker crashed unexpectedly"),
                );
            }
            emit_status_refresh(&app_handle);
        });

        self.stdin = Some(stdin);
        self.reader_thread = Some(reader_thread);
        self.receiver = Some(rx);
        self.child = Some(child);

        self.send_command(&WorkerCommand::Hello {
            protocol_version: PROTOCOL_VERSION,
            app_version: env!("CARGO_PKG_VERSION").to_string(),
        })
        .map_err(|error| self.fail_current(error))?;

        match self.wait_for_event(HANDSHAKE_TIMEOUT, |event| {
            matches!(
                event,
                WorkerEvent::Hello { .. }
                    | WorkerEvent::ProtocolMismatch { .. }
                    | WorkerEvent::Error { job_id: None, .. }
            )
        })? {
            WorkerEvent::Hello { .. } => {
                let _ = self.request_status(app);
                Ok(())
            }
            WorkerEvent::ProtocolMismatch { msg, .. } => {
                self.force_cleanup();
                self.reset_snapshot(LocalAiRuntimeState::Error, Some(msg.clone()));
                Err(msg)
            }
            WorkerEvent::Error { msg, .. } => {
                self.force_cleanup();
                self.reset_snapshot(LocalAiRuntimeState::Error, Some(msg.clone()));
                Err(msg)
            }
            _ => Err("Unexpected worker handshake response".to_string()),
        }
    }

    fn request_status(&mut self, app: &tauri::AppHandle) -> Result<(), String> {
        self.ensure_started(app)?;
        self.send_command(&WorkerCommand::GetStatus)
            .map_err(|error| self.fail_current(error))?;
        match self
            .wait_for_event(STATUS_TIMEOUT, |event| {
                matches!(
                    event,
                    WorkerEvent::Status { .. } | WorkerEvent::Error { job_id: None, .. }
                )
            })
            .map_err(|error| self.fail_current(error))?
        {
            WorkerEvent::Status { .. } => Ok(()),
            WorkerEvent::Error { msg, .. } => Err(msg),
            _ => Err("Unexpected worker status response".to_string()),
        }
    }

    fn ping(&mut self, app: &tauri::AppHandle) -> Result<(), String> {
        self.ensure_started(app)?;
        self.send_command(&WorkerCommand::Ping)
            .map_err(|error| self.fail_current(error))?;
        match self
            .wait_for_event(PING_TIMEOUT, |event| {
                matches!(
                    event,
                    WorkerEvent::Pong { .. } | WorkerEvent::Error { job_id: None, .. }
                )
            })
            .map_err(|error| self.fail_current(error))?
        {
            WorkerEvent::Pong { .. } => Ok(()),
            WorkerEvent::Error { msg, .. } => Err(msg),
            _ => Err("Unexpected worker ping response".to_string()),
        }
    }

    fn load_model(
        &mut self,
        app: &tauri::AppHandle,
        path: String,
        gpu: String,
        context_size: Option<u32>,
        gpu_layers: Option<i32>,
        flash_attention: Option<bool>,
        cache_type_k: Option<String>,
        cache_type_v: Option<String>,
        mmproj_path: Option<String>,
    ) -> Result<(), String> {
        self.ensure_started(app)?;
        if self.current_job_id().is_some() {
            self.cancel_active_job(JOB_CANCEL_TIMEOUT)?;
        }
        self.send_command(&WorkerCommand::LoadModel {
            path,
            gpu,
            context_size,
            gpu_layers,
            flash_attention,
            cache_type_k,
            cache_type_v,
            mmproj_path,
        })
        .map_err(|error| self.fail_current(error))?;
        match self
            .wait_for_event(MODEL_TIMEOUT, |event| {
                matches!(
                    event,
                    WorkerEvent::ModelLoaded { .. } | WorkerEvent::Error { job_id: None, .. }
                )
            })
            .map_err(|error| self.fail_current(error))?
        {
            WorkerEvent::ModelLoaded { .. } => Ok(()),
            WorkerEvent::Error { msg, .. } => Err(msg),
            _ => Err("Unexpected model load response".to_string()),
        }
    }

    fn unload_model(&mut self) -> Result<(), String> {
        if self.current_job_id().is_some() {
            self.cancel_active_job(JOB_CANCEL_TIMEOUT)?;
        }
        self.send_command(&WorkerCommand::UnloadModel)
            .map_err(|error| self.fail_current(error))?;
        match self
            .wait_for_event(MODEL_TIMEOUT, |event| {
                matches!(
                    event,
                    WorkerEvent::ModelUnloaded { .. } | WorkerEvent::Error { job_id: None, .. }
                )
            })
            .map_err(|error| self.fail_current(error))?
        {
            WorkerEvent::ModelUnloaded { .. } => Ok(()),
            WorkerEvent::Error { msg, .. } => Err(msg),
            _ => Err("Unexpected model unload response".to_string()),
        }
    }

    fn generate_text(
        &mut self,
        app: &tauri::AppHandle,
        prompt: String,
        max_tokens: u32,
    ) -> Result<String, String> {
        self.ensure_started(app)?;
        self.cancel_requested.store(false, Ordering::SeqCst);
        let job_id = format!("gen-{}", Uuid::new_v4());
        self.send_command(&WorkerCommand::Generate {
            id: job_id.clone(),
            prompt,
            max_tokens,
        })
        .map_err(|error| self.fail_current(error))?;
        self.mark_current_job(&job_id);

        let started = Instant::now();
        let mut streamed_output = String::new();
        loop {
            if self.cancel_requested.swap(false, Ordering::SeqCst) {
                self.cancel_active_job(JOB_CANCEL_TIMEOUT)?;
                return Err("Local generation job was cancelled".to_string());
            }
            let remaining = GENERATE_TIMEOUT
                .checked_sub(started.elapsed())
                .unwrap_or_default();
            if remaining.is_zero() {
                let timeout_message =
                    "Timed out waiting for local generation to finish".to_string();
                if let Err(cancel_error) = self.cancel_active_job(JOB_CANCEL_TIMEOUT) {
                    return Err(format!("{}; {}", timeout_message, cancel_error));
                }
                return Err(timeout_message);
            }
            let poll = remaining.min(CANCEL_POLL_INTERVAL);
            match self.recv_event_optional(poll)? {
                Some(WorkerEvent::Token { id, text }) if id == job_id => {
                    streamed_output.push_str(&text);
                }
                Some(WorkerEvent::JobFinished { id, output }) if id == job_id => {
                    return Ok(output.unwrap_or(streamed_output));
                }
                Some(WorkerEvent::JobCancelled { id }) if id == job_id => {
                    return Err("Local generation job was cancelled".to_string());
                }
                Some(WorkerEvent::Error {
                    msg,
                    job_id: Some(id),
                }) if id == job_id => {
                    return Err(msg);
                }
                Some(_) | None => {}
            }
        }
    }

    fn embed_texts(
        &mut self,
        app: &tauri::AppHandle,
        texts: Vec<String>,
    ) -> Result<Vec<Vec<f32>>, String> {
        self.ensure_started(app)?;
        self.cancel_requested.store(false, Ordering::SeqCst);
        let job_id = format!("emb-{}", Uuid::new_v4());
        self.send_command(&WorkerCommand::Embed {
            id: job_id.clone(),
            texts,
        })
        .map_err(|error| self.fail_current(error))?;
        self.mark_current_job(&job_id);

        let started = Instant::now();
        loop {
            if self.cancel_requested.swap(false, Ordering::SeqCst) {
                self.cancel_active_job(JOB_CANCEL_TIMEOUT)?;
                return Err("Local embedding job was cancelled".to_string());
            }
            let remaining = EMBEDDING_TIMEOUT
                .checked_sub(started.elapsed())
                .unwrap_or_default();
            if remaining.is_zero() {
                let timeout_message =
                    "Timed out waiting for local embeddings to finish".to_string();
                if let Err(cancel_error) = self.cancel_active_job(JOB_CANCEL_TIMEOUT) {
                    return Err(format!("{}; {}", timeout_message, cancel_error));
                }
                return Err(timeout_message);
            }
            let poll = remaining.min(CANCEL_POLL_INTERVAL);
            match self.recv_event_optional(poll)? {
                Some(WorkerEvent::Embeddings { id, vectors, .. }) if id == job_id => {
                    return Ok(vectors);
                }
                Some(WorkerEvent::Error {
                    msg,
                    job_id: Some(id),
                }) if id == job_id => {
                    return Err(msg);
                }
                Some(_) | None => {}
            }
        }
    }

    fn vision_complete(
        &mut self,
        app: &tauri::AppHandle,
        prompt: String,
        image_data: String,
        max_tokens: u32,
    ) -> Result<String, String> {
        self.ensure_started(app)?;
        self.cancel_requested.store(false, Ordering::SeqCst);
        let job_id = format!("vis-{}", Uuid::new_v4());
        self.send_command(&WorkerCommand::VisionComplete {
            id: job_id.clone(),
            prompt,
            image_data,
            max_tokens,
        })
        .map_err(|error| self.fail_current(error))?;
        self.mark_current_job(&job_id);

        let started = Instant::now();
        let mut streamed_output = String::new();
        loop {
            if self.cancel_requested.swap(false, Ordering::SeqCst) {
                self.cancel_active_job(JOB_CANCEL_TIMEOUT)?;
                return Err("Local vision job was cancelled".to_string());
            }
            let remaining = GENERATE_TIMEOUT
                .checked_sub(started.elapsed())
                .unwrap_or_default();
            if remaining.is_zero() {
                let timeout_message = "Timed out waiting for local vision to finish".to_string();
                if let Err(cancel_error) = self.cancel_active_job(JOB_CANCEL_TIMEOUT) {
                    return Err(format!("{}; {}", timeout_message, cancel_error));
                }
                return Err(timeout_message);
            }
            let poll = remaining.min(CANCEL_POLL_INTERVAL);
            match self.recv_event_optional(poll)? {
                Some(WorkerEvent::Token { id, text }) if id == job_id => {
                    streamed_output.push_str(&text);
                }
                Some(WorkerEvent::JobFinished { id, output }) if id == job_id => {
                    return Ok(output.unwrap_or(streamed_output));
                }
                Some(WorkerEvent::JobCancelled { id }) if id == job_id => {
                    return Err("Local vision job was cancelled".to_string());
                }
                Some(WorkerEvent::Error {
                    msg,
                    job_id: Some(id),
                }) if id == job_id => {
                    return Err(msg);
                }
                Some(_) | None => {}
            }
        }
    }

    fn cancel_active_job(&mut self, timeout: Duration) -> Result<bool, String> {
        let Some(job_id) = self.current_job_id() else {
            return Ok(false);
        };

        self.send_command(&WorkerCommand::CancelJob { id: job_id.clone() })
            .map_err(|error| self.fail_current(error))?;

        match self.wait_for_event(timeout, |event| match event {
            WorkerEvent::JobCancelled { id } if id == &job_id => true,
            WorkerEvent::JobFinished { id, .. } if id == &job_id => true,
            WorkerEvent::Error {
                job_id: Some(id), ..
            } if id == &job_id => true,
            WorkerEvent::Status { current_job_id, .. } => {
                current_job_id.as_deref() != Some(job_id.as_str())
            }
            _ => false,
        }) {
            Ok(WorkerEvent::JobCancelled { .. })
            | Ok(WorkerEvent::JobFinished { .. })
            | Ok(WorkerEvent::Status { .. }) => Ok(true),
            Ok(WorkerEvent::Error { msg, .. }) => Err(msg),
            Ok(_) => Err("Unexpected worker cancellation response".to_string()),
            Err(_) => {
                let message = format!(
                    "Timed out waiting for {} lane job cancellation",
                    self.lane.as_str()
                );
                self.force_cleanup();
                self.reset_snapshot(LocalAiRuntimeState::Error, Some(message.clone()));
                Err(message)
            }
        }
    }

    fn stop(&mut self) -> Result<(), String> {
        let _ = self.cancel_active_job(JOB_CANCEL_TIMEOUT);
        if self.child.is_none() {
            self.reset_snapshot(LocalAiRuntimeState::Stopped, None);
            return Ok(());
        }

        self.expected_shutdown.store(true, Ordering::SeqCst);
        let _ = self.send_command(&WorkerCommand::Shutdown);

        let started = Instant::now();
        while started.elapsed() < SHUTDOWN_TIMEOUT {
            if let Some(child) = &mut self.child {
                match child.try_wait() {
                    Ok(Some(_)) => {
                        self.force_cleanup();
                        self.reset_snapshot(LocalAiRuntimeState::Stopped, None);
                        return Ok(());
                    }
                    Ok(None) => {}
                    Err(error) => {
                        self.force_cleanup();
                        return Err(error.to_string());
                    }
                }
            } else {
                self.reset_snapshot(LocalAiRuntimeState::Stopped, None);
                return Ok(());
            }
            std::thread::sleep(Duration::from_millis(40));
        }

        if let Some(child) = &mut self.child {
            let _ = child.kill();
        }

        self.force_cleanup();
        self.reset_snapshot(LocalAiRuntimeState::Stopped, None);
        Ok(())
    }

    fn send_command(&mut self, value: &WorkerCommand) -> Result<(), String> {
        let stdin = self
            .stdin
            .as_mut()
            .ok_or_else(|| "Worker stdin is not available".to_string())?;
        let mut payload = serde_json::to_string(value).map_err(|error| error.to_string())?;
        payload.push('\n');
        stdin
            .write_all(payload.as_bytes())
            .and_then(|_| stdin.flush())
            .map_err(|error| error.to_string())
    }

    fn wait_for_event<F>(&mut self, timeout: Duration, predicate: F) -> Result<WorkerEvent, String>
    where
        F: Fn(&WorkerEvent) -> bool,
    {
        let started = Instant::now();
        loop {
            let remaining = timeout.checked_sub(started.elapsed()).unwrap_or_default();
            if remaining.is_zero() {
                return Err("Timed out waiting for worker event".to_string());
            }
            if let Some(event) = self.recv_event_optional(remaining)? {
                if predicate(&event) {
                    return Ok(event);
                }
            }
        }
    }

    fn recv_event_optional(&mut self, timeout: Duration) -> Result<Option<WorkerEvent>, String> {
        let receiver = self
            .receiver
            .as_mut()
            .ok_or_else(|| "Worker event receiver is not available".to_string())?;
        match receiver.recv_timeout(timeout) {
            Ok(event) => Ok(Some(event)),
            Err(RecvTimeoutError::Timeout) => Ok(None),
            Err(RecvTimeoutError::Disconnected) => {
                Err("Worker event channel disconnected".to_string())
            }
        }
    }

    fn force_cleanup(&mut self) {
        self.expected_shutdown.store(true, Ordering::SeqCst);
        self.cancel_requested.store(false, Ordering::SeqCst);
        if let Some(mut child) = self.child.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
        self.stdin = None;
        self.receiver = None;
        if let Some(reader_thread) = self.reader_thread.take() {
            let _ = reader_thread.join();
        }
    }
}

fn update_error(
    snapshot: &Arc<Mutex<LocalAiLaneRuntimeStatus>>,
    lane: LocalAiLaneId,
    error: String,
) {
    if let Ok(mut current) = snapshot.lock() {
        *current = default_lane_runtime_status(lane);
        current.state = LocalAiRuntimeState::Error;
        current.last_error = Some(error);
        current.last_event_at = Some(chrono::Utc::now().to_rfc3339());
    }
}

fn apply_event(
    snapshot: &Arc<Mutex<LocalAiLaneRuntimeStatus>>,
    lane: LocalAiLaneId,
    event: &WorkerEvent,
) {
    if let Ok(mut current) = snapshot.lock() {
        current.last_event_at = Some(chrono::Utc::now().to_rfc3339());
        match event {
            WorkerEvent::Hello {
                protocol_version,
                worker_version,
                capabilities,
                backends,
                ..
            } => {
                current.state = LocalAiRuntimeState::Ready;
                current.protocol_version = Some(*protocol_version);
                current.worker_version = Some(worker_version.clone());
                current.capabilities = capabilities.clone();
                current.backends = backends.clone();
                current.last_error = None;
            }
            WorkerEvent::Pong { .. } => {
                current.state = LocalAiRuntimeState::Ready;
                current.last_pong_at = Some(chrono::Utc::now().to_rfc3339());
            }
            WorkerEvent::Status {
                backend,
                model_loaded,
                memory_mb,
                loaded_model_path,
                current_job_id,
                ..
            } => {
                current.state = LocalAiRuntimeState::Ready;
                current.backend = backend.clone();
                current.model_loaded = *model_loaded;
                current.memory_mb = *memory_mb;
                current.loaded_model_path = loaded_model_path.clone();
                current.current_job_id = current_job_id.clone();
            }
            WorkerEvent::ModelLoaded {
                backend,
                path,
                memory_mb,
                ..
            } => {
                current.state = LocalAiRuntimeState::Ready;
                current.backend = Some(backend.clone());
                current.model_loaded = true;
                current.memory_mb = Some(*memory_mb);
                current.loaded_model_path = Some(path.clone());
                current.last_error = None;
            }
            WorkerEvent::ModelUnloaded { .. } => {
                current.state = LocalAiRuntimeState::Ready;
                current.model_loaded = false;
                current.memory_mb = None;
                current.loaded_model_path = None;
                current.current_job_id = None;
                current.last_error = None;
            }
            WorkerEvent::JobFinished { .. } | WorkerEvent::JobCancelled { .. } => {
                current.state = LocalAiRuntimeState::Ready;
                current.current_job_id = None;
            }
            WorkerEvent::ProtocolMismatch { msg, .. } => {
                *current = default_lane_runtime_status(lane);
                current.state = LocalAiRuntimeState::Error;
                current.last_error = Some(msg.clone());
                current.last_event_at = Some(chrono::Utc::now().to_rfc3339());
            }
            WorkerEvent::Error { msg, job_id } => {
                current.last_error = Some(msg.clone());
                if job_id.is_none() {
                    current.state = LocalAiRuntimeState::Error;
                } else {
                    current.state = LocalAiRuntimeState::Ready;
                    current.current_job_id = None;
                }
            }
            WorkerEvent::Token { id, .. } => {
                current.state = LocalAiRuntimeState::Ready;
                current.current_job_id = Some(id.clone());
            }
            WorkerEvent::Embeddings { id, .. } => {
                current.state = LocalAiRuntimeState::Ready;
                current.current_job_id = None;
                current.last_error = None;
                current.last_event_at = Some(chrono::Utc::now().to_rfc3339());
                let _ = id;
            }
        }
    }
}

fn emit_status_refresh(app: &tauri::AppHandle) {
    let _ = app.emit(LOCAL_AI_STATUS_REFRESH_EVENT, ());
}

fn lane_last_contact_at(
    status: &LocalAiLaneRuntimeStatus,
) -> Option<chrono::DateTime<chrono::Utc>> {
    status
        .last_event_at
        .as_deref()
        .or(status.last_pong_at.as_deref())
        .and_then(|value| chrono::DateTime::parse_from_rfc3339(value).ok())
        .map(|value| value.with_timezone(&chrono::Utc))
}

fn lane_is_stale(status: &LocalAiLaneRuntimeStatus, now: chrono::DateTime<chrono::Utc>) -> bool {
    lane_last_contact_at(status)
        .map(|last_seen| {
            now - last_seen
                >= chrono::Duration::from_std(STALE_LANE_THRESHOLD)
                    .unwrap_or_else(|_| chrono::Duration::seconds(30))
        })
        .unwrap_or(false)
}

pub fn start_watchdog(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        let mut generation_restart_attempts: u8 = 0;
        let mut last_generation_restart: Option<Instant> = None;
        let mut last_embedding_restart: Option<Instant> = None;

        loop {
            std::thread::sleep(WATCHDOG_INTERVAL);

            let config = match crate::local_ai::load_config_for_app(&app) {
                Ok(config) => config,
                Err(error) => {
                    eprintln!("[Clipnova Local AI] Watchdog config sync failed: {}", error);
                    continue;
                }
            };
            if config.safe_mode {
                continue;
            }

            let snapshot = {
                let state = app.state::<Mutex<LocalAiRuntimeManager>>();
                let Ok(runtime) = state.try_lock() else {
                    continue;
                };
                runtime.snapshot()
            };

            if matches!(
                snapshot.generation.state,
                LocalAiRuntimeState::Ready | LocalAiRuntimeState::Starting
            ) && snapshot.generation.pid.is_some()
                && lane_is_stale(&snapshot.generation, chrono::Utc::now())
            {
                let state = app.state::<Mutex<LocalAiRuntimeManager>>();
                let ping_result = state
                    .try_lock()
                    .map(|mut runtime| runtime.ping_lane(&app, LocalAiLaneId::Generation));
                if let Ok(Err(error)) = ping_result {
                    let _ = crate::local_ai::record_runtime_crash(
                        &app,
                        LocalAiLaneId::Generation,
                        &error,
                    );
                    emit_status_refresh(&app);
                }
            }

            if matches!(
                snapshot.embedding.state,
                LocalAiRuntimeState::Ready | LocalAiRuntimeState::Starting
            ) && snapshot.embedding.pid.is_some()
                && lane_is_stale(&snapshot.embedding, chrono::Utc::now())
            {
                let state = app.state::<Mutex<LocalAiRuntimeManager>>();
                let ping_result = state
                    .try_lock()
                    .map(|mut runtime| runtime.ping_lane(&app, LocalAiLaneId::Embedding));
                if let Ok(Err(error)) = ping_result {
                    let _ = crate::local_ai::record_runtime_crash(
                        &app,
                        LocalAiLaneId::Embedding,
                        &error,
                    );
                    emit_status_refresh(&app);
                }
            }

            if snapshot.generation.state == LocalAiRuntimeState::Ready
                && snapshot.generation.pid.is_some()
            {
                generation_restart_attempts = 0;
            }

            maybe_restart_lane(&app, &snapshot.embedding, &mut last_embedding_restart, None);
            maybe_restart_lane(
                &app,
                &snapshot.generation,
                &mut last_generation_restart,
                Some(&mut generation_restart_attempts),
            );
        }
    });
}

fn maybe_restart_lane(
    app: &tauri::AppHandle,
    status: &LocalAiLaneRuntimeStatus,
    last_restart: &mut Option<Instant>,
    generation_attempts: Option<&mut u8>,
) {
    if status.state != LocalAiRuntimeState::Error || status.pid.is_some() {
        return;
    }

    let Some(model_path) = status.loaded_model_path.clone() else {
        return;
    };

    if last_restart
        .as_ref()
        .map(|instant| instant.elapsed() < RESTART_COOLDOWN)
        .unwrap_or(false)
    {
        return;
    }

    if let Some(attempts) = generation_attempts.as_ref() {
        if **attempts >= GENERATION_AUTO_RESTART_LIMIT {
            return;
        }
    }

    let backend = status.backend.clone().unwrap_or_else(|| "auto".to_string());
    let state = app.state::<Mutex<LocalAiRuntimeManager>>();
    let Ok(mut runtime) = state.try_lock() else {
        return;
    };

    let lane = status.lane;
    let restart_result = runtime.start_lane(app, lane).and_then(|_| {
        runtime.load_model(
            app, lane, model_path, backend, None, None, None, None, None, None,
        )
    });

    match restart_result {
        Ok(_) => {
            *last_restart = Some(Instant::now());
            if let Some(attempts) = generation_attempts {
                *attempts += 1;
            }
            emit_status_refresh(app);
        }
        Err(error) => {
            eprintln!(
                "[Clipnova Local AI] Watchdog restart failed for {} lane: {}",
                lane.as_str(),
                error
            );
            let _ = crate::local_ai::record_runtime_crash(app, lane, &error);
            emit_status_refresh(app);
        }
    }
}

pub struct LocalAiRuntimeManager {
    generation: Arc<Mutex<ManagedLane>>,
    embedding: Arc<Mutex<ManagedLane>>,
    vision: Arc<Mutex<ManagedLane>>,
    generation_cancel_requested: Arc<AtomicBool>,
    embedding_cancel_requested: Arc<AtomicBool>,
    vision_cancel_requested: Arc<AtomicBool>,
}

impl Default for LocalAiRuntimeManager {
    fn default() -> Self {
        let generation_cancel_requested = Arc::new(AtomicBool::new(false));
        let embedding_cancel_requested = Arc::new(AtomicBool::new(false));
        let vision_cancel_requested = Arc::new(AtomicBool::new(false));
        Self {
            generation: Arc::new(Mutex::new(ManagedLane::new(
                LocalAiLaneId::Generation,
                Arc::clone(&generation_cancel_requested),
            ))),
            embedding: Arc::new(Mutex::new(ManagedLane::new(
                LocalAiLaneId::Embedding,
                Arc::clone(&embedding_cancel_requested),
            ))),
            vision: Arc::new(Mutex::new(ManagedLane::new(
                LocalAiLaneId::Vision,
                Arc::clone(&vision_cancel_requested),
            ))),
            generation_cancel_requested,
            embedding_cancel_requested,
            vision_cancel_requested,
        }
    }
}

impl LocalAiRuntimeManager {
    fn lane_handle(&self, lane: LocalAiLaneId) -> Arc<Mutex<ManagedLane>> {
        match lane {
            LocalAiLaneId::Generation => Arc::clone(&self.generation),
            LocalAiLaneId::Embedding => Arc::clone(&self.embedding),
            LocalAiLaneId::Vision => Arc::clone(&self.vision),
        }
    }

    pub(crate) fn lane_cancel_flag(&self, lane: LocalAiLaneId) -> Arc<AtomicBool> {
        match lane {
            LocalAiLaneId::Generation => Arc::clone(&self.generation_cancel_requested),
            LocalAiLaneId::Embedding => Arc::clone(&self.embedding_cancel_requested),
            LocalAiLaneId::Vision => Arc::clone(&self.vision_cancel_requested),
        }
    }

    pub fn snapshot(&self) -> LocalAiRuntimeStatus {
        LocalAiRuntimeStatus {
            generation: self
                .generation
                .lock()
                .map(|lane| lane.snapshot())
                .unwrap_or_else(|_| default_lane_runtime_status(LocalAiLaneId::Generation)),
            embedding: self
                .embedding
                .lock()
                .map(|lane| lane.snapshot())
                .unwrap_or_else(|_| default_lane_runtime_status(LocalAiLaneId::Embedding)),
            vision: self
                .vision
                .lock()
                .map(|lane| lane.snapshot())
                .unwrap_or_else(|_| default_lane_runtime_status(LocalAiLaneId::Vision)),
        }
    }

    pub fn start_lane(
        &mut self,
        app: &tauri::AppHandle,
        lane: LocalAiLaneId,
    ) -> Result<LocalAiRuntimeStatus, String> {
        self.lane_handle(lane)
            .lock()
            .map_err(|_| "Local AI lane lock poisoned".to_string())?
            .start(app)?;
        Ok(self.snapshot())
    }

    pub fn request_lane_status(
        &mut self,
        app: &tauri::AppHandle,
        lane: LocalAiLaneId,
    ) -> Result<LocalAiRuntimeStatus, String> {
        self.lane_handle(lane)
            .lock()
            .map_err(|_| "Local AI lane lock poisoned".to_string())?
            .request_status(app)?;
        Ok(self.snapshot())
    }

    pub fn ping_lane(
        &mut self,
        app: &tauri::AppHandle,
        lane: LocalAiLaneId,
    ) -> Result<LocalAiRuntimeStatus, String> {
        self.lane_handle(lane)
            .lock()
            .map_err(|_| "Local AI lane lock poisoned".to_string())?
            .ping(app)?;
        Ok(self.snapshot())
    }

    pub fn load_model(
        &mut self,
        app: &tauri::AppHandle,
        lane: LocalAiLaneId,
        path: String,
        gpu: String,
        context_size: Option<u32>,
        gpu_layers: Option<i32>,
        flash_attention: Option<bool>,
        cache_type_k: Option<String>,
        cache_type_v: Option<String>,
        mmproj_path: Option<String>,
    ) -> Result<LocalAiRuntimeStatus, String> {
        self.lane_handle(lane)
            .lock()
            .map_err(|_| "Local AI lane lock poisoned".to_string())?
            .load_model(
                app,
                path,
                gpu,
                context_size,
                gpu_layers,
                flash_attention,
                cache_type_k,
                cache_type_v,
                mmproj_path,
            )?;
        Ok(self.snapshot())
    }

    pub fn unload_model(&mut self, lane: LocalAiLaneId) -> Result<LocalAiRuntimeStatus, String> {
        self.lane_handle(lane)
            .lock()
            .map_err(|_| "Local AI lane lock poisoned".to_string())?
            .unload_model()?;
        Ok(self.snapshot())
    }

    pub fn generate_text(
        &mut self,
        app: &tauri::AppHandle,
        prompt: String,
        max_tokens: u32,
    ) -> Result<String, String> {
        self.lane_handle(LocalAiLaneId::Generation)
            .lock()
            .map_err(|_| "Local AI lane lock poisoned".to_string())?
            .generate_text(app, prompt, max_tokens)
    }

    pub fn embed_texts(
        &mut self,
        app: &tauri::AppHandle,
        texts: Vec<String>,
    ) -> Result<Vec<Vec<f32>>, String> {
        self.lane_handle(LocalAiLaneId::Embedding)
            .lock()
            .map_err(|_| "Local AI lane lock poisoned".to_string())?
            .embed_texts(app, texts)
    }

    pub fn stop_lane(&mut self, lane: LocalAiLaneId) -> Result<LocalAiRuntimeStatus, String> {
        self.lane_handle(lane)
            .lock()
            .map_err(|_| "Local AI lane lock poisoned".to_string())?
            .stop()?;
        Ok(self.snapshot())
    }
}

pub fn runtime_snapshot(
    state: &tauri::State<'_, Mutex<LocalAiRuntimeManager>>,
) -> LocalAiRuntimeStatus {
    state
        .lock()
        .map(|manager| manager.snapshot())
        .unwrap_or_else(|_| empty_runtime_status())
}

fn lane_handle_from_state(
    state: &tauri::State<'_, Mutex<LocalAiRuntimeManager>>,
    lane: LocalAiLaneId,
) -> Result<Arc<Mutex<ManagedLane>>, String> {
    let runtime = state
        .lock()
        .map_err(|_| "Local AI runtime lock poisoned".to_string())?;
    Ok(runtime.lane_handle(lane))
}

fn ensure_lane_model_loaded(
    lane: &mut ManagedLane,
    app: &tauri::AppHandle,
    model_path: &str,
    backend: &str,
) -> Result<(), String> {
    let lane_status = lane.snapshot();
    if lane_status.model_loaded
        && lane_status.loaded_model_path.as_deref() == Some(model_path)
        && lane_status.last_error.is_none()
    {
        return Ok(());
    }

    lane.load_model(
        app,
        model_path.to_string(),
        backend.to_string(),
        None,
        None,
        None,
        None,
        None,
        None,
    )
}

pub fn run_generation_with_model(
    state: &tauri::State<'_, Mutex<LocalAiRuntimeManager>>,
    app: &tauri::AppHandle,
    model_path: &str,
    backend: &str,
    prompt: String,
    max_tokens: u32,
    unload_after: bool,
) -> Result<String, String> {
    let lane = lane_handle_from_state(state, LocalAiLaneId::Generation)?;
    let mut lane = lane
        .lock()
        .map_err(|_| "Local AI lane lock poisoned".to_string())?;
    ensure_lane_model_loaded(&mut lane, app, model_path, backend)?;
    let output = lane.generate_text(app, prompt, max_tokens)?;
    if unload_after {
        let _ = lane.unload_model();
    }
    Ok(output)
}

pub fn run_embedding_with_model(
    state: &tauri::State<'_, Mutex<LocalAiRuntimeManager>>,
    app: &tauri::AppHandle,
    model_path: &str,
    backend: &str,
    texts: Vec<String>,
    unload_after: bool,
) -> Result<Vec<Vec<f32>>, String> {
    let lane = lane_handle_from_state(state, LocalAiLaneId::Embedding)?;
    let mut lane = lane
        .lock()
        .map_err(|_| "Local AI lane lock poisoned".to_string())?;
    ensure_lane_model_loaded(&mut lane, app, model_path, backend)?;
    let vectors = lane.embed_texts(app, texts)?;
    if unload_after {
        let _ = lane.unload_model();
    }
    Ok(vectors)
}

pub fn run_vision_ocr_with_model(
    state: &tauri::State<'_, Mutex<LocalAiRuntimeManager>>,
    app: &tauri::AppHandle,
    model_path: &str,
    mmproj_path: &str,
    backend: &str,
    image_data: String,
    unload_after: bool,
) -> Result<String, String> {
    let lane = lane_handle_from_state(state, LocalAiLaneId::Vision)?;
    let mut lane = lane
        .lock()
        .map_err(|_| "Local AI lane lock poisoned".to_string())?;

    let lane_status = lane.snapshot();
    let needs_load = !lane_status.model_loaded
        || lane_status.loaded_model_path.as_deref() != Some(model_path)
        || lane_status.last_error.is_some();

    if needs_load {
        lane.load_model(
            app,
            model_path.to_string(),
            backend.to_string(),
            None,
            None,
            None,
            None,
            None,
            Some(mmproj_path.to_string()),
        )?;
    }

    let prompt =
        "Extract all visible text from this image. Return only the extracted text, nothing else."
            .to_string();
    let output = lane.vision_complete(app, prompt, image_data, 2000)?;
    if unload_after {
        let _ = lane.unload_model();
        // Drop the lane lock before stopping the lane process
        drop(lane);
        // Stop the entire vision lane process to free VRAM
        let mut runtime = state
            .lock()
            .map_err(|_| "Local AI runtime lock poisoned".to_string())?;
        let _ = runtime.stop_lane(LocalAiLaneId::Vision);
    }
    Ok(output)
}

pub fn request_lane_job_cancel(
    state: &tauri::State<'_, Mutex<LocalAiRuntimeManager>>,
    lane: LocalAiLaneId,
) -> Result<(), String> {
    let cancel_flag = {
        let runtime = state
            .lock()
            .map_err(|_| "Local AI runtime lock poisoned".to_string())?;
        runtime.lane_cancel_flag(lane)
    };
    cancel_flag.store(true, Ordering::SeqCst);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::apply_event;
    use crate::local_ai::{default_lane_runtime_status, LocalAiLaneId, LocalAiRuntimeState};
    use local_ai_protocol::WorkerEvent;
    use std::sync::{Arc, Mutex};

    #[test]
    fn hello_event_marks_lane_ready() {
        let snapshot = Arc::new(Mutex::new(default_lane_runtime_status(
            LocalAiLaneId::Generation,
        )));
        apply_event(
            &snapshot,
            LocalAiLaneId::Generation,
            &WorkerEvent::Hello {
                protocol_version: 1,
                worker_version: "0.1.0".to_string(),
                lane: "generation".to_string(),
                capabilities: vec!["generate".to_string()],
                backends: vec!["cpu".to_string()],
            },
        );

        let current = snapshot.lock().expect("snapshot lock").clone();
        assert_eq!(current.state, LocalAiRuntimeState::Ready);
        assert_eq!(current.protocol_version, Some(1));
        assert_eq!(current.capabilities, vec!["generate".to_string()]);
    }

    #[test]
    fn model_loaded_updates_loaded_path() {
        let snapshot = Arc::new(Mutex::new(default_lane_runtime_status(
            LocalAiLaneId::Embedding,
        )));
        apply_event(
            &snapshot,
            LocalAiLaneId::Embedding,
            &WorkerEvent::ModelLoaded {
                lane: "embedding".to_string(),
                path: "E:/models/embed.gguf".to_string(),
                backend: "cpu".to_string(),
                memory_mb: 512,
            },
        );

        let current = snapshot.lock().expect("snapshot lock").clone();
        assert!(current.model_loaded);
        assert_eq!(
            current.loaded_model_path.as_deref(),
            Some("E:/models/embed.gguf")
        );
        assert_eq!(current.memory_mb, Some(512));
    }

    #[test]
    fn job_cancelled_event_clears_current_job() {
        let snapshot = Arc::new(Mutex::new(default_lane_runtime_status(
            LocalAiLaneId::Generation,
        )));
        if let Ok(mut current) = snapshot.lock() {
            current.state = LocalAiRuntimeState::Ready;
            current.current_job_id = Some("gen-123".to_string());
        }

        apply_event(
            &snapshot,
            LocalAiLaneId::Generation,
            &WorkerEvent::JobCancelled {
                id: "gen-123".to_string(),
            },
        );

        let current = snapshot.lock().expect("snapshot lock").clone();
        assert_eq!(current.state, LocalAiRuntimeState::Ready);
        assert_eq!(current.current_job_id, None);
    }
}
