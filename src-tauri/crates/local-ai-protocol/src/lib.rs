use serde::{Deserialize, Serialize};

pub const PROTOCOL_VERSION: u32 = 1;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum WorkerLane {
    Generation,
    Embedding,
}

impl WorkerLane {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Generation => "generation",
            Self::Embedding => "embedding",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "cmd", rename_all = "snake_case")]
pub enum WorkerCommand {
    Hello {
        protocol_version: u32,
        app_version: String,
    },
    Ping,
    Shutdown,
    GetStatus,
    LoadModel {
        path: String,
        gpu: String,
    },
    UnloadModel,
    Generate {
        id: String,
        prompt: String,
        max_tokens: u32,
    },
    Embed {
        id: String,
        texts: Vec<String>,
    },
    CancelJob {
        id: String,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "event", rename_all = "snake_case")]
pub enum WorkerEvent {
    Hello {
        protocol_version: u32,
        worker_version: String,
        lane: String,
        capabilities: Vec<String>,
        backends: Vec<String>,
    },
    ProtocolMismatch {
        expected: u32,
        got: u32,
        msg: String,
    },
    Pong {
        lane: String,
    },
    Status {
        lane: String,
        model_loaded: bool,
        backend: Option<String>,
        memory_mb: Option<u64>,
        loaded_model_path: Option<String>,
        current_job_id: Option<String>,
    },
    ModelLoaded {
        lane: String,
        path: String,
        backend: String,
        memory_mb: u64,
    },
    ModelUnloaded {
        lane: String,
    },
    Token {
        id: String,
        text: String,
    },
    Embeddings {
        id: String,
        vectors: Vec<Vec<f32>>,
        dimensions: usize,
    },
    JobFinished {
        id: String,
        output: Option<String>,
    },
    JobCancelled {
        id: String,
    },
    Error {
        msg: String,
        job_id: Option<String>,
    },
}
