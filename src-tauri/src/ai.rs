use serde::{Deserialize, Serialize};

/// Supported AI providers
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum AiProvider {
    #[serde(alias = "Gemini")]
    Gemini,
    #[serde(alias = "OpenAI")]
    OpenAI,
    #[serde(alias = "Anthropic")]
    Anthropic,
    #[serde(alias = "Groq")]
    Groq,
    #[serde(alias = "Ollama")]
    Ollama,
}

/// AI configuration
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiConfig {
    pub provider: AiProvider,
    pub api_key: String,
    pub auto_categorize: bool,
    pub auto_summary: bool,
    pub model: Option<String>,
    pub base_url: Option<String>,
}

impl Default for AiConfig {
    fn default() -> Self {
        Self {
            provider: AiProvider::Gemini,
            api_key: String::new(),
            auto_categorize: false,
            auto_summary: false,
            model: None,
            base_url: None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AiTaskCapability {
    Generation,
    Embedding,
    Ocr,
}

pub fn provider_supports_task(provider: &AiProvider, task: AiTaskCapability) -> bool {
    match task {
        AiTaskCapability::Generation => true,
        AiTaskCapability::Embedding => {
            matches!(
                provider,
                AiProvider::OpenAI | AiProvider::Gemini | AiProvider::Ollama
            )
        }
        AiTaskCapability::Ocr => matches!(provider, AiProvider::Gemini),
    }
}

pub fn provider_label(provider: &AiProvider) -> &'static str {
    match provider {
        AiProvider::Gemini => "Gemini",
        AiProvider::OpenAI => "OpenAI",
        AiProvider::Anthropic => "Anthropic",
        AiProvider::Groq => "Groq",
        AiProvider::Ollama => "Ollama",
    }
}

/// Model info returned to frontend
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModelInfo {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
}

/// Result of API key validation
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ValidationResult {
    pub valid: bool,
    pub message: String,
    pub models: Vec<ModelInfo>,
}

/// AI-generated metadata for a clip
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiClipMeta {
    pub category: Option<String>,
    pub summary: Option<String>,
    pub suggested_tags: Vec<String>,
    pub intent: Option<String>,
}

// ────────────────────────────────────────────────────────
// Model fetching for each provider
// ────────────────────────────────────────────────────────

/// Validate API key and fetch models from OpenAI
async fn fetch_openai_models(api_key: &str) -> Result<Vec<ModelInfo>, String> {
    let client = reqwest::Client::new();
    let resp = client
        .get("https://api.openai.com/v1/models")
        .header("Authorization", format!("Bearer {}", api_key))
        .send()
        .await
        .map_err(|e| format!("Network error: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Invalid API key (HTTP {})", resp.status().as_u16()));
    }

    #[derive(Deserialize)]
    struct OpenAiModel {
        id: String,
    }
    #[derive(Deserialize)]
    struct OpenAiResponse {
        data: Vec<OpenAiModel>,
    }

    let body: OpenAiResponse = resp
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;

    let mut models: Vec<ModelInfo> = body
        .data
        .into_iter()
        .filter(|m| {
            let id = m.id.to_lowercase();
            id.starts_with("gpt-")
                || id.starts_with("o1")
                || id.starts_with("o3")
                || id.starts_with("o4")
                || id.contains("chatgpt")
        })
        .map(|m| ModelInfo {
            name: m.id.clone(),
            id: m.id,
            description: None,
        })
        .collect();
    models.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(models)
}

fn is_groq_generation_model(model_id: &str) -> bool {
    let id = model_id.to_ascii_lowercase();
    !(id.contains("whisper")
        || id.contains("orpheus")
        || id.contains("prompt-guard")
        || id.contains("safeguard")
        || id.starts_with("groq/compound"))
}

fn groq_base_url(base_url: Option<&str>) -> &str {
    base_url
        .filter(|value| !value.trim().is_empty())
        .unwrap_or("https://api.groq.com/openai")
}

/// Validate API key and fetch currently active text-generation models from Groq.
async fn fetch_groq_models(api_key: &str) -> Result<Vec<ModelInfo>, String> {
    let client = reqwest::Client::new();
    let resp = client
        .get("https://api.groq.com/openai/v1/models")
        .header("Authorization", format!("Bearer {}", api_key))
        .header("Content-Type", "application/json")
        .send()
        .await
        .map_err(|e| format!("Network error: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Invalid API key (HTTP {})", resp.status().as_u16()));
    }

    #[derive(Deserialize)]
    struct GroqModel {
        id: String,
        owned_by: Option<String>,
    }
    #[derive(Deserialize)]
    struct GroqResponse {
        data: Vec<GroqModel>,
    }

    let body: GroqResponse = resp
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;

    let mut models: Vec<ModelInfo> = body
        .data
        .into_iter()
        .filter(|model| is_groq_generation_model(&model.id))
        .map(|model| ModelInfo {
            name: model.id.clone(),
            id: model.id,
            description: model.owned_by,
        })
        .collect();
    models.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(models)
}

/// Validate API key and fetch models from Google Gemini
async fn fetch_gemini_models(api_key: &str) -> Result<Vec<ModelInfo>, String> {
    let client = reqwest::Client::new();
    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models?key={}",
        api_key
    );
    let resp = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Network error: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Invalid API key (HTTP {})", resp.status().as_u16()));
    }

    #[derive(Deserialize)]
    struct GeminiModel {
        name: String,
        #[serde(rename = "displayName")]
        display_name: Option<String>,
        description: Option<String>,
    }
    #[derive(Deserialize)]
    struct GeminiResponse {
        models: Vec<GeminiModel>,
    }

    let body: GeminiResponse = resp
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;

    let models: Vec<ModelInfo> = body
        .models
        .into_iter()
        .filter(|m| {
            let name = m.name.to_lowercase();
            name.contains("gemini") && !name.contains("embedding")
        })
        .map(|m| {
            let id = m
                .name
                .strip_prefix("models/")
                .unwrap_or(&m.name)
                .to_string();
            ModelInfo {
                name: m.display_name.unwrap_or_else(|| id.clone()),
                id,
                description: m.description,
            }
        })
        .collect();
    Ok(models)
}

/// Fetch models from Anthropic (hardcoded list + key validation)
async fn fetch_anthropic_models(api_key: &str) -> Result<Vec<ModelInfo>, String> {
    let client = reqwest::Client::new();

    // Validate key with a lightweight models list call
    let resp = client
        .get("https://api.anthropic.com/v1/models")
        .header("x-api-key", api_key)
        .header("anthropic-version", "2023-06-01")
        .send()
        .await
        .map_err(|e| format!("Network error: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Invalid API key (HTTP {})", resp.status().as_u16()));
    }

    // Try to parse the models list from the response
    #[derive(Deserialize)]
    struct AnthropicModel {
        id: String,
        display_name: Option<String>,
    }
    #[derive(Deserialize)]
    struct AnthropicResponse {
        data: Option<Vec<AnthropicModel>>,
    }

    let body: AnthropicResponse = resp
        .json()
        .await
        .unwrap_or(AnthropicResponse { data: None });

    if let Some(data) = body.data {
        let models: Vec<ModelInfo> = data
            .into_iter()
            .map(|m| ModelInfo {
                name: m.display_name.unwrap_or_else(|| m.id.clone()),
                id: m.id,
                description: None,
            })
            .collect();
        if !models.is_empty() {
            return Ok(models);
        }
    }

    // Fallback: well-known models
    Ok(vec![
        ModelInfo {
            id: "claude-sonnet-4-20250514".into(),
            name: "Claude Sonnet 4".into(),
            description: Some("Best balance of speed and intelligence".into()),
        },
        ModelInfo {
            id: "claude-opus-4-20250514".into(),
            name: "Claude Opus 4".into(),
            description: Some("Most capable model".into()),
        },
        ModelInfo {
            id: "claude-3-5-haiku-20241022".into(),
            name: "Claude 3.5 Haiku".into(),
            description: Some("Fastest model".into()),
        },
    ])
}

/// Fetch models from Ollama (local)
async fn fetch_ollama_models(base_url: Option<&str>) -> Result<Vec<ModelInfo>, String> {
    let url = format!("{}/api/tags", base_url.unwrap_or("http://localhost:11434"));
    let client = reqwest::Client::new();
    let resp = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Cannot connect to Ollama at {}: {}", url, e))?;

    if !resp.status().is_success() {
        return Err(format!("Ollama error (HTTP {})", resp.status().as_u16()));
    }

    #[derive(Deserialize)]
    struct OllamaModel {
        name: String,
        #[serde(default)]
        size: Option<u64>,
    }
    #[derive(Deserialize)]
    struct OllamaResponse {
        models: Option<Vec<OllamaModel>>,
    }

    let body: OllamaResponse = resp
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;

    let models: Vec<ModelInfo> = body
        .models
        .unwrap_or_default()
        .into_iter()
        .map(|m| {
            let size_str = m.size.map(|s| {
                if s > 1_000_000_000 {
                    format!("{:.1}GB", s as f64 / 1e9)
                } else {
                    format!("{:.0}MB", s as f64 / 1e6)
                }
            });
            ModelInfo {
                name: m.name.clone(),
                id: m.name,
                description: size_str,
            }
        })
        .collect();
    Ok(models)
}

/// Public: validate API key and return available models
pub async fn validate_and_list_models(
    provider: &str,
    api_key: &str,
    base_url: Option<&str>,
) -> ValidationResult {
    let result = match provider.to_lowercase().as_str() {
        "openai" => fetch_openai_models(api_key).await,
        "gemini" => fetch_gemini_models(api_key).await,
        "anthropic" => fetch_anthropic_models(api_key).await,
        "groq" => fetch_groq_models(api_key).await,
        "ollama" => fetch_ollama_models(base_url).await,
        _ => Err(format!("Unknown provider: {}", provider)),
    };

    match result {
        Ok(models) => ValidationResult {
            valid: true,
            message: format!("{} models available", models.len()),
            models,
        },
        Err(msg) => ValidationResult {
            valid: false,
            message: msg,
            models: vec![],
        },
    }
}

// ────────────────────────────────────────────────────────
// Offline rule-based categorization (works without API key)
// ────────────────────────────────────────────────────────

/// Simple rule-based categorization (no network)
pub fn categorize_offline(content: &str, content_type: &str) -> AiClipMeta {
    let lower = content.to_lowercase();

    let category = match content_type {
        "link" => {
            if lower.contains("github.com") || lower.contains("gitlab.com") {
                Some("Development".to_string())
            } else if lower.contains("youtube.com")
                || lower.contains("twitch.tv")
                || lower.contains("spotify.com")
            {
                Some("Entertainment".to_string())
            } else if lower.contains("docs.")
                || lower.contains("wiki")
                || lower.contains("stackoverflow.com")
            {
                Some("Documentation".to_string())
            } else if lower.contains("amazon.")
                || lower.contains("ebay.")
                || lower.contains("aliexpress")
            {
                Some("Shopping".to_string())
            } else {
                Some("Web".to_string())
            }
        }
        "code" => Some("Development".to_string()),
        "file" => Some("Files".to_string()),
        "text" => {
            if lower.contains('@') && lower.contains('.') && lower.len() < 100 {
                Some("Contact".to_string())
            } else if lower.starts_with('+')
                || lower.chars().filter(|c| c.is_ascii_digit()).count() >= 8
            {
                Some("Contact".to_string())
            } else if lower.contains("http") {
                Some("Web".to_string())
            } else if lower.len() > 500 {
                Some("Article".to_string())
            } else {
                Some("Note".to_string())
            }
        }
        _ => None,
    };

    let intent = if lower.contains('@') && lower.contains('.') && lower.len() < 100 {
        Some("email".to_string())
    } else if content_type == "link" {
        Some("url".to_string())
    } else if content_type == "code" {
        Some("code-snippet".to_string())
    } else if content_type == "file" {
        Some("file-path".to_string())
    } else {
        None
    };

    let mut tags = Vec::new();
    if lower.contains("todo") || lower.contains("fixme") || lower.contains("hack") {
        tags.push("todo".to_string());
    }
    if lower.contains("password") || lower.contains("secret") || lower.contains("token") {
        tags.push("sensitive".to_string());
    }
    if lower.contains("api") {
        tags.push("api".to_string());
    }

    let summary = if content.len() > 200 && content_type == "text" {
        let first_line = content.lines().next().unwrap_or("");
        let truncated = if first_line.len() > 80 {
            // Find the last char boundary at or before byte 80
            let end = first_line
                .char_indices()
                .take_while(|(i, _)| *i <= 80)
                .last()
                .map(|(i, _)| i)
                .unwrap_or(80.min(first_line.len()));
            format!("{}…", &first_line[..end])
        } else {
            first_line.to_string()
        };
        Some(truncated)
    } else {
        None
    };

    AiClipMeta {
        category,
        summary,
        suggested_tags: tags,
        intent,
    }
}

// ────────────────────────────────────────────────────────
// AI Config Persistence (with DPAPI encryption for API keys)
// ────────────────────────────────────────────────────────

/// Config as stored on disk — api_key is encrypted
#[derive(Serialize, Deserialize)]
struct StoredAiConfig {
    provider: AiProvider,
    #[serde(default)]
    api_key: String, // legacy plain text — migrated on first save
    #[serde(default)]
    encrypted_api_key: String, // DPAPI-encrypted, base64-encoded
    auto_categorize: bool,
    auto_summary: bool,
    model: Option<String>,
    base_url: Option<String>,
}

use crate::crypto::{dpapi_decrypt, dpapi_encrypt};

/// Save AI config to file (API key is DPAPI-encrypted)
pub fn save_config(config: &AiConfig, app_data_dir: &std::path::Path) -> Result<(), String> {
    use base64::Engine;

    let encrypted_key = if !config.api_key.is_empty() {
        let encrypted_bytes = dpapi_encrypt(config.api_key.as_bytes())?;
        base64::engine::general_purpose::STANDARD.encode(&encrypted_bytes)
    } else {
        String::new()
    };

    let stored = StoredAiConfig {
        provider: config.provider.clone(),
        api_key: String::new(), // Never store plain text
        encrypted_api_key: encrypted_key,
        auto_categorize: config.auto_categorize,
        auto_summary: config.auto_summary,
        model: config.model.clone(),
        base_url: config.base_url.clone(),
    };

    let path = app_data_dir.join("ai_config.json");
    let json = serde_json::to_string_pretty(&stored).map_err(|e| e.to_string())?;
    std::fs::write(&path, json).map_err(|e| e.to_string())
}

/// Load AI config from file (decrypts API key via DPAPI)
pub fn load_config(app_data_dir: &std::path::Path) -> AiConfig {
    use base64::Engine;

    let path = app_data_dir.join("ai_config.json");
    let stored: StoredAiConfig = match std::fs::read_to_string(&path) {
        Ok(json) => serde_json::from_str(&json).unwrap_or_default(),
        Err(_) => return AiConfig::default(),
    };

    // Decrypt API key
    let api_key = if !stored.encrypted_api_key.is_empty() {
        // Decrypt DPAPI-encrypted key
        match base64::engine::general_purpose::STANDARD.decode(&stored.encrypted_api_key) {
            Ok(encrypted_bytes) => match dpapi_decrypt(&encrypted_bytes) {
                Ok(decrypted) => String::from_utf8(decrypted).unwrap_or_default(),
                Err(_) => String::new(),
            },
            Err(_) => String::new(),
        }
    } else if !stored.api_key.is_empty() {
        // Legacy migration: plain text key found — will be encrypted on next save
        stored.api_key
    } else {
        String::new()
    };

    AiConfig {
        provider: stored.provider,
        api_key,
        auto_categorize: stored.auto_categorize,
        auto_summary: stored.auto_summary,
        model: stored.model,
        base_url: stored.base_url,
    }
}

impl Default for StoredAiConfig {
    fn default() -> Self {
        Self {
            provider: AiProvider::Gemini,
            api_key: String::new(),
            encrypted_api_key: String::new(),
            auto_categorize: false,
            auto_summary: false,
            model: None,
            base_url: None,
        }
    }
}

// ────────────────────────────────────────────────────────
// Real AI Processing — calls LLM APIs
// ────────────────────────────────────────────────────────

pub(crate) const AI_SYSTEM_PROMPT: &str = r#"You are a clipboard content analyzer. Given clipboard content, respond ONLY with a JSON object (no markdown fences):
{"category":"<one of: Development, Documentation, Entertainment, Shopping, Web, Contact, Article, Note, Files, Media, Finance, Social, Communication, Design, Research>","summary":"<max 60 character summary of the content>","tags":["tag1","tag2"]}"#;
pub(crate) const IMAGE_OCR_EMPTY_TEXT: &str = "(No text found)";

pub(crate) fn build_clip_analysis_prompt(content: &str, content_type: &str) -> String {
    format!(
        "Content type: clipboard {}\nContent:\n{}",
        content_type,
        &content[..content.len().min(1500)]
    )
}

/// Call OpenAI-compatible API (works for OpenAI, Groq, and Ollama with base_url)
async fn call_openai_api(
    content: &str,
    api_key: &str,
    model: &str,
    base_url: Option<&str>,
) -> Result<AiClipMeta, String> {
    let url = format!(
        "{}/v1/chat/completions",
        base_url.unwrap_or("https://api.openai.com")
    );

    let user_msg = format!(
        "Content type: clipboard text\nContent:\n{}",
        &content[..content.len().min(1500)]
    );

    let body = serde_json::json!({
        "model": model,
        "messages": [
            { "role": "system", "content": AI_SYSTEM_PROMPT },
            { "role": "user", "content": user_msg }
        ],
        "max_tokens": 150,
        "temperature": 0.1
    });

    let client = reqwest::Client::new();
    let resp = client
        .post(&url)
        .header("Authorization", format!("Bearer {}", api_key))
        .header("Content-Type", "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("AI request failed: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("AI API error: HTTP {}", resp.status().as_u16()));
    }

    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;
    let text = json["choices"][0]["message"]["content"]
        .as_str()
        .unwrap_or("{}");

    parse_ai_response(text)
}

/// Call Google Gemini API
async fn call_gemini_api(content: &str, api_key: &str, model: &str) -> Result<AiClipMeta, String> {
    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent?key={}",
        model, api_key
    );

    let user_msg = format!(
        "{}\n\nContent type: clipboard text\nContent:\n{}",
        AI_SYSTEM_PROMPT,
        &content[..content.len().min(1500)]
    );

    let body = serde_json::json!({
        "contents": [{
            "parts": [{ "text": user_msg }]
        }],
        "generationConfig": {
            "maxOutputTokens": 150,
            "temperature": 0.1
        }
    });

    let client = reqwest::Client::new();
    let resp = client
        .post(&url)
        .header("Content-Type", "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Gemini request failed: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Gemini API error: HTTP {}", resp.status().as_u16()));
    }

    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;
    let text = json["candidates"][0]["content"]["parts"][0]["text"]
        .as_str()
        .unwrap_or("{}");

    parse_ai_response(text)
}

/// Call Anthropic Claude API
async fn call_anthropic_api(
    content: &str,
    api_key: &str,
    model: &str,
) -> Result<AiClipMeta, String> {
    let user_msg = format!(
        "Content type: clipboard text\nContent:\n{}",
        &content[..content.len().min(1500)]
    );

    let body = serde_json::json!({
        "model": model,
        "max_tokens": 150,
        "system": AI_SYSTEM_PROMPT,
        "messages": [
            { "role": "user", "content": user_msg }
        ]
    });

    let client = reqwest::Client::new();
    let resp = client
        .post("https://api.anthropic.com/v1/messages")
        .header("x-api-key", api_key)
        .header("anthropic-version", "2023-06-01")
        .header("Content-Type", "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Anthropic request failed: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!(
            "Anthropic API error: HTTP {}",
            resp.status().as_u16()
        ));
    }

    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;
    let text = json["content"][0]["text"].as_str().unwrap_or("{}");

    parse_ai_response(text)
}

/// Parse the JSON response from any AI provider
pub(crate) fn parse_ai_response(text: &str) -> Result<AiClipMeta, String> {
    // Strip markdown code fences if present
    let cleaned = text
        .trim()
        .trim_start_matches("```json")
        .trim_start_matches("```")
        .trim_end_matches("```")
        .trim();

    let parsed: serde_json::Value = serde_json::from_str(cleaned)
        .map_err(|e| format!("Failed to parse AI JSON: {} — raw: {}", e, text))?;

    Ok(AiClipMeta {
        category: parsed["category"].as_str().map(|s| s.to_string()),
        summary: parsed["summary"].as_str().map(|s| s.to_string()),
        suggested_tags: parsed["tags"]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .filter_map(|v| v.as_str().map(|s| s.to_string()))
                    .collect()
            })
            .unwrap_or_default(),
        intent: None, // Keep from offline detection
    })
}

/// Main entry point: process a clip with the configured AI provider
/// Returns enriched metadata or falls back to offline categorization
pub async fn process_clip_with_ai(
    content: &str,
    content_type: &str,
    config: &AiConfig,
) -> AiClipMeta {
    // Skip AI for very short text content
    if content_type != "image" && content.len() < 10 {
        return categorize_offline(content, content_type);
    }

    // Check if AI is configured
    if config.api_key.is_empty() && config.provider != AiProvider::Ollama {
        return categorize_offline(content, content_type);
    }

    let model = config.model.as_deref().unwrap_or(match config.provider {
        AiProvider::OpenAI => "gpt-4o-mini",
        AiProvider::Gemini => "gemini-2.0-flash",
        AiProvider::Anthropic => "claude-3-5-haiku-20241022",
        AiProvider::Groq => "llama-3.3-70b-versatile",
        AiProvider::Ollama => "llama3.2",
    });

    // For images: use vision API to describe & categorize
    if content_type == "image" && config.provider == AiProvider::Gemini {
        match describe_image_with_vision(content, &config.api_key, model).await {
            Ok(meta) => return meta,
            Err(e) => {
                eprintln!(
                    "[Clipnova AI] Vision error: {} — falling back to offline",
                    e
                );
                return categorize_offline(content, content_type);
            }
        }
    }

    // For non-image content: text-based categorization
    if content_type == "image" {
        return categorize_offline(content, content_type);
    }

    let result = match config.provider {
        AiProvider::OpenAI => call_openai_api(content, &config.api_key, model, None).await,
        AiProvider::Gemini => call_gemini_api(content, &config.api_key, model).await,
        AiProvider::Anthropic => call_anthropic_api(content, &config.api_key, model).await,
        AiProvider::Groq => {
            call_openai_api(
                content,
                &config.api_key,
                model,
                Some(groq_base_url(config.base_url.as_deref())),
            )
            .await
        }
        AiProvider::Ollama => {
            let base = config
                .base_url
                .as_deref()
                .unwrap_or("http://localhost:11434");
            call_openai_api(content, "", model, Some(base)).await
        }
    };

    match result {
        Ok(mut meta) => {
            // Preserve intent from offline detection
            let offline = categorize_offline(content, content_type);
            if meta.intent.is_none() {
                meta.intent = offline.intent;
            }
            meta
        }
        Err(e) => {
            eprintln!("[Clipnova AI] Error: {} — falling back to offline", e);
            categorize_offline(content, content_type)
        }
    }
}

// ────────────────────────────────────────────────────────
// Gemini Vision API — OCR and image description
// ────────────────────────────────────────────────────────

/// OCR: Extract text from an image using Gemini Vision API
pub async fn ocr_with_gemini_vision(
    base64_image: &str,
    api_key: &str,
    model: &str,
) -> Result<String, String> {
    // Extract just the base64 data (strip data:image/...;base64, prefix)
    let b64_data = if let Some(pos) = base64_image.find(',') {
        &base64_image[pos + 1..]
    } else {
        base64_image
    };

    // Detect mime type
    let mime_type = if base64_image.contains("data:image/png") {
        "image/png"
    } else if base64_image.contains("data:image/jpeg") || base64_image.contains("data:image/jpg") {
        "image/jpeg"
    } else {
        "image/png"
    };

    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent?key={}",
        model, api_key
    );

    let body = serde_json::json!({
        "contents": [{
            "parts": [
                {
                    "text": "Extract ALL text from this image. Return ONLY the recognized text exactly as it appears, preserving line breaks. If there is no text, respond with exactly: NO_TEXT_FOUND"
                },
                {
                    "inlineData": {
                        "mimeType": mime_type,
                        "data": b64_data
                    }
                }
            ]
        }],
        "generationConfig": {
            "maxOutputTokens": 2000,
            "temperature": 0.1
        }
    });

    let client = reqwest::Client::new();
    let resp = client
        .post(&url)
        .header("Content-Type", "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Gemini Vision request failed: {}", e))?;

    if !resp.status().is_success() {
        let status = resp.status().as_u16();
        let body_text = resp.text().await.unwrap_or_default();
        return Err(format!(
            "Gemini Vision API error: HTTP {} — {}",
            status,
            &body_text[..body_text.len().min(200)]
        ));
    }

    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;
    let text = json["candidates"][0]["content"]["parts"][0]["text"]
        .as_str()
        .unwrap_or("")
        .trim()
        .to_string();
    let text = if text.is_empty() || text == "NO_TEXT_FOUND" {
        IMAGE_OCR_EMPTY_TEXT.to_string()
    } else {
        text
    };

    Ok(text)
}

/// Describe and categorize an image using Gemini Vision API
async fn describe_image_with_vision(
    base64_image: &str,
    api_key: &str,
    model: &str,
) -> Result<AiClipMeta, String> {
    let b64_data = if let Some(pos) = base64_image.find(',') {
        &base64_image[pos + 1..]
    } else {
        base64_image
    };

    let mime_type = if base64_image.contains("data:image/png") {
        "image/png"
    } else {
        "image/jpeg"
    };

    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent?key={}",
        model, api_key
    );

    let prompt = format!(
        "{}\n\nContent type: clipboard image\nDescribe and categorize this image.",
        AI_SYSTEM_PROMPT
    );

    let body = serde_json::json!({
        "contents": [{
            "parts": [
                { "text": prompt },
                {
                    "inlineData": {
                        "mimeType": mime_type,
                        "data": b64_data
                    }
                }
            ]
        }],
        "generationConfig": {
            "maxOutputTokens": 200,
            "temperature": 0.1
        }
    });

    let client = reqwest::Client::new();
    let resp = client
        .post(&url)
        .header("Content-Type", "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Gemini Vision request failed: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!(
            "Gemini Vision API error: HTTP {}",
            resp.status().as_u16()
        ));
    }

    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;
    let text = json["candidates"][0]["content"]["parts"][0]["text"]
        .as_str()
        .unwrap_or("{}");

    parse_ai_response(text)
}

// ────────────────────────────────────────────────────────
// Semantic Search — Embedding Generation
// ────────────────────────────────────────────────────────

/// Generate an embedding vector for the given text using the configured provider.
/// Returns a Vec<f32> or an error.
pub async fn generate_embedding(text: &str, config: &AiConfig) -> Result<Vec<f32>, String> {
    // Truncate to reasonable length for embedding APIs
    let truncated = if text.len() > 8000 {
        &text[..8000]
    } else {
        text
    };

    match config.provider {
        AiProvider::OpenAI => embed_openai(truncated, &config.api_key, None).await,
        AiProvider::Gemini => embed_gemini(truncated, &config.api_key).await,
        AiProvider::Anthropic => {
            // Anthropic doesn't have native embeddings — use Gemini-style text summary as fallback
            // or just error. We'll error gracefully so the caller can skip.
            Err("Anthropic does not support embeddings. Use OpenAI, Gemini, or Ollama.".to_string())
        }
        AiProvider::Groq => Err(
            "Groq does not support embeddings in this cloud route. Use OpenAI, Gemini, or Ollama."
                .to_string(),
        ),
        AiProvider::Ollama => {
            let base = config
                .base_url
                .as_deref()
                .unwrap_or("http://localhost:11434");
            embed_ollama(
                truncated,
                base,
                config.model.as_deref().unwrap_or("nomic-embed-text"),
            )
            .await
        }
    }
}

/// OpenAI Embeddings API
async fn embed_openai(
    text: &str,
    api_key: &str,
    base_url: Option<&str>,
) -> Result<Vec<f32>, String> {
    let url = format!(
        "{}/v1/embeddings",
        base_url.unwrap_or("https://api.openai.com")
    );
    let body = serde_json::json!({
        "model": "text-embedding-3-small",
        "input": text,
    });

    let client = reqwest::Client::new();
    let resp = client
        .post(&url)
        .header("Authorization", format!("Bearer {}", api_key))
        .header("Content-Type", "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Embedding request failed: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!(
            "Embeddings API error: HTTP {}",
            resp.status().as_u16()
        ));
    }

    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;
    let embedding = json["data"][0]["embedding"]
        .as_array()
        .ok_or("No embedding in response")?
        .iter()
        .filter_map(|v| v.as_f64().map(|f| f as f32))
        .collect();
    Ok(embedding)
}

/// Google Gemini Embeddings API
async fn embed_gemini(text: &str, api_key: &str) -> Result<Vec<f32>, String> {
    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent?key={}",
        api_key
    );
    let body = serde_json::json!({
        "content": { "parts": [{ "text": text }] },
    });

    let client = reqwest::Client::new();
    let resp = client
        .post(&url)
        .header("Content-Type", "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Gemini embedding error: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!(
            "Gemini Embedding API error: HTTP {}",
            resp.status().as_u16()
        ));
    }

    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;
    let embedding = json["embedding"]["values"]
        .as_array()
        .ok_or("No embedding in response")?
        .iter()
        .filter_map(|v| v.as_f64().map(|f| f as f32))
        .collect();
    Ok(embedding)
}

/// Ollama Embeddings API (local, free)
async fn embed_ollama(text: &str, base_url: &str, model: &str) -> Result<Vec<f32>, String> {
    let url = format!("{}/api/embeddings", base_url);
    let body = serde_json::json!({
        "model": model,
        "prompt": text,
    });

    let client = reqwest::Client::new();
    let resp = client
        .post(&url)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Ollama embedding error: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!(
            "Ollama Embedding error: HTTP {}",
            resp.status().as_u16()
        ));
    }

    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;
    let embedding = json["embedding"]
        .as_array()
        .ok_or("No embedding in response")?
        .iter()
        .filter_map(|v| v.as_f64().map(|f| f as f32))
        .collect();
    Ok(embedding)
}

// ────────────────────────────────────────────────────────
// Compose AI — Generic text transformation for Compose
// ────────────────────────────────────────────────────────

/// Generic AI text transformation for Compose feature.
/// Takes a system prompt describing what to do and the content to transform.
/// Returns the transformed text as a plain string.
pub async fn compose_ai_transform(
    system_prompt: &str,
    content: &str,
    config: &AiConfig,
) -> Result<String, String> {
    if config.api_key.is_empty() && config.provider != AiProvider::Ollama {
        return Err("AI not configured. Set up an API key in Settings → AI.".to_string());
    }

    let model = config.model.as_deref().unwrap_or(match config.provider {
        AiProvider::OpenAI => "gpt-4o-mini",
        AiProvider::Gemini => "gemini-2.0-flash",
        AiProvider::Anthropic => "claude-3-5-haiku-20241022",
        AiProvider::Groq => "llama-3.3-70b-versatile",
        AiProvider::Ollama => "llama3.2",
    });

    let truncated = &content[..content.len().min(12000)];

    match config.provider {
        AiProvider::OpenAI => {
            compose_call_openai(system_prompt, truncated, &config.api_key, model, None).await
        }
        AiProvider::Gemini => {
            compose_call_gemini(system_prompt, truncated, &config.api_key, model).await
        }
        AiProvider::Anthropic => {
            compose_call_anthropic(system_prompt, truncated, &config.api_key, model).await
        }
        AiProvider::Groq => {
            compose_call_openai(
                system_prompt,
                truncated,
                &config.api_key,
                model,
                Some(groq_base_url(config.base_url.as_deref())),
            )
            .await
        }
        AiProvider::Ollama => {
            let base = config
                .base_url
                .as_deref()
                .unwrap_or("http://localhost:11434");
            compose_call_openai(system_prompt, truncated, "", model, Some(base)).await
        }
    }
}

/// Generic AI text generation using the configured provider.
/// Returns plain text and is intended for route-aware diagnostic or utility flows.
pub async fn generate_text_with_ai(
    prompt: &str,
    max_tokens: u32,
    config: &AiConfig,
) -> Result<String, String> {
    if config.api_key.is_empty() && config.provider != AiProvider::Ollama {
        return Err("AI not configured. Set up an API key in Settings -> AI.".to_string());
    }

    let model = config.model.as_deref().unwrap_or(match config.provider {
        AiProvider::OpenAI => "gpt-4o-mini",
        AiProvider::Gemini => "gemini-2.0-flash",
        AiProvider::Anthropic => "claude-3-5-haiku-20241022",
        AiProvider::Groq => "llama-3.3-70b-versatile",
        AiProvider::Ollama => "llama3.2",
    });

    match config.provider {
        AiProvider::OpenAI => {
            call_openai_raw(prompt, &config.api_key, model, None, max_tokens).await
        }
        AiProvider::Gemini => call_gemini_raw(prompt, &config.api_key, model, max_tokens).await,
        AiProvider::Anthropic => {
            call_anthropic_raw(prompt, &config.api_key, model, max_tokens).await
        }
        AiProvider::Groq => {
            call_openai_raw(
                prompt,
                &config.api_key,
                model,
                Some(groq_base_url(config.base_url.as_deref())),
                max_tokens,
            )
            .await
        }
        AiProvider::Ollama => {
            let base = config
                .base_url
                .as_deref()
                .unwrap_or("http://localhost:11434");
            call_openai_raw(prompt, "", model, Some(base), max_tokens).await
        }
    }
}

async fn compose_call_openai(
    system_prompt: &str,
    content: &str,
    api_key: &str,
    model: &str,
    base_url: Option<&str>,
) -> Result<String, String> {
    let url = format!(
        "{}/v1/chat/completions",
        base_url.unwrap_or("https://api.openai.com")
    );
    let body = serde_json::json!({
        "model": model,
        "messages": [
            { "role": "system", "content": system_prompt },
            { "role": "user", "content": content }
        ],
        "max_tokens": 4000,
        "temperature": 0.3
    });
    let client = reqwest::Client::new();
    let resp = client
        .post(&url)
        .header("Authorization", format!("Bearer {}", api_key))
        .header("Content-Type", "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("AI request failed: {}", e))?;
    if !resp.status().is_success() {
        return Err(format!("AI API error: HTTP {}", resp.status().as_u16()));
    }
    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;
    Ok(json["choices"][0]["message"]["content"]
        .as_str()
        .unwrap_or("")
        .trim()
        .to_string())
}

async fn compose_call_gemini(
    system_prompt: &str,
    content: &str,
    api_key: &str,
    model: &str,
) -> Result<String, String> {
    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent?key={}",
        model, api_key
    );
    let prompt = format!("{}\n\n{}", system_prompt, content);
    let body = serde_json::json!({
        "contents": [{ "parts": [{ "text": prompt }] }],
        "generationConfig": { "maxOutputTokens": 4000, "temperature": 0.3 }
    });
    let client = reqwest::Client::new();
    let resp = client
        .post(&url)
        .header("Content-Type", "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Gemini request failed: {}", e))?;
    if !resp.status().is_success() {
        return Err(format!("Gemini API error: HTTP {}", resp.status().as_u16()));
    }
    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;
    Ok(json["candidates"][0]["content"]["parts"][0]["text"]
        .as_str()
        .unwrap_or("")
        .trim()
        .to_string())
}

async fn compose_call_anthropic(
    system_prompt: &str,
    content: &str,
    api_key: &str,
    model: &str,
) -> Result<String, String> {
    let body = serde_json::json!({
        "model": model,
        "max_tokens": 4000,
        "system": system_prompt,
        "messages": [{ "role": "user", "content": content }]
    });
    let client = reqwest::Client::new();
    let resp = client
        .post("https://api.anthropic.com/v1/messages")
        .header("x-api-key", api_key)
        .header("anthropic-version", "2023-06-01")
        .header("Content-Type", "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Anthropic request failed: {}", e))?;
    if !resp.status().is_success() {
        return Err(format!(
            "Anthropic API error: HTTP {}",
            resp.status().as_u16()
        ));
    }
    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;
    Ok(json["content"][0]["text"]
        .as_str()
        .unwrap_or("")
        .trim()
        .to_string())
}

/// Cosine similarity between two vectors (1.0 = identical, 0.0 = orthogonal, -1.0 = opposite)
pub fn cosine_similarity(a: &[f32], b: &[f32]) -> f32 {
    if a.len() != b.len() || a.is_empty() {
        return 0.0;
    }
    let mut dot = 0.0f32;
    let mut norm_a = 0.0f32;
    let mut norm_b = 0.0f32;
    for i in 0..a.len() {
        dot += a[i] * b[i];
        norm_a += a[i] * a[i];
        norm_b += b[i] * b[i];
    }
    let denom = norm_a.sqrt() * norm_b.sqrt();
    if denom == 0.0 {
        0.0
    } else {
        dot / denom
    }
}

// ────────────────────────────────────────────────────────
// Smart Paste — Content Transformations
// ────────────────────────────────────────────────────────

/// A transform option shown in the Quick Paste submenu
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TransformInfo {
    pub id: String,
    pub name: String,
    pub icon: String,
    pub requires_ai: bool,
}

/// Get available transforms for a given content type
pub fn get_available_transforms(
    content: &str,
    content_type: &str,
    ai_configured: bool,
) -> Vec<TransformInfo> {
    let mut transforms = Vec::new();

    // Universal transforms (no AI needed)
    transforms.push(TransformInfo {
        id: "clean_text".into(),
        name: "Clean Text".into(),
        icon: "🧹".into(),
        requires_ai: false,
    });

    // JSON detection
    let trimmed = content.trim();
    if trimmed.starts_with('{') || trimmed.starts_with('[') {
        transforms.push(TransformInfo {
            id: "format_json".into(),
            name: "Format JSON".into(),
            icon: "📐".into(),
            requires_ai: false,
        });
    }

    // Code transforms
    if content_type == "code" {
        transforms.push(TransformInfo {
            id: "format_code".into(),
            name: "Format Code".into(),
            icon: "⟨⟩".into(),
            requires_ai: false,
        });
    }

    // Text transforms
    if content_type == "text" || content_type == "code" {
        transforms.push(TransformInfo {
            id: "to_uppercase".into(),
            name: "UPPERCASE".into(),
            icon: "🔠".into(),
            requires_ai: false,
        });
        transforms.push(TransformInfo {
            id: "to_lowercase".into(),
            name: "lowercase".into(),
            icon: "🔡".into(),
            requires_ai: false,
        });
    }

    // HTML content
    if content.contains('<') && content.contains('>') {
        transforms.push(TransformInfo {
            id: "strip_html".into(),
            name: "Strip HTML".into(),
            icon: "🏷️".into(),
            requires_ai: false,
        });
    }

    // URL extraction
    if content.contains("http://") || content.contains("https://") {
        transforms.push(TransformInfo {
            id: "extract_urls".into(),
            name: "Extract URLs".into(),
            icon: "🔗".into(),
            requires_ai: false,
        });
    }

    // ──── AI-powered transforms (only if API key is configured) ────
    if ai_configured {
        // Translation (always available for text)
        if content_type != "image" {
            transforms.push(TransformInfo {
                id: "translate_en".into(),
                name: "Translate → English".into(),
                icon: "🇬🇧".into(),
                requires_ai: true,
            });
            transforms.push(TransformInfo {
                id: "translate_ru".into(),
                name: "Перевести → Русский".into(),
                icon: "🇷🇺".into(),
                requires_ai: true,
            });
        }

        // Long text transforms
        if content.len() > 200 && content_type != "image" {
            transforms.push(TransformInfo {
                id: "summarize".into(),
                name: "Summarize".into(),
                icon: "📝".into(),
                requires_ai: true,
            });
        }

        // Grammar fix for text
        if content_type == "text" && content.len() > 10 {
            transforms.push(TransformInfo {
                id: "fix_grammar".into(),
                name: "Fix Grammar".into(),
                icon: "✏️".into(),
                requires_ai: true,
            });
        }

        // Code-specific AI transforms
        if content_type == "code" {
            transforms.push(TransformInfo {
                id: "explain_code".into(),
                name: "Explain Code".into(),
                icon: "💡".into(),
                requires_ai: true,
            });
        }

        // Extract structured data
        if content_type == "text" && content.len() > 30 {
            transforms.push(TransformInfo {
                id: "extract_data".into(),
                name: "Extract Data".into(),
                icon: "📊".into(),
                requires_ai: true,
            });
        }

        // Markdown conversion
        if content_type != "image" && content.len() > 50 {
            transforms.push(TransformInfo {
                id: "to_markdown".into(),
                name: "To Markdown".into(),
                icon: "📄".into(),
                requires_ai: true,
            });
        }
    }

    transforms
}

/// Apply an offline (no-AI) transform
pub fn apply_offline_transform(content: &str, transform_id: &str) -> Result<String, String> {
    match transform_id {
        "clean_text" => {
            // Normalize whitespace, trim, remove invisible characters
            let cleaned: String = content
                .lines()
                .map(|l| l.trim())
                .collect::<Vec<_>>()
                .join("\n")
                .trim()
                .to_string();
            // Collapse multiple blank lines
            let re = regex::Regex::new(r"\n{3,}").unwrap();
            Ok(re.replace_all(&cleaned, "\n\n").to_string())
        }
        "format_json" => match serde_json::from_str::<serde_json::Value>(content.trim()) {
            Ok(val) => serde_json::to_string_pretty(&val).map_err(|e| e.to_string()),
            Err(e) => Err(format!("Invalid JSON: {}", e)),
        },
        "format_code" => {
            // Simple re-indentation: normalize tabs to 4 spaces, trim trailing whitespace
            let formatted: String = content
                .lines()
                .map(|l| l.replace('\t', "    ").trim_end().to_string())
                .collect::<Vec<_>>()
                .join("\n");
            Ok(formatted)
        }
        "to_uppercase" => Ok(content.to_uppercase()),
        "to_lowercase" => Ok(content.to_lowercase()),
        "strip_html" => {
            let re = regex::Regex::new(r"<[^>]+>").unwrap();
            let stripped = re.replace_all(content, "");
            // Decode common HTML entities
            let decoded = stripped
                .replace("&amp;", "&")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&quot;", "\"")
                .replace("&#39;", "'")
                .replace("&nbsp;", " ");
            Ok(decoded.trim().to_string())
        }
        "extract_urls" => {
            let re = regex::Regex::new(r#"https?://[^\s<>"']+"#).unwrap();
            let urls: Vec<&str> = re.find_iter(content).map(|m| m.as_str()).collect();
            if urls.is_empty() {
                Err("No URLs found".to_string())
            } else {
                Ok(urls.join("\n"))
            }
        }
        _ => Err(format!("Unknown offline transform: {}", transform_id)),
    }
}

/// Apply an AI-powered transform using the configured provider
pub async fn transform_with_ai(
    content: &str,
    transform_id: &str,
    config: &AiConfig,
) -> Result<String, String> {
    let prompt = build_transform_prompt(content, transform_id)?;

    // Use the same provider infrastructure as process_clip_with_ai
    let model = config.model.as_deref().unwrap_or(match config.provider {
        AiProvider::OpenAI => "gpt-4o-mini",
        AiProvider::Gemini => "gemini-2.0-flash",
        AiProvider::Anthropic => "claude-3-5-haiku-20241022",
        AiProvider::Groq => "llama-3.3-70b-versatile",
        AiProvider::Ollama => "llama3.2",
    });

    let result = match config.provider {
        AiProvider::OpenAI => call_openai_raw(&prompt, &config.api_key, model, None, 2000).await,
        AiProvider::Gemini => call_gemini_raw(&prompt, &config.api_key, model, 2000).await,
        AiProvider::Anthropic => call_anthropic_raw(&prompt, &config.api_key, model, 2000).await,
        AiProvider::Groq => {
            call_openai_raw(
                &prompt,
                &config.api_key,
                model,
                Some(groq_base_url(config.base_url.as_deref())),
                2000,
            )
            .await
        }
        AiProvider::Ollama => {
            let base = config
                .base_url
                .as_deref()
                .unwrap_or("http://localhost:11434");
            call_openai_raw(&prompt, "", model, Some(base), 2000).await
        }
    };

    result
}

pub(crate) fn build_transform_prompt(content: &str, transform_id: &str) -> Result<String, String> {
    let prompt = match transform_id {
        "translate_en" => format!(
            "Translate the following text to English. Return ONLY the translated text, nothing else.\n\n{}",
            &content[..content.len().min(3000)]
        ),
        "translate_ru" => format!(
            "Translate the following text to Russian. Return ONLY the translated text, nothing else.\n\n{}",
            &content[..content.len().min(3000)]
        ),
        "summarize" => format!(
            "Summarize the following text in 2-3 concise bullet points. Use the same language as the original text. Return ONLY the summary.\n\n{}",
            &content[..content.len().min(4000)]
        ),
        "fix_grammar" => format!(
            "Fix grammar, spelling, and punctuation errors in the following text. Keep the same language and meaning. Return ONLY the corrected text.\n\n{}",
            &content[..content.len().min(3000)]
        ),
        "explain_code" => format!(
            "Add clear, concise comments to explain this code. Return the code with comments added.\n\n```\n{}\n```",
            &content[..content.len().min(3000)]
        ),
        "extract_data" => format!(
            "Extract structured data (emails, phone numbers, dates, names, addresses, amounts) from this text. Format as a clean list. If none found, say 'No structured data found.'\n\n{}",
            &content[..content.len().min(3000)]
        ),
        "to_markdown" => format!(
            "Convert the following content to well-formatted Markdown. Use headers, lists, tables, and code blocks as appropriate. Return ONLY the Markdown.\n\n{}",
            &content[..content.len().min(4000)]
        ),
        other if other.starts_with("translate:") => {
            let lang_code = &other["translate:".len()..];
            let lang_name = crate::commands::translate_language_name(lang_code);
            format!(
                "Auto-detect the source language of the following text and translate it to {}. Return ONLY the translated text, nothing else.\n\n{}",
                lang_name,
                &content[..content.len().min(3000)]
            )
        }
        _ => return Err(format!("Unknown AI transform: {}", transform_id)),
    };
    Ok(prompt)
}

/// Call OpenAI API and return raw text response (not parsed as JSON)
async fn call_openai_raw(
    prompt: &str,
    api_key: &str,
    model: &str,
    base_url: Option<&str>,
    max_tokens: u32,
) -> Result<String, String> {
    let url = format!(
        "{}/v1/chat/completions",
        base_url.unwrap_or("https://api.openai.com")
    );

    let body = serde_json::json!({
        "model": model,
        "messages": [
            { "role": "user", "content": prompt }
        ],
        "max_tokens": max_tokens,
        "temperature": 0.3
    });

    let client = reqwest::Client::new();
    let resp = client
        .post(&url)
        .header("Authorization", format!("Bearer {}", api_key))
        .header("Content-Type", "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("AI request failed: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("AI API error: HTTP {}", resp.status().as_u16()));
    }

    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;
    Ok(json["choices"][0]["message"]["content"]
        .as_str()
        .unwrap_or("")
        .trim()
        .to_string())
}

/// Call Gemini API and return raw text response
async fn call_gemini_raw(
    prompt: &str,
    api_key: &str,
    model: &str,
    max_tokens: u32,
) -> Result<String, String> {
    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent?key={}",
        model, api_key
    );

    let body = serde_json::json!({
        "contents": [{ "parts": [{ "text": prompt }] }],
        "generationConfig": { "maxOutputTokens": max_tokens, "temperature": 0.3 }
    });

    let client = reqwest::Client::new();
    let resp = client
        .post(&url)
        .header("Content-Type", "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Gemini request failed: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Gemini API error: HTTP {}", resp.status().as_u16()));
    }

    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;
    Ok(json["candidates"][0]["content"]["parts"][0]["text"]
        .as_str()
        .unwrap_or("")
        .trim()
        .to_string())
}

/// Call Anthropic API and return raw text response
async fn call_anthropic_raw(
    prompt: &str,
    api_key: &str,
    model: &str,
    max_tokens: u32,
) -> Result<String, String> {
    let body = serde_json::json!({
        "model": model,
        "max_tokens": max_tokens,
        "messages": [{ "role": "user", "content": prompt }]
    });

    let client = reqwest::Client::new();
    let resp = client
        .post("https://api.anthropic.com/v1/messages")
        .header("x-api-key", api_key)
        .header("anthropic-version", "2023-06-01")
        .header("Content-Type", "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Anthropic request failed: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!(
            "Anthropic API error: HTTP {}",
            resp.status().as_u16()
        ));
    }

    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;
    Ok(json["content"][0]["text"]
        .as_str()
        .unwrap_or("")
        .trim()
        .to_string())
}

#[cfg(test)]
mod tests {
    use super::{
        generate_text_with_ai, provider_supports_task, AiConfig, AiProvider, AiTaskCapability,
    };

    #[test]
    fn generate_text_requires_ai_configuration_for_cloud_providers() {
        let runtime = tokio::runtime::Runtime::new().expect("runtime");
        let error = runtime
            .block_on(generate_text_with_ai("hello", 64, &AiConfig::default()))
            .expect_err("cloud providers without config should fail early");
        assert_eq!(
            error,
            "AI not configured. Set up an API key in Settings -> AI."
        );
    }

    #[test]
    fn ai_provider_serializes_lowercase_and_keeps_legacy_aliases() {
        let serialized = serde_json::to_string(&AiProvider::Groq).expect("serialize provider");
        assert_eq!(serialized, "\"groq\"");

        let legacy = serde_json::from_str::<AiProvider>("\"OpenAI\"").expect("legacy provider");
        assert_eq!(legacy, AiProvider::OpenAI);
    }

    #[test]
    fn groq_is_generation_only_provider() {
        assert!(provider_supports_task(
            &AiProvider::Groq,
            AiTaskCapability::Generation
        ));
        assert!(!provider_supports_task(
            &AiProvider::Groq,
            AiTaskCapability::Embedding
        ));
        assert!(!provider_supports_task(&AiProvider::Groq, AiTaskCapability::Ocr));
    }
}
