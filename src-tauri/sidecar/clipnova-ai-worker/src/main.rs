use local_ai_protocol::{WorkerCommand, WorkerEvent, WorkerLane, PROTOCOL_VERSION};
use reqwest::blocking::{Client as BlockingClient, Response};
use reqwest::Client as AsyncClient;
use serde_json::{json, Value};
use std::fs;
use std::io::{self, BufRead, BufReader, Write};
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

const READY_TIMEOUT: Duration = Duration::from_secs(30);
const READY_POLL_INTERVAL: Duration = Duration::from_millis(250);
const REQUEST_TIMEOUT: Duration = Duration::from_secs(300);

#[cfg(target_os = "windows")]
const LLAMA_SERVER_BINARY_NAME: &str = "llama-server.exe";

#[cfg(not(target_os = "windows"))]
const LLAMA_SERVER_BINARY_NAME: &str = "llama-server";

struct LoadedModel {
    path: PathBuf,
    backend: String,
    memory_mb: u64,
    server_binary: PathBuf,
    server_base_url: String,
    server_port: u16,
    server_process: Child,
}

struct RunningJob {
    id: String,
    cancel: Arc<AtomicBool>,
}

struct WorkerRuntime {
    lane: WorkerLane,
    loaded_model: Option<LoadedModel>,
    current_job: Option<RunningJob>,
    mmproj_path: Option<PathBuf>,
}

impl WorkerRuntime {
    fn new(lane: WorkerLane) -> Self {
        Self {
            lane,
            loaded_model: None,
            current_job: None,
            mmproj_path: None,
        }
    }

    fn capabilities(&self) -> Vec<String> {
        match self.lane {
            WorkerLane::Generation => vec![
                "generate".to_string(),
                "streaming".to_string(),
                "cancel_job".to_string(),
                "load_model".to_string(),
                "unload_model".to_string(),
                "status".to_string(),
            ],
            WorkerLane::Embedding => vec![
                "embed".to_string(),
                "cancel_job".to_string(),
                "load_model".to_string(),
                "unload_model".to_string(),
                "status".to_string(),
            ],
            WorkerLane::Vision => vec![
                "generate".to_string(),
                "vision_complete".to_string(),
                "streaming".to_string(),
                "cancel_job".to_string(),
                "load_model".to_string(),
                "unload_model".to_string(),
                "status".to_string(),
            ],
        }
    }

    fn available_backends(&self) -> Vec<String> {
        vec![
            "auto".to_string(),
            "cpu".to_string(),
            "cuda".to_string(),
            "vulkan".to_string(),
        ]
    }

    fn status_event(&self) -> WorkerEvent {
        WorkerEvent::Status {
            lane: self.lane.as_str().to_string(),
            model_loaded: self.loaded_model.is_some(),
            backend: self.loaded_model.as_ref().map(|model| model.backend.clone()),
            memory_mb: self.loaded_model.as_ref().map(|model| model.memory_mb),
            loaded_model_path: self
                .loaded_model
                .as_ref()
                .map(|model| model.path.display().to_string()),
            current_job_id: self.current_job.as_ref().map(|job| job.id.clone()),
        }
    }
}

#[derive(Clone)]
struct WorkerIo {
    stdout_lock: Arc<Mutex<()>>,
}

impl WorkerIo {
    fn new() -> Self {
        Self {
            stdout_lock: Arc::new(Mutex::new(())),
        }
    }

    fn emit(&self, event: &WorkerEvent) -> Result<(), String> {
        let _guard = self
            .stdout_lock
            .lock()
            .map_err(|_| "stdout lock poisoned".to_string())?;
        let mut line = serde_json::to_string(event).map_err(|error| error.to_string())?;
        line.push('\n');
        let mut stdout = io::stdout().lock();
        stdout
            .write_all(line.as_bytes())
            .and_then(|_| stdout.flush())
            .map_err(|error| error.to_string())
    }
}

fn parse_lane(args: &[String]) -> Result<WorkerLane, String> {
    let mut iter = args.iter();
    while let Some(arg) = iter.next() {
        if arg == "--lane" {
            let value = iter
                .next()
                .ok_or_else(|| "Missing value for --lane".to_string())?;
            return match value.as_str() {
                "generation" => Ok(WorkerLane::Generation),
                "embedding" => Ok(WorkerLane::Embedding),
                "vision" => Ok(WorkerLane::Vision),
                other => Err(format!("Unsupported lane: {}", other)),
            };
        }
    }

    Err("Expected --lane generation|embedding|vision".to_string())
}

fn resolve_server_binary() -> Result<PathBuf, String> {
    let mut candidates = Vec::new();

    if let Ok(value) = std::env::var("CLIPNOVA_LLAMA_SERVER_PATH") {
        if !value.trim().is_empty() {
            candidates.push(PathBuf::from(value));
        }
    }

    if let Ok(current_exe) = std::env::current_exe() {
        if let Some(parent) = current_exe.parent() {
            candidates.push(parent.join(LLAMA_SERVER_BINARY_NAME));
            candidates.push(parent.join("runtime").join(LLAMA_SERVER_BINARY_NAME));
        }
    }

    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        let local_app_data = PathBuf::from(local_app_data);
        candidates.push(
            local_app_data
                .join("ClipNova")
                .join("local-ai")
                .join("runtime")
                .join(LLAMA_SERVER_BINARY_NAME),
        );
        candidates.push(
            local_app_data
                .join("Clipnova")
                .join("local-ai")
                .join("runtime")
                .join(LLAMA_SERVER_BINARY_NAME),
        );
    }

    if let Some(home) = std::env::var_os("HOME") {
        let home = PathBuf::from(home);
        candidates.push(
            home.join(".local")
                .join("share")
                .join("ClipNova")
                .join("local-ai")
                .join("runtime")
                .join(LLAMA_SERVER_BINARY_NAME),
        );
    }

    candidates
        .into_iter()
        .find(|candidate| candidate.exists())
        .ok_or_else(|| {
            format!(
                "llama.cpp runtime not installed: {} was not found in known runtime paths",
                LLAMA_SERVER_BINARY_NAME
            )
        })
}

fn normalize_backend(requested: &str) -> Result<String, String> {
    match requested.trim().to_ascii_lowercase().as_str() {
        "" | "auto" => Ok("auto".to_string()),
        "cpu" => Ok("cpu".to_string()),
        "cuda" => Ok("cuda".to_string()),
        "vulkan" => Ok("vulkan".to_string()),
        other => Err(format!("Unsupported backend request '{}'", other)),
    }
}

fn reserve_local_port() -> Result<u16, String> {
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|error| error.to_string())?;
    listener
        .local_addr()
        .map(|address| address.port())
        .map_err(|error| error.to_string())
}

fn blocking_http_client(timeout: Duration) -> Result<BlockingClient, String> {
    BlockingClient::builder()
        .connect_timeout(Duration::from_secs(3))
        .timeout(timeout)
        .build()
        .map_err(|error| error.to_string())
}

fn async_http_client(timeout: Duration) -> Result<AsyncClient, String> {
    AsyncClient::builder()
        .connect_timeout(Duration::from_secs(3))
        .timeout(timeout)
        .build()
        .map_err(|error| error.to_string())
}

fn wait_for_server_ready(child: &mut Child, base_url: &str) -> Result<(), String> {
    let client = blocking_http_client(Duration::from_secs(2))?;
    let started = Instant::now();

    while started.elapsed() < READY_TIMEOUT {
        if let Some(status) = child.try_wait().map_err(|error| error.to_string())? {
            return Err(format!(
                "llama.cpp runtime exited before becoming ready (status: {})",
                status
            ));
        }

        let health_url = format!("{}/health", base_url);
        if let Ok(response) = client.get(&health_url).send() {
            if response.status().is_success() {
                return Ok(());
            }
        }

        let models_url = format!("{}/v1/models", base_url);
        if let Ok(response) = client.get(&models_url).send() {
            if response.status().is_success() {
                return Ok(());
            }
        }

        thread::sleep(READY_POLL_INTERVAL);
    }

    Err("Timed out waiting for llama.cpp runtime to become ready".to_string())
}

fn stop_server(model: &mut LoadedModel) {
    let _ = model.server_process.kill();
    let _ = model.server_process.wait();
}

fn maybe_unload_existing_model(runtime: &mut WorkerRuntime) {
    if let Some(mut model) = runtime.loaded_model.take() {
        stop_server(&mut model);
    }
}

fn spawn_server(
    server_binary: &Path,
    model_path: &Path,
    lane: WorkerLane,
    backend: &str,
    port: u16,
    context_size: u32,
    gpu_layers: i32,
    flash_attention: bool,
    cache_type_k: &str,
    cache_type_v: &str,
) -> Result<Child, String> {
    let mut command = Command::new(server_binary);
    command
        .arg("-m")
        .arg(model_path)
        .arg("--host")
        .arg("127.0.0.1")
        .arg("--port")
        .arg(port.to_string())
        .arg("--parallel")
        .arg("1")
        .arg("-c")
        .arg(context_size.to_string())
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());

    if lane == WorkerLane::Embedding {
        command.arg("--embedding");
    }

    // Vision: attach multimodal projector
    if lane == WorkerLane::Vision {
        if let Some(mmproj) = std::env::var_os("CLIPNOVA_MMPROJ_PATH") {
            command.arg("--mmproj").arg(&mmproj);
        }
    }

    if gpu_layers != 0 {
        command.arg("-ngl").arg(gpu_layers.to_string());
    }

    if flash_attention {
        command.arg("-fa");
    }

    if cache_type_k != "f16" && !cache_type_k.is_empty() {
        command.arg("--cache-type-k").arg(cache_type_k);
    }

    if cache_type_v != "f16" && !cache_type_v.is_empty() {
        command.arg("--cache-type-v").arg(cache_type_v);
    }

    command.spawn().map_err(|error| error.to_string())
}

fn load_model(
    state: &Arc<Mutex<WorkerRuntime>>,
    path: &str,
    gpu: &str,
    context_size: Option<u32>,
    gpu_layers: Option<i32>,
    flash_attention: Option<bool>,
    cache_type_k: Option<&str>,
    cache_type_v: Option<&str>,
    io: &WorkerIo,
) -> Result<(), String> {
    let requested_path = PathBuf::from(path);
    if !requested_path.exists() {
        return Err(format!("Model file does not exist: {}", requested_path.display()));
    }
    if requested_path
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| value.eq_ignore_ascii_case("gguf"))
        != Some(true)
    {
        return Err("Only GGUF model files are supported".to_string());
    }

    let backend = normalize_backend(gpu)?;
    let server_binary = resolve_server_binary()?;
    let port = reserve_local_port()?;
    let base_url = format!("http://127.0.0.1:{}", port);

    let resolved_context_size = context_size.unwrap_or(4096);
    let resolved_gpu_layers = gpu_layers.unwrap_or(if backend == "cpu" { 0 } else { 999 });
    let resolved_flash_attention = flash_attention.unwrap_or(false);
    let resolved_cache_type_k = cache_type_k.unwrap_or("f16");
    let resolved_cache_type_v = cache_type_v.unwrap_or("f16");

    let lane = {
        let mut runtime = state
            .lock()
            .map_err(|_| "worker state lock poisoned".to_string())?;
        if runtime.current_job.is_some() {
            return Err("Cannot load a model while a job is running".to_string());
        }
        maybe_unload_existing_model(&mut runtime);
        runtime.lane
    };

    let mut child = spawn_server(
        &server_binary,
        &requested_path,
        lane,
        &backend,
        port,
        resolved_context_size,
        resolved_gpu_layers,
        resolved_flash_attention,
        resolved_cache_type_k,
        resolved_cache_type_v,
    )?;
    wait_for_server_ready(&mut child, &base_url)?;

    let memory_mb = fs::metadata(&requested_path)
        .map(|metadata| metadata.len() / (1024 * 1024))
        .unwrap_or(0);

    let event = {
        let mut runtime = state
            .lock()
            .map_err(|_| "worker state lock poisoned".to_string())?;
        runtime.loaded_model = Some(LoadedModel {
            path: requested_path.clone(),
            backend: backend.clone(),
            memory_mb,
            server_binary: server_binary.clone(),
            server_base_url: base_url.clone(),
            server_port: port,
            server_process: child,
        });
        WorkerEvent::ModelLoaded {
            lane: runtime.lane.as_str().to_string(),
            path: requested_path.display().to_string(),
            backend,
            memory_mb,
        }
    };

    io.emit(&event)?;
    let runtime = state
        .lock()
        .map_err(|_| "worker state lock poisoned".to_string())?;
    io.emit(&runtime.status_event())
}

fn unload_model(state: &Arc<Mutex<WorkerRuntime>>, io: &WorkerIo) -> Result<(), String> {
    let lane = {
        let mut runtime = state
            .lock()
            .map_err(|_| "worker state lock poisoned".to_string())?;
        if runtime.current_job.is_some() {
            return Err("Cannot unload a model while a job is running".to_string());
        }
        if let Some(mut model) = runtime.loaded_model.take() {
            stop_server(&mut model);
        }
        runtime.lane
    };

    io.emit(&WorkerEvent::ModelUnloaded {
        lane: lane.as_str().to_string(),
    })?;
    let runtime = state
        .lock()
        .map_err(|_| "worker state lock poisoned".to_string())?;
    io.emit(&runtime.status_event())
}

fn extract_chat_delta(payload: &Value) -> Option<String> {
    let choice = payload.get("choices")?.as_array()?.first()?;
    if let Some(text) = choice
        .get("delta")
        .and_then(|delta| delta.get("content"))
        .and_then(Value::as_str)
    {
        return Some(text.to_string());
    }

    if let Some(text) = choice
        .get("message")
        .and_then(|message| message.get("content"))
        .and_then(Value::as_str)
    {
        return Some(text.to_string());
    }

    if let Some(text) = choice.get("text").and_then(Value::as_str) {
        return Some(text.to_string());
    }

    None
}

fn extract_error_body(response: Response) -> String {
    let status = response.status();
    match response.text() {
        Ok(body) if !body.trim().is_empty() => format!("HTTP {}: {}", status, body),
        _ => format!("HTTP {}", status),
    }
}

enum GenerationJobResult {
    Finished(String),
    Cancelled,
}

fn run_generation_job(
    base_url: &str,
    prompt: &str,
    max_tokens: u32,
    id: &str,
    cancel_flag: &Arc<AtomicBool>,
    io: &WorkerIo,
) -> Result<GenerationJobResult, String> {
    let client = blocking_http_client(REQUEST_TIMEOUT)?;
    let response = client
        .post(format!("{}/v1/chat/completions", base_url))
        .json(&json!({
            "model": "clipnova-local",
            "messages": [{ "role": "user", "content": prompt }],
            "stream": true,
            "max_tokens": max_tokens,
        }))
        .send()
        .map_err(|error| error.to_string())?;

    if !response.status().is_success() {
        return Err(extract_error_body(response));
    }

    let mut output = String::new();
    let mut reader = BufReader::new(response);
    let mut line = String::new();

    loop {
        if cancel_flag.load(Ordering::SeqCst) {
            return Ok(GenerationJobResult::Cancelled);
        }

        line.clear();
        let read = reader
            .read_line(&mut line)
            .map_err(|error| error.to_string())?;
        if read == 0 {
            break;
        }

        let trimmed = line.trim();
        if trimmed.is_empty() || !trimmed.starts_with("data:") {
            continue;
        }

        let payload = trimmed.trim_start_matches("data:").trim();
        if payload == "[DONE]" {
            return Ok(GenerationJobResult::Finished(output));
        }

        let json_payload: Value =
            serde_json::from_str(payload).map_err(|error| error.to_string())?;
        if let Some(token) = extract_chat_delta(&json_payload) {
            if token.is_empty() {
                continue;
            }
            output.push_str(&token);
            io.emit(&WorkerEvent::Token {
                id: id.to_string(),
                text: token,
            })?;
        }
    }

    Ok(GenerationJobResult::Finished(output))
}

fn parse_embeddings_payload(value: &Value) -> Result<Vec<Vec<f32>>, String> {
    if let Some(data) = value.get("data").and_then(Value::as_array) {
        let mut vectors = Vec::with_capacity(data.len());
        for item in data {
            let embedding = item
                .get("embedding")
                .and_then(Value::as_array)
                .ok_or_else(|| "Embedding response is missing 'embedding' array".to_string())?;
            let mut vector = Vec::with_capacity(embedding.len());
            for component in embedding {
                let number = component
                    .as_f64()
                    .ok_or_else(|| "Embedding component is not numeric".to_string())?;
                vector.push(number as f32);
            }
            vectors.push(vector);
        }
        return Ok(vectors);
    }

    if let Some(embedding) = value.get("embedding").and_then(Value::as_array) {
        let mut vector = Vec::with_capacity(embedding.len());
        for component in embedding {
            let number = component
                .as_f64()
                .ok_or_else(|| "Embedding component is not numeric".to_string())?;
            vector.push(number as f32);
        }
        return Ok(vec![vector]);
    }

    Err("Embedding response does not contain vectors".to_string())
}

async fn run_embedding_request_async(
    base_url: &str,
    texts: Vec<String>,
) -> Result<Vec<Vec<f32>>, String> {
    let client = async_http_client(REQUEST_TIMEOUT)?;
    let response = client
        .post(format!("{}/v1/embeddings", base_url))
        .json(&json!({
            "model": "clipnova-local-embedding",
            "input": texts,
        }))
        .send()
        .await
        .map_err(|error| error.to_string())?;

    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        let message = body.trim();
        return Err(if message.is_empty() {
            format!("llama-server returned {}", status)
        } else {
            format!("llama-server returned {}: {}", status, message)
        });
    }

    let payload: Value = response.json().await.map_err(|error| error.to_string())?;
    parse_embeddings_payload(&payload)
}

fn run_embedding_job(
    base_url: &str,
    texts: Vec<String>,
    cancel_flag: &Arc<AtomicBool>,
) -> Result<Option<Vec<Vec<f32>>>, String> {
    if cancel_flag.load(Ordering::SeqCst) {
        return Ok(None);
    }

    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_io()
        .enable_time()
        .build()
        .map_err(|error| error.to_string())?;

    runtime.block_on(async {
        let request = run_embedding_request_async(base_url, texts);
        tokio::pin!(request);

        loop {
            if cancel_flag.load(Ordering::SeqCst) {
                return Ok(None);
            }

            tokio::select! {
                result = &mut request => {
                    return result.map(Some);
                }
                _ = tokio::time::sleep(Duration::from_millis(50)) => {
                    if cancel_flag.load(Ordering::SeqCst) {
                        return Ok(None);
                    }
                }
            }
        }
    })
}

fn clear_finished_job(state: &Arc<Mutex<WorkerRuntime>>, id: &str) {
    if let Ok(mut runtime) = state.lock() {
        if runtime.current_job.as_ref().map(|job| job.id.as_str()) == Some(id) {
            runtime.current_job = None;
        }
    }
}

fn start_generation_job(
    state: &Arc<Mutex<WorkerRuntime>>,
    io: &WorkerIo,
    id: String,
    prompt: String,
    max_tokens: u32,
) -> Result<(), String> {
    let (base_url, lane, cancel_flag) = {
        let mut runtime = state
            .lock()
            .map_err(|_| "worker state lock poisoned".to_string())?;
        if runtime.lane != WorkerLane::Generation && runtime.lane != WorkerLane::Vision {
            return Err("Generate is only available on the generation lane".to_string());
        }
        if runtime.current_job.is_some() {
            return Err("A generation job is already running".to_string());
        }
        let loaded = runtime
            .loaded_model
            .as_ref()
            .ok_or_else(|| "No model loaded for generation lane".to_string())?;
        let base_url = loaded.server_base_url.clone();
        let cancel_flag = Arc::new(AtomicBool::new(false));
        runtime.current_job = Some(RunningJob {
            id: id.clone(),
            cancel: Arc::clone(&cancel_flag),
        });
        (base_url, runtime.lane, Arc::clone(&cancel_flag))
    };

    let state_for_thread = Arc::clone(state);
    let io_for_thread = io.clone();
    thread::spawn(move || {
        let result = run_generation_job(
            &base_url,
            &prompt,
            max_tokens,
            &id,
            &cancel_flag,
            &io_for_thread,
        );
        clear_finished_job(&state_for_thread, &id);

        match result {
            Ok(GenerationJobResult::Finished(output)) => {
                let _ = io_for_thread.emit(&WorkerEvent::JobFinished {
                    id,
                    output: Some(output),
                });
            }
            Ok(GenerationJobResult::Cancelled) => {
                let _ = io_for_thread.emit(&WorkerEvent::JobCancelled { id });
            }
            Err(error) => {
                let _ = io_for_thread.emit(&WorkerEvent::Error {
                    msg: error,
                    job_id: Some(id),
                });
            }
        }

        if let Ok(runtime) = state_for_thread.lock() {
            let _ = io_for_thread.emit(&runtime.status_event());
            debug_assert_eq!(runtime.lane, lane);
        }
    });

    let runtime = state
        .lock()
        .map_err(|_| "worker state lock poisoned".to_string())?;
    io.emit(&runtime.status_event())
}

fn start_embedding_job(
    state: &Arc<Mutex<WorkerRuntime>>,
    io: &WorkerIo,
    id: String,
    texts: Vec<String>,
) -> Result<(), String> {
    let (base_url, lane, cancel_flag) = {
        let mut runtime = state
            .lock()
            .map_err(|_| "worker state lock poisoned".to_string())?;
        if runtime.lane != WorkerLane::Embedding {
            return Err("Embed is only available on the embedding lane".to_string());
        }
        if runtime.current_job.is_some() {
            return Err("An embedding job is already running".to_string());
        }
        let loaded = runtime
            .loaded_model
            .as_ref()
            .ok_or_else(|| "No model loaded for embedding lane".to_string())?;
        let base_url = loaded.server_base_url.clone();
        let cancel_flag = Arc::new(AtomicBool::new(false));
        runtime.current_job = Some(RunningJob {
            id: id.clone(),
            cancel: Arc::clone(&cancel_flag),
        });
        (base_url, runtime.lane, Arc::clone(&cancel_flag))
    };

    let state_for_thread = Arc::clone(state);
    let io_for_thread = io.clone();
    thread::spawn(move || {
        let result = run_embedding_job(&base_url, texts, &cancel_flag);
        clear_finished_job(&state_for_thread, &id);

        match result {
            Ok(Some(vectors)) => {
                let dimensions = vectors.first().map(Vec::len).unwrap_or(0);
                let _ = io_for_thread.emit(&WorkerEvent::Embeddings {
                    id,
                    vectors,
                    dimensions,
                });
            }
            Ok(None) => {
                let _ = io_for_thread.emit(&WorkerEvent::JobCancelled { id });
            }
            Err(error) => {
                let _ = io_for_thread.emit(&WorkerEvent::Error {
                    msg: error,
                    job_id: Some(id),
                });
            }
        }

        if let Ok(runtime) = state_for_thread.lock() {
            let _ = io_for_thread.emit(&runtime.status_event());
            debug_assert_eq!(runtime.lane, lane);
        }
    });

    let runtime = state
        .lock()
        .map_err(|_| "worker state lock poisoned".to_string())?;
    io.emit(&runtime.status_event())
}

fn start_vision_job(
    state: &Arc<Mutex<WorkerRuntime>>,
    io: &WorkerIo,
    id: String,
    prompt: String,
    image_data: String,
    max_tokens: u32,
) -> Result<(), String> {
    let (base_url, lane, cancel_flag) = {
        let mut runtime = state
            .lock()
            .map_err(|_| "worker state lock poisoned".to_string())?;
        if runtime.lane != WorkerLane::Vision {
            return Err("VisionComplete is only available on the vision lane".to_string());
        }
        if runtime.current_job.is_some() {
            return Err("A vision job is already running".to_string());
        }
        let loaded = runtime
            .loaded_model
            .as_ref()
            .ok_or_else(|| "No model loaded for vision lane".to_string())?;
        let base_url = loaded.server_base_url.clone();
        let cancel_flag = Arc::new(AtomicBool::new(false));
        runtime.current_job = Some(RunningJob {
            id: id.clone(),
            cancel: Arc::clone(&cancel_flag),
        });
        (base_url, runtime.lane, Arc::clone(&cancel_flag))
    };

    let state_for_thread = Arc::clone(state);
    let io_for_thread = io.clone();
    thread::spawn(move || {
        let result = run_vision_job(&base_url, &prompt, &image_data, max_tokens, &id, &cancel_flag, &io_for_thread);
        clear_finished_job(&state_for_thread, &id);

        match result {
            Ok(GenerationJobResult::Finished(output)) => {
                let _ = io_for_thread.emit(&WorkerEvent::JobFinished {
                    id,
                    output: Some(output),
                });
            }
            Ok(GenerationJobResult::Cancelled) => {
                let _ = io_for_thread.emit(&WorkerEvent::JobCancelled { id });
            }
            Err(error) => {
                let _ = io_for_thread.emit(&WorkerEvent::Error {
                    msg: error,
                    job_id: Some(id),
                });
            }
        }

        if let Ok(runtime) = state_for_thread.lock() {
            let _ = io_for_thread.emit(&runtime.status_event());
            debug_assert_eq!(runtime.lane, lane);
        }
    });

    let runtime = state
        .lock()
        .map_err(|_| "worker state lock poisoned".to_string())?;
    io.emit(&runtime.status_event())
}

fn run_vision_job(
    base_url: &str,
    prompt: &str,
    image_data: &str,
    max_tokens: u32,
    id: &str,
    cancel_flag: &Arc<AtomicBool>,
    io: &WorkerIo,
) -> Result<GenerationJobResult, String> {
    let client = blocking_http_client(REQUEST_TIMEOUT)?;
    let response = client
        .post(format!("{}/v1/chat/completions", base_url))
        .json(&json!({
            "model": "clipnova-local",
            "messages": [{
                "role": "user",
                "content": [
                    {
                        "type": "image_url",
                        "image_url": { "url": image_data }
                    },
                    {
                        "type": "text",
                        "text": prompt
                    }
                ]
            }],
            "stream": true,
            "max_tokens": max_tokens,
        }))
        .send()
        .map_err(|error| error.to_string())?;

    if !response.status().is_success() {
        return Err(extract_error_body(response));
    }

    let mut output = String::new();
    let mut reader = BufReader::new(response);
    let mut line = String::new();

    loop {
        if cancel_flag.load(Ordering::SeqCst) {
            return Ok(GenerationJobResult::Cancelled);
        }

        line.clear();
        let read = reader
            .read_line(&mut line)
            .map_err(|error| error.to_string())?;
        if read == 0 {
            break;
        }

        let trimmed = line.trim();
        if trimmed.is_empty() || !trimmed.starts_with("data:") {
            continue;
        }

        let payload = trimmed.trim_start_matches("data:").trim();
        if payload == "[DONE]" {
            return Ok(GenerationJobResult::Finished(output));
        }

        let json_payload: Value =
            serde_json::from_str(payload).map_err(|error| error.to_string())?;
        if let Some(token) = extract_chat_delta(&json_payload) {
            if token.is_empty() {
                continue;
            }
            output.push_str(&token);
            io.emit(&WorkerEvent::Token {
                id: id.to_string(),
                text: token,
            })?;
        }
    }

    Ok(GenerationJobResult::Finished(output))
}

fn cancel_job(state: &Arc<Mutex<WorkerRuntime>>, id: &str) -> Result<(), String> {
    let runtime = state
        .lock()
        .map_err(|_| "worker state lock poisoned".to_string())?;
    if let Some(job) = &runtime.current_job {
        if job.id == id {
            job.cancel.store(true, Ordering::SeqCst);
            return Ok(());
        }
    }
    Err(format!("Job '{}' is not running", id))
}

fn cleanup_runtime(state: &Arc<Mutex<WorkerRuntime>>) {
    if let Ok(mut runtime) = state.lock() {
        runtime.current_job = None;
        if let Some(mut model) = runtime.loaded_model.take() {
            stop_server(&mut model);
        }
    }
}

fn handle_command(
    command: WorkerCommand,
    state: &Arc<Mutex<WorkerRuntime>>,
    io: &WorkerIo,
) -> Result<bool, String> {
    match command {
        WorkerCommand::Hello {
            protocol_version,
            ..
        } => {
            let runtime = state
                .lock()
                .map_err(|_| "worker state lock poisoned".to_string())?;
            if protocol_version != PROTOCOL_VERSION {
                io.emit(&WorkerEvent::ProtocolMismatch {
                    expected: PROTOCOL_VERSION,
                    got: protocol_version,
                    msg: format!(
                        "Worker protocol mismatch. Expected {}, got {}.",
                        PROTOCOL_VERSION, protocol_version
                    ),
                })?;
                return Ok(false);
            }

            io.emit(&WorkerEvent::Hello {
                protocol_version: PROTOCOL_VERSION,
                worker_version: env!("CARGO_PKG_VERSION").to_string(),
                lane: runtime.lane.as_str().to_string(),
                capabilities: runtime.capabilities(),
                backends: runtime.available_backends(),
            })?;
            io.emit(&runtime.status_event())?;
            Ok(false)
        }
        WorkerCommand::Ping => {
            let runtime = state
                .lock()
                .map_err(|_| "worker state lock poisoned".to_string())?;
            io.emit(&WorkerEvent::Pong {
                lane: runtime.lane.as_str().to_string(),
            })?;
            Ok(false)
        }
        WorkerCommand::GetStatus => {
            let runtime = state
                .lock()
                .map_err(|_| "worker state lock poisoned".to_string())?;
            io.emit(&runtime.status_event())?;
            Ok(false)
        }
        WorkerCommand::LoadModel {
            path,
            gpu,
            context_size,
            gpu_layers,
            flash_attention,
            cache_type_k,
            cache_type_v,
            mmproj_path,
        } => {
            if let Some(ref mmproj) = mmproj_path {
                std::env::set_var("CLIPNOVA_MMPROJ_PATH", mmproj);
            } else {
                std::env::remove_var("CLIPNOVA_MMPROJ_PATH");
            }
            {
                let mut runtime = state
                    .lock()
                    .map_err(|_| "worker state lock poisoned".to_string())?;
                runtime.mmproj_path = mmproj_path.map(PathBuf::from);
            }
            load_model(
                state,
                &path,
                &gpu,
                context_size,
                gpu_layers,
                flash_attention,
                cache_type_k.as_deref(),
                cache_type_v.as_deref(),
                io,
            )?;
            Ok(false)
        }
        WorkerCommand::UnloadModel => {
            unload_model(state, io)?;
            Ok(false)
        }
        WorkerCommand::Generate {
            id,
            prompt,
            max_tokens,
        } => {
            start_generation_job(state, io, id, prompt, max_tokens)?;
            Ok(false)
        }
        WorkerCommand::Embed { id, texts } => {
            start_embedding_job(state, io, id, texts)?;
            Ok(false)
        }
        WorkerCommand::VisionComplete {
            id,
            prompt,
            image_data,
            max_tokens,
        } => {
            start_vision_job(state, io, id, prompt, image_data, max_tokens)?;
            Ok(false)
        }
        WorkerCommand::CancelJob { id } => {
            cancel_job(state, &id)?;
            Ok(false)
        }
        WorkerCommand::Shutdown => Ok(true),
    }
}

fn run() -> Result<(), String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let lane = parse_lane(&args)?;
    let state = Arc::new(Mutex::new(WorkerRuntime::new(lane)));
    let worker_io = WorkerIo::new();

    let stdin = io::stdin();
    for line in stdin.lock().lines() {
        let line = line.map_err(|error| error.to_string())?;
        if line.trim().is_empty() {
            continue;
        }

        let command: WorkerCommand = match serde_json::from_str(&line) {
            Ok(command) => command,
            Err(error) => {
                worker_io.emit(&WorkerEvent::Error {
                    msg: format!("Invalid JSON command: {}", error),
                    job_id: None,
                })?;
                continue;
            }
        };

        match handle_command(command, &state, &worker_io) {
            Ok(true) => break,
            Ok(false) => {}
            Err(error) => {
                worker_io.emit(&WorkerEvent::Error {
                    msg: error,
                    job_id: None,
                })?;
            }
        }
    }

    cleanup_runtime(&state);
    Ok(())
}

fn main() {
    if let Err(error) = run() {
        let io = WorkerIo::new();
        let _ = io.emit(&WorkerEvent::Error {
            msg: error,
            job_id: None,
        });
        std::process::exit(1);
    }
}

#[cfg(test)]
mod tests {
    use super::{
        extract_chat_delta, normalize_backend, parse_embeddings_payload, run_embedding_job,
    };
    use serde_json::json;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Arc;
    use std::thread;
    use std::time::{Duration, Instant};

    #[test]
    fn chat_delta_extracts_streamed_content() {
        let payload = json!({
            "choices": [
                {
                    "delta": {
                        "content": "hello"
                    }
                }
            ]
        });

        assert_eq!(extract_chat_delta(&payload).as_deref(), Some("hello"));
    }

    #[test]
    fn embeddings_payload_parses_openai_shape() {
        let payload = json!({
            "data": [
                { "embedding": [0.1, 0.2] },
                { "embedding": [0.3, 0.4] }
            ]
        });

        let vectors = parse_embeddings_payload(&payload).expect("vectors");
        assert_eq!(vectors.len(), 2);
        assert_eq!(vectors[0], vec![0.1_f32, 0.2_f32]);
        assert_eq!(vectors[1], vec![0.3_f32, 0.4_f32]);
    }

    #[test]
    fn backend_normalization_accepts_known_values() {
        assert_eq!(normalize_backend("auto").as_deref(), Ok("auto"));
        assert_eq!(normalize_backend("cpu").as_deref(), Ok("cpu"));
        assert_eq!(normalize_backend("cuda").as_deref(), Ok("cuda"));
        assert_eq!(normalize_backend("vulkan").as_deref(), Ok("vulkan"));
    }

    #[test]
    fn embedding_job_can_cancel_while_request_is_in_flight() {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind");
        let address = listener.local_addr().expect("local addr");
        let server = thread::spawn(move || {
            if let Ok((mut stream, _)) = listener.accept() {
                let mut buffer = [0_u8; 1024];
                let _ = stream.read(&mut buffer);
                thread::sleep(Duration::from_secs(2));
                let body = r#"{"data":[{"embedding":[0.1,0.2]}]}"#;
                let response = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = stream.write_all(response.as_bytes());
            }
        });

        let cancel_flag = Arc::new(AtomicBool::new(false));
        let cancel_for_thread = Arc::clone(&cancel_flag);
        thread::spawn(move || {
            thread::sleep(Duration::from_millis(100));
            cancel_for_thread.store(true, Ordering::SeqCst);
        });

        let started = Instant::now();
        let result = run_embedding_job(
            &format!("http://{}", address),
            vec!["hello".to_string()],
            &cancel_flag,
        )
        .expect("embedding request should not fail");

        assert!(result.is_none(), "embedding job should report cancellation");
        assert!(
            started.elapsed() < Duration::from_secs(1),
            "embedding cancellation should not wait for the full HTTP response"
        );

        let _ = server.join();
    }
}
