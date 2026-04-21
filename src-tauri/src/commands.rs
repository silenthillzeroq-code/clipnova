use crate::database::Database;
use std::sync::{Arc, Mutex};
use tauri::{Emitter, Manager, State};

pub(crate) type Db<'a> = State<'a, Arc<Database>>;
pub(crate) type LocalAiRuntime<'a> =
    State<'a, Mutex<crate::local_ai_runtime::LocalAiRuntimeManager>>;
pub(crate) type LocalAiModels<'a> = State<'a, Mutex<crate::local_ai_models::LocalAiModelManager>>;
pub(crate) type LocalAiRuntimePackages<'a> =
    State<'a, Mutex<crate::local_ai_runtime_packages::LocalAiRuntimePackageManager>>;
pub(crate) type LocalAiQueue<'a> = State<'a, crate::local_ai_queue::LocalAiQueueManager>;
pub(crate) type ImageOcrQueue<'a> = State<'a, crate::image_ocr_queue::ImageOcrQueueManager>;
pub(crate) type LocalAiBenchmark<'a> =
    State<'a, Mutex<crate::local_ai_benchmark::LocalAiBenchmarkManager>>;

pub mod file_browser;
pub mod screen;
pub mod tools;
pub mod web_viewer;

fn compute_local_ai_setup_plan(
    app: &tauri::AppHandle,
    config: Option<crate::local_ai::LocalAiConfig>,
    runtime: &LocalAiRuntime<'_>,
    models: &LocalAiModels<'_>,
    runtimes: &LocalAiRuntimePackages<'_>,
) -> Result<crate::local_ai::LocalAiSetupPlan, String> {
    let runtime_snapshot = crate::local_ai_runtime::runtime_snapshot(runtime);
    let runtime_catalog = {
        let mut runtimes = runtimes
            .lock()
            .map_err(|_| "Local AI runtime packages lock poisoned".to_string())?;
        runtimes.get_catalog(app)?
    };
    let model_catalog = {
        let mut models = models
            .lock()
            .map_err(|_| "Local AI models lock poisoned".to_string())?;
        models.get_catalog(app)?
    };

    crate::local_ai::get_setup_plan(
        app,
        config,
        runtime_snapshot,
        runtime_catalog,
        model_catalog,
    )
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum AiAvailabilityTaskKind {
    Generation,
    Embedding,
}

fn cloud_provider_supports_task(
    cloud_config: &crate::ai::AiConfig,
    kind: AiAvailabilityTaskKind,
) -> bool {
    let capability = match kind {
        AiAvailabilityTaskKind::Generation => crate::ai::AiTaskCapability::Generation,
        AiAvailabilityTaskKind::Embedding => crate::ai::AiTaskCapability::Embedding,
    };
    crate::ai::provider_supports_task(&cloud_config.provider, capability)
}

fn cloud_ai_configured(config: &crate::ai::AiConfig) -> bool {
    !config.api_key.is_empty() || config.provider == crate::ai::AiProvider::Ollama
}

fn local_ai_route_ready(
    app: &tauri::AppHandle,
    kind: AiAvailabilityTaskKind,
    runtime: &LocalAiRuntime<'_>,
    models: &LocalAiModels<'_>,
    runtimes: &LocalAiRuntimePackages<'_>,
) -> bool {
    let Ok(config) = crate::local_ai::load_config_for_app(app) else {
        return false;
    };

    if config.safe_mode
        || !matches!(
            config.mode,
            crate::local_ai::LocalAiMode::LocalOnly | crate::local_ai::LocalAiMode::Hybrid
        )
    {
        return false;
    }

    let Ok(plan) = compute_local_ai_setup_plan(app, Some(config), runtime, models, runtimes) else {
        return false;
    };

    if !plan.runtime_ready {
        return false;
    }

    match kind {
        AiAvailabilityTaskKind::Generation => plan.generation_ready,
        AiAvailabilityTaskKind::Embedding => plan.embedding_ready,
    }
}

pub(crate) fn any_ai_route_available(
    app: &tauri::AppHandle,
    cloud_config: &crate::ai::AiConfig,
    kind: AiAvailabilityTaskKind,
    privacy_sensitive: bool,
    runtime: &LocalAiRuntime<'_>,
    models: &LocalAiModels<'_>,
    runtimes: &LocalAiRuntimePackages<'_>,
) -> bool {
    if local_ai_route_ready(app, kind, runtime, models, runtimes) {
        return true;
    }

    let local_config = crate::local_ai::load_config_for_app(app).ok();
    cloud_route_allowed(local_config.as_ref(), cloud_config, kind, privacy_sensitive)
}

fn cloud_route_allowed(
    local_config: Option<&crate::local_ai::LocalAiConfig>,
    cloud_config: &crate::ai::AiConfig,
    kind: AiAvailabilityTaskKind,
    privacy_sensitive: bool,
) -> bool {
    if !cloud_ai_configured(cloud_config) {
        return false;
    }

    if !cloud_provider_supports_task(cloud_config, kind) {
        return false;
    }

    let Some(config) = local_config else {
        return !privacy_sensitive;
    };

    if !matches!(
        config.mode,
        crate::local_ai::LocalAiMode::CloudOnly | crate::local_ai::LocalAiMode::Hybrid
    ) {
        return false;
    }

    match config.sensitive_policy {
        crate::local_ai::SensitiveDataPolicy::AllowCloud => true,
        crate::local_ai::SensitiveDataPolicy::NeverSend => !privacy_sensitive,
        crate::local_ai::SensitiveDataPolicy::AskEveryTime => false,
    }
}

fn parse_generated_snippet_response(
    response: &str,
    fallback_content: &str,
) -> (String, String, String) {
    let lines: Vec<&str> = response.trim().lines().collect();
    if lines.len() >= 3 {
        let title = lines[0].trim();
        let category = lines[1].trim();
        let body = lines[2..].join("\n").trim().to_string();
        if !title.is_empty() && !category.is_empty() && !body.is_empty() {
            return (title.to_string(), body, category.to_string());
        }
    }

    (
        "Snippet".to_string(),
        fallback_content.to_string(),
        "General".to_string(),
    )
}

fn metadata_snippet_fallback(clip: &crate::database::Clip) -> Option<String> {
    let mut lines = Vec::new();

    for value in [
        clip.ai_summary.as_deref(),
        clip.source_title.as_deref(),
        clip.source_url.as_deref(),
        clip.file_name.as_deref(),
    ] {
        let Some(text) = value.map(str::trim).filter(|value| !value.is_empty()) else {
            continue;
        };
        if !lines.iter().any(|existing: &String| existing == text) {
            lines.push(text.to_string());
        }
    }

    if lines.is_empty() {
        None
    } else {
        Some(lines.join("\n"))
    }
}

fn clip_snippet_source_text(clip: &crate::database::Clip) -> Option<String> {
    if clip.content_type == "image" {
        return metadata_snippet_fallback(clip);
    }

    let trimmed = clip.content.trim();
    if !trimmed.is_empty() {
        Some(trimmed.to_string())
    } else {
        metadata_snippet_fallback(clip)
    }
}

fn collect_snippet_source_content(clips: &[crate::database::Clip]) -> Option<String> {
    let parts = clips
        .iter()
        .filter_map(clip_snippet_source_text)
        .collect::<Vec<_>>();

    if parts.is_empty() {
        None
    } else {
        Some(parts.join("\n---\n"))
    }
}

fn related_clip_embedding_input(clip: &crate::database::Clip) -> Option<String> {
    if !clip_embedding_candidate(&clip.content_type, &clip.content) {
        return None;
    }

    let trimmed = clip.content.trim();
    if trimmed.is_empty() {
        return None;
    }

    let text = if trimmed.len() > 2000 {
        trimmed[..2000].to_string()
    } else {
        trimmed.to_string()
    };

    Some(text)
}

fn score_related_clip(
    source: &crate::database::Clip,
    candidate: &crate::database::Clip,
    semantic_similarity: Option<f32>,
) -> f64 {
    let mut score = 0.0f64;

    if let Some(similarity) = semantic_similarity {
        if similarity > 0.4 {
            score += similarity as f64 * 50.0;
        }
    }

    if let (Some(ref url_a), Some(ref url_b)) = (&source.source_url, &candidate.source_url) {
        if !url_a.is_empty() && url_a == url_b {
            score += 30.0;
        }
    }

    if let (Some(ref app_a), Some(ref app_b)) = (&source.source_app, &candidate.source_app) {
        if !app_a.is_empty() && app_a == app_b {
            score += 10.0;
        }
    }

    if let (Some(ref cat_a), Some(ref cat_b)) = (&source.ai_category, &candidate.ai_category) {
        if !cat_a.is_empty() && cat_a == cat_b {
            score += 15.0;
        }
    }

    if !source.tags.is_empty() && !candidate.tags.is_empty() {
        let shared = source
            .tags
            .iter()
            .filter(|tag| candidate.tags.contains(tag))
            .count();
        score += shared as f64 * 8.0;
    }

    let time_diff_min = ((source.created_at - candidate.created_at).abs() as f64) / 60000.0;
    if time_diff_min < 5.0 {
        score += 15.0 * (1.0 - time_diff_min / 5.0);
    }

    score
}

#[tauri::command]
pub fn get_clips(
    db: Db,
    limit: Option<i64>,
    offset: Option<i64>,
    content_type: Option<String>,
) -> Result<Vec<crate::database::Clip>, String> {
    db.get_clips(limit.unwrap_or(50), offset.unwrap_or(0), content_type)
}

#[tauri::command]
pub fn get_clips_by_source_file(
    db: Db,
    file_name: Option<String>,
    file_path: Option<String>,
    limit: Option<i64>,
    offset: Option<i64>,
) -> Result<Vec<crate::database::Clip>, String> {
    db.get_clips_by_source_file(
        file_name.as_deref(),
        file_path.as_deref(),
        limit.unwrap_or(200),
        offset.unwrap_or(0),
    )
}

#[tauri::command]
pub fn search_clips_by_source_file(
    db: Db,
    term: String,
    limit: Option<i64>,
) -> Result<Vec<crate::database::Clip>, String> {
    db.search_clips_by_source_file(&term, limit.unwrap_or(1000))
}

#[tauri::command]
pub fn search_clips(
    db: Db,
    query: String,
    limit: Option<i64>,
) -> Result<Vec<crate::database::Clip>, String> {
    db.search_clips(&query, limit.unwrap_or(20))
}

/// Search result with highlighted snippet for UI display
#[derive(serde::Serialize)]
pub struct SearchResult {
    #[serde(flatten)]
    pub clip: crate::database::Clip,
    pub snippet: Option<String>,
}

#[tauri::command]
pub fn search_clips_highlighted(
    db: Db,
    query: String,
    limit: Option<i64>,
) -> Result<Vec<SearchResult>, String> {
    let results = db.search_clips_highlighted(&query, limit.unwrap_or(50))?;
    Ok(results
        .into_iter()
        .map(|(clip, snippet)| SearchResult { clip, snippet })
        .collect())
}

/// Predictive paste sorting — returns clips ranked by contextual relevance
#[tauri::command]
pub fn get_clips_predictive(
    active_app: Option<String>,
    db: Db,
) -> Result<Vec<crate::database::Clip>, String> {
    let clips = db.get_clips(30, 0, None)?;
    let now = chrono::Utc::now().timestamp_millis();
    let active = active_app.unwrap_or_default().to_lowercase();

    // Determine what kind of app context we're in
    let context = detect_app_context(&active);

    // Score and sort
    let mut scored: Vec<(f64, usize)> = clips
        .iter()
        .enumerate()
        .map(|(i, clip)| {
            let mut score = 0.0f64;

            // 1. Recency boost (exponential decay — last 5 min = highest)
            let age_ms = (now - clip.created_at).max(0) as f64;
            let age_min = age_ms / 60000.0;
            score += 50.0 * (-age_min / 30.0_f64).exp(); // Half-life ~30 min

            // 2. Pinned/Favorite boost
            if clip.pinned {
                score += 25.0;
            }
            if clip.favorited {
                score += 15.0;
            }

            // 3. App affinity — same source app gets a big boost
            if let Some(ref src_app) = clip.source_app {
                let src = src_app.to_lowercase();
                if src == active {
                    score += 20.0;
                }
                // Exact match
                else if detect_app_context(&src) == context && context != AppContext::Unknown {
                    score += 10.0; // Same context category
                }
            }

            // 4. Content type affinity based on context
            match context {
                AppContext::Code => {
                    if clip.content_type == "code" {
                        score += 15.0;
                    }
                    if clip.ai_category.as_deref() == Some("Development") {
                        score += 10.0;
                    }
                }
                AppContext::Browser => {
                    if clip.content_type == "link" {
                        score += 12.0;
                    }
                    if matches!(
                        clip.ai_category.as_deref(),
                        Some("Web") | Some("Documentation") | Some("Research")
                    ) {
                        score += 8.0;
                    }
                }
                AppContext::Messaging => {
                    if clip.content_type == "text" && clip.content.len() < 500 {
                        score += 10.0;
                    }
                    if matches!(
                        clip.ai_category.as_deref(),
                        Some("Communication") | Some("Social") | Some("Contact")
                    ) {
                        score += 8.0;
                    }
                }
                AppContext::Design => {
                    if clip.content_type == "image" {
                        score += 15.0;
                    }
                    if clip.ai_category.as_deref() == Some("Design") {
                        score += 10.0;
                    }
                }
                AppContext::Office => {
                    if clip.content_type == "text" && clip.content.len() > 100 {
                        score += 8.0;
                    }
                    if matches!(
                        clip.ai_category.as_deref(),
                        Some("Article") | Some("Note") | Some("Finance")
                    ) {
                        score += 8.0;
                    }
                }
                AppContext::Unknown => {} // No context boost
            }

            (score, i)
        })
        .collect();

    // Sort descending by score
    scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));

    // Re-order clips by score (collect indices, then extract)
    let top_indices: Vec<usize> = scored.into_iter().take(15).map(|(_, i)| i).collect();
    let result: Vec<crate::database::Clip> = top_indices
        .into_iter()
        .filter_map(|i| clips.get(i).cloned())
        .collect();

    Ok(result)
}

#[derive(Debug, PartialEq)]
enum AppContext {
    Code,
    Browser,
    Messaging,
    Design,
    Office,
    Unknown,
}

fn detect_app_context(app_name: &str) -> AppContext {
    let a = app_name.to_lowercase();
    // Code editors & IDEs
    if a.contains("code")
        || a.contains("visual studio")
        || a.contains("intellij")
        || a.contains("pycharm")
        || a.contains("webstorm")
        || a.contains("sublime")
        || a.contains("vim")
        || a.contains("nvim")
        || a.contains("cursor")
        || a.contains("rider")
        || a.contains("clion")
        || a.contains("datagrip")
        || a.contains("terminal")
        || a.contains("powershell")
        || a.contains("cmd")
        || a.contains("warp")
        || a.contains("alacritty")
        || a.contains("windowsterminal")
    {
        AppContext::Code
    }
    // Browsers
    else if a.contains("chrome")
        || a.contains("firefox")
        || a.contains("edge")
        || a.contains("brave")
        || a.contains("opera")
        || a.contains("safari")
        || a.contains("vivaldi")
        || a.contains("arc")
        || a.contains("browser")
    {
        AppContext::Browser
    }
    // Messaging
    else if a.contains("telegram")
        || a.contains("discord")
        || a.contains("slack")
        || a.contains("teams")
        || a.contains("whatsapp")
        || a.contains("signal")
        || a.contains("skype")
        || a.contains("viber")
    {
        AppContext::Messaging
    }
    // Design tools
    else if a.contains("figma")
        || a.contains("photoshop")
        || a.contains("illustrator")
        || a.contains("sketch")
        || a.contains("canva")
        || a.contains("gimp")
        || a.contains("inkscape")
        || a.contains("blender")
    {
        AppContext::Design
    }
    // Office
    else if a.contains("word")
        || a.contains("excel")
        || a.contains("powerpoint")
        || a.contains("notion")
        || a.contains("obsidian")
        || a.contains("onenote")
        || a.contains("docs")
        || a.contains("sheets")
        || a.contains("notepad")
    {
        AppContext::Office
    } else {
        AppContext::Unknown
    }
}

#[tauri::command]
pub fn delete_clip(db: Db, id: String) -> Result<(), String> {
    // Clean up image files from disk if this is an image clip
    if let Ok(clip) = db.get_clip_by_id(&id) {
        if clip.content.starts_with("file://") {
            let images_dir = db.app_data_dir.join("images");
            let clip_file_id = clip.content.strip_prefix("file://").unwrap_or(&id);
            let _ = std::fs::remove_file(images_dir.join(format!("{}.png", clip_file_id)));
            let _ = std::fs::remove_file(images_dir.join(format!("{}_thumb.png", clip_file_id)));
            // Also remove edited image files if they exist
            let _ = std::fs::remove_file(images_dir.join(format!("{}_edited.png", clip_file_id)));
            let _ =
                std::fs::remove_file(images_dir.join(format!("{}_edited_thumb.png", clip_file_id)));
        }
    }
    db.delete_clip(&id)
}

#[tauri::command]
pub fn toggle_pin(db: Db, id: String) -> Result<crate::database::Clip, String> {
    db.toggle_pin(&id)
}

#[tauri::command]
pub fn toggle_favorite(db: Db, id: String) -> Result<crate::database::Clip, String> {
    db.toggle_favorite(&id)
}

#[tauri::command]
pub fn toggle_privacy(db: Db, id: String) -> Result<crate::database::Clip, String> {
    db.toggle_privacy(&id)
}

#[tauri::command]
pub fn update_tags(db: Db, id: String, tags: Vec<String>) -> Result<crate::database::Clip, String> {
    db.update_tags(&id, tags)
}

#[tauri::command]
pub fn update_clip_content(
    db: Db,
    id: String,
    content: String,
) -> Result<crate::database::Clip, String> {
    db.update_clip_content(&id, &content)
}

#[tauri::command]
pub fn clear_history(db: Db, before_timestamp: Option<i64>) -> Result<(), String> {
    db.clear_history(before_timestamp)
}

#[tauri::command]
pub fn get_stats(db: Db) -> Result<crate::database::ClipStats, String> {
    db.get_stats()
}

#[tauri::command]
pub fn cleanup_old_clips(db: Db, days: i64) -> Result<i64, String> {
    db.cleanup_old_clips(days)
}

#[tauri::command]
pub fn validate_ai_key(
    provider: String,
    api_key: String,
    base_url: Option<String>,
) -> Result<crate::ai::ValidationResult, String> {
    let rt = tokio::runtime::Runtime::new().map_err(|e| e.to_string())?;
    let result = rt.block_on(crate::ai::validate_and_list_models(
        &provider,
        &api_key,
        base_url.as_deref(),
    ));
    Ok(result)
}

#[tauri::command]
pub fn find_duplicates(db: Db) -> Result<Vec<crate::database::Clip>, String> {
    db.find_duplicates()
}

#[tauri::command]
pub fn get_insights(db: Db) -> Result<Vec<(String, i64)>, String> {
    db.get_insights()
}

// ──── Collections IPC ────

#[derive(serde::Serialize)]
pub struct CollectionInfo {
    pub id: String,
    pub name: String,
    pub icon: String,
    pub clip_count: i64,
}

#[tauri::command]
pub fn list_collections(db: Db) -> Result<Vec<CollectionInfo>, String> {
    let rows = db.list_collections()?;
    Ok(rows
        .into_iter()
        .map(|(id, name, icon, cnt)| CollectionInfo {
            id,
            name,
            icon,
            clip_count: cnt,
        })
        .collect())
}

#[tauri::command]
pub fn create_collection(name: String, icon: Option<String>, db: Db) -> Result<String, String> {
    db.create_collection(&name, &icon.unwrap_or_default())
}

#[tauri::command]
pub fn delete_collection(id: String, db: Db) -> Result<(), String> {
    db.delete_collection(&id)
}

#[tauri::command]
pub fn add_clip_to_collection(
    collection_id: String,
    clip_id: String,
    db: Db,
) -> Result<(), String> {
    db.add_clip_to_collection(&collection_id, &clip_id)
}

#[tauri::command]
pub fn get_collection_clips(
    collection_id: String,
    db: Db,
) -> Result<Vec<crate::database::Clip>, String> {
    db.get_collection_clips(&collection_id)
}

#[tauri::command]
pub fn remove_clip_from_collection(
    collection_id: String,
    clip_id: String,
    db: Db,
) -> Result<(), String> {
    db.remove_clip_from_collection(&collection_id, &clip_id)
}

#[tauri::command]
pub fn rename_collection(id: String, name: String, db: Db) -> Result<(), String> {
    db.rename_collection(&id, &name)
}

#[tauri::command]
pub fn update_collection_icon(id: String, icon: String, db: Db) -> Result<(), String> {
    db.update_collection_icon(&id, &icon)
}

// ──── AI Config IPC ────

#[tauri::command]
pub fn save_ai_config(
    provider: String,
    api_key: String,
    model: Option<String>,
    base_url: Option<String>,
    auto_categorize: bool,
    auto_summary: bool,
    app: tauri::AppHandle,
) -> Result<(), String> {
    let prov = match provider.to_lowercase().as_str() {
        "openai" => crate::ai::AiProvider::OpenAI,
        "gemini" => crate::ai::AiProvider::Gemini,
        "anthropic" => crate::ai::AiProvider::Anthropic,
        "groq" => crate::ai::AiProvider::Groq,
        "ollama" => crate::ai::AiProvider::Ollama,
        _ => return Err(format!("Unknown provider: {}", provider)),
    };

    let config = crate::ai::AiConfig {
        provider: prov,
        api_key,
        auto_categorize,
        auto_summary,
        model,
        base_url,
    };

    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    crate::ai::save_config(&config, &dir)
}

#[tauri::command]
pub fn load_ai_config(app: tauri::AppHandle) -> Result<crate::ai::AiConfig, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    Ok(crate::ai::load_config(&dir))
}

#[tauri::command]
pub fn save_local_ai_config(
    config: crate::local_ai::LocalAiConfig,
    app: tauri::AppHandle,
) -> Result<(), String> {
    let dir = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
    crate::local_ai::save_config(&config, &dir)
}

#[tauri::command]
pub fn load_local_ai_config(
    app: tauri::AppHandle,
) -> Result<crate::local_ai::LocalAiConfig, String> {
    crate::local_ai::load_config_for_app(&app)
}

#[tauri::command]
pub fn get_local_ai_status(
    app: tauri::AppHandle,
    runtime: LocalAiRuntime<'_>,
) -> Result<crate::local_ai::LocalAiStatus, String> {
    crate::local_ai::get_status(&app, crate::local_ai_runtime::runtime_snapshot(&runtime))
}

#[tauri::command]
pub fn get_local_ai_setup_plan(
    app: tauri::AppHandle,
    config: Option<crate::local_ai::LocalAiConfig>,
    runtime: LocalAiRuntime<'_>,
    models: LocalAiModels<'_>,
    runtimes: LocalAiRuntimePackages<'_>,
) -> Result<crate::local_ai::LocalAiSetupPlan, String> {
    compute_local_ai_setup_plan(&app, config, &runtime, &models, &runtimes)
}

#[tauri::command]
pub fn advance_local_ai_setup(
    app: tauri::AppHandle,
    config: Option<crate::local_ai::LocalAiConfig>,
    runtime: LocalAiRuntime<'_>,
    models: LocalAiModels<'_>,
    runtimes: LocalAiRuntimePackages<'_>,
) -> Result<crate::local_ai::LocalAiSetupAdvanceResult, String> {
    let resolved_config = config.unwrap_or(crate::local_ai::load_config_for_app(&app)?);
    let orchestration =
        crate::local_ai::start_setup_orchestration_for_app(&app, resolved_config.clone())?;
    let plan =
        compute_local_ai_setup_plan(&app, Some(resolved_config), &runtime, &models, &runtimes)?;
    let action = orchestration.current_action.unwrap_or(plan.next_action);

    Ok(crate::local_ai::LocalAiSetupAdvanceResult {
        action,
        plan,
        orchestration,
    })
}

#[tauri::command]
pub fn cancel_local_ai_setup(
    app: tauri::AppHandle,
) -> Result<crate::local_ai::LocalAiSetupOrchestrationStatus, String> {
    crate::local_ai::cancel_setup_orchestration_for_app(&app)
}

#[tauri::command]
pub fn probe_local_ai_hardware(
    _app: tauri::AppHandle,
) -> Result<crate::local_ai::LocalAiHardwareProbe, String> {
    crate::local_ai::probe_hardware_refresh()
}

#[tauri::command]
pub fn list_local_ai_profiles() -> Result<Vec<crate::local_ai::LocalAiProfile>, String> {
    Ok(crate::local_ai::builtin_profiles())
}

#[tauri::command]
pub fn clear_local_ai_benchmark_cache(app: tauri::AppHandle) -> Result<(), String> {
    let dir = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
    crate::local_ai::clear_benchmark_cache(&dir)?;
    crate::local_ai::clear_hardware_probe_cache();
    Ok(())
}

#[tauri::command]
pub fn get_local_ai_benchmark_status(
    benchmark: LocalAiBenchmark<'_>,
) -> Result<crate::local_ai_benchmark::LocalAiBenchmarkRunStatus, String> {
    let mut benchmark = benchmark
        .lock()
        .map_err(|_| "Local AI benchmark lock poisoned".to_string())?;
    Ok(benchmark.current_status())
}

#[tauri::command]
pub fn run_local_ai_benchmark(
    app: tauri::AppHandle,
    generation_model_path: Option<String>,
    embedding_model_path: Option<String>,
    benchmark: LocalAiBenchmark<'_>,
) -> Result<crate::local_ai_benchmark::LocalAiBenchmarkRunStatus, String> {
    let mut benchmark = benchmark
        .lock()
        .map_err(|_| "Local AI benchmark lock poisoned".to_string())?;
    benchmark.start_benchmark(&app, generation_model_path, embedding_model_path)
}

#[tauri::command]
pub fn cancel_local_ai_benchmark(
    benchmark: LocalAiBenchmark<'_>,
) -> Result<crate::local_ai_benchmark::LocalAiBenchmarkRunStatus, String> {
    let mut benchmark = benchmark
        .lock()
        .map_err(|_| "Local AI benchmark lock poisoned".to_string())?;
    benchmark.cancel_benchmark()
}

#[tauri::command]
pub fn reset_local_ai_safe_mode(
    app: tauri::AppHandle,
) -> Result<crate::local_ai::LocalAiConfig, String> {
    crate::local_ai::reset_safe_mode_for_app(&app)
}

#[tauri::command]
pub fn get_local_ai_runtime_status(
    runtime: LocalAiRuntime<'_>,
) -> Result<crate::local_ai::LocalAiRuntimeStatus, String> {
    Ok(crate::local_ai_runtime::runtime_snapshot(&runtime))
}

#[tauri::command]
pub fn get_local_ai_queue_status(
    queue: LocalAiQueue<'_>,
) -> Result<crate::local_ai_queue::LocalAiQueueStatus, String> {
    Ok(queue.snapshot())
}

#[tauri::command]
pub fn cancel_local_ai_queue_job(
    job_id: String,
    queue: LocalAiQueue<'_>,
) -> Result<crate::local_ai_queue::LocalAiQueueStatus, String> {
    queue.cancel_job(&job_id)
}

#[tauri::command]
pub fn clear_local_ai_queue(
    queue: LocalAiQueue<'_>,
) -> Result<crate::local_ai_queue::LocalAiQueueStatus, String> {
    queue.clear_jobs()
}

#[tauri::command]
pub fn get_local_ai_runtime_catalog(
    app: tauri::AppHandle,
    runtimes: LocalAiRuntimePackages<'_>,
) -> Result<crate::local_ai_runtime_packages::LocalAiRuntimeCatalog, String> {
    let mut runtimes = runtimes
        .lock()
        .map_err(|_| "Local AI runtime packages lock poisoned".to_string())?;
    runtimes.get_catalog(&app)
}

#[tauri::command]
pub fn get_local_ai_runtime_download_status(
    runtimes: LocalAiRuntimePackages<'_>,
) -> Result<crate::local_ai_runtime_packages::LocalAiRuntimeDownloadStatus, String> {
    let runtimes = runtimes
        .lock()
        .map_err(|_| "Local AI runtime packages lock poisoned".to_string())?;
    Ok(runtimes.current_status())
}

#[tauri::command]
pub fn download_local_ai_runtime(
    app: tauri::AppHandle,
    runtime_id: String,
    runtimes: LocalAiRuntimePackages<'_>,
) -> Result<crate::local_ai_runtime_packages::LocalAiRuntimeDownloadStatus, String> {
    let mut runtimes = runtimes
        .lock()
        .map_err(|_| "Local AI runtime packages lock poisoned".to_string())?;
    runtimes.start_download(&app, &runtime_id)
}

#[tauri::command]
pub fn cancel_local_ai_runtime_download(
    runtimes: LocalAiRuntimePackages<'_>,
) -> Result<crate::local_ai_runtime_packages::LocalAiRuntimeDownloadStatus, String> {
    let mut runtimes = runtimes
        .lock()
        .map_err(|_| "Local AI runtime packages lock poisoned".to_string())?;
    runtimes.cancel_download()
}

#[tauri::command]
pub fn activate_local_ai_runtime(
    app: tauri::AppHandle,
    runtime_id: String,
    runtimes: LocalAiRuntimePackages<'_>,
    runtime: LocalAiRuntime<'_>,
) -> Result<crate::local_ai_runtime_packages::LocalAiRuntimeCatalog, String> {
    let snapshot = crate::local_ai_runtime::runtime_snapshot(&runtime);
    if snapshot.generation.pid.is_some() || snapshot.embedding.pid.is_some() {
        return Err("Stop local AI lanes before switching the active runtime".to_string());
    }

    let mut runtimes = runtimes
        .lock()
        .map_err(|_| "Local AI runtime packages lock poisoned".to_string())?;
    runtimes.activate_runtime(&app, &runtime_id)?;
    runtimes.get_catalog(&app)
}

#[tauri::command]
pub fn delete_local_ai_runtime(
    app: tauri::AppHandle,
    runtime_id: String,
    runtimes: LocalAiRuntimePackages<'_>,
    runtime: LocalAiRuntime<'_>,
) -> Result<(), String> {
    let snapshot = crate::local_ai_runtime::runtime_snapshot(&runtime);
    if snapshot.generation.pid.is_some() || snapshot.embedding.pid.is_some() {
        return Err("Stop local AI lanes before deleting a runtime".to_string());
    }

    let mut runtimes = runtimes
        .lock()
        .map_err(|_| "Local AI runtime packages lock poisoned".to_string())?;
    runtimes.delete_runtime(&app, &runtime_id)
}

#[tauri::command]
pub fn get_local_ai_model_catalog(
    app: tauri::AppHandle,
    models: LocalAiModels<'_>,
) -> Result<crate::local_ai_models::LocalAiModelCatalog, String> {
    let mut models = models
        .lock()
        .map_err(|_| "Local AI models lock poisoned".to_string())?;
    models.get_catalog(&app)
}

#[tauri::command]
pub fn get_local_ai_model_download_status(
    models: LocalAiModels<'_>,
) -> Result<crate::local_ai_models::LocalAiModelDownloadStatus, String> {
    let models = models
        .lock()
        .map_err(|_| "Local AI models lock poisoned".to_string())?;
    Ok(models.current_status())
}

#[tauri::command]
pub fn download_local_ai_model(
    app: tauri::AppHandle,
    model_id: String,
    accept_license: bool,
    models: LocalAiModels<'_>,
) -> Result<crate::local_ai_models::LocalAiModelDownloadStatus, String> {
    let mut models = models
        .lock()
        .map_err(|_| "Local AI models lock poisoned".to_string())?;
    models.start_download(&app, &model_id, accept_license)
}

#[tauri::command]
pub fn cancel_local_ai_model_download(
    models: LocalAiModels<'_>,
) -> Result<crate::local_ai_models::LocalAiModelDownloadStatus, String> {
    let mut models = models
        .lock()
        .map_err(|_| "Local AI models lock poisoned".to_string())?;
    models.cancel_download()
}

#[tauri::command]
pub fn delete_local_ai_model(
    app: tauri::AppHandle,
    model_id: String,
    models: LocalAiModels<'_>,
    runtime: LocalAiRuntime<'_>,
) -> Result<(), String> {
    let installed_path = crate::local_ai_models::installed_model_path(&app, &model_id)?;
    if let Some(installed_path) = installed_path {
        let snapshot = crate::local_ai_runtime::runtime_snapshot(&runtime);
        let installed_display = installed_path.display().to_string();
        let loaded_path_matches = snapshot.generation.loaded_model_path.as_deref()
            == Some(installed_display.as_str())
            || snapshot.embedding.loaded_model_path.as_deref() == Some(installed_display.as_str());
        if loaded_path_matches {
            return Err("Unload the model before deleting it".to_string());
        }
    }

    let mut models = models
        .lock()
        .map_err(|_| "Local AI models lock poisoned".to_string())?;
    models.delete_model(&app, &model_id)?;
    crate::local_ai::clear_model_override_for_app(&app, &model_id)?;
    Ok(())
}

#[tauri::command]
pub fn local_ai_start_lane(
    lane: crate::local_ai::LocalAiLaneId,
    runtime: LocalAiRuntime<'_>,
    app: tauri::AppHandle,
) -> Result<crate::local_ai::LocalAiRuntimeStatus, String> {
    let mut runtime = runtime
        .lock()
        .map_err(|_| "Local AI runtime lock poisoned".to_string())?;
    runtime.start_lane(&app, lane)
}

#[tauri::command]
pub fn local_ai_ping_lane(
    lane: crate::local_ai::LocalAiLaneId,
    runtime: LocalAiRuntime<'_>,
    app: tauri::AppHandle,
) -> Result<crate::local_ai::LocalAiRuntimeStatus, String> {
    let mut runtime = runtime
        .lock()
        .map_err(|_| "Local AI runtime lock poisoned".to_string())?;
    runtime.ping_lane(&app, lane)
}

#[tauri::command]
pub fn local_ai_request_lane_status(
    lane: crate::local_ai::LocalAiLaneId,
    runtime: LocalAiRuntime<'_>,
    app: tauri::AppHandle,
) -> Result<crate::local_ai::LocalAiRuntimeStatus, String> {
    let mut runtime = runtime
        .lock()
        .map_err(|_| "Local AI runtime lock poisoned".to_string())?;
    runtime.request_lane_status(&app, lane)
}

#[tauri::command]
pub fn local_ai_load_model(
    lane: crate::local_ai::LocalAiLaneId,
    path: String,
    gpu: Option<String>,
    context_size: Option<u32>,
    gpu_layers: Option<i32>,
    flash_attention: Option<bool>,
    cache_type_k: Option<String>,
    cache_type_v: Option<String>,
    runtime: LocalAiRuntime<'_>,
    app: tauri::AppHandle,
) -> Result<crate::local_ai::LocalAiRuntimeStatus, String> {
    let mut runtime = runtime
        .lock()
        .map_err(|_| "Local AI runtime lock poisoned".to_string())?;
    runtime.load_model(
        &app,
        lane,
        path,
        gpu.unwrap_or_else(|| "auto".to_string()),
        context_size,
        gpu_layers,
        flash_attention,
        cache_type_k,
        cache_type_v,
        None,
    )
}

#[tauri::command]
pub fn local_ai_unload_model(
    lane: crate::local_ai::LocalAiLaneId,
    runtime: LocalAiRuntime<'_>,
) -> Result<crate::local_ai::LocalAiRuntimeStatus, String> {
    let mut runtime = runtime
        .lock()
        .map_err(|_| "Local AI runtime lock poisoned".to_string())?;
    runtime.unload_model(lane)
}

#[tauri::command]
pub async fn local_ai_generate_text(
    prompt: String,
    max_tokens: Option<u32>,
    privacy_sensitive: Option<bool>,
    app: tauri::AppHandle,
) -> Result<String, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let config = crate::ai::load_config(&dir);
    crate::local_ai_router::generate_text(
        &app,
        &prompt,
        max_tokens.unwrap_or(256),
        &config,
        privacy_sensitive.unwrap_or(true),
    )
    .await
}

#[tauri::command]
pub async fn local_ai_embed_texts(
    texts: Vec<String>,
    privacy_sensitive: Option<bool>,
    app: tauri::AppHandle,
) -> Result<Vec<Vec<f32>>, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let config = crate::ai::load_config(&dir);
    let (vectors, _) = crate::local_ai_router::embed_texts(
        &app,
        texts,
        &config,
        privacy_sensitive.unwrap_or(true),
    )
    .await?;
    Ok(vectors)
}

#[tauri::command]
pub fn local_ai_stop_lane(
    lane: crate::local_ai::LocalAiLaneId,
    runtime: LocalAiRuntime<'_>,
) -> Result<crate::local_ai::LocalAiRuntimeStatus, String> {
    let mut runtime = runtime
        .lock()
        .map_err(|_| "Local AI runtime lock poisoned".to_string())?;
    runtime.stop_lane(lane)
}

#[tauri::command]
pub fn local_ai_cancel_lane_job(
    lane: crate::local_ai::LocalAiLaneId,
    runtime: LocalAiRuntime<'_>,
) -> Result<(), String> {
    crate::local_ai_runtime::request_lane_job_cancel(&runtime, lane)
}

#[tauri::command]
pub fn pick_local_ai_model_file() -> Result<Option<String>, String> {
    Ok(rfd::FileDialog::new()
        .add_filter("GGUF models", &["gguf"])
        .pick_file()
        .map(|path| path.display().to_string()))
}

#[tauri::command]
pub async fn ai_process_clip(
    clip_id: String,
    db: Db<'_>,
    app: tauri::AppHandle,
) -> Result<crate::ai::AiClipMeta, String> {
    // Load config
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let config = crate::ai::load_config(&dir);

    // Get the clip from DB
    let clip = db.get_clip_by_id(&clip_id)?;

    // Process with AI
    let meta = crate::local_ai_router::process_clip(
        &app,
        &clip.content,
        &clip.content_type,
        &config,
        clip.privacy_flag,
    )
    .await;

    if let Some((category, summary, tags)) = merge_manual_clip_meta(&clip, &meta) {
        db.update_ai_meta(&clip_id, category.as_deref(), summary.as_deref(), &tags)?;
        if let Ok(updated_clip) = db.get_clip_by_id(&clip_id) {
            let _ = app.emit("clip:updated", &updated_clip);
        }
    }

    // Record action in per-clip AI history (§13.3)
    let route_label = if meta.category.is_some() || meta.summary.is_some() {
        "cloud"
    } else {
        "none"
    };
    // Best-effort: use the AI config to determine the route
    let model_label = config.model.clone().unwrap_or_default();
    let _ = db.insert_clip_ai_action(
        &clip_id,
        "process",
        route_label,
        &model_label,
        clip.privacy_flag,
    );

    Ok(meta)
}

// ──── Per-clip AI History (§13.3) ────

#[tauri::command]
pub fn record_clip_ai_action(
    clip_id: String,
    action: String,
    route: String,
    model: String,
    sensitive: bool,
    db: Db,
) -> Result<(), String> {
    db.insert_clip_ai_action(&clip_id, &action, &route, &model, sensitive)
}

#[tauri::command]
pub fn list_clip_ai_actions(clip_id: String, db: Db) -> Result<Vec<serde_json::Value>, String> {
    db.list_clip_ai_actions(&clip_id)
}

// ──── Calendar IPC ────

#[tauri::command]
pub fn get_daily_counts(db: Db) -> Result<Vec<(String, i64)>, String> {
    db.get_daily_counts(365)
}

#[tauri::command]
pub fn get_clips_for_date(date: String, db: Db) -> Result<Vec<crate::database::Clip>, String> {
    db.get_clips_for_date(&date)
}

// ──── Snippet Templates IPC ────

#[tauri::command]
pub fn list_snippets(db: Db) -> Result<Vec<serde_json::Value>, String> {
    db.list_snippets()
}

/// Generate a smart snippet from one or more clips using AI
#[tauri::command]
pub async fn generate_snippet_from_clips(
    clip_ids: Vec<String>,
    db: Db<'_>,
    app: tauri::AppHandle,
    runtime: LocalAiRuntime<'_>,
    models: LocalAiModels<'_>,
    runtimes: LocalAiRuntimePackages<'_>,
) -> Result<String, String> {
    if clip_ids.is_empty() {
        return Err("No clips provided".to_string());
    }

    let mut selected = Vec::new();
    let mut seen = std::collections::HashSet::new();

    for clip_id in &clip_ids {
        if !seen.insert(clip_id) {
            continue;
        }
        if let Ok(clip) = db.get_clip_by_id(clip_id) {
            selected.push(clip);
        }
    }

    if selected.is_empty() {
        return Err("No matching clips found".to_string());
    }

    let combined_content = collect_snippet_source_content(&selected)
        .ok_or_else(|| "No snippet-friendly clip content found".to_string())?;
    let privacy_sensitive = selected.iter().any(|clip| clip.privacy_flag);

    // Try to use AI to generate a titled, clean snippet
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let config = crate::ai::load_config(&dir);
    let snippet_ai_available = any_ai_route_available(
        &app,
        &config,
        AiAvailabilityTaskKind::Generation,
        privacy_sensitive,
        &runtime,
        &models,
        &runtimes,
    );

    let (title, content, category) = if snippet_ai_available {
        let system_prompt = "Create a reusable ClipNova snippet from the provided content. Return EXACTLY 3 lines: line 1 = short descriptive title (max 50 chars), line 2 = one-word category (e.g. Code, Note, Email, Template, Reference), line 3+ = cleaned reusable content. Return plain text only.";
        match crate::local_ai_router::compose_transform(
            &app,
            system_prompt,
            &combined_content[..combined_content.len().min(3000)],
            &config,
            privacy_sensitive,
        )
        .await
        {
            Ok(response) => parse_generated_snippet_response(&response, &combined_content),
            Err(_) => parse_generated_snippet_response("", &combined_content),
        }
    } else {
        // Offline fallback: auto-title from first 50 chars
        let auto_title = combined_content
            .chars()
            .take(50)
            .collect::<String>()
            .lines()
            .next()
            .unwrap_or("Snippet")
            .to_string();
        (auto_title, combined_content.clone(), "General".to_string())
    };

    // Save as snippet
    let snippet_id = db.create_snippet(&title, &content, &category)?;
    Ok(snippet_id)
}

#[tauri::command]
pub fn create_snippet(
    title: String,
    content: String,
    category: String,
    db: Db,
) -> Result<String, String> {
    db.create_snippet(&title, &content, &category)
}

#[tauri::command]
pub fn update_snippet(
    id: String,
    title: String,
    content: String,
    category: String,
    is_favorite: bool,
    db: Db,
) -> Result<(), String> {
    db.update_snippet(&id, &title, &content, &category, is_favorite)
}

#[tauri::command]
pub fn delete_snippet(id: String, db: Db) -> Result<(), String> {
    db.delete_snippet(&id)
}

#[tauri::command]
pub fn use_snippet(id: String, rendered_content: String, db: Db) -> Result<(), String> {
    // Copy rendered content to clipboard
    if let Ok(mut clipboard) = arboard::Clipboard::new() {
        let _ = clipboard.set_text(&rendered_content);
    }
    db.increment_snippet_usage(&id)
}

// ──── Export / Import IPC (with native file dialogs) ────

#[tauri::command]
pub fn export_clips_json(db: Db) -> Result<String, String> {
    let clips = db.get_clips(100000, 0, None)?;
    let json = serde_json::to_string_pretty(&clips).map_err(|e| e.to_string())?;

    let path = rfd::FileDialog::new()
        .set_title("Export Clips — JSON")
        .set_file_name(&format!(
            "clipnova-export-{}.json",
            chrono::Utc::now().format("%Y%m%d-%H%M%S")
        ))
        .add_filter("JSON", &["json"])
        .save_file();

    match path {
        Some(p) => {
            std::fs::write(&p, &json).map_err(|e| e.to_string())?;
            Ok(format!("Exported {} clips to {}", clips.len(), p.display()))
        }
        None => Err("Export cancelled".to_string()),
    }
}

#[tauri::command]
pub fn export_clips_csv(db: Db) -> Result<String, String> {
    let clips = db.get_clips(100000, 0, None)?;
    let mut csv = String::from(
        "id,content_type,content,created_at,pinned,ai_category,ai_summary,tags,source_app\n",
    );
    for c in &clips {
        let content_escaped = c.content.replace('"', "\"\"");
        let summary = c.ai_summary.as_deref().unwrap_or("");
        let category = c.ai_category.as_deref().unwrap_or("");
        let source = c.source_app.as_deref().unwrap_or("");
        let tags_str = c.tags.join(";");
        csv.push_str(&format!(
            "{},{},\"{}\",{},{},{},{},\"{}\",\"{}\"\n",
            c.id,
            c.content_type,
            content_escaped,
            c.created_at,
            c.pinned,
            category,
            summary,
            tags_str,
            source
        ));
    }

    let path = rfd::FileDialog::new()
        .set_title("Export Clips — CSV")
        .set_file_name(&format!(
            "clipnova-export-{}.csv",
            chrono::Utc::now().format("%Y%m%d-%H%M%S")
        ))
        .add_filter("CSV", &["csv"])
        .save_file();

    match path {
        Some(p) => {
            std::fs::write(&p, &csv).map_err(|e| e.to_string())?;
            Ok(format!("Exported {} clips to {}", clips.len(), p.display()))
        }
        None => Err("Export cancelled".to_string()),
    }
}

#[tauri::command]
pub fn import_clips_json(db: Db) -> Result<usize, String> {
    let path = rfd::FileDialog::new()
        .set_title("Import Clips — JSON")
        .add_filter("JSON", &["json"])
        .pick_file();

    let path = match path {
        Some(p) => p,
        None => return Err("Import cancelled".to_string()),
    };

    let json_data = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
    let clips: Vec<crate::database::Clip> =
        serde_json::from_str(&json_data).map_err(|e| format!("Invalid JSON: {}", e))?;
    let mut imported = 0;
    for clip in &clips {
        if db.get_clip_by_id(&clip.id).is_ok() {
            continue;
        }
        db.insert_clip(clip)?;
        imported += 1;
    }
    Ok(imported)
}

// ──── AI Smart Search ────

#[tauri::command]
pub async fn ai_smart_search(
    query: String,
    privacy_sensitive: Option<bool>,
    db: Db<'_>,
    app: tauri::AppHandle,
    runtime: LocalAiRuntime<'_>,
    models: LocalAiModels<'_>,
    runtimes: LocalAiRuntimePackages<'_>,
) -> Result<Vec<crate::database::Clip>, String> {
    let privacy_sensitive = privacy_sensitive.unwrap_or(false);
    // Tier 1: Regular FTS search
    let mut results = db.search_clips(&query, 20)?;
    let mut existing_ids: std::collections::HashSet<String> =
        results.iter().map(|c| c.id.clone()).collect();

    // Tier 2: Semantic search (embedding-based)
    if results.len() < 5 {
        let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
        let config = crate::ai::load_config(&dir);
        let embedding_available = any_ai_route_available(
            &app,
            &config,
            AiAvailabilityTaskKind::Embedding,
            privacy_sensitive,
            &runtime,
            &models,
            &runtimes,
        );

        if embedding_available {
            if let Ok((query_emb, _model_name)) =
                crate::local_ai_router::generate_embedding(&app, &query, &config, privacy_sensitive)
                    .await
            {
                if let Ok(semantic_results) = db.semantic_search(&query_emb, 10) {
                    for (clip, _sim) in semantic_results {
                        if !existing_ids.contains(&clip.id) {
                            existing_ids.insert(clip.id.clone());
                            results.push(clip);
                        }
                    }
                }
            }
        }
    }

    // Tier 3: AI keyword extraction (if still few results)
    if results.len() < 3 {
        let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
        let config = crate::ai::load_config(&dir);
        let generation_available = any_ai_route_available(
            &app,
            &config,
            AiAvailabilityTaskKind::Generation,
            privacy_sensitive,
            &runtime,
            &models,
            &runtimes,
        );

        if generation_available {
            let system_prompt =
                "Extract 3-5 search keywords from the provided query. Return ONLY the keywords separated by spaces and nothing else.";
            if let Ok(keyword_query) = crate::local_ai_router::compose_transform(
                &app,
                system_prompt,
                &query,
                &config,
                privacy_sensitive,
            )
            .await
            {
                let ai_results = db.search_clips(&keyword_query, 20)?;
                for clip in ai_results {
                    if !existing_ids.contains(&clip.id) {
                        existing_ids.insert(clip.id.clone());
                        results.push(clip);
                    }
                }
            }
        }
    }
    Ok(results)
}

/// Standalone semantic search command
#[tauri::command]
pub async fn semantic_search(
    query: String,
    privacy_sensitive: Option<bool>,
    db: Db<'_>,
    app: tauri::AppHandle,
) -> Result<Vec<crate::database::Clip>, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let config = crate::ai::load_config(&dir);
    let privacy_sensitive = privacy_sensitive.unwrap_or(false);

    let (query_emb, _model_name) =
        crate::local_ai_router::generate_embedding(&app, &query, &config, privacy_sensitive)
            .await?;
    let results = db.semantic_search(&query_emb, 20)?;
    Ok(results.into_iter().map(|(clip, _sim)| clip).collect())
}

/// Embed clips that don't have embeddings yet (batch background indexing)
#[tauri::command]
pub async fn embed_clips(
    db: Db<'_>,
    app: tauri::AppHandle,
    runtime: LocalAiRuntime<'_>,
    models: LocalAiModels<'_>,
    runtimes: LocalAiRuntimePackages<'_>,
) -> Result<u32, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let config = crate::ai::load_config(&dir);

    if !any_ai_route_available(
        &app,
        &config,
        AiAvailabilityTaskKind::Embedding,
        false,
        &runtime,
        &models,
        &runtimes,
    ) && !any_ai_route_available(
        &app,
        &config,
        AiAvailabilityTaskKind::Embedding,
        true,
        &runtime,
        &models,
        &runtimes,
    ) {
        return Ok(0);
    }

    let pending = db.get_clips_without_embeddings(20)?;
    let mut count = 0u32;

    for (clip_id, content, content_type, privacy_sensitive) in &pending {
        if !clip_embedding_candidate(content_type, content) {
            continue;
        }

        if !any_ai_route_available(
            &app,
            &config,
            AiAvailabilityTaskKind::Embedding,
            *privacy_sensitive,
            &runtime,
            &models,
            &runtimes,
        ) {
            continue;
        }

        // Truncate for embedding
        let text = if content.len() > 2000 {
            &content[..2000]
        } else {
            content.as_str()
        };

        match crate::local_ai_router::generate_embedding(&app, text, &config, *privacy_sensitive)
            .await
        {
            Ok((embedding, model_name)) => {
                if db.save_embedding(clip_id, &embedding, &model_name).is_ok() {
                    count += 1;
                }
            }
            Err(error) => {
                eprintln!(
                    "[Clipnova Embed] Failed to embed clip {}: {}",
                    &clip_id[..8.min(clip_id.len())],
                    error
                );
            }
        }
    }

    Ok(count)
}

/// Auto-expire old sensitive clips (default: 24 hours for API keys/passwords)
#[tauri::command]
pub fn expire_sensitive_clips(max_age_hours: Option<i64>, db: Db) -> Result<u32, String> {
    db.expire_sensitive_clips(max_age_hours.unwrap_or(24))
}

/// Find clips related to a given clip using Local-AI-backed semantic retrieval plus metadata.
#[tauri::command]
pub async fn find_related_clips(
    clip_id: String,
    db: Db<'_>,
    app: tauri::AppHandle,
    runtime: LocalAiRuntime<'_>,
    models: LocalAiModels<'_>,
    runtimes: LocalAiRuntimePackages<'_>,
) -> Result<Vec<crate::database::Clip>, String> {
    let source = db.get_clip_by_id(&clip_id)?;
    let ai_config = crate::ai::load_config(&app.path().app_data_dir().map_err(|e| e.to_string())?);

    let mut semantic_scores: std::collections::HashMap<String, f32> =
        std::collections::HashMap::new();
    let mut candidate_map: std::collections::HashMap<String, crate::database::Clip> = db
        .get_clips(200, 0, None)?
        .into_iter()
        .filter(|clip| clip.id != clip_id)
        .map(|clip| (clip.id.clone(), clip))
        .collect();

    let mut source_embedding = db.get_embedding(&clip_id)?;
    if source_embedding.is_none()
        && related_clip_embedding_input(&source).is_some()
        && any_ai_route_available(
            &app,
            &ai_config,
            AiAvailabilityTaskKind::Embedding,
            source.privacy_flag,
            &runtime,
            &models,
            &runtimes,
        )
    {
        if let Some(text) = related_clip_embedding_input(&source) {
            match crate::local_ai_router::generate_embedding(
                &app,
                &text,
                &ai_config,
                source.privacy_flag,
            )
            .await
            {
                Ok((embedding, model_name)) => {
                    let _ = db.save_embedding(&clip_id, &embedding, &model_name);
                    source_embedding = Some(embedding);
                }
                Err(error) => {
                    eprintln!(
                        "[Clipnova Related] Failed to generate source embedding for {}: {}",
                        &clip_id[..8.min(clip_id.len())],
                        error
                    );
                }
            }
        }
    }

    if let Some(embedding) = source_embedding.as_ref() {
        if let Ok(semantic_results) = db.semantic_search(embedding, 20) {
            for (clip, similarity) in semantic_results {
                if clip.id == clip_id {
                    continue;
                }
                semantic_scores.insert(clip.id.clone(), similarity);
                candidate_map.entry(clip.id.clone()).or_insert(clip);
            }
        }
    }

    let mut scored: Vec<(f64, crate::database::Clip)> = candidate_map
        .into_values()
        .filter_map(|clip| {
            let score = score_related_clip(&source, &clip, semantic_scores.get(&clip.id).copied());
            if score > 5.0 {
                Some((score, clip))
            } else {
                None
            }
        })
        .collect();

    scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
    Ok(scored.into_iter().take(10).map(|(_, clip)| clip).collect())
}

// ──── Quick Tools → commands/tools.rs ────
// ──── Eyedropper → commands/screen.rs ────

// Old run_quick_tool + helpers removed — now in commands/tools.rs
// Old pick_screen_color + eyedropper_loop removed — now in commands/screen.rs

// ──── Quick Paste ────

#[tauri::command]
pub fn quick_paste(index: usize, db: Db) -> Result<String, String> {
    let clips = db.get_clips(index as i64 + 1, 0, None)?;
    let clip = clips.get(index).ok_or("No clip at that index")?;
    if let Ok(mut clipboard) = arboard::Clipboard::new() {
        let _ = clipboard.set_text(&clip.content);
    }
    Ok(clip.content.clone())
}

// ──── Clip Merging ────

#[tauri::command]
pub fn merge_clips(
    clip_ids: Vec<String>,
    separator: String,
    db: Db,
) -> Result<crate::database::Clip, String> {
    let mut contents = Vec::new();
    for id in &clip_ids {
        let clip = db.get_clip_by_id(id)?;
        contents.push(clip.content);
    }
    let merged = contents.join(&separator);
    use sha2::Digest;
    let hash = format!("{:x}", sha2::Sha256::digest(merged.as_bytes()));
    let new_clip = crate::database::Clip {
        id: uuid::Uuid::new_v4().to_string(),
        content_type: "text".to_string(),
        content: merged,
        content_hash: hash,
        source_app: Some("ClipNova Merge".to_string()),
        created_at: chrono::Utc::now().timestamp_millis(),
        pinned: false,
        favorited: false,
        privacy_flag: false,
        deleted: false,
        source_url: None,
        source_title: None,
        tags: vec![],
        ai_category: None,
        ai_summary: None,
        code_language: None,
        file_name: None,
        file_size: None,
        favicon: None,
        og_image: None,
        og_description: None,
        page_language: None,
        via_extension: false,
        updated_at: chrono::Utc::now().timestamp_millis(),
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
    };
    db.insert_clip(&new_clip)?;
    for id in &clip_ids {
        let _ = db.delete_clip(id);
    }
    Ok(new_clip)
}

// ──── Weekly Stats ────

#[tauri::command]
pub fn get_weekly_stats(db: Db) -> Result<serde_json::Value, String> {
    let clips = db.get_clips(10000, 0, None)?;
    let now = chrono::Utc::now().timestamp_millis();
    let week_ago = now - 7 * 24 * 60 * 60 * 1000;
    let month_ago = now - 30 * 24 * 60 * 60 * 1000;

    let week_clips: Vec<_> = clips.iter().filter(|c| c.created_at >= week_ago).collect();
    let month_clips: Vec<_> = clips.iter().filter(|c| c.created_at >= month_ago).collect();

    let mut type_counts = std::collections::HashMap::new();
    for c in &week_clips {
        *type_counts.entry(c.content_type.clone()).or_insert(0i64) += 1;
    }

    let daily = db.get_daily_counts(7)?;

    let mut source_counts = std::collections::HashMap::new();
    for c in &week_clips {
        if let Some(src) = &c.source_app {
            *source_counts.entry(src.clone()).or_insert(0i64) += 1;
        }
    }
    let mut sources: Vec<_> = source_counts.into_iter().collect();
    sources.sort_by(|a, b| b.1.cmp(&a.1));
    sources.truncate(5);

    Ok(serde_json::json!({
        "total": clips.len(),
        "week": week_clips.len(),
        "month": month_clips.len(),
        "typeDistribution": type_counts,
        "dailyCounts": daily,
        "topSources": sources,
        "avgPerDay": if daily.is_empty() { 0.0 } else { week_clips.len() as f64 / 7.0 },
    }))
}

// ──── Cloud Sync Config ────

#[tauri::command]
pub fn save_sync_config(config: serde_json::Value, app: tauri::AppHandle) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let path = dir.join("sync_config.json");
    let data = serde_json::to_string_pretty(&config).map_err(|e| e.to_string())?;
    std::fs::write(path, data).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn load_sync_config(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let path = dir.join("sync_config.json");
    if path.exists() {
        let data = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
        serde_json::from_str(&data).map_err(|e| e.to_string())
    } else {
        Ok(serde_json::json!({
            "enabled": false,
            "provider": "webdav",
            "endpoint": "",
            "username": "",
            "password": "",
            "syncPath": "/clipnova",
            "autoSync": false,
            "interval": 300
        }))
    }
}

// ──── Workflow Automation ────

#[tauri::command]
pub fn run_workflow(content: String, actions: Vec<String>) -> Result<String, String> {
    let mut result = content;
    for action in &actions {
        result = match action.as_str() {
            "uppercase" => result.to_uppercase(),
            "lowercase" => result.to_lowercase(),
            "trim" => result.trim().to_string(),
            "slugify" => result
                .to_lowercase()
                .replace(' ', "-")
                .chars()
                .filter(|c| c.is_alphanumeric() || *c == '-')
                .collect(),
            "reverse" => result.chars().rev().collect(),
            "base64_encode" => {
                use base64::Engine;
                base64::engine::general_purpose::STANDARD.encode(result.as_bytes())
            }
            "base64_decode" => {
                use base64::Engine;
                match base64::engine::general_purpose::STANDARD.decode(result.as_bytes()) {
                    Ok(bytes) => String::from_utf8_lossy(&bytes).to_string(),
                    Err(e) => return Err(format!("Base64 decode error: {}", e)),
                }
            }
            "remove_spaces" => result.replace(' ', ""),
            "remove_extra_spaces" => {
                let mut prev_space = false;
                result
                    .chars()
                    .filter(|c| {
                        if *c == ' ' {
                            if prev_space {
                                return false;
                            }
                            prev_space = true;
                        } else {
                            prev_space = false;
                        }
                        true
                    })
                    .collect::<String>()
                    .trim()
                    .to_string()
            }
            "capitalize" => result
                .split_whitespace()
                .map(|w| {
                    let mut c = w.chars();
                    match c.next() {
                        None => String::new(),
                        Some(f) => f.to_uppercase().to_string() + &c.as_str().to_lowercase(),
                    }
                })
                .collect::<Vec<_>>()
                .join(" "),
            "snake_case" => result
                .trim()
                .to_lowercase()
                .replace(|c: char| c.is_whitespace() || c == '-', "_")
                .chars()
                .filter(|c| c.is_alphanumeric() || *c == '_')
                .collect(),
            "count_words" => format!("{} words", result.split_whitespace().count()),
            "extract_urls" => {
                let urls: Vec<&str> = result
                    .split_whitespace()
                    .filter(|w| w.starts_with("http://") || w.starts_with("https://"))
                    .collect();
                urls.join("\n")
            }
            _ => result,
        };
    }
    // Copy to clipboard
    if let Ok(mut clipboard) = arboard::Clipboard::new() {
        let _ = clipboard.set_text(&result);
    }
    Ok(result)
}

#[derive(serde::Serialize)]
pub struct LinkPreview {
    title: Option<String>,
    description: Option<String>,
    image: Option<String>,
    url: String,
}

#[tauri::command]
pub async fn fetch_link_preview(url: String) -> Result<LinkPreview, String> {
    let client = reqwest::Client::builder()
        .user_agent("Clipnova/1.0 (Link Preview Bot)")
        .timeout(std::time::Duration::from_secs(5))
        .build()
        .map_err(|e| e.to_string())?;

    let res = client.get(&url).send().await.map_err(|e| e.to_string())?;
    let html = res.text().await.map_err(|e| e.to_string())?;

    let title = extract_meta(&html, "og:title").or_else(|| extract_tag(&html, "title"));
    let description =
        extract_meta(&html, "og:description").or_else(|| extract_meta_name(&html, "description"));
    let image = extract_meta(&html, "og:image");

    Ok(LinkPreview {
        title,
        description,
        image,
        url,
    })
}

fn extract_meta(html: &str, property: &str) -> Option<String> {
    let re = regex::Regex::new(&format!(
        r#"(?i)<meta[^>]+property=["']{}["'][^>]+content=["']([^"']+)["']"#,
        property
    ))
    .ok()?;
    if let Some(cap) = re.captures(html) {
        if let Some(m) = cap.get(1) {
            return Some(html_escape::decode_html_entities(m.as_str()).to_string());
        }
    }
    let re2 = regex::Regex::new(&format!(
        r#"(?i)<meta[^>]+content=["']([^"']+)["'][^>]+property=["']{}["']"#,
        property
    ))
    .ok()?;
    if let Some(cap) = re2.captures(html) {
        if let Some(m) = cap.get(1) {
            return Some(html_escape::decode_html_entities(m.as_str()).to_string());
        }
    }
    None
}

fn extract_meta_name(html: &str, name: &str) -> Option<String> {
    let re = regex::Regex::new(&format!(
        r#"(?i)<meta[^>]+name=["']{}["'][^>]+content=["']([^"']+)["']"#,
        name
    ))
    .ok()?;
    if let Some(cap) = re.captures(html) {
        if let Some(m) = cap.get(1) {
            return Some(html_escape::decode_html_entities(m.as_str()).to_string());
        }
    }
    None
}

fn extract_tag(html: &str, tag: &str) -> Option<String> {
    let re = regex::Regex::new(&format!(r#"(?s)<{}>([^<]+)</{}>"#, tag, tag)).ok()?;
    if let Some(cap) = re.captures(html) {
        if let Some(m) = cap.get(1) {
            return Some(
                html_escape::decode_html_entities(m.as_str())
                    .trim()
                    .to_string(),
            );
        }
    }
    None
}

// ──── Image Clipboard Support ────

/// Helper: load image bytes from either file://id path or base64 data URI
pub fn resolve_image_bytes(content: &str, images_dir: &std::path::Path) -> Result<Vec<u8>, String> {
    if content.starts_with("file://") {
        // File-based image — read original from disk
        let clip_id = content.strip_prefix("file://").unwrap_or("");
        let edited_path = images_dir.join(format!("{}_edited.png", clip_id));
        if edited_path.exists() {
            return std::fs::read(&edited_path)
                .map_err(|e| format!("Failed to read edited image file: {}", e));
        }
        let path = images_dir.join(format!("{}.png", clip_id));
        std::fs::read(&path).map_err(|e| format!("Failed to read image file: {}", e))
    } else if content.contains("base64,") {
        // Legacy base64 data URI
        use base64::Engine;
        let b64 = content.split("base64,").nth(1).unwrap_or(content);
        base64::engine::general_purpose::STANDARD
            .decode(b64)
            .map_err(|e| format!("Base64 decode error: {}", e))
    } else {
        Err("Unknown image format".to_string())
    }
}

#[tauri::command]
pub fn copy_image_to_clipboard(base64_data: String, db: Db) -> Result<(), String> {
    if base64_data.trim().is_empty() {
        return Err("Image payload is empty".to_string());
    }

    let images_dir = db.app_data_dir.join("images");
    let image_bytes = resolve_image_bytes(&base64_data, &images_dir)?;

    // Decode image back into raw RGBA pixels
    let img =
        image::load_from_memory(&image_bytes).map_err(|e| format!("Image decode error: {}", e))?;
    let rgba = img.to_rgba8();
    let (width, height) = rgba.dimensions();

    // Pause clipboard monitor to prevent lock contention
    crate::clipboard::pause_monitor();

    // Use direct Win32 API to avoid arboard's hidden window cross-thread issues
    let result = write_image_to_clipboard_win32(&image_bytes, &rgba, width, height);

    // Resume clipboard monitor
    crate::clipboard::resume_monitor();

    result
}

/// Write RGBA image data to the clipboard using raw Win32 API.
/// This avoids arboard's hidden window mechanism which causes error 1418
/// (cross-thread clipboard access) on Tauri's command thread pool.
#[cfg(target_os = "windows")]
fn write_image_to_clipboard_win32(
    png_bytes: &[u8],
    rgba: &image::RgbaImage,
    width: u32,
    height: u32,
) -> Result<(), String> {
    use std::ptr;

    extern "system" {
        fn OpenClipboard(hwnd: *mut std::ffi::c_void) -> i32;
        fn CloseClipboard() -> i32;
        fn EmptyClipboard() -> i32;
        fn SetClipboardData(format: u32, hmem: *mut std::ffi::c_void) -> *mut std::ffi::c_void;
        fn RegisterClipboardFormatW(name: *const u16) -> u32;
        fn GlobalFree(hmem: *mut std::ffi::c_void) -> *mut std::ffi::c_void;
    }

    const CF_DIB: u32 = 8;

    fn alloc_global_memory(bytes: &[u8]) -> Result<*mut std::ffi::c_void, String> {
        use std::ptr;

        extern "system" {
            fn GlobalAlloc(flags: u32, bytes: usize) -> *mut std::ffi::c_void;
            fn GlobalLock(hmem: *mut std::ffi::c_void) -> *mut std::ffi::c_void;
            fn GlobalUnlock(hmem: *mut std::ffi::c_void) -> i32;
        }

        const GMEM_MOVEABLE: u32 = 0x0002;

        unsafe {
            let handle = GlobalAlloc(GMEM_MOVEABLE, bytes.len());
            if handle.is_null() {
                return Err("GlobalAlloc failed".to_string());
            }

            let target = GlobalLock(handle) as *mut u8;
            if target.is_null() {
                return Err("GlobalLock failed".to_string());
            }

            ptr::copy_nonoverlapping(bytes.as_ptr(), target, bytes.len());
            GlobalUnlock(handle);
            Ok(handle)
        }
    }

    // Build a BITMAPINFOHEADER + BGRA pixel data (CF_DIB format).
    // In addition to CF_DIB we also publish PNG, because Chromium/WebView targets
    // often prefer the registered PNG clipboard format when converting to attachments.
    let w = width as usize;
    let h = height as usize;
    let row_stride = w * 4;
    let header_size = 40_usize; // sizeof(BITMAPINFOHEADER)
    let pixel_data_size = row_stride * h;
    let total_size = header_size + pixel_data_size;
    let mut dib_bytes = vec![0u8; total_size];

    // Write BITMAPINFOHEADER
    dib_bytes[0..4].copy_from_slice(&(40u32).to_le_bytes());
    dib_bytes[4..8].copy_from_slice(&(width as i32).to_le_bytes());
    dib_bytes[8..12].copy_from_slice(&(height as i32).to_le_bytes());
    dib_bytes[12..14].copy_from_slice(&(1u16).to_le_bytes());
    dib_bytes[14..16].copy_from_slice(&(32u16).to_le_bytes());
    dib_bytes[16..20].copy_from_slice(&(0u32).to_le_bytes());
    dib_bytes[20..24].copy_from_slice(&(pixel_data_size as u32).to_le_bytes());

    // RGBA -> BGRA, bottom-up row order for CF_DIB.
    let raw = rgba.as_raw();
    for y in 0..h {
        let src_row = (h - 1 - y) * w * 4;
        let dst_row = header_size + y * row_stride;
        for x in 0..w {
            let si = src_row + x * 4;
            let di = dst_row + x * 4;
            dib_bytes[di] = raw[si + 2];
            dib_bytes[di + 1] = raw[si + 1];
            dib_bytes[di + 2] = raw[si];
            dib_bytes[di + 3] = raw[si + 3];
        }
    }

    // Retry opening the clipboard (another process may briefly hold it)
    let mut opened = false;
    for attempt in 0..10 {
        if attempt > 0 {
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
        unsafe {
            if OpenClipboard(ptr::null_mut()) != 0 {
                opened = true;
                break;
            }
        }
        eprintln!("[Clipnova] OpenClipboard attempt {} failed", attempt + 1);
    }
    if !opened {
        return Err("Failed to open clipboard after 10 attempts".to_string());
    }

    let png_format_name = ['P' as u16, 'N' as u16, 'G' as u16, 0];

    unsafe {
        EmptyClipboard();

        let mut wrote_any_format = false;

        if let Ok(png_handle) = alloc_global_memory(png_bytes) {
            let png_format = RegisterClipboardFormatW(png_format_name.as_ptr());
            if png_format != 0 && !SetClipboardData(png_format, png_handle).is_null() {
                wrote_any_format = true;
            } else {
                let _ = GlobalFree(png_handle);
            }
        }

        if let Ok(dib_handle) = alloc_global_memory(&dib_bytes) {
            if !SetClipboardData(CF_DIB, dib_handle).is_null() {
                wrote_any_format = true;
            } else {
                let _ = GlobalFree(dib_handle);
            }
        }

        CloseClipboard();

        if !wrote_any_format {
            return Err("SetClipboardData failed for all image formats".to_string());
        }
    }

    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn write_image_to_clipboard_win32(
    _png_bytes: &[u8],
    _rgba: &image::RgbaImage,
    _width: u32,
    _height: u32,
) -> Result<(), String> {
    Err("Image clipboard is only supported on Windows".to_string())
}

/// Get image thumbnail as base64 data URI (for frontend display of file:// images)
#[tauri::command]
pub fn get_image_thumbnail(id: String, db: Db) -> Result<String, String> {
    use base64::Engine;
    let images_dir = db.app_data_dir.join("images");
    for (path, label) in [
        (
            images_dir.join(format!("{}_edited_thumb.png", id)),
            "edited thumbnail",
        ),
        (
            images_dir.join(format!("{}_edited.png", id)),
            "edited image",
        ),
        (images_dir.join(format!("{}_thumb.png", id)), "thumbnail"),
        (images_dir.join(format!("{}.png", id)), "original"),
    ] {
        if path.exists() {
            let bytes =
                std::fs::read(&path).map_err(|e| format!("Failed to read {}: {}", label, e))?;
            let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
            return Ok(format!("data:image/png;base64,{}", b64));
        }
    }
    // Last fallback: read inline base64 from DB content (extension screenshots)
    let clip = db
        .get_clip_by_id(&id)
        .map_err(|e| format!("Clip not found: {}", e))?;
    if clip.content.starts_with("data:image/") {
        return Ok(clip.content);
    }
    Err("Image file not found".to_string())
}

/// Get full-resolution original image as base64 data URI (for detail modal)
#[tauri::command]
pub fn get_image_original(id: String, db: Db) -> Result<String, String> {
    use base64::Engine;
    let images_dir = db.app_data_dir.join("images");
    let orig_path = images_dir.join(format!("{}.png", id));
    if orig_path.exists() {
        let bytes =
            std::fs::read(&orig_path).map_err(|e| format!("Failed to read original: {}", e))?;
        let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
        return Ok(format!("data:image/png;base64,{}", b64));
    }
    // Fallback: try thumbnail
    let thumb_path = images_dir.join(format!("{}_thumb.png", id));
    if thumb_path.exists() {
        let bytes =
            std::fs::read(&thumb_path).map_err(|e| format!("Failed to read thumbnail: {}", e))?;
        let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
        return Ok(format!("data:image/png;base64,{}", b64));
    }
    // Last fallback: read inline base64 from DB content (extension screenshots)
    let clip = db
        .get_clip_by_id(&id)
        .map_err(|e| format!("Clip not found: {}", e))?;
    if clip.content.starts_with("data:image/") {
        return Ok(clip.content);
    }
    Err("Image file not found".to_string())
}

// ──── Edited Image Support ────

/// Save an edited image from the canvas as a separate file alongside the original
#[tauri::command]
pub fn save_edited_image(
    clip_id: String,
    base64_data: String,
    db: Db,
    app: tauri::AppHandle,
) -> Result<serde_json::Value, String> {
    use base64::Engine;

    let images_dir = db.app_data_dir.join("images");
    if !images_dir.exists() {
        std::fs::create_dir_all(&images_dir)
            .map_err(|e| format!("Failed to create images dir: {}", e))?;
    }

    // Strip data URI prefix if present
    let b64 = if let Some(idx) = base64_data.find("base64,") {
        &base64_data[idx + 7..]
    } else {
        &base64_data
    };

    let image_bytes = base64::engine::general_purpose::STANDARD
        .decode(b64)
        .map_err(|e| format!("Base64 decode error: {}", e))?;

    // Save edited original (full resolution)
    let edited_path = images_dir.join(format!("{}_edited.png", clip_id));
    std::fs::write(&edited_path, &image_bytes)
        .map_err(|e| format!("Failed to write edited image: {}", e))?;

    // Generate and save edited thumbnail (max 400px)
    let img =
        image::load_from_memory(&image_bytes).map_err(|e| format!("Image decode error: {}", e))?;
    let max_dim = 400u32;
    let (w, h) = (img.width(), img.height());
    let thumb = if w > max_dim || h > max_dim {
        img.thumbnail(max_dim, max_dim)
    } else {
        img.clone()
    };
    let thumb_path = images_dir.join(format!("{}_edited_thumb.png", clip_id));
    {
        let mut buf = std::io::Cursor::new(Vec::new());
        thumb
            .write_to(&mut buf, image::ImageFormat::Png)
            .map_err(|e| format!("Thumbnail encode error: {}", e))?;
        std::fs::write(&thumb_path, buf.into_inner())
            .map_err(|e| format!("Failed to write edited thumbnail: {}", e))?;
    }

    eprintln!(
        "[Clipnova] Saved edited image for clip {}: {}x{}",
        &clip_id[..clip_id.len().min(8)],
        w,
        h
    );

    if let Ok(clip) = db.get_clip_by_id(&clip_id) {
        let config = crate::general_config::load_general_config(&db.app_data_dir);
        if should_requeue_image_ocr(&clip, &config) {
            if let Some(queue) = app.try_state::<crate::image_ocr_queue::ImageOcrQueueManager>() {
                if let Err(error) = queue.enqueue_clip(clip_id.clone()) {
                    eprintln!(
                        "[Clipnova OCR] failed to enqueue edited image {}: {}",
                        clip_id, error
                    );
                }
            }
        }
    }

    Ok(serde_json::json!({ "saved": true }))
}

/// Get edited image as base64 data URI
#[tauri::command]
pub fn get_image_edited(id: String, db: Db) -> Result<String, String> {
    use base64::Engine;
    let images_dir = db.app_data_dir.join("images");
    let edited_path = images_dir.join(format!("{}_edited.png", id));
    if edited_path.exists() {
        let bytes = std::fs::read(&edited_path)
            .map_err(|e| format!("Failed to read edited image: {}", e))?;
        let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
        return Ok(format!("data:image/png;base64,{}", b64));
    }
    Err("No edited version".to_string())
}

/// Check if an edited version exists for a clip
#[tauri::command]
pub fn has_edited_image(id: String, db: Db) -> Result<bool, String> {
    let images_dir = db.app_data_dir.join("images");
    let edited_path = images_dir.join(format!("{}_edited.png", id));
    Ok(edited_path.exists())
}

/// Delete the edited version of an image clip
#[tauri::command]
pub fn discard_edited_image(id: String, db: Db, app: tauri::AppHandle) -> Result<(), String> {
    let images_dir = db.app_data_dir.join("images");
    let edited_path = images_dir.join(format!("{}_edited.png", id));
    let edited_thumb = images_dir.join(format!("{}_edited_thumb.png", id));
    if edited_path.exists() {
        std::fs::remove_file(&edited_path)
            .map_err(|e| format!("Failed to delete edited image: {}", e))?;
    }
    if edited_thumb.exists() {
        std::fs::remove_file(&edited_thumb)
            .map_err(|e| format!("Failed to delete edited thumbnail: {}", e))?;
    }

    if let Ok(clip) = db.get_clip_by_id(&id) {
        let config = crate::general_config::load_general_config(&db.app_data_dir);
        if should_requeue_image_ocr(&clip, &config) {
            if let Some(queue) = app.try_state::<crate::image_ocr_queue::ImageOcrQueueManager>() {
                if let Err(error) = queue.enqueue_clip(id.clone()) {
                    eprintln!(
                        "[Clipnova OCR] failed to enqueue reverted image {}: {}",
                        id, error
                    );
                }
            }
        }
    }

    Ok(())
}

// ──── Hotkey Configuration ────

#[tauri::command]
pub fn load_hotkey_config(app: tauri::AppHandle) -> Result<crate::hotkeys::HotkeyConfig, String> {
    crate::hotkeys::load_hotkey_config_from_disk(&app)
}

#[tauri::command]
pub fn save_hotkey_config(
    config: crate::hotkeys::HotkeyConfig,
    app: tauri::AppHandle,
) -> Result<crate::hotkeys::HotkeyConfig, String> {
    let normalized = crate::hotkeys::load_hotkey_config_from_disk(&app)
        .map(|current| crate::hotkeys::HotkeyConfig {
            bindings: current.bindings.into_iter().collect(),
        })
        .unwrap_or_else(|_| crate::hotkeys::default_hotkey_config());

    let mut merged = normalized;
    for (action, binding) in config.bindings {
        merged.bindings.insert(action, binding);
    }
    crate::hotkeys::persist_hotkey_config(&app, &merged)?;
    crate::hotkeys::load_hotkey_config_from_disk(&app)
}

#[tauri::command]
pub fn re_register_hotkey(
    config: crate::hotkeys::HotkeyConfig,
    app: tauri::AppHandle,
) -> Result<crate::hotkeys::HotkeyConfig, String> {
    crate::hotkeys::apply_hotkey_config(&app, &config)
}

// ──── OCR: Extract text from image ────

#[tauri::command]
pub async fn ocr_image(
    db: Db<'_>,
    app: tauri::AppHandle,
    id: String,
    provider: Option<String>,
) -> Result<String, String> {
    let clip = db.get_clip_by_id(&id).map_err(|e| e.to_string())?;
    if let Ok(updated) = db.mark_clip_ocr_processing(&id) {
        let _ = app.emit("clip:updated", &updated);
    }
    let data_uri = resolve_image_clip_data_uri(&clip.content, &db.app_data_dir, Some(&id))?;

    let result = match provider.as_deref() {
        Some("windows") => {
            // Direct Windows OCR — fast, no AI model needed
            windows_ocr_fallback(&data_uri)
        }
        _ => {
            // Full AI router: cloud → local vision → Windows fallback
            let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
            let ai_config = crate::ai::load_config(&dir);
            crate::local_ai_router::ocr_text_from_data_uri(
                &app,
                &data_uri,
                &ai_config,
                clip.privacy_flag,
            )
            .await
        }
    };

    match &result {
        Ok(text) => {
            if let Ok(updated) = db.save_clip_ocr_text(&id, text) {
                let _ = app.emit("clip:updated", &updated);
            }
        }
        Err(error) => {
            if let Ok(updated) = db.save_clip_ocr_error(&id, error) {
                let _ = app.emit("clip:updated", &updated);
            }
        }
    }

    result
}

pub(crate) fn resolve_image_clip_data_uri(
    content: &str,
    app_data_dir: &std::path::Path,
    clip_id_hint: Option<&str>,
) -> Result<String, String> {
    if content.starts_with("file://") {
        use base64::Engine;

        let images_dir = app_data_dir.join("images");
        let clip_ref = if content.starts_with("file://") {
            content.to_string()
        } else {
            let clip_file_id = clip_id_hint.ok_or_else(|| "Missing image clip file id".to_string())?;
            format!("file://{}", clip_file_id)
        };
        let bytes = resolve_image_bytes(&clip_ref, &images_dir)?;
        let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
        Ok(format!("data:image/png;base64,{}", b64))
    } else if content.starts_with("data:image/") {
        Ok(content.to_string())
    } else {
        Err("Not an image clip".to_string())
    }
}

fn should_requeue_image_ocr(
    clip: &crate::database::Clip,
    config: &crate::general_config::GeneralConfig,
) -> bool {
    config.auto_ocr_images
        || clip.ocr_text.as_deref().is_some_and(|value| !value.trim().is_empty())
        || clip
            .ocr_status
            .as_deref()
            .is_some_and(|status| status != "none")
}

#[tauri::command]
pub fn reindex_image_ocr(
    only_missing: Option<bool>,
    limit: Option<i64>,
    db: Db<'_>,
    queue: ImageOcrQueue<'_>,
) -> Result<usize, String> {
    let clip_ids = db.list_image_clip_ids_for_ocr_indexing(
        only_missing.unwrap_or(true),
        limit.unwrap_or(100),
    )?;
    queue.enqueue_many(clip_ids)
}

#[tauri::command]
pub fn get_image_ocr_queue_status(
    db: Db<'_>,
) -> Result<crate::database::ImageOcrQueueStatus, String> {
    db.get_image_ocr_queue_status()
}

/// Windows OCR fallback using PowerShell + WinRT directly
pub(crate) fn windows_ocr_fallback(content: &str) -> Result<String, String> {
    let b64_data = content
        .split(',')
        .nth(1)
        .ok_or("Invalid base64 image data")?;

    use base64::Engine;
    let image_bytes = base64::engine::general_purpose::STANDARD
        .decode(b64_data)
        .map_err(|e| format!("Base64 decode error: {}", e))?;

    let temp_dir = std::env::temp_dir();
    let temp_path = temp_dir.join("clipnova_ocr_temp.png");
    std::fs::write(&temp_path, &image_bytes)
        .map_err(|e| format!("Failed to write temp file: {}", e))?;

    let path_str = temp_path.to_string_lossy().to_string();

    // Use PowerShell with WinRT types directly — no C# compilation needed
    let ps_script = format!(
        r#"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
try {{
    Add-Type -AssemblyName System.Runtime.WindowsRuntime

    # Helper to await WinRT async operations from PowerShell
    $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {{ $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' }})[0]

    Function Await($WinRtTask, $ResultType) {{
        $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
        $netTask = $asTask.Invoke($null, @($WinRtTask))
        $netTask.Wait(-1) | Out-Null
        $netTask.Result
    }}

    Function AwaitAction($WinRtTask) {{
        $asActionTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {{ $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' }})[0]
        $netTask = $asActionTask.Invoke($null, @($WinRtTask))
        $netTask.Wait(-1) | Out-Null
    }}

    # Load WinRT types
    [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
    [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime] | Out-Null
    [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime] | Out-Null

    $imagePath = '{}'

    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($imagePath)) ([Windows.Storage.StorageFile])
    $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])

    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
    if ($engine -eq $null) {{
        Write-Output 'OCR_NO_ENGINE'
        exit 0
    }}

    $result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    $stream.Dispose()

    Write-Output $result.Text
}} catch {{
    Write-Output "OCR_ERR:$($_.Exception.Message)"
}}
"#,
        path_str.replace("'", "''")
    );

    let output = std::process::Command::new("powershell")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            &ps_script,
        ])
        .output()
        .map_err(|e| format!("Failed to run PowerShell: {}", e))?;

    let _ = std::fs::remove_file(&temp_path);

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let stdout = if stdout.is_empty() {
        "(No text found)".to_string()
    } else {
        stdout
    };

    if stdout.starts_with("OCR_ERR:") {
        return Err(format!("Windows OCR error: {}", &stdout[8..]));
    }
    if stdout == "OCR_NO_ENGINE" {
        return Err(
            "No OCR engine available — install an OCR language pack in Windows Settings > Language"
                .to_string(),
        );
    }
    if !output.status.success() && stdout.is_empty() {
        return Err(format!(
            "OCR failed (exit {}): stderr=[{}]",
            output.status.code().unwrap_or(-1),
            stderr
        ));
    }

    Ok(stdout)
}

// ──── PIN Lock ────

fn hash_pin(pin: &str) -> String {
    use sha2::{Digest, Sha256};
    let mut hasher = Sha256::new();
    hasher.update(pin.as_bytes());
    hex::encode(hasher.finalize())
}

#[tauri::command]
pub fn set_pin(pin: String, app: tauri::AppHandle) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let path = dir.join("pin.json");
    let hash = hash_pin(&pin);
    let data = serde_json::json!({ "pin_hash": hash });
    std::fs::write(path, serde_json::to_string(&data).unwrap()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn verify_pin(pin: String, app: tauri::AppHandle) -> Result<bool, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let path = dir.join("pin.json");
    match std::fs::read_to_string(&path) {
        Ok(json) => {
            let data: serde_json::Value = serde_json::from_str(&json).map_err(|e| e.to_string())?;
            let stored_hash = data["pin_hash"].as_str().unwrap_or("");
            Ok(hash_pin(&pin) == stored_hash)
        }
        Err(_) => Ok(true), // No PIN set — always pass
    }
}

#[tauri::command]
pub fn has_pin(app: tauri::AppHandle) -> Result<bool, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let path = dir.join("pin.json");
    Ok(path.exists())
}

#[tauri::command]
pub fn remove_pin(app: tauri::AppHandle) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let path = dir.join("pin.json");
    if path.exists() {
        std::fs::remove_file(path).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct BootstrapperSetup {
    pub locale: String,
    pub theme: String,
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct UpdateOverview {
    pub current_version: String,
    pub install_dir: String,
    pub executable_path: String,
    pub data_dir: String,
}

#[derive(Debug, Clone, Copy, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum UpdatePackageKind {
    UpdaterExe,
    ReleaseManifest,
    Unknown,
}

#[derive(Debug, Clone, Copy, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum UpdateVersionRelation {
    Newer,
    Same,
    Older,
    Unknown,
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct UpdatePackageInspection {
    pub path: String,
    pub exists: bool,
    pub package_kind: UpdatePackageKind,
    pub package_version: Option<String>,
    pub current_version: String,
    pub version_relation: UpdateVersionRelation,
    pub updater_path: Option<String>,
    pub can_launch: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReleaseManifest {
    app_version: String,
    artifacts: ReleaseManifestArtifacts,
    sha256: Option<ReleaseManifestChecksums>,
}

#[derive(Debug, Clone, serde::Deserialize)]
struct ReleaseManifestArtifacts {
    updater: String,
}

#[derive(Debug, Clone, serde::Deserialize)]
struct ReleaseManifestChecksums {
    updater: Option<String>,
}

fn bootstrapper_setup_path() -> Result<std::path::PathBuf, String> {
    let local_app_data =
        std::env::var_os("LOCALAPPDATA").ok_or("Failed to resolve LOCALAPPDATA".to_string())?;
    Ok(std::path::PathBuf::from(local_app_data)
        .join("Clipnova")
        .join("installer-preferences.json"))
}

fn current_installation_dir(_app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    let executable_path = std::env::current_exe().map_err(|e| e.to_string())?;
    executable_path
        .parent()
        .map(std::path::Path::to_path_buf)
        .ok_or_else(|| "Failed to resolve the Clipnova installation directory".to_string())
}

fn normalize_update_package_path(path: &str) -> std::path::PathBuf {
    std::path::PathBuf::from(path.trim().trim_matches('"'))
}

fn parse_release_version_from_filename(path: &std::path::Path) -> Option<String> {
    let file_stem = path.file_stem()?.to_string_lossy();
    let prefix = "clipnova-updater-";
    let normalized_stem = file_stem.to_ascii_lowercase();
    if !normalized_stem.starts_with(prefix) {
        return None;
    }

    let mut version = file_stem[prefix.len()..].to_string();
    for arch_suffix in ["-x64", "-x86", "-x86_64", "-arm64", "-aarch64"] {
        if version.to_ascii_lowercase().ends_with(arch_suffix) {
            let trimmed_len = version.len().saturating_sub(arch_suffix.len());
            version.truncate(trimmed_len);
            break;
        }
    }

    let matcher = regex::Regex::new(r"^[0-9]+(?:\.[0-9]+){1,3}(?:[-+][0-9A-Za-z.\-]+)?$").ok()?;
    matcher.is_match(version.trim()).then_some(version)
}

fn parse_version_components(version: &str) -> Option<Vec<u32>> {
    let normalized = version.trim().split(['-', '+']).next().unwrap_or("").trim();
    if normalized.is_empty() {
        return None;
    }

    let parts = normalized
        .split('.')
        .map(str::trim)
        .map(|part| part.parse::<u32>().ok())
        .collect::<Option<Vec<_>>>()?;

    if parts.is_empty() {
        None
    } else {
        Some(parts)
    }
}

fn compare_release_versions(package_version: &str, current_version: &str) -> UpdateVersionRelation {
    let Some(mut package_parts) = parse_version_components(package_version) else {
        return UpdateVersionRelation::Unknown;
    };
    let Some(mut current_parts) = parse_version_components(current_version) else {
        return UpdateVersionRelation::Unknown;
    };

    let width = package_parts.len().max(current_parts.len());
    package_parts.resize(width, 0);
    current_parts.resize(width, 0);

    match package_parts.cmp(&current_parts) {
        std::cmp::Ordering::Greater => UpdateVersionRelation::Newer,
        std::cmp::Ordering::Equal => UpdateVersionRelation::Same,
        std::cmp::Ordering::Less => UpdateVersionRelation::Older,
    }
}

fn read_release_manifest(path: &std::path::Path) -> Result<ReleaseManifest, String> {
    let raw = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
    serde_json::from_str::<ReleaseManifest>(raw.trim_start_matches('\u{feff}'))
        .map_err(|e| e.to_string())
}

fn compute_file_sha256(path: &std::path::Path) -> Result<String, String> {
    use sha2::{Digest, Sha256};

    let bytes = std::fs::read(path).map_err(|e| e.to_string())?;
    Ok(format!("{:x}", Sha256::digest(bytes)))
}

fn companion_release_manifest_for_updater(
    updater_path: &std::path::Path,
) -> Result<std::path::PathBuf, String> {
    let version = parse_release_version_from_filename(updater_path)
        .ok_or_else(|| "Selected file is not a Clipnova updater executable".to_string())?;
    let manifest_path = updater_path
        .parent()
        .unwrap_or_else(|| std::path::Path::new("."))
        .join(format!("Clipnova-Release-{}.json", version));
    if !manifest_path.exists() {
        return Err(
            "Select the Clipnova release manifest JSON next to this updater so the checksum can be verified"
                .to_string(),
        );
    }
    Ok(manifest_path)
}

fn validate_release_manifest_updater(
    manifest_path: &std::path::Path,
    manifest: &ReleaseManifest,
    selected_updater: Option<&std::path::Path>,
) -> Result<std::path::PathBuf, String> {
    let updater_path = manifest_path
        .parent()
        .unwrap_or_else(|| std::path::Path::new("."))
        .join(&manifest.artifacts.updater);

    if !updater_path.exists() {
        return Err(format!(
            "The updater referenced by this release manifest is missing: {}",
            updater_path.display()
        ));
    }

    if let Some(selected_path) = selected_updater {
        let selected_name = selected_path.file_name().and_then(|value| value.to_str());
        let manifest_name = updater_path.file_name().and_then(|value| value.to_str());
        if selected_name != manifest_name {
            return Err(
                "The selected updater does not match the updater referenced by the release manifest"
                    .to_string(),
            );
        }
    }

    let updater_version = parse_release_version_from_filename(&updater_path).ok_or_else(|| {
        "The release manifest does not point to a valid Clipnova updater executable".to_string()
    })?;

    if updater_version != manifest.app_version {
        return Err(format!(
            "The updater version ({}) does not match the release manifest version ({})",
            updater_version, manifest.app_version
        ));
    }

    let expected_hash = manifest
        .sha256
        .as_ref()
        .and_then(|checksums| checksums.updater.as_deref())
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or_else(|| {
            "The release manifest is missing the updater SHA-256 checksum".to_string()
        })?;

    let actual_hash = compute_file_sha256(&updater_path)?;
    if !actual_hash.eq_ignore_ascii_case(expected_hash) {
        return Err(format!(
            "The updater checksum does not match the release manifest (expected {}, got {})",
            expected_hash, actual_hash
        ));
    }

    Ok(updater_path)
}

fn update_launch_block_reason(
    relation: UpdateVersionRelation,
    current_version: &str,
) -> Option<String> {
    match relation {
        UpdateVersionRelation::Newer => None,
        UpdateVersionRelation::Same => Some(format!(
            "This update package already matches the installed Clipnova version {}",
            current_version
        )),
        UpdateVersionRelation::Older => Some(format!(
            "This update package is older than the installed Clipnova version {}",
            current_version
        )),
        UpdateVersionRelation::Unknown => Some(
            "Clipnova could not determine whether this update package is newer than the installed version"
                .to_string(),
        ),
    }
}

fn inspect_update_package_path(
    path: &std::path::Path,
    current_version: &str,
) -> UpdatePackageInspection {
    let mut inspection = UpdatePackageInspection {
        path: path.display().to_string(),
        exists: path.exists(),
        package_kind: UpdatePackageKind::Unknown,
        package_version: None,
        current_version: current_version.to_string(),
        version_relation: UpdateVersionRelation::Unknown,
        updater_path: None,
        can_launch: false,
        error: None,
    };

    if !path.exists() {
        inspection.error = Some("Update package was not found".to_string());
        return inspection;
    }

    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| value.to_ascii_lowercase())
        .unwrap_or_default();

    if extension == "json" {
        inspection.package_kind = UpdatePackageKind::ReleaseManifest;
        match read_release_manifest(path) {
            Ok(manifest) => {
                inspection.package_version = Some(manifest.app_version.clone());
                inspection.version_relation =
                    compare_release_versions(&manifest.app_version, current_version);
                match validate_release_manifest_updater(path, &manifest, None) {
                    Ok(updater_path) => {
                        inspection.updater_path = Some(updater_path.display().to_string());
                        inspection.error = update_launch_block_reason(
                            inspection.version_relation,
                            current_version,
                        );
                        inspection.can_launch = inspection.error.is_none();
                    }
                    Err(error) => {
                        let updater_path = path
                            .parent()
                            .unwrap_or_else(|| std::path::Path::new("."))
                            .join(&manifest.artifacts.updater);
                        inspection.updater_path = Some(updater_path.display().to_string());
                        inspection.error = Some(error);
                    }
                }
            }
            Err(error) => {
                inspection.error = Some(format!("Invalid Clipnova release manifest: {}", error));
            }
        }

        return inspection;
    }

    if extension == "exe" {
        inspection.package_kind = UpdatePackageKind::UpdaterExe;
        inspection.updater_path = Some(path.display().to_string());
        inspection.package_version = parse_release_version_from_filename(path);

        if let Some(package_version) = inspection.package_version.as_deref() {
            inspection.version_relation =
                compare_release_versions(package_version, current_version);
            match companion_release_manifest_for_updater(path)
                .and_then(|manifest_path| {
                    read_release_manifest(&manifest_path).map(|manifest| (manifest_path, manifest))
                })
                .and_then(|(manifest_path, manifest)| {
                    validate_release_manifest_updater(&manifest_path, &manifest, Some(path))
                }) {
                Ok(validated_updater) => {
                    inspection.updater_path = Some(validated_updater.display().to_string());
                    inspection.error =
                        update_launch_block_reason(inspection.version_relation, current_version);
                    inspection.can_launch = inspection.error.is_none();
                }
                Err(error) => {
                    inspection.error = Some(error);
                }
            }
        } else {
            inspection.error =
                Some("Selected file is not a Clipnova updater executable".to_string());
        }

        return inspection;
    }

    inspection.error = Some("Select a Clipnova updater EXE or release manifest JSON".to_string());
    inspection
}

fn resolve_updater_from_package(path: &std::path::Path) -> Result<std::path::PathBuf, String> {
    if !path.exists() {
        return Err("Update package was not found".to_string());
    }

    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| value.to_ascii_lowercase())
        .unwrap_or_default();

    if extension == "json" {
        let manifest = read_release_manifest(path)?;
        return validate_release_manifest_updater(path, &manifest, None);
    }

    if extension == "exe" && parse_release_version_from_filename(path).is_some() {
        let manifest_path = companion_release_manifest_for_updater(path)?;
        let manifest = read_release_manifest(&manifest_path)?;
        return validate_release_manifest_updater(&manifest_path, &manifest, Some(path));
    }

    Err("Select a Clipnova updater EXE or release manifest JSON".to_string())
}

#[tauri::command]
pub fn consume_bootstrapper_setup() -> Result<Option<BootstrapperSetup>, String> {
    let path = bootstrapper_setup_path()?;
    if !path.exists() {
        return Ok(None);
    }

    let raw = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
    let data: serde_json::Value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    let locale = data
        .get("locale")
        .and_then(|value| value.as_str())
        .unwrap_or("en")
        .to_string();
    let theme = data
        .get("theme")
        .and_then(|value| value.as_str())
        .unwrap_or("dark-default")
        .to_string();

    std::fs::remove_file(&path).map_err(|e| e.to_string())?;

    Ok(Some(BootstrapperSetup { locale, theme }))
}

#[tauri::command]
pub fn get_update_overview(app: tauri::AppHandle) -> Result<UpdateOverview, String> {
    let executable_path = std::env::current_exe().map_err(|e| e.to_string())?;
    let install_dir = current_installation_dir(&app)?;
    let data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;

    Ok(UpdateOverview {
        current_version: app.package_info().version.to_string(),
        install_dir: install_dir.display().to_string(),
        executable_path: executable_path.display().to_string(),
        data_dir: data_dir.display().to_string(),
    })
}

#[tauri::command]
pub fn was_launched_by_autostart(launch_context: State<'_, crate::LaunchContext>) -> bool {
    launch_context.launched_by_autostart
}

#[tauri::command]
pub fn pick_update_package() -> Result<Option<String>, String> {
    Ok(rfd::FileDialog::new()
        .set_title("Select Clipnova updater or release manifest")
        .add_filter("Clipnova update package", &["exe", "json"])
        .pick_file()
        .map(|path| path.display().to_string()))
}

#[tauri::command]
pub fn inspect_update_package(
    path: String,
    app: tauri::AppHandle,
) -> Result<UpdatePackageInspection, String> {
    let trimmed = path.trim().trim_matches('"');
    if trimmed.is_empty() {
        return Err("Update package path is empty".to_string());
    }

    Ok(inspect_update_package_path(
        &normalize_update_package_path(trimmed),
        &app.package_info().version.to_string(),
    ))
}

#[tauri::command]
pub fn launch_update_package(path: String, app: tauri::AppHandle) -> Result<(), String> {
    let trimmed = path.trim().trim_matches('"');
    if trimmed.is_empty() {
        return Err("Update package path is empty".to_string());
    }

    let normalized_path = normalize_update_package_path(trimmed);
    let inspection =
        inspect_update_package_path(&normalized_path, &app.package_info().version.to_string());
    if !inspection.can_launch {
        return Err(inspection
            .error
            .unwrap_or_else(|| "This update package cannot be launched".to_string()));
    }

    let install_dir = current_installation_dir(&app)?;
    let updater_path = resolve_updater_from_package(&normalized_path)?;
    let working_dir = updater_path
        .parent()
        .map(std::path::Path::to_path_buf)
        .unwrap_or_else(|| install_dir.clone());

    std::process::Command::new(&updater_path)
        .current_dir(&working_dir)
        .env("CLIPNOVA_BOOTSTRAPPER_MODE", "updater")
        .env(
            "CLIPNOVA_BOOTSTRAPPER_TARGET_PATH",
            install_dir.display().to_string(),
        )
        .env("CLIPNOVA_BOOTSTRAPPER_AUTOSTART_UPDATE", "1")
        .spawn()
        .map_err(|e| format!("Failed to launch Clipnova updater: {}", e))?;

    app.exit(0);
    Ok(())
}

/// Sync current theme + locale to extension_prefs.json so the HTTP bridge can serve them
#[tauri::command]
pub async fn sync_extension_prefs(
    app: tauri::AppHandle,
    theme_id: String,
    locale: String,
    ws: State<'_, crate::ws_bridge::WsState>,
) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let path = dir.join("extension_prefs.json");
    let prefs = serde_json::json!({
        "theme_id": theme_id,
        "locale": locale,
        "updated_at": chrono::Utc::now().timestamp_millis()
    });
    std::fs::write(path, serde_json::to_string_pretty(&prefs).unwrap())
        .map_err(|e| e.to_string())?;

    // Update WebSocket bridge state so WELCOME messages include correct locale
    crate::ws_bridge::set_locale(&ws, locale).await;

    Ok(())
}

/// Quick paste: write to clipboard, close popup, simulate Ctrl+V
#[tauri::command]
pub fn paste_and_close(
    app: tauri::AppHandle,
    content: String,
    content_type: String,
    _db: Db,
) -> Result<(), String> {
    // Set clipboard content (skip for images — copy_image_to_clipboard already did it)
    if content_type != "image" {
        crate::clipboard::pause_monitor();

        // Retry loop for clipboard access (monitor may hold the lock)
        let mut wrote_clipboard = false;
        for attempt in 0..3 {
            if attempt > 0 {
                std::thread::sleep(std::time::Duration::from_millis(50));
            }
            if let Ok(mut clipboard) = arboard::Clipboard::new() {
                if clipboard.set_text(&content).is_ok() {
                    wrote_clipboard = true;
                    break;
                }
            }
        }

        crate::clipboard::resume_monitor();

        if !wrote_clipboard {
            return Err("Failed to write content to clipboard".to_string());
        }
    }

    // Close the quick paste popup
    crate::quick_paste_window::close_popup(&app);

    // Wait for window to close, then simulate paste
    let is_image_paste = content_type == "image";
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(90));
        crate::quick_paste_window::restore_target_window();
        std::thread::sleep(std::time::Duration::from_millis(if is_image_paste {
            140
        } else {
            80
        }));
        crate::quick_paste_window::simulate_paste();
    });

    Ok(())
}

/// Paste clipboard content as plain text (strip all formatting)
#[tauri::command]
pub fn paste_as_plain_text() -> Result<(), String> {
    if let Ok(mut clipboard) = arboard::Clipboard::new() {
        // Read current clipboard text
        if let Ok(text) = clipboard.get_text() {
            // Re-set as plain text (strips HTML/RTF formatting)
            let _ = clipboard.set_text(&text);
            // Small delay then simulate paste
            std::thread::spawn(|| {
                std::thread::sleep(std::time::Duration::from_millis(50));
                crate::quick_paste_window::simulate_paste();
            });
            return Ok(());
        }
    }
    Err("Failed to read clipboard".into())
}

/// Close the quick paste popup (called from React on Escape)
#[tauri::command]
pub fn close_quickpaste(app: tauri::AppHandle) {
    crate::quick_paste_window::close_popup(&app);
}

/// Open the quick paste popup from UI surfaces like Tray Hub
#[tauri::command]
pub fn show_quickpaste_window(app: tauri::AppHandle) {
    crate::tray_hub_window::close_popup(&app);
    crate::quick_paste_window::open_popup(&app);
}

/// Toggle drag mode: while active, blur-to-close is suppressed so users can drag clips out
#[tauri::command]
pub fn set_quickpaste_drag_mode(active: bool) {
    crate::quick_paste_window::set_drag_mode(active);
}

/// Show and focus the main window
#[tauri::command]
pub fn show_main_window(app: tauri::AppHandle) {
    crate::tray_hub_window::close_popup(&app);
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.set_focus();
        let _ = window.emit("app:shown", ());
    }
}

/// Show and focus the main window, then ask the frontend to open a specific target UI.
#[tauri::command]
pub fn show_main_window_target(target: Option<String>, app: tauri::AppHandle) {
    crate::tray_hub_window::close_popup(&app);
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.set_focus();
        let _ = window.emit("app:shown", ());
        if let Some(target) = target {
            let _ = window.emit("app:open-target", target);
        }
    }
}

/// Copy a clip back to the system clipboard without pasting it.
#[tauri::command]
pub fn copy_clip_to_clipboard(id: String, db: Db) -> Result<(), String> {
    let clip = db.get_clip_by_id(&id)?;

    if clip.content_type == "image" {
        let images_dir = db.app_data_dir.join("images");
        let edited_path = images_dir.join(format!("{}_edited.png", clip.id));
        let image_bytes = if edited_path.exists() {
            std::fs::read(&edited_path)
                .map_err(|e| format!("Failed to read edited image file: {}", e))?
        } else {
            resolve_image_bytes(&clip.content, &images_dir)?
        };
        let image = image::load_from_memory(&image_bytes).map_err(|e| e.to_string())?;
        let rgba = image.into_rgba8();
        let (w, h) = rgba.dimensions();

        crate::clipboard::pause_monitor();

        let result = {
            #[cfg(target_os = "windows")]
            {
                write_image_to_clipboard_win32(&image_bytes, &rgba, w, h)
            }
            #[cfg(not(target_os = "windows"))]
            {
                let mut clipboard = arboard::Clipboard::new().map_err(|e| e.to_string())?;
                let img_data = arboard::ImageData {
                    width: w as usize,
                    height: h as usize,
                    bytes: std::borrow::Cow::Owned(rgba.into_raw()),
                };
                clipboard.set_image(img_data).map_err(|e| e.to_string())
            }
        };

        crate::clipboard::resume_monitor();
        result?;
    } else {
        let mut clipboard = arboard::Clipboard::new().map_err(|e| e.to_string())?;
        clipboard
            .set_text(&clip.content)
            .map_err(|e| e.to_string())?;
    }

    Ok(())
}

#[tauri::command]
pub fn get_monitoring_status() -> bool {
    crate::clipboard::is_monitoring_enabled()
}

#[tauri::command]
pub fn toggle_monitoring(app: tauri::AppHandle) -> bool {
    let enabled = crate::clipboard::toggle_monitoring();
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.emit("monitoring:changed", enabled);
    }
    enabled
}

#[tauri::command]
pub fn quit_app(app: tauri::AppHandle) {
    crate::tray_hub_window::close_popup(&app);
    app.exit(0);
}

/// Focus main window and open image editor for a specific clip
#[tauri::command]
pub fn focus_main_and_edit_image(clip_id: String, app: tauri::AppHandle) {
    // Close QuickPaste popup first
    crate::quick_paste_window::close_popup(&app);

    // Show and focus main window
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.set_focus();
        let _ = window.emit("app:shown", ());
        // Emit event to open image editor for this clip
        let _ = window.emit("edit-image", serde_json::json!({ "clipId": clip_id }));
    }
}

// ──── Smart Paste Transforms ────

#[tauri::command]
pub fn get_transforms(
    content: String,
    content_type: String,
    privacy_sensitive: Option<bool>,
    app: tauri::AppHandle,
    runtime: LocalAiRuntime<'_>,
    models: LocalAiModels<'_>,
    runtimes: LocalAiRuntimePackages<'_>,
) -> Vec<crate::ai::TransformInfo> {
    let ai_config = crate::ai::load_config(&app.path().app_data_dir().unwrap());
    let ai_configured = any_ai_route_available(
        &app,
        &ai_config,
        AiAvailabilityTaskKind::Generation,
        privacy_sensitive.unwrap_or(false),
        &runtime,
        &models,
        &runtimes,
    );
    crate::ai::get_available_transforms(&content, &content_type, ai_configured)
}

#[tauri::command]
pub async fn apply_transform(
    content: String,
    transform_id: String,
    privacy_sensitive: Option<bool>,
    app: tauri::AppHandle,
) -> Result<String, String> {
    // Try offline transform first
    match crate::ai::apply_offline_transform(&content, &transform_id) {
        Ok(result) => return Ok(result),
        Err(e) if e.starts_with("Unknown offline transform") => {
            // Not an offline transform — try AI
        }
        Err(e) => return Err(e), // Offline transform failed (e.g. invalid JSON)
    }

    // AI transform
    let ai_config = crate::ai::load_config(&app.path().app_data_dir().unwrap());
    crate::local_ai_router::transform_text(
        &app,
        &content,
        &transform_id,
        &ai_config,
        privacy_sensitive.unwrap_or(false),
    )
    .await
}

// ── General Config ──

#[tauri::command]
pub fn load_general_config(
    app: tauri::AppHandle,
) -> Result<crate::general_config::GeneralConfig, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    Ok(crate::general_config::load_general_config(&dir))
}

fn apply_winv_runtime_policy(
    app: &tauri::AppHandle,
    config: &crate::general_config::GeneralConfig,
) -> Result<(), String> {
    if config.disable_win_clipboard_history || config.replace_win_v {
        crate::keyboard_hook::set_windows_clipboard_history(false)?;
    } else {
        crate::keyboard_hook::set_windows_clipboard_history(true)?;
    }

    if config.replace_win_v {
        crate::keyboard_hook::install_win_v_hook(app)?;
    } else {
        crate::keyboard_hook::uninstall_win_v_hook();
    }

    crate::hotkeys::sync_quickpaste_hotkey_policy(app, config.replace_win_v)?;
    Ok(())
}

#[tauri::command]
pub fn save_general_config(
    config: crate::general_config::GeneralConfig,
    app: tauri::AppHandle,
) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let current = crate::general_config::load_general_config(&dir);
    let mut normalized = config;

    if normalized.replace_win_v {
        normalized.disable_win_clipboard_history = true;
    }

    let winv_changed = current.disable_win_clipboard_history
        != normalized.disable_win_clipboard_history
        || current.replace_win_v != normalized.replace_win_v;

    if winv_changed {
        apply_winv_runtime_policy(&app, &normalized)?;
    }

    crate::general_config::save_general_config(&normalized, &dir)?;
    Ok(())
}

#[tauri::command]
pub fn get_win_clipboard_history_status() -> bool {
    crate::keyboard_hook::is_windows_clipboard_history_enabled()
}

/// Returns current Win+V mode status for Settings UI.
#[derive(serde::Serialize)]
pub struct WinVStatus {
    /// true if Win+V is currently configured to open ClipNova
    pub active: bool,
    /// true if the keyboard hook is currently installed
    pub hook_installed: bool,
    /// true if registry DisabledHotkeys contains 'V'
    pub registry_configured: bool,
}

#[tauri::command]
pub fn get_winv_status(_app: tauri::AppHandle) -> Result<WinVStatus, String> {
    let clipboard_disabled = !crate::keyboard_hook::is_windows_clipboard_history_enabled();
    let hook_installed = crate::keyboard_hook::is_win_v_hook_active();

    Ok(WinVStatus {
        active: hook_installed,
        hook_installed,
        registry_configured: clipboard_disabled,
    })
}

/// Toggle Win+V mode: enable or disable in one atomic operation.
/// When enabling: sets registry → restarts Explorer → installs hook → clears Alt+V hotkey.
/// When disabling: clears registry → restarts Explorer → uninstalls hook → re-registers Alt+V.
#[tauri::command]
pub fn set_winv_mode(enable: bool, app: tauri::AppHandle) -> Result<WinVStatus, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let mut config = crate::general_config::load_general_config(&dir);

    if enable {
        // 1. Disable Windows Clipboard History + set DisabledHotkeys
        crate::keyboard_hook::set_windows_clipboard_history(false)?;
        config.disable_win_clipboard_history = true;

        // 2. Restart Explorer to apply registry
        crate::keyboard_hook::restart_explorer()?;

        // 3. Install the keyboard hook
        crate::keyboard_hook::install_win_v_hook(&app)?;

        // 4. Disable Alt+V hotkey (Win+V replaces it)
        crate::hotkeys::sync_quickpaste_hotkey_policy(&app, true)?;

        config.replace_win_v = true;
    } else {
        // 1. Uninstall the keyboard hook
        crate::keyboard_hook::uninstall_win_v_hook();

        // 2. Re-enable Windows Clipboard History + remove DisabledHotkeys
        crate::keyboard_hook::set_windows_clipboard_history(true)?;
        config.disable_win_clipboard_history = false;

        // 3. Restart Explorer to apply registry
        crate::keyboard_hook::restart_explorer()?;

        // 4. Re-enable Alt+V hotkey
        crate::hotkeys::sync_quickpaste_hotkey_policy(&app, false)?;

        config.replace_win_v = false;
    }

    // Persist config
    crate::general_config::save_general_config(&config, &dir)?;

    get_winv_status(app)
}

// ── Clear on Lock Config ──

#[tauri::command]
pub fn get_clear_on_lock_config(
    app: tauri::AppHandle,
) -> Result<crate::session_lock::ClearOnLockConfig, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    Ok(crate::session_lock::load_config(&dir))
}

#[tauri::command]
pub fn save_clear_on_lock_config(
    config: crate::session_lock::ClearOnLockConfig,
    app: tauri::AppHandle,
) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    crate::session_lock::save_config(&config, &dir)
}

// ── Excluded Apps Config ──

#[tauri::command]
pub fn get_excluded_apps_config(
    app: tauri::AppHandle,
) -> Result<crate::clipboard::ExcludedAppsConfig, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    Ok(crate::clipboard::load_excluded_apps_config(&dir))
}

#[tauri::command]
pub fn save_excluded_apps_config(
    config: crate::clipboard::ExcludedAppsConfig,
    app: tauri::AppHandle,
) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    crate::clipboard::save_excluded_apps_config(&config, &dir)
}

#[tauri::command]
pub fn add_excluded_app(
    app_name: String,
    app: tauri::AppHandle,
) -> Result<crate::clipboard::ExcludedAppsConfig, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let mut config = crate::clipboard::load_excluded_apps_config(&dir);
    let lower = app_name.to_lowercase();
    if !config
        .excluded_apps
        .iter()
        .any(|a| a.to_lowercase() == lower)
    {
        config.excluded_apps.push(app_name);
        crate::clipboard::save_excluded_apps_config(&config, &dir)?;
    }
    Ok(config)
}

#[tauri::command]
pub fn remove_excluded_app(
    app_name: String,
    app: tauri::AppHandle,
) -> Result<crate::clipboard::ExcludedAppsConfig, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let mut config = crate::clipboard::load_excluded_apps_config(&dir);
    let lower = app_name.to_lowercase();
    config.excluded_apps.retain(|a| a.to_lowercase() != lower);
    crate::clipboard::save_excluded_apps_config(&config, &dir)?;
    Ok(config)
}

// ── Blacklist URL ──

#[tauri::command]
pub fn add_blacklisted_url(
    url_pattern: String,
    app: tauri::AppHandle,
) -> Result<crate::clipboard::ExcludedAppsConfig, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let mut config = crate::clipboard::load_excluded_apps_config(&dir);
    let lower = url_pattern.to_lowercase();
    if !config
        .excluded_urls
        .iter()
        .any(|u| u.to_lowercase() == lower)
    {
        config.excluded_urls.push(url_pattern);
        crate::clipboard::save_excluded_apps_config(&config, &dir)?;
    }
    Ok(config)
}

#[tauri::command]
pub fn remove_blacklisted_url(
    url_pattern: String,
    app: tauri::AppHandle,
) -> Result<crate::clipboard::ExcludedAppsConfig, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let mut config = crate::clipboard::load_excluded_apps_config(&dir);
    let lower = url_pattern.to_lowercase();
    config.excluded_urls.retain(|u| u.to_lowercase() != lower);
    crate::clipboard::save_excluded_apps_config(&config, &dir)?;
    Ok(config)
}

// ── Smart Collections ──

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
pub struct SmartCollectionRule {
    pub field: String, // "content_type", "source_app", "source_url", "tag", "content_contains"
    pub operator: String, // "equals", "contains", "starts_with", "regex"
    pub value: String,
}

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
pub struct SmartCollection {
    pub id: String,
    pub name: String,
    pub icon: String,
    pub rules: Vec<SmartCollectionRule>,
    pub match_all: bool, // true = AND, false = OR
}

#[tauri::command]
pub fn get_smart_collections(app: tauri::AppHandle) -> Result<Vec<SmartCollection>, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let path = dir.join("smart_collections.json");
    if let Ok(data) = std::fs::read_to_string(&path) {
        serde_json::from_str(&data).map_err(|e| e.to_string())
    } else {
        Ok(vec![])
    }
}

#[tauri::command]
pub fn save_smart_collections(
    collections: Vec<SmartCollection>,
    app: tauri::AppHandle,
) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let path = dir.join("smart_collections.json");
    let json = serde_json::to_string_pretty(&collections).map_err(|e| e.to_string())?;
    std::fs::write(path, json).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_clips_for_smart_collection(
    collection_id: String,
    app: tauri::AppHandle,
    db: Db,
) -> Result<Vec<crate::database::Clip>, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let path = dir.join("smart_collections.json");
    let collections: Vec<SmartCollection> = if let Ok(data) = std::fs::read_to_string(&path) {
        serde_json::from_str(&data).unwrap_or_default()
    } else {
        return Ok(vec![]);
    };

    let collection = collections
        .iter()
        .find(|c| c.id == collection_id)
        .ok_or_else(|| "Collection not found".to_string())?;

    // Get recent clips and filter by rules
    let all_clips = db.get_clips(500, 0, None)?;
    let matched: Vec<crate::database::Clip> = all_clips
        .into_iter()
        .filter(|clip| {
            let results: Vec<bool> = collection
                .rules
                .iter()
                .map(|rule| match_rule(rule, clip))
                .collect();

            if collection.match_all {
                results.iter().all(|r| *r)
            } else {
                results.iter().any(|r| *r)
            }
        })
        .collect();

    Ok(matched)
}

fn match_rule(rule: &SmartCollectionRule, clip: &crate::database::Clip) -> bool {
    let field_value = match rule.field.as_str() {
        "content_type" => clip.content_type.clone(),
        "source_app" => clip.source_app.clone().unwrap_or_default(),
        "source_url" => clip.source_url.clone().unwrap_or_default(),
        "content" => clip.content.clone(),
        "ai_category" => clip.ai_category.clone().unwrap_or_default(),
        "tag" => clip.tags.join(","),
        _ => String::new(),
    };

    let field_lower = field_value.to_lowercase();
    let val_lower = rule.value.to_lowercase();

    match rule.operator.as_str() {
        "equals" => field_lower == val_lower,
        "contains" => field_lower.contains(&val_lower),
        "starts_with" => field_lower.starts_with(&val_lower),
        "not_contains" => !field_lower.contains(&val_lower),
        "regex" => regex::Regex::new(&rule.value)
            .map(|re| re.is_match(&field_value))
            .unwrap_or(false),
        _ => false,
    }
}

// ──── Clipnova Notes ────

#[tauri::command]
pub fn create_note(
    db: Db,
    title: String,
    folder: Option<String>,
) -> Result<crate::database::Note, String> {
    let id = uuid::Uuid::new_v4().to_string();
    db.create_note(&id, &title, &folder.unwrap_or_default())
}

#[tauri::command]
pub fn get_note(db: Db, id: String) -> Result<crate::database::Note, String> {
    db.get_note(&id)
}

#[tauri::command]
pub fn list_notes(db: Db, folder: Option<String>) -> Result<Vec<crate::database::Note>, String> {
    db.list_notes(folder.as_deref())
}

#[tauri::command]
pub fn update_note(
    db: Db,
    id: String,
    title: String,
    content: String,
    tags: Option<Vec<String>>,
    privacy_flag: Option<bool>,
    source_clip_ids: Option<Vec<String>>,
) -> Result<crate::database::Note, String> {
    db.update_note(
        &id,
        &title,
        &content,
        tags.as_deref(),
        privacy_flag,
        source_clip_ids.as_deref(),
    )
}

fn merge_restored_note_provenance(
    current_note: &crate::database::Note,
    version: &crate::database::NoteVersion,
) -> (bool, Vec<String>) {
    let restored_privacy_flag = version.privacy_flag || current_note.privacy_flag;
    let restored_source_clip_ids = if version.source_clip_ids.is_empty() {
        current_note.source_clip_ids.clone()
    } else {
        version.source_clip_ids.clone()
    };

    (restored_privacy_flag, restored_source_clip_ids)
}

fn merge_manual_clip_meta(
    clip: &crate::database::Clip,
    meta: &crate::ai::AiClipMeta,
) -> Option<(Option<String>, Option<String>, Vec<String>)> {
    let next_category = meta.category.clone().or_else(|| clip.ai_category.clone());
    let next_summary = meta.summary.clone().or_else(|| clip.ai_summary.clone());

    let mut next_tags = clip.tags.clone();
    for tag in &meta.suggested_tags {
        let normalized = tag.trim();
        if normalized.is_empty() {
            continue;
        }
        if !next_tags.iter().any(|existing| existing == normalized) {
            next_tags.push(normalized.to_string());
        }
    }

    if next_category == clip.ai_category
        && next_summary == clip.ai_summary
        && next_tags == clip.tags
    {
        None
    } else {
        Some((next_category, next_summary, next_tags))
    }
}

fn merge_workflow_auto_category_meta(
    clip: &crate::database::Clip,
    meta: &crate::ai::AiClipMeta,
) -> Option<(Option<String>, Vec<String>)> {
    let next_category = meta.category.clone().or_else(|| clip.ai_category.clone());

    let mut next_tags = clip.tags.clone();
    for tag in &meta.suggested_tags {
        let normalized = tag.trim();
        if normalized.is_empty() {
            continue;
        }
        if !next_tags.iter().any(|existing| existing == normalized) {
            next_tags.push(normalized.to_string());
        }
    }

    if next_category == clip.ai_category && next_tags == clip.tags {
        None
    } else {
        Some((next_category, next_tags))
    }
}

fn clip_embedding_candidate(content_type: &str, content: &str) -> bool {
    content_type != "image" && content.len() >= 10
}

#[tauri::command]
pub fn delete_note(db: Db, id: String) -> Result<(), String> {
    db.delete_note(&id)
}

#[tauri::command]
pub fn toggle_note_favorite(db: Db, id: String) -> Result<crate::database::Note, String> {
    db.toggle_note_favorite(&id)?;
    db.get_note(&id)
}

#[tauri::command]
pub fn toggle_note_pinned(db: Db, id: String) -> Result<crate::database::Note, String> {
    db.toggle_note_pinned(&id)?;
    db.get_note(&id)
}

#[tauri::command]
pub fn save_note_version(
    db: Db,
    note_id: String,
    title: String,
    content: String,
    is_auto: Option<bool>,
    max_versions: Option<i64>,
) -> Result<(), String> {
    let version_id = uuid::Uuid::new_v4().to_string();
    let note = db.get_note(&note_id)?;
    db.save_note_version(
        &version_id,
        &note_id,
        &title,
        &content,
        note.privacy_flag,
        &note.source_clip_ids,
        is_auto.unwrap_or(false),
        max_versions.unwrap_or(50),
    )
}

#[tauri::command]
pub fn list_note_versions(
    db: Db,
    note_id: String,
) -> Result<Vec<crate::database::NoteVersion>, String> {
    db.list_note_versions(&note_id)
}

#[tauri::command]
pub fn get_note_version(
    db: Db,
    version_id: String,
) -> Result<crate::database::NoteVersion, String> {
    db.get_note_version(&version_id)
}

#[tauri::command]
pub fn restore_note_version(
    db: Db,
    note_id: String,
    version_id: String,
) -> Result<crate::database::Note, String> {
    let current_note = db.get_note(&note_id)?;
    let version = db.get_note_version(&version_id)?;
    let (restored_privacy_flag, restored_source_clip_ids) =
        merge_restored_note_provenance(&current_note, &version);
    db.update_note(
        &note_id,
        &version.title,
        &version.content,
        Some(&current_note.tags),
        Some(restored_privacy_flag),
        Some(&restored_source_clip_ids),
    )
}

// ──── Clipnova Compose ────

#[tauri::command]
pub fn create_compose_document(
    db: Db,
    title: String,
    template: Option<String>,
) -> Result<crate::database::ComposeDocument, String> {
    let id = uuid::Uuid::new_v4().to_string();
    db.create_compose_document(&id, &title, &template.unwrap_or_default())
}

#[tauri::command]
pub fn list_compose_documents(db: Db) -> Result<Vec<crate::database::ComposeDocument>, String> {
    db.list_compose_documents()
}

#[tauri::command]
pub fn get_compose_document(
    db: Db,
    id: String,
) -> Result<crate::database::ComposeDocument, String> {
    db.get_compose_document(&id)
}

#[tauri::command]
pub fn update_compose_document(db: Db, id: String, title: String) -> Result<(), String> {
    db.update_compose_document(&id, &title)
}

#[tauri::command]
pub fn delete_compose_document(db: Db, id: String) -> Result<(), String> {
    db.delete_compose_document(&id)
}

#[tauri::command]
pub fn add_compose_block(
    db: Db,
    document_id: String,
    block_type: String,
    content: Option<String>,
    meta: Option<String>,
    x: Option<f64>,
    y: Option<f64>,
    width: Option<f64>,
    height: Option<f64>,
    source_clip_id: Option<String>,
) -> Result<crate::database::ComposeBlock, String> {
    let now = chrono::Utc::now().timestamp_millis();
    let block = crate::database::ComposeBlock {
        id: uuid::Uuid::new_v4().to_string(),
        document_id,
        block_type,
        content: content.unwrap_or_default(),
        meta: meta.unwrap_or_else(|| "{}".to_string()),
        x: x.unwrap_or(0.0),
        y: y.unwrap_or(0.0),
        width: width.unwrap_or(300.0),
        height: height.unwrap_or(150.0),
        sort_order: 0,
        group_id: None,
        source_clip_id,
        pinned_clip_ids: "[]".to_string(),
        created_at: now,
        updated_at: now,
    };
    db.add_compose_block(&block)?;
    Ok(block)
}

#[tauri::command]
pub fn get_compose_blocks(
    db: Db,
    document_id: String,
) -> Result<Vec<crate::database::ComposeBlock>, String> {
    db.get_compose_blocks(&document_id)
}

#[tauri::command]
pub fn update_compose_block(db: Db, block: crate::database::ComposeBlock) -> Result<(), String> {
    db.update_compose_block(&block)
}

#[tauri::command]
pub fn apply_compose_layout(
    db: Db,
    document_id: String,
    blocks: Vec<crate::database::ComposeBlock>,
) -> Result<Vec<crate::database::ComposeBlock>, String> {
    db.apply_compose_layout(&document_id, &blocks)
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ComposeSeedBlockSpec {
    pub block_type: String,
    pub content: Option<String>,
    pub meta: Option<String>,
    pub width: Option<f64>,
    pub height: Option<f64>,
    pub source_clip_id: Option<String>,
    pub pinned_clip_ids: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ComposeSeededDocumentResult {
    pub document: crate::database::ComposeDocument,
    pub blocks: Vec<crate::database::ComposeBlock>,
}

fn compose_seed_specs_to_blocks(
    document_id: &str,
    specs: Vec<ComposeSeedBlockSpec>,
) -> Vec<crate::database::ComposeBlock> {
    let now = chrono::Utc::now().timestamp_millis();

    specs
        .into_iter()
        .enumerate()
        .map(|(index, spec)| crate::database::ComposeBlock {
            id: uuid::Uuid::new_v4().to_string(),
            document_id: document_id.to_string(),
            block_type: spec.block_type,
            content: spec.content.unwrap_or_default(),
            meta: spec.meta.unwrap_or_else(|| "{}".to_string()),
            x: 0.0,
            y: (index as f64) * 1000.0,
            width: spec.width.unwrap_or(320.0),
            height: spec.height.unwrap_or(120.0),
            sort_order: index as i64,
            group_id: None,
            source_clip_id: spec.source_clip_id,
            pinned_clip_ids: spec.pinned_clip_ids.unwrap_or_else(|| "[]".to_string()),
            created_at: now,
            updated_at: now,
        })
        .collect()
}

#[tauri::command]
pub fn create_seeded_compose_document(
    db: Db,
    title: String,
    template: String,
    specs: Vec<ComposeSeedBlockSpec>,
) -> Result<ComposeSeededDocumentResult, String> {
    let id = uuid::Uuid::new_v4().to_string();
    let blocks = compose_seed_specs_to_blocks(&id, specs);
    let (document, blocks) = db.create_seeded_compose_document(&id, &title, &template, &blocks)?;
    Ok(ComposeSeededDocumentResult { document, blocks })
}

#[tauri::command]
pub fn seed_compose_document_blocks(
    db: Db,
    document_id: String,
    specs: Vec<ComposeSeedBlockSpec>,
) -> Result<Vec<crate::database::ComposeBlock>, String> {
    let blocks = compose_seed_specs_to_blocks(&document_id, specs);
    db.seed_compose_document_blocks(&document_id, &blocks)
}

#[tauri::command]
pub fn delete_compose_block(db: Db, block_id: String) -> Result<(), String> {
    db.delete_compose_block(&block_id)
}

pub(crate) fn translate_language_name(code: &str) -> &'static str {
    match code {
        "en" => "English",
        "ru" => "Russian",
        "de" => "German",
        "es" => "Spanish",
        "fr" => "French",
        "uk" => "Ukrainian",
        "pl" => "Polish",
        "zh" => "Chinese (Simplified)",
        "ja" => "Japanese",
        "ko" => "Korean",
        "pt" => "Portuguese",
        "it" => "Italian",
        "ar" => "Arabic",
        "tr" => "Turkish",
        _ => "English",
    }
}

#[tauri::command]
pub async fn compose_ai_transform(
    action: String,
    content: String,
    privacy_sensitive: Option<bool>,
    app: tauri::AppHandle,
) -> Result<String, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let config = crate::ai::load_config(&dir);

    let system_prompt = match action.as_str() {
        "structure" => "You are a document editor. Add logical headings (## and ###) and reorder the content into a well-structured document. Return ONLY the restructured markdown text, nothing else.",
        "fix_grammar" => "You are a proofreader. Fix all grammar, spelling, and punctuation errors in the text. Keep the original meaning and formatting. Return ONLY the corrected text.",
        "to_table" => "Convert the following data/list into a well-formatted markdown table. Infer column headers from the content. Return ONLY the markdown table.",
        "summary" => "Write a concise TL;DR summary (2-3 sentences) of the following content, then add a horizontal rule (---) and include the original content below. Return ONLY the markdown.",
        "readme" => "Format the following content as a professional GitHub README.md with: title, badges placeholder, description, installation, usage, and license sections. Use the content as source material. Return ONLY the markdown.",
        "report" => "Reformat the following content as a professional business report with: title, executive summary, sections with headings, and conclusion. Return ONLY the markdown.",
        "translate_en" => "Translate the following text to English. Preserve all markdown formatting. Return ONLY the translated text.",
        "translate_ru" => "Translate the following text to Russian. Preserve all markdown formatting. Return ONLY the translated text.",
        "explain" => "Simplify the following technical text so that a non-technical person can understand it. Keep it concise. Return ONLY the simplified text.",
        "expand" => "Expand each point/item in the following list into a full paragraph with details and examples. Return ONLY the expanded text in markdown.",
        "tone_formal" => "Rewrite the following text in a formal, professional tone. Return ONLY the rewritten text.",
        "tone_casual" => "Rewrite the following text in a casual, friendly, conversational tone. Return ONLY the rewritten text.",
        "tone_technical" => "Rewrite the following text in a precise technical style with proper terminology. Return ONLY the rewritten text.",
        "merge" => "Merge the following separate text blocks into one coherent, well-flowing document. Don't just concatenate — create smooth transitions between ideas. Return ONLY the merged text in markdown.",
        other if other.starts_with("translate:") => {
            let lang_code = &other["translate:".len()..];
            let lang_name = translate_language_name(lang_code);
            let dynamic_prompt = format!(
                "Auto-detect the source language of the following text and translate it to {}. Preserve all markdown formatting. Return ONLY the translated text, nothing else.",
                lang_name
            );
            return crate::local_ai_router::compose_transform(
                &app,
                &dynamic_prompt,
                &content,
                &config,
                privacy_sensitive.unwrap_or(false),
            )
            .await;
        }
        _ => return Err(format!("Unknown AI action: {}", action)),
    };

    crate::local_ai_router::compose_transform(
        &app,
        system_prompt,
        &content,
        &config,
        privacy_sensitive.unwrap_or(false),
    )
    .await
}

// ──── Compose Snapshots ────

#[tauri::command]
pub fn create_compose_snapshot(
    db: Db,
    document_id: String,
    name: String,
    blocks_json: String,
) -> Result<crate::database::ComposeSnapshot, String> {
    let id = uuid::Uuid::new_v4().to_string();
    db.create_compose_snapshot(&id, &document_id, &name, &blocks_json)
}

#[tauri::command]
pub fn list_compose_snapshots(
    db: Db,
    document_id: String,
) -> Result<Vec<crate::database::ComposeSnapshot>, String> {
    db.list_compose_snapshots(&document_id)
}

#[tauri::command]
pub fn delete_compose_snapshot(db: Db, snapshot_id: String) -> Result<(), String> {
    db.delete_compose_snapshot(&snapshot_id)
}

// ─── Clipboard Workflows ───

#[tauri::command]
pub fn create_workflow(
    db: Db,
    name: String,
    trigger_type: String,
    trigger_value: String,
    action_type: String,
    action_value: String,
    priority: i64,
) -> Result<crate::database::ClipboardWorkflow, String> {
    let id = uuid::Uuid::new_v4().to_string();
    db.create_workflow(
        &id,
        &name,
        &trigger_type,
        &trigger_value,
        &action_type,
        &action_value,
        priority,
    )
}

#[tauri::command]
pub fn list_workflows(db: Db) -> Result<Vec<crate::database::ClipboardWorkflow>, String> {
    db.list_workflows()
}

#[tauri::command]
pub fn update_workflow(db: Db, workflow: crate::database::ClipboardWorkflow) -> Result<(), String> {
    db.update_workflow(&workflow)
}

#[tauri::command]
pub fn delete_workflow(db: Db, workflow_id: String) -> Result<(), String> {
    db.delete_workflow(&workflow_id)
}

#[tauri::command]
pub async fn run_workflows_on_clip(
    db: Db<'_>,
    clip_id: String,
    app: tauri::AppHandle,
) -> Result<Vec<String>, String> {
    let mut clip = db.get_clip_by_id(&clip_id)?;
    let workflows = db.get_enabled_workflows()?;
    let mut actions_taken: Vec<String> = Vec::new();
    let ai_config = crate::ai::load_config(&app.path().app_data_dir().map_err(|e| e.to_string())?);
    let mut clip_changed = false;
    let mut clip_deleted = false;

    for wf in &workflows {
        if clip.deleted {
            break;
        }

        let matches = match wf.trigger_type.as_str() {
            "content_type" => clip.content_type == wf.trigger_value,
            "content_contains" => clip
                .content
                .to_lowercase()
                .contains(&wf.trigger_value.to_lowercase()),
            "source_app" => clip.source_app.as_deref().unwrap_or("") == wf.trigger_value,
            "source_url_contains" => clip
                .source_url
                .as_deref()
                .unwrap_or("")
                .to_lowercase()
                .contains(&wf.trigger_value.to_lowercase()),
            "content_length_gt" => {
                clip.content.len() > wf.trigger_value.parse::<usize>().unwrap_or(0)
            }
            "content_length_lt" => {
                clip.content.len() < wf.trigger_value.parse::<usize>().unwrap_or(usize::MAX)
            }
            "regex" => regex::Regex::new(&wf.trigger_value)
                .map(|re| re.is_match(&clip.content))
                .unwrap_or(false),
            _ => false,
        };

        if !matches {
            continue;
        }

        match wf.action_type.as_str() {
            "add_tag" => {
                let mut tags = clip.tags.clone();
                if !tags.contains(&wf.action_value) {
                    tags.push(wf.action_value.clone());
                    clip = db.update_tags(&clip_id, tags)?;
                    clip_changed = true;
                    actions_taken.push(format!("Added tag: {}", wf.action_value));
                }
            }
            "set_favorite" => {
                if !clip.favorited {
                    clip = db.toggle_favorite(&clip_id)?;
                    clip_changed = true;
                    actions_taken.push("Set favorite".to_string());
                }
            }
            "set_pin" => {
                if !clip.pinned {
                    clip = db.toggle_pin(&clip_id)?;
                    clip_changed = true;
                    actions_taken.push("Set pinned".to_string());
                }
            }
            "delete" => {
                db.delete_clip(&clip_id)?;
                clip_deleted = true;
                clip.deleted = true;
                actions_taken.push("Deleted clip".to_string());
            }
            "auto_category" => {
                let manual_category = wf.action_value.trim();
                if !manual_category.is_empty() {
                    if clip.ai_category.as_deref() != Some(manual_category) {
                        db.set_ai_fields(&clip_id, Some(manual_category), None)?;
                        clip = db.get_clip_by_id(&clip_id)?;
                        clip_changed = true;
                        actions_taken.push(format!("Set category: {}", manual_category));
                    }
                } else {
                    let meta = crate::local_ai_router::process_clip(
                        &app,
                        &clip.content,
                        &clip.content_type,
                        &ai_config,
                        clip.privacy_flag,
                    )
                    .await;
                    if let Some((category, tags)) = merge_workflow_auto_category_meta(&clip, &meta)
                    {
                        db.update_ai_meta(
                            &clip_id,
                            category.as_deref(),
                            clip.ai_summary.as_deref(),
                            &tags,
                        )?;
                        clip = db.get_clip_by_id(&clip_id)?;
                        clip_changed = true;
                        actions_taken.push("Auto-categorized clip".to_string());
                    }
                }
            }
            _ => {}
        }
    }

    if clip_changed && !clip_deleted {
        let _ = app.emit("clip:updated", &clip);
    }

    Ok(actions_taken)
}

// ─── Text Expanders ───

#[tauri::command]
pub fn create_expander(
    db: Db,
    trigger: String,
    expansion: String,
    description: String,
) -> Result<crate::database::TextExpander, String> {
    let id = uuid::Uuid::new_v4().to_string();
    db.create_expander(&id, &trigger, &expansion, &description)
}

#[tauri::command]
pub fn list_expanders(db: Db) -> Result<Vec<crate::database::TextExpander>, String> {
    db.list_expanders()
}

#[tauri::command]
pub fn update_expander(db: Db, expander: crate::database::TextExpander) -> Result<(), String> {
    db.update_expander(&expander)
}

#[tauri::command]
pub fn delete_expander(db: Db, expander_id: String) -> Result<(), String> {
    db.delete_expander(&expander_id)
}

#[tauri::command]
pub fn expand_trigger(db: Db, trigger: String) -> Result<Option<String>, String> {
    db.expand_trigger(&trigger)
}

// ──── Extension Integration ────

#[tauri::command]
pub fn list_auto_tag_rules(db: Db) -> Result<Vec<serde_json::Value>, String> {
    db.list_auto_tag_rules()
}

#[tauri::command]
pub fn create_auto_tag_rule(db: Db, domain_pattern: String, tag: String) -> Result<String, String> {
    db.create_auto_tag_rule(&domain_pattern, &tag)
}

#[tauri::command]
pub fn delete_auto_tag_rule(db: Db, id: String) -> Result<(), String> {
    db.delete_auto_tag_rule(&id)
}

#[tauri::command]
pub async fn get_extension_status(
    ws: State<'_, crate::ws_bridge::WsState>,
) -> Result<serde_json::Value, String> {
    Ok(crate::ws_bridge::get_status(&ws).await)
}

#[tauri::command]
pub async fn broadcast_theme_to_extension(
    tokens: serde_json::Value,
    ws: State<'_, crate::ws_bridge::WsState>,
) -> Result<(), String> {
    crate::ws_bridge::broadcast_theme_change(&ws, tokens).await;
    Ok(())
}

// ──── Source File Actions ────

#[derive(Debug, Clone, serde::Serialize, PartialEq, Eq)]
pub struct SourceFileActionProbe {
    pub has_path: bool,
    pub exists: bool,
    pub can_copy_path: bool,
    pub can_reveal_in_explorer: bool,
    pub can_open_file: bool,
}

fn probe_source_file_actions_impl(
    file_path: Option<&str>,
    kind: Option<&str>,
) -> SourceFileActionProbe {
    let normalized_path = file_path.map(str::trim).filter(|path| !path.is_empty());
    let has_path = normalized_path.is_some();
    let exists = normalized_path
        .map(|path| std::path::Path::new(path).exists())
        .unwrap_or(false);

    let normalized_kind = kind.map(|value| value.trim().to_lowercase());
    let blocks_shell_actions = matches!(
        normalized_kind.as_deref(),
        Some("unsaved") | Some("wsl") | Some("remote")
    );

    SourceFileActionProbe {
        has_path,
        exists,
        can_copy_path: has_path,
        can_reveal_in_explorer: exists && !blocks_shell_actions,
        can_open_file: exists && !blocks_shell_actions,
    }
}

#[tauri::command]
pub fn probe_source_file_actions(
    file_path: Option<String>,
    kind: Option<String>,
) -> Result<SourceFileActionProbe, String> {
    Ok(probe_source_file_actions_impl(
        file_path.as_deref(),
        kind.as_deref(),
    ))
}

/// Open Explorer with the source file selected
#[tauri::command]
pub fn open_folder_in_explorer(path: String) -> Result<(), String> {
    let folder_path = std::path::PathBuf::from(path.trim().trim_matches('"'));
    if !folder_path.exists() {
        return Err("Folder not found".into());
    }

    let target = if folder_path.is_dir() {
        folder_path
    } else {
        folder_path
            .parent()
            .map(std::path::Path::to_path_buf)
            .ok_or_else(|| "Folder not found".to_string())?
    };

    std::process::Command::new("explorer")
        .arg(target)
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Open Explorer with the source file selected
#[tauri::command]
pub fn reveal_in_explorer(file_path: String) -> Result<(), String> {
    let path = std::path::Path::new(&file_path);
    if !path.exists() {
        return Err("File not found".into());
    }
    std::process::Command::new("explorer")
        .arg(format!("/select,\"{}\"", file_path.replace('/', "\\")))
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Open the source file with the default application
#[tauri::command]
pub fn open_source_file(file_path: String) -> Result<(), String> {
    let path = std::path::Path::new(&file_path);
    if !path.exists() {
        return Err("File not found".into());
    }
    std::process::Command::new("cmd")
        .args(["/C", "start", "", &file_path])
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Copy source file path to clipboard
#[tauri::command]
pub fn copy_source_file_path(file_path: String) -> Result<(), String> {
    let mut clipboard = arboard::Clipboard::new().map_err(|e| e.to_string())?;
    clipboard.set_text(&file_path).map_err(|e| e.to_string())?;
    Ok(())
}

/// Dismiss source file from a clip (user says "not this file")
#[tauri::command]
pub fn dismiss_source_file(db: Db, clip_id: String) -> Result<(), String> {
    // Get current source info for the correction record
    let clip = db.get_clip_by_id(&clip_id)?;

    // Record the correction (wrong → nothing)
    db.insert_source_correction(
        &clip_id,
        clip.source_file_name.as_deref(),
        clip.source_file_path.as_deref(),
        None,
        None,
        clip.source_app.as_deref(),
    )?;

    // Clear the source file fields
    db.dismiss_source_file(&clip_id)?;
    Ok(())
}

/// Submit a corrected source file path from user feedback
#[tauri::command]
pub fn submit_source_file_correction(
    db: Db,
    clip_id: String,
    correct_path: String,
) -> Result<(), String> {
    let clip = db.get_clip_by_id(&clip_id)?;

    let path = std::path::Path::new(&correct_path);
    let correct_name = path.file_name().map(|n| n.to_string_lossy().to_string());

    let kind = if correct_path.starts_with(r"\\wsl") {
        "wsl"
    } else if correct_path.starts_with(r"\\") {
        "network"
    } else {
        "local"
    };

    let meta = serde_json::json!({
        "confidence": "high",
        "method": "user_correction"
    })
    .to_string();

    // Record the correction
    db.insert_source_correction(
        &clip_id,
        clip.source_file_name.as_deref(),
        clip.source_file_path.as_deref(),
        correct_name.as_deref(),
        Some(&correct_path),
        clip.source_app.as_deref(),
    )?;

    // Update the clip with the correct info
    db.update_source_file_context(
        &clip_id,
        correct_name.as_deref(),
        Some(&correct_path),
        Some(kind),
        Some(&meta),
    )?;

    Ok(())
}

/// Re-copy files to clipboard (write CF_HDROP)
#[tauri::command]
pub fn re_copy_files(paths: Vec<String>) -> Result<(), String> {
    crate::file_copy::re_copy_files_to_clipboard(&paths)
}

/// Create a new text clip from OCR/AI-recognized text
#[tauri::command]
pub fn create_clip_from_text(
    db: Db,
    app: tauri::AppHandle,
    content: String,
) -> Result<crate::database::Clip, String> {
    use sha2::{Digest, Sha256};

    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().timestamp_millis();
    let hash = format!("{:x}", Sha256::digest(content.as_bytes()));

    let clip = crate::database::Clip {
        id: id.clone(),
        content,
        content_type: "text".to_string(),
        content_hash: hash,
        created_at: now,
        updated_at: now,
        pinned: false,
        favorited: false,
        privacy_flag: false,
        deleted: false,
        source_app: Some("ClipNova OCR".to_string()),
        source_url: None,
        source_title: None,
        ai_category: None,
        ai_summary: None,
        code_language: None,
        file_name: None,
        file_size: None,
        favicon: None,
        og_image: None,
        og_description: None,
        page_language: None,
        via_extension: false,
        tags: vec!["ocr".to_string()],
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
    };

    db.insert_clip(&clip)?;
    let _ = app.emit("clip:new", &clip);
    let _ = app.emit("clips-changed", ());
    Ok(clip)
}

/// Approve a pending extension pairing request
#[tauri::command]
pub async fn approve_extension_pair(
    state: tauri::State<'_, crate::ws_bridge::WsState>,
    request_id: String,
) -> Result<bool, String> {
    let s = state.lock().await;
    let token = s.auth_token.clone();
    drop(s);

    Ok(crate::http_bridge::approve_pair(&request_id, &token))
}

/// Deny a pending extension pairing request
#[tauri::command]
pub fn deny_extension_pair(request_id: String) -> Result<bool, String> {
    Ok(crate::http_bridge::deny_pair(&request_id))
}

#[tauri::command]
pub fn get_file_entries(
    db: Db,
    clip_id: String,
) -> Result<Vec<crate::database::FileEntryRow>, String> {
    db.get_file_entries(&clip_id)
}

#[tauri::command]
pub fn check_file_move_status(db: Db) -> Result<usize, String> {
    Ok(crate::file_copy::check_pending_moves(&db))
}

#[tauri::command]
pub fn read_file_content(file_path: String) -> Result<serde_json::Value, String> {
    use std::path::Path;

    let path = Path::new(&file_path);
    if !path.exists() {
        return Err("File not found".to_string());
    }

    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();

    // Image files → return base64
    let image_exts = ["png", "jpg", "jpeg", "gif", "bmp", "webp", "svg", "ico"];
    if image_exts.contains(&ext.as_str()) {
        let data = std::fs::read(path).map_err(|e| e.to_string())?;
        let mime = match ext.as_str() {
            "png" => "image/png",
            "jpg" | "jpeg" => "image/jpeg",
            "gif" => "image/gif",
            "bmp" => "image/bmp",
            "webp" => "image/webp",
            "svg" => "image/svg+xml",
            "ico" => "image/x-icon",
            _ => "application/octet-stream",
        };
        let b64 = base64::Engine::encode(&base64::engine::general_purpose::STANDARD, &data);
        return Ok(serde_json::json!({
            "mode": "image",
            "mime": mime,
            "data": format!("data:{};base64,{}", mime, b64),
        }));
    }

    // PDF → return path for iframe embed
    if ext == "pdf" {
        return Ok(serde_json::json!({
            "mode": "pdf",
            "path": file_path,
        }));
    }

    // Text files → read content (max 5MB)
    let text_exts = [
        "txt",
        "md",
        "markdown",
        "json",
        "yaml",
        "yml",
        "toml",
        "xml",
        "csv",
        "log",
        "rs",
        "py",
        "js",
        "ts",
        "tsx",
        "jsx",
        "html",
        "css",
        "scss",
        "less",
        "c",
        "cpp",
        "h",
        "hpp",
        "java",
        "kt",
        "go",
        "rb",
        "php",
        "sh",
        "bat",
        "ps1",
        "sql",
        "graphql",
        "proto",
        "ini",
        "cfg",
        "conf",
        "env",
        "gitignore",
        "dockerfile",
        "makefile",
    ];

    let lang = match ext.as_str() {
        "rs" => "rust",
        "py" => "python",
        "js" => "javascript",
        "ts" => "typescript",
        "tsx" => "tsx",
        "jsx" => "jsx",
        "html" | "htm" => "html",
        "css" => "css",
        "json" => "json",
        "yaml" | "yml" => "yaml",
        "toml" => "toml",
        "xml" => "xml",
        "md" | "markdown" => "markdown",
        "sql" => "sql",
        "sh" | "bash" => "bash",
        "bat" | "cmd" => "batch",
        "ps1" => "powershell",
        "c" | "h" => "c",
        "cpp" | "hpp" => "cpp",
        "java" => "java",
        "kt" => "kotlin",
        "go" => "go",
        "rb" => "ruby",
        "php" => "php",
        "csv" => "csv",
        "txt" | "log" => "plaintext",
        _ => "plaintext",
    };

    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("file")
        .to_lowercase();
    let is_text = text_exts.contains(&ext.as_str())
        || name == "makefile"
        || name == "dockerfile"
        || name == ".gitignore"
        || name == ".env";

    if !is_text {
        return Ok(serde_json::json!({
            "mode": "unsupported",
            "extension": ext,
        }));
    }

    let meta = std::fs::metadata(path).map_err(|e| e.to_string())?;
    if meta.len() > 5 * 1024 * 1024 {
        return Ok(serde_json::json!({
            "mode": "too_large",
            "size": meta.len(),
        }));
    }

    let content = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
    Ok(serde_json::json!({
        "mode": "text",
        "content": content,
        "language": lang,
        "extension": ext,
    }))
}

#[cfg(test)]
mod tests {
    use super::{
        clip_embedding_candidate, clip_snippet_source_text, cloud_ai_configured,
        cloud_route_allowed, collect_snippet_source_content, compare_release_versions,
        inspect_update_package_path, merge_manual_clip_meta, merge_restored_note_provenance,
        merge_workflow_auto_category_meta, parse_generated_snippet_response,
        parse_release_version_from_filename, probe_source_file_actions_impl,
        related_clip_embedding_input, score_related_clip, AiAvailabilityTaskKind,
        UpdateVersionRelation,
    };
    use crate::ai::{AiClipMeta, AiConfig, AiProvider};
    use crate::database::{Clip, Note, NoteVersion};
    use crate::local_ai::{LocalAiConfig, LocalAiMode, SensitiveDataPolicy};
    use sha2::{Digest, Sha256};
    use std::fs;
    use tempfile::tempdir;

    fn test_manual_ai_clip() -> Clip {
        Clip {
            id: "clip-1".to_string(),
            content: "hello world".to_string(),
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
    fn source_file_probe_handles_missing_path() {
        let probe = probe_source_file_actions_impl(None, None);
        assert!(!probe.has_path);
        assert!(!probe.exists);
        assert!(!probe.can_copy_path);
        assert!(!probe.can_reveal_in_explorer);
        assert!(!probe.can_open_file);
    }

    #[test]
    fn updater_filename_parser_extracts_version() {
        let version = parse_release_version_from_filename(std::path::Path::new(
            "C:\\Releases\\Clipnova-Updater-1.2.3-x64.exe",
        ));
        assert_eq!(version.as_deref(), Some("1.2.3"));
    }

    #[test]
    fn compare_release_versions_reports_expected_relation() {
        assert!(matches!(
            compare_release_versions("1.2.4", "1.2.3"),
            UpdateVersionRelation::Newer
        ));
        assert!(matches!(
            compare_release_versions("1.2.3", "1.2.3"),
            UpdateVersionRelation::Same
        ));
        assert!(matches!(
            compare_release_versions("1.2.2", "1.2.3"),
            UpdateVersionRelation::Older
        ));
    }

    #[test]
    fn inspect_update_package_requires_matching_checksum() {
        let temp = tempdir().expect("temp dir");
        let updater_path = temp.path().join("Clipnova-Updater-1.2.4-x64.exe");
        fs::write(&updater_path, b"updater-bytes").expect("write updater");
        let updater_hash = format!("{:x}", Sha256::digest(b"updater-bytes"));
        let manifest_path = temp.path().join("Clipnova-Release-1.2.4.json");
        fs::write(
            &manifest_path,
            format!(
                r#"{{
  "appVersion": "1.2.4",
  "artifacts": {{ "updater": "{}" }},
  "sha256": {{ "updater": "{}" }}
}}"#,
                updater_path.file_name().unwrap().to_string_lossy(),
                updater_hash
            ),
        )
        .expect("write manifest");

        let inspection = inspect_update_package_path(&manifest_path, "1.2.3");
        assert!(inspection.can_launch, "{inspection:?}");
        assert!(inspection.error.is_none(), "{inspection:?}");
        assert!(matches!(
            inspection.version_relation,
            UpdateVersionRelation::Newer
        ));
    }

    #[test]
    fn inspect_update_package_rejects_checksum_mismatch() {
        let temp = tempdir().expect("temp dir");
        let updater_path = temp.path().join("Clipnova-Updater-1.2.4-x64.exe");
        fs::write(&updater_path, b"actual-bytes").expect("write updater");
        let manifest_path = temp.path().join("Clipnova-Release-1.2.4.json");
        fs::write(
            &manifest_path,
            format!(
                r#"{{
  "appVersion": "1.2.4",
  "artifacts": {{ "updater": "{}" }},
  "sha256": {{ "updater": "{}" }}
}}"#,
                updater_path.file_name().unwrap().to_string_lossy(),
                "deadbeef"
            ),
        )
        .expect("write manifest");

        let inspection = inspect_update_package_path(&manifest_path, "1.2.3");
        assert!(!inspection.can_launch, "{inspection:?}");
        assert!(
            inspection
                .error
                .as_deref()
                .unwrap_or_default()
                .contains("checksum"),
            "{inspection:?}"
        );
    }

    #[test]
    fn inspect_update_package_rejects_non_newer_release() {
        let temp = tempdir().expect("temp dir");
        let updater_path = temp.path().join("Clipnova-Updater-1.2.3-x64.exe");
        fs::write(&updater_path, b"same-version").expect("write updater");
        let updater_hash = format!("{:x}", Sha256::digest(b"same-version"));
        let manifest_path = temp.path().join("Clipnova-Release-1.2.3.json");
        fs::write(
            &manifest_path,
            format!(
                r#"{{
  "appVersion": "1.2.3",
  "artifacts": {{ "updater": "{}" }},
  "sha256": {{ "updater": "{}" }}
}}"#,
                updater_path.file_name().unwrap().to_string_lossy(),
                updater_hash
            ),
        )
        .expect("write manifest");

        let inspection = inspect_update_package_path(&manifest_path, "1.2.3");
        assert!(!inspection.can_launch, "{inspection:?}");
        assert!(matches!(
            inspection.version_relation,
            UpdateVersionRelation::Same
        ));
        assert!(
            inspection
                .error
                .as_deref()
                .unwrap_or_default()
                .contains("already matches"),
            "{inspection:?}"
        );
    }

    #[test]
    fn source_file_probe_allows_copy_for_nonexistent_path() {
        let probe = probe_source_file_actions_impl(Some("C:\\missing\\file.rs"), Some("local"));
        assert!(probe.has_path);
        assert!(!probe.exists);
        assert!(probe.can_copy_path);
        assert!(!probe.can_reveal_in_explorer);
        assert!(!probe.can_open_file);
    }

    #[test]
    fn source_file_probe_blocks_shell_actions_for_wsl_paths() {
        let existing_path = std::env::current_exe().expect("current exe path");
        let probe = probe_source_file_actions_impl(
            Some(existing_path.to_string_lossy().as_ref()),
            Some("wsl"),
        );
        assert!(probe.has_path);
        assert!(probe.exists);
        assert!(probe.can_copy_path);
        assert!(!probe.can_reveal_in_explorer);
        assert!(!probe.can_open_file);
    }

    #[test]
    fn source_file_probe_allows_existing_local_paths() {
        let existing_path = std::env::current_exe().expect("current exe path");
        let probe = probe_source_file_actions_impl(
            Some(existing_path.to_string_lossy().as_ref()),
            Some("local"),
        );
        assert!(probe.has_path);
        assert!(probe.exists);
        assert!(probe.can_copy_path);
        assert!(probe.can_reveal_in_explorer);
        assert!(probe.can_open_file);
    }

    #[test]
    fn cloud_ai_configured_accepts_api_key_or_ollama() {
        assert!(cloud_ai_configured(&AiConfig {
            provider: AiProvider::OpenAI,
            api_key: "sk-test".to_string(),
            auto_categorize: false,
            auto_summary: false,
            model: None,
            base_url: None,
        }));
        assert!(cloud_ai_configured(&AiConfig {
            provider: AiProvider::Ollama,
            api_key: String::new(),
            auto_categorize: false,
            auto_summary: false,
            model: None,
            base_url: None,
        }));
        assert!(!cloud_ai_configured(&AiConfig {
            provider: AiProvider::Gemini,
            api_key: String::new(),
            auto_categorize: false,
            auto_summary: false,
            model: None,
            base_url: None,
        }));
    }

    #[test]
    fn cloud_route_allowed_blocks_sensitive_without_local_ai_config() {
        let configured = AiConfig {
            provider: AiProvider::OpenAI,
            api_key: "sk-test".to_string(),
            auto_categorize: false,
            auto_summary: false,
            model: None,
            base_url: None,
        };

        assert!(cloud_route_allowed(
            None,
            &configured,
            AiAvailabilityTaskKind::Generation,
            false,
        ));
        assert!(!cloud_route_allowed(
            None,
            &configured,
            AiAvailabilityTaskKind::Generation,
            true,
        ));
    }

    #[test]
    fn cloud_route_allowed_respects_sensitive_policy() {
        let configured = AiConfig {
            provider: AiProvider::OpenAI,
            api_key: "sk-test".to_string(),
            auto_categorize: false,
            auto_summary: false,
            model: None,
            base_url: None,
        };
        let mut config = LocalAiConfig::default();
        config.mode = LocalAiMode::Hybrid;
        config.sensitive_policy = SensitiveDataPolicy::NeverSend;
        assert!(!cloud_route_allowed(
            Some(&config),
            &configured,
            AiAvailabilityTaskKind::Generation,
            true,
        ));

        config.sensitive_policy = SensitiveDataPolicy::AskEveryTime;
        assert!(!cloud_route_allowed(
            Some(&config),
            &configured,
            AiAvailabilityTaskKind::Generation,
            true,
        ));

        config.sensitive_policy = SensitiveDataPolicy::AllowCloud;
        assert!(cloud_route_allowed(
            Some(&config),
            &configured,
            AiAvailabilityTaskKind::Generation,
            true,
        ));
    }

    #[test]
    fn cloud_route_allowed_blocks_cloud_when_mode_is_local_only() {
        let configured = AiConfig {
            provider: AiProvider::OpenAI,
            api_key: "sk-test".to_string(),
            auto_categorize: false,
            auto_summary: false,
            model: None,
            base_url: None,
        };
        let mut config = LocalAiConfig::default();
        config.mode = LocalAiMode::LocalOnly;
        config.sensitive_policy = SensitiveDataPolicy::AllowCloud;

        assert!(!cloud_route_allowed(
            Some(&config),
            &configured,
            AiAvailabilityTaskKind::Generation,
            false,
        ));
    }

    #[test]
    fn cloud_route_allowed_blocks_embedding_for_provider_without_support() {
        let configured = AiConfig {
            provider: AiProvider::Anthropic,
            api_key: "anthropic-key".to_string(),
            auto_categorize: false,
            auto_summary: false,
            model: None,
            base_url: None,
        };
        let mut config = LocalAiConfig::default();
        config.mode = LocalAiMode::CloudOnly;
        config.sensitive_policy = SensitiveDataPolicy::AllowCloud;

        assert!(!cloud_route_allowed(
            Some(&config),
            &configured,
            AiAvailabilityTaskKind::Embedding,
            false,
        ));
        assert!(cloud_route_allowed(
            Some(&config),
            &configured,
            AiAvailabilityTaskKind::Generation,
            false,
        ));
    }

    #[test]
    fn snippet_response_parser_uses_structured_lines_when_present() {
        let parsed = parse_generated_snippet_response(
            "Useful snippet\nCode\nprintln!(\"hello\");",
            "fallback body",
        );
        assert_eq!(parsed.0, "Useful snippet");
        assert_eq!(parsed.1, "println!(\"hello\");");
        assert_eq!(parsed.2, "Code");
    }

    #[test]
    fn snippet_response_parser_falls_back_on_invalid_shape() {
        let parsed = parse_generated_snippet_response("Just one line", "fallback body");
        assert_eq!(parsed.0, "Snippet");
        assert_eq!(parsed.1, "fallback body");
        assert_eq!(parsed.2, "General");
    }

    #[test]
    fn merge_restored_note_provenance_keeps_current_source_for_legacy_versions() {
        let current = Note {
            id: "note-1".to_string(),
            title: "Current".to_string(),
            content: "<p>Current</p>".to_string(),
            folder: String::new(),
            tags: vec!["work".to_string()],
            privacy_flag: true,
            source_clip_ids: vec!["clip-1".to_string(), "clip-2".to_string()],
            is_favorite: false,
            is_pinned: false,
            word_count: 2,
            created_at: 0,
            updated_at: 0,
        };
        let legacy_version = NoteVersion {
            id: "version-1".to_string(),
            note_id: "note-1".to_string(),
            content: "<p>Old</p>".to_string(),
            title: "Old".to_string(),
            privacy_flag: false,
            source_clip_ids: vec![],
            is_auto: false,
            created_at: 0,
        };

        let (privacy_flag, source_clip_ids) =
            merge_restored_note_provenance(&current, &legacy_version);

        assert!(privacy_flag);
        assert_eq!(source_clip_ids, vec!["clip-1", "clip-2"]);
    }

    #[test]
    fn merge_restored_note_provenance_prefers_version_source_when_present() {
        let current = Note {
            id: "note-1".to_string(),
            title: "Current".to_string(),
            content: "<p>Current</p>".to_string(),
            folder: String::new(),
            tags: vec!["work".to_string()],
            privacy_flag: false,
            source_clip_ids: vec!["clip-1".to_string()],
            is_favorite: false,
            is_pinned: false,
            word_count: 2,
            created_at: 0,
            updated_at: 0,
        };
        let version = NoteVersion {
            id: "version-1".to_string(),
            note_id: "note-1".to_string(),
            content: "<p>Old</p>".to_string(),
            title: "Old".to_string(),
            privacy_flag: true,
            source_clip_ids: vec!["clip-9".to_string()],
            is_auto: false,
            created_at: 0,
        };

        let (privacy_flag, source_clip_ids) = merge_restored_note_provenance(&current, &version);

        assert!(privacy_flag);
        assert_eq!(source_clip_ids, vec!["clip-9"]);
    }

    #[test]
    fn merge_manual_clip_meta_merges_tags_without_erasing_existing_ones() {
        let clip = test_manual_ai_clip();
        let meta = AiClipMeta {
            category: Some("Reference".to_string()),
            summary: None,
            suggested_tags: vec!["manual".to_string(), "generated".to_string()],
            intent: None,
        };

        let merged = merge_manual_clip_meta(&clip, &meta).expect("manual merge expected");
        assert_eq!(merged.0, Some("Reference".to_string()));
        assert_eq!(merged.1, clip.ai_summary);
        assert_eq!(merged.2, vec!["manual", "generated"]);
    }

    #[test]
    fn merge_manual_clip_meta_skips_noop_updates() {
        let clip = test_manual_ai_clip();
        let meta = AiClipMeta {
            category: None,
            summary: None,
            suggested_tags: vec!["manual".to_string()],
            intent: None,
        };

        assert!(merge_manual_clip_meta(&clip, &meta).is_none());
    }

    #[test]
    fn merge_workflow_auto_category_meta_merges_tags_without_touching_summary() {
        let clip = test_manual_ai_clip();
        let meta = AiClipMeta {
            category: Some("Reference".to_string()),
            summary: Some("New summary should be ignored".to_string()),
            suggested_tags: vec!["manual".to_string(), "generated".to_string()],
            intent: None,
        };

        let merged = merge_workflow_auto_category_meta(&clip, &meta)
            .expect("workflow auto-category merge expected");
        assert_eq!(merged.0, Some("Reference".to_string()));
        assert_eq!(merged.1, vec!["manual", "generated"]);
        assert_eq!(clip.ai_summary.as_deref(), Some("Existing summary"));
    }

    #[test]
    fn merge_workflow_auto_category_meta_skips_noop_updates() {
        let clip = test_manual_ai_clip();
        let meta = AiClipMeta {
            category: None,
            summary: Some("Ignored summary".to_string()),
            suggested_tags: vec!["manual".to_string()],
            intent: None,
        };

        assert!(merge_workflow_auto_category_meta(&clip, &meta).is_none());
    }

    #[test]
    fn clip_embedding_candidate_skips_images_and_short_content() {
        assert!(!clip_embedding_candidate(
            "image",
            "text that should not matter"
        ));
        assert!(!clip_embedding_candidate("text", "short"));
        assert!(clip_embedding_candidate(
            "text",
            "this content is long enough for embeddings"
        ));
    }

    #[test]
    fn clip_snippet_source_text_uses_metadata_for_images_without_leaking_raw_payload() {
        let mut clip = test_manual_ai_clip();
        clip.content_type = "image".to_string();
        clip.content = "data:image/png;base64,AAAA".to_string();
        clip.ai_summary = Some("Screenshot of a login form".to_string());
        clip.source_title = Some("Example Login".to_string());
        clip.source_url = Some("https://example.com/login".to_string());

        let source = clip_snippet_source_text(&clip).expect("image metadata snippet");
        assert!(source.contains("Screenshot of a login form"));
        assert!(source.contains("Example Login"));
        assert!(source.contains("https://example.com/login"));
        assert!(!source.contains("data:image/png;base64"));
    }

    #[test]
    fn collect_snippet_source_content_preserves_clip_order_and_skips_empty_images() {
        let mut first = test_manual_ai_clip();
        first.id = "clip-a".to_string();
        first.content = "First snippet block".to_string();

        let mut image = test_manual_ai_clip();
        image.id = "clip-b".to_string();
        image.content_type = "image".to_string();
        image.content = "file://clip-b".to_string();
        image.ai_summary = Some("Image metadata".to_string());
        image.source_title = Some("Screen".to_string());
        image.source_url = None;

        let mut last = test_manual_ai_clip();
        last.id = "clip-c".to_string();
        last.content = "Third block".to_string();

        let combined = collect_snippet_source_content(&[first, image, last])
            .expect("snippet content should exist");
        assert_eq!(
            combined,
            "First snippet block\n---\nImage metadata\nScreen\n---\nThird block"
        );
    }

    #[test]
    fn related_clip_embedding_input_skips_invalid_clips_and_truncates_long_text() {
        let mut image = test_manual_ai_clip();
        image.content_type = "image".to_string();
        image.content = "data:image/png;base64,AAAA".to_string();
        assert!(related_clip_embedding_input(&image).is_none());

        let mut short = test_manual_ai_clip();
        short.content = "short".to_string();
        assert!(related_clip_embedding_input(&short).is_none());

        let mut long = test_manual_ai_clip();
        long.content = "a".repeat(2505);
        let prepared = related_clip_embedding_input(&long).expect("embedding text");
        assert_eq!(prepared.len(), 2000);
    }

    #[test]
    fn score_related_clip_includes_semantic_similarity() {
        let source = test_manual_ai_clip();
        let mut candidate = test_manual_ai_clip();
        candidate.id = "clip-2".to_string();
        candidate.content = "related content".to_string();
        candidate.tags = vec![];
        candidate.ai_category = None;
        candidate.source_app = None;
        candidate.source_url = None;

        let semantic_only = score_related_clip(&source, &candidate, Some(0.8));
        assert!(semantic_only >= 40.0);
    }

    #[test]
    fn score_related_clip_combines_metadata_signals() {
        let mut source = test_manual_ai_clip();
        source.created_at = 10 * 60 * 1000;
        source.source_url = Some("https://example.com".to_string());
        source.source_app = Some("chrome.exe".to_string());
        source.tags = vec!["rust".to_string(), "docs".to_string()];

        let mut candidate = test_manual_ai_clip();
        candidate.id = "clip-2".to_string();
        candidate.content = "related content".to_string();
        candidate.created_at = 9 * 60 * 1000;
        candidate.source_url = Some("https://example.com".to_string());
        candidate.source_app = Some("chrome.exe".to_string());
        candidate.ai_category = Some("Existing".to_string());
        candidate.tags = vec!["docs".to_string()];

        let score = score_related_clip(&source, &candidate, None);
        assert!(score >= 60.0);
    }
}
