use crate::ai::{self, AiClipMeta, AiConfig};
use crate::local_ai::{
    lane_should_stay_warm, load_config_for_app, probe_hardware, resolve_effective_profile_for_app,
    selected_model_override_for_lane, LocalAiLaneId, LocalAiMode, SensitiveDataPolicy,
};
use crate::local_ai_models::{self, InstalledLocalAiModel, LocalAiModelLane};
use crate::local_ai_runtime::LocalAiRuntimeManager;
use crate::local_ai_runtime_packages::{self, LocalAiRuntimeBackend};
use once_cell::sync::Lazy;
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::Manager;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum LocalAiTaskKind {
    Generation,
    Embedding,
    Ocr,
}

#[derive(Debug, Clone)]
struct LocalAiRoutePlan {
    config: crate::local_ai::LocalAiConfig,
    effective_profile: crate::local_ai::LocalAiProfileId,
    backend_hint: String,
    allow_local: bool,
    allow_cloud: bool,
    cloud_capability_supported: bool,
}

#[derive(Debug, Clone)]
struct CategoryPrototypeEmbedding {
    category: &'static str,
    embedding: Vec<f32>,
}

static CATEGORY_PROTOTYPE_CACHE: Lazy<Mutex<HashMap<String, Vec<CategoryPrototypeEmbedding>>>> =
    Lazy::new(|| Mutex::new(HashMap::new()));

const EMBEDDING_CATEGORY_MIN_TEXT_CHARS: usize = 24;
const EMBEDDING_CATEGORY_MAX_TEXT_CHARS: usize = 1200;
const EMBEDDING_CATEGORY_MIN_SCORE: f32 = 0.28;
const EMBEDDING_CATEGORY_MIN_MARGIN: f32 = 0.015;

const CATEGORY_PROTOTYPES: &[(&str, &str)] = &[
    (
        "Development",
        "Programming code, software debugging notes, terminal commands, repositories, scripts, developer tasks, engineering work, implementation details, build logs, stack traces, APIs.",
    ),
    (
        "Documentation",
        "Documentation, reference material, manuals, wiki pages, technical guides, setup instructions, tutorials, FAQs, API docs, how-to explanations, product help pages.",
    ),
    (
        "Article",
        "Long-form article, essay, report, detailed explanation, research note, multi-paragraph prose, reading material, deep written analysis, extensive text.",
    ),
    (
        "Note",
        "Short note, quick memo, reminder, rough draft, copied plain text snippet, brief message, scratchpad content, small text fragment.",
    ),
    (
        "Web",
        "General website content, online service text, browser page snippet, web link context, generic webpage information, internet content not tied to a narrower category.",
    ),
    (
        "Shopping",
        "Products, ecommerce, shopping lists, marketplaces, prices, ordering, sellers, stores, purchase comparison, carts, product details.",
    ),
    (
        "Entertainment",
        "Videos, music, streaming, gaming, movies, shows, social entertainment, leisure media, creator content, fun or recreational content.",
    ),
    (
        "Contact",
        "Email addresses, phone numbers, people contact details, communication information, names with reachability details, address book style data.",
    ),
];

pub async fn process_clip(
    app: &tauri::AppHandle,
    content: &str,
    content_type: &str,
    cloud_config: &AiConfig,
    privacy_sensitive: bool,
) -> AiClipMeta {
    if content_type == "image" {
        return process_image_clip(app, content, cloud_config, privacy_sensitive).await;
    }

    let offline = ai::categorize_offline(content, content_type);
    let embedding_category = match build_plan(
        app,
        LocalAiTaskKind::Embedding,
        cloud_config,
        privacy_sensitive,
    ) {
        Ok(plan) if plan.allow_local => match classify_text_category_with_local_embeddings(
            app,
            &plan,
            content,
            content_type,
            &offline,
        )
        .await
        {
            Ok(category) => category,
            Err(error) => {
                eprintln!(
                    "[Clipnova Local AI] Embedding-based categorization failed: {}",
                    error
                );
                None
            }
        },
        _ => None,
    };

    match build_plan(
        app,
        LocalAiTaskKind::Generation,
        cloud_config,
        privacy_sensitive,
    ) {
        Ok(plan) if plan.allow_local => {
            let prompt = format!(
                "{}\n\n{}",
                ai::AI_SYSTEM_PROMPT,
                ai::build_clip_analysis_prompt(content, content_type)
            );
            match run_local_generation(app, &plan, prompt, 220).await {
                Ok(raw) => {
                    let generated = match ai::parse_ai_response(&raw) {
                        Ok(meta) => Some(meta),
                        Err(error) => {
                            eprintln!(
                                "[Clipnova Local AI] Failed to parse local clip metadata JSON: {}",
                                error
                            );
                            None
                        }
                    };
                    merge_clip_meta(offline.clone(), generated, embedding_category.clone())
                }
                Err(error) => {
                    eprintln!(
                        "[Clipnova Local AI] Local clip processing failed: {}",
                        error
                    );
                    if plan.allow_cloud {
                        let cloud_meta =
                            ai::process_clip_with_ai(content, content_type, cloud_config).await;
                        merge_clip_meta(offline.clone(), Some(cloud_meta), embedding_category)
                    } else {
                        merge_clip_meta(offline, None, embedding_category)
                    }
                }
            }
        }
        Ok(plan) if plan.allow_cloud => {
            let cloud_meta = ai::process_clip_with_ai(content, content_type, cloud_config).await;
            merge_clip_meta(offline, Some(cloud_meta), embedding_category)
        }
        Ok(_) | Err(_) => merge_clip_meta(offline, None, embedding_category),
    }
}

pub async fn ocr_text_from_data_uri(
    app: &tauri::AppHandle,
    data_uri: &str,
    cloud_config: &AiConfig,
    privacy_sensitive: bool,
) -> Result<String, String> {
    let plan = build_plan(app, LocalAiTaskKind::Ocr, cloud_config, privacy_sensitive).ok();
    let cloud_allowed = plan
        .as_ref()
        .is_some_and(|plan| cloud_ocr_allowed(plan, cloud_config));
    let prefer_local_first = plan
        .as_ref()
        .is_some_and(|plan| prefer_local_ocr_first(plan, privacy_sensitive))
        || !cloud_allowed;
    let mut first_cloud_error: Option<String> = None;

    if !prefer_local_first && cloud_allowed {
        match run_cloud_ocr(data_uri, cloud_config).await {
            Ok(text) => return Ok(text),
            Err(error) => {
                eprintln!(
                    "[Clipnova Local AI] Cloud OCR failed before local fallback: {}",
                    error
                );
                first_cloud_error = Some(error);
            }
        }
    }

    // Try local vision OCR if a vision model is installed
    if let Some(ref plan) = plan {
        if plan.allow_local {
            match try_local_vision_ocr(app, plan, data_uri).await {
                Ok(text) => return Ok(text),
                Err(error) => {
                    eprintln!("[Clipnova Local AI] Local vision OCR failed: {}", error);
                }
            }
        }
    }

    match crate::commands::windows_ocr_fallback(data_uri) {
        Ok(text) => Ok(text),
        Err(local_error) if cloud_allowed => {
            let cloud_error = match first_cloud_error {
                Some(error) => error,
                None => match run_cloud_ocr(data_uri, cloud_config).await {
                    Ok(text) => return Ok(text),
                    Err(error) => error,
                },
            };

            Err(format!(
                "Local OCR failed: {}. Cloud OCR failed: {}",
                local_error, cloud_error
            ))
        }
        Err(local_error) => Err(local_error),
    }
}

async fn try_local_vision_ocr(
    app: &tauri::AppHandle,
    plan: &LocalAiRoutePlan,
    data_uri: &str,
) -> Result<String, String> {
    let (selected, mmproj_path) = local_ai_models::find_vision_capable_model(app)?
        .ok_or_else(|| "No installed model with vision (mmproj) capability found".to_string())?;

    let backend = plan.backend_hint.clone();
    let model_path = selected.path.display().to_string();
    let mmproj_path_str = mmproj_path.display().to_string();
    let image_data = data_uri.to_string();
    let app_handle = app.clone();

    tauri::async_runtime::spawn_blocking(move || {
        let runtime_state =
            app_handle.state::<std::sync::Mutex<crate::local_ai_runtime::LocalAiRuntimeManager>>();
        crate::local_ai_runtime::run_vision_ocr_with_model(
            &runtime_state,
            &app_handle,
            &model_path,
            &mmproj_path_str,
            &backend,
            image_data,
            true,
        )
    })
    .await
    .map_err(|error| error.to_string())?
}

async fn process_image_clip(
    app: &tauri::AppHandle,
    content: &str,
    cloud_config: &AiConfig,
    privacy_sensitive: bool,
) -> AiClipMeta {
    let plan = build_plan(
        app,
        LocalAiTaskKind::Generation,
        cloud_config,
        privacy_sensitive,
    )
    .ok();

    if plan
        .as_ref()
        .is_some_and(|plan| cloud_image_processing_allowed(plan, cloud_config))
    {
        let meta = ai::process_clip_with_ai(content, "image", cloud_config).await;
        if !image_meta_is_placeholder(&meta) {
            return meta;
        }
    }

    match build_local_image_meta(app, content) {
        Ok(meta) => meta,
        Err(error) => {
            eprintln!(
                "[Clipnova Local AI] Local image clip processing failed: {}",
                error
            );

            if plan
                .as_ref()
                .is_some_and(|plan| cloud_image_processing_allowed(plan, cloud_config))
            {
                let meta = ai::process_clip_with_ai(content, "image", cloud_config).await;
                if !image_meta_is_placeholder(&meta) {
                    return meta;
                }
            }

            image_meta_without_text()
        }
    }
}

fn cloud_image_processing_allowed(plan: &LocalAiRoutePlan, cloud_config: &AiConfig) -> bool {
    plan.allow_cloud
        && matches!(cloud_config.provider, ai::AiProvider::Gemini)
        && !cloud_config.api_key.is_empty()
}

fn cloud_ocr_allowed(plan: &LocalAiRoutePlan, cloud_config: &AiConfig) -> bool {
    plan.allow_cloud
        && ai::provider_supports_task(&cloud_config.provider, ai::AiTaskCapability::Ocr)
        && !cloud_config.api_key.is_empty()
}

fn prefer_local_ocr_first(plan: &LocalAiRoutePlan, privacy_sensitive: bool) -> bool {
    privacy_sensitive || matches!(plan.config.mode, LocalAiMode::LocalOnly)
}

fn image_meta_is_placeholder(meta: &AiClipMeta) -> bool {
    meta.category.is_none() && meta.summary.is_none() && meta.suggested_tags.is_empty()
}

fn build_local_image_meta(app: &tauri::AppHandle, content: &str) -> Result<AiClipMeta, String> {
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    let data_uri = crate::commands::resolve_image_clip_data_uri(content, &app_data_dir, None)?;
    let ocr_text = crate::commands::windows_ocr_fallback(&data_uri)?;
    Ok(build_image_meta_from_ocr_text(&ocr_text))
}

fn build_image_meta_from_ocr_text(ocr_text: &str) -> AiClipMeta {
    let normalized = ocr_text.trim();
    if normalized.is_empty() || normalized == ai::IMAGE_OCR_EMPTY_TEXT {
        return image_meta_without_text();
    }

    let mut meta = ai::categorize_offline(normalized, "text");
    if meta.category.is_none() {
        meta.category = Some("Media".to_string());
    }
    if meta.summary.is_none() {
        meta.summary = Some(truncate_for_image_summary(normalized, 60));
    }
    if !meta.suggested_tags.iter().any(|tag| tag == "image") {
        meta.suggested_tags.push("image".to_string());
    }
    if !meta.suggested_tags.iter().any(|tag| tag == "ocr") {
        meta.suggested_tags.push("ocr".to_string());
    }
    meta
}

fn image_meta_without_text() -> AiClipMeta {
    AiClipMeta {
        category: Some("Media".to_string()),
        summary: Some("Image clip".to_string()),
        suggested_tags: vec!["image".to_string()],
        intent: None,
    }
}

fn truncate_for_image_summary(text: &str, max_chars: usize) -> String {
    let first_line = text
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or(text)
        .trim();
    let mut summary = String::new();
    for ch in first_line.chars() {
        if summary.chars().count() >= max_chars {
            break;
        }
        summary.push(ch);
    }
    if summary.is_empty() {
        "Image clip".to_string()
    } else {
        summary
    }
}

fn should_use_embedding_categorization(
    content: &str,
    content_type: &str,
    offline: &AiClipMeta,
) -> bool {
    if content_type != "text" {
        return false;
    }

    let trimmed = content.trim();
    if trimmed.chars().count() < EMBEDDING_CATEGORY_MIN_TEXT_CHARS {
        return false;
    }

    if offline.category.as_deref() == Some("Contact") || offline.intent.as_deref() == Some("email")
    {
        return false;
    }

    if trimmed.lines().count() == 1 && trimmed.starts_with("http") {
        return false;
    }

    true
}

fn build_embedding_category_input(content: &str) -> String {
    let mut normalized =
        String::with_capacity(content.len().min(EMBEDDING_CATEGORY_MAX_TEXT_CHARS));
    let mut last_was_space = false;
    let mut used_chars = 0_usize;

    for ch in content.chars() {
        if used_chars >= EMBEDDING_CATEGORY_MAX_TEXT_CHARS {
            break;
        }

        if ch.is_whitespace() {
            if !last_was_space {
                normalized.push(' ');
                used_chars += 1;
                last_was_space = true;
            }
            continue;
        }

        normalized.push(ch);
        used_chars += 1;
        last_was_space = false;
    }

    normalized.trim().to_string()
}

fn cosine_similarity(a: &[f32], b: &[f32]) -> f32 {
    if a.is_empty() || b.is_empty() || a.len() != b.len() {
        return 0.0;
    }

    let mut dot = 0.0_f32;
    let mut norm_a = 0.0_f32;
    let mut norm_b = 0.0_f32;

    for (left, right) in a.iter().zip(b.iter()) {
        dot += left * right;
        norm_a += left * left;
        norm_b += right * right;
    }

    if norm_a <= f32::EPSILON || norm_b <= f32::EPSILON {
        0.0
    } else {
        dot / (norm_a.sqrt() * norm_b.sqrt())
    }
}

fn classify_category_from_embeddings(
    clip_embedding: &[f32],
    prototypes: &[CategoryPrototypeEmbedding],
) -> Option<String> {
    let mut best_category: Option<&'static str> = None;
    let mut best_score = f32::MIN;
    let mut second_score = f32::MIN;

    for prototype in prototypes {
        let score = cosine_similarity(clip_embedding, &prototype.embedding);
        if score > best_score {
            second_score = best_score;
            best_score = score;
            best_category = Some(prototype.category);
        } else if score > second_score {
            second_score = score;
        }
    }

    let best_category = best_category?;
    if best_score < EMBEDDING_CATEGORY_MIN_SCORE {
        return None;
    }

    if second_score.is_finite() && (best_score - second_score) < EMBEDDING_CATEGORY_MIN_MARGIN {
        return None;
    }

    Some(best_category.to_string())
}

fn merge_tags(mut primary: Vec<String>, fallback: &[String]) -> Vec<String> {
    for tag in fallback {
        if !primary
            .iter()
            .any(|existing| existing.eq_ignore_ascii_case(tag))
        {
            primary.push(tag.clone());
        }
    }
    primary
}

fn merge_clip_meta(
    offline: AiClipMeta,
    generated: Option<AiClipMeta>,
    embedding_category: Option<String>,
) -> AiClipMeta {
    let mut meta = generated.unwrap_or_else(|| offline.clone());
    if meta.intent.is_none() {
        meta.intent = offline.intent.clone();
    }
    if meta.summary.is_none() {
        meta.summary = offline.summary.clone();
    }
    meta.category = embedding_category
        .or(meta.category)
        .or(offline.category.clone());
    meta.suggested_tags = merge_tags(meta.suggested_tags, &offline.suggested_tags);
    meta
}

fn select_local_model(
    app: &tauri::AppHandle,
    plan: &LocalAiRoutePlan,
    lane: LocalAiModelLane,
) -> Result<InstalledLocalAiModel, String> {
    let selected = local_ai_models::resolve_preferred_model_for_profile(
        app,
        lane.clone(),
        plan.effective_profile,
        selected_model_override_for_lane(&plan.config, lane.clone()),
    )?;

    selected.ok_or_else(|| {
        let lane_name = match lane {
            LocalAiModelLane::Generation => "generation",
            LocalAiModelLane::Embedding => "embedding",
            LocalAiModelLane::Vision => "vision",
        };
        format!(
            "No installed local {} model matches profile '{}'",
            lane_name,
            plan.effective_profile.as_str()
        )
    })
}

async fn run_local_embeddings_with_selected(
    app: &tauri::AppHandle,
    plan: &LocalAiRoutePlan,
    selected: &InstalledLocalAiModel,
    texts: Vec<String>,
) -> Result<Vec<Vec<f32>>, String> {
    let keep_warm = lane_should_stay_warm(&plan.config, LocalAiLaneId::Embedding);
    let backend = plan.backend_hint.clone();
    let model_path = selected.path.display().to_string();
    let app_handle = app.clone();

    tauri::async_runtime::spawn_blocking(move || {
        let runtime_state = app_handle.state::<Mutex<LocalAiRuntimeManager>>();
        crate::local_ai_runtime::run_embedding_with_model(
            &runtime_state,
            &app_handle,
            &model_path,
            &backend,
            texts,
            !keep_warm,
        )
    })
    .await
    .map_err(|error| error.to_string())?
}

async fn classify_text_category_with_local_embeddings(
    app: &tauri::AppHandle,
    plan: &LocalAiRoutePlan,
    content: &str,
    content_type: &str,
    offline: &AiClipMeta,
) -> Result<Option<String>, String> {
    if !should_use_embedding_categorization(content, content_type, offline) {
        return Ok(None);
    }

    let selected = select_local_model(app, plan, LocalAiModelLane::Embedding)?;
    let cache_key = selected.entry.id.clone();
    let clip_input = build_embedding_category_input(content);
    if clip_input.is_empty() {
        return Ok(None);
    }

    let cached = CATEGORY_PROTOTYPE_CACHE
        .lock()
        .map_err(|_| "Local AI category cache lock poisoned".to_string())?
        .get(&cache_key)
        .cloned();

    let (clip_embedding, prototypes) = if let Some(cached) = cached {
        let vectors =
            run_local_embeddings_with_selected(app, plan, &selected, vec![clip_input]).await?;
        let clip_embedding = vectors
            .into_iter()
            .next()
            .ok_or_else(|| "Local AI embedding returned no vectors".to_string())?;
        (clip_embedding, cached)
    } else {
        let mut texts = vec![clip_input];
        texts.extend(
            CATEGORY_PROTOTYPES
                .iter()
                .map(|(_, description)| (*description).to_string()),
        );

        let mut vectors = run_local_embeddings_with_selected(app, plan, &selected, texts).await?;
        if vectors.len() != CATEGORY_PROTOTYPES.len() + 1 {
            return Err("Embedding classifier returned an unexpected vector count".to_string());
        }

        let clip_embedding = vectors.remove(0);
        let prototypes = CATEGORY_PROTOTYPES
            .iter()
            .zip(vectors.into_iter())
            .map(|((category, _), embedding)| CategoryPrototypeEmbedding {
                category,
                embedding,
            })
            .collect::<Vec<_>>();

        CATEGORY_PROTOTYPE_CACHE
            .lock()
            .map_err(|_| "Local AI category cache lock poisoned".to_string())?
            .insert(cache_key, prototypes.clone());

        (clip_embedding, prototypes)
    };

    Ok(classify_category_from_embeddings(
        &clip_embedding,
        &prototypes,
    ))
}

async fn run_cloud_ocr(data_uri: &str, cloud_config: &AiConfig) -> Result<String, String> {
    match cloud_config.provider {
        ai::AiProvider::Gemini => {
            let model = cloud_config.model.as_deref().unwrap_or("gemini-2.0-flash");
            ai::ocr_with_gemini_vision(data_uri, &cloud_config.api_key, model).await
        }
        _ => Err(format!(
            "Configured AI provider '{}' does not support OCR",
            ai::provider_label(&cloud_config.provider)
        )),
    }
}

pub async fn generate_embedding(
    app: &tauri::AppHandle,
    text: &str,
    cloud_config: &AiConfig,
    privacy_sensitive: bool,
) -> Result<(Vec<f32>, String), String> {
    let (vectors, model_name) =
        embed_texts(app, vec![text.to_string()], cloud_config, privacy_sensitive).await?;
    let vector = vectors
        .into_iter()
        .next()
        .ok_or_else(|| "Local AI embedding returned no vectors".to_string())?;
    Ok((vector, model_name))
}

pub async fn embed_texts(
    app: &tauri::AppHandle,
    texts: Vec<String>,
    cloud_config: &AiConfig,
    privacy_sensitive: bool,
) -> Result<(Vec<Vec<f32>>, String), String> {
    if texts.is_empty() {
        return Ok((Vec::new(), cloud_model_label(cloud_config)));
    }

    let plan = build_plan(
        app,
        LocalAiTaskKind::Embedding,
        cloud_config,
        privacy_sensitive,
    )?;

    if plan.allow_local {
        match run_local_embeddings(app, &plan, texts.clone()).await {
            Ok((vectors, model_name)) => return Ok((vectors, model_name)),
            Err(error) => {
                if !plan.allow_cloud {
                    return Err(error);
                }
                eprintln!(
                    "[Clipnova Local AI] Local embedding failed, falling back to cloud: {}",
                    error
                );
            }
        }
    }

    if !plan.allow_cloud {
        if !plan.allow_local && !plan.cloud_capability_supported {
            return Err(format!(
                "Configured AI provider '{}' does not support embeddings",
                ai::provider_label(&cloud_config.provider)
            ));
        }
        return Err("Local embedding is unavailable and cloud fallback is blocked".to_string());
    }

    let mut vectors = Vec::with_capacity(texts.len());
    for text in &texts {
        vectors.push(ai::generate_embedding(text, cloud_config).await?);
    }
    Ok((vectors, cloud_model_label(cloud_config)))
}

pub async fn generate_text(
    app: &tauri::AppHandle,
    prompt: &str,
    max_tokens: u32,
    cloud_config: &AiConfig,
    privacy_sensitive: bool,
) -> Result<String, String> {
    let trimmed_prompt = prompt.trim();
    if trimmed_prompt.is_empty() {
        return Err("Prompt is empty".to_string());
    }

    let plan = build_plan(
        app,
        LocalAiTaskKind::Generation,
        cloud_config,
        privacy_sensitive,
    )?;

    if plan.allow_local {
        match run_local_generation(app, &plan, trimmed_prompt.to_string(), max_tokens).await {
            Ok(output) => return Ok(output),
            Err(error) => {
                if !plan.allow_cloud {
                    return Err(error);
                }
                eprintln!(
                    "[Clipnova Local AI] Local text generation failed, falling back to cloud: {}",
                    error
                );
            }
        }
    }

    if !plan.allow_cloud {
        return Err("Local generation is unavailable and cloud fallback is blocked".to_string());
    }

    ai::generate_text_with_ai(trimmed_prompt, max_tokens, cloud_config).await
}

pub async fn transform_text(
    app: &tauri::AppHandle,
    content: &str,
    transform_id: &str,
    cloud_config: &AiConfig,
    privacy_sensitive: bool,
) -> Result<String, String> {
    let plan = build_plan(
        app,
        LocalAiTaskKind::Generation,
        cloud_config,
        privacy_sensitive,
    )?;
    let prompt = ai::build_transform_prompt(content, transform_id)?;

    if plan.allow_local {
        match run_local_generation(app, &plan, prompt.clone(), 1200).await {
            Ok(output) => return Ok(output),
            Err(error) => {
                if !plan.allow_cloud {
                    return Err(error);
                }
                eprintln!(
                    "[Clipnova Local AI] Local transform failed, falling back to cloud: {}",
                    error
                );
            }
        }
    }

    if !plan.allow_cloud {
        return Err("Local generation is unavailable and cloud fallback is blocked".to_string());
    }

    ai::transform_with_ai(content, transform_id, cloud_config).await
}

pub async fn compose_transform(
    app: &tauri::AppHandle,
    system_prompt: &str,
    content: &str,
    cloud_config: &AiConfig,
    privacy_sensitive: bool,
) -> Result<String, String> {
    let plan = build_plan(
        app,
        LocalAiTaskKind::Generation,
        cloud_config,
        privacy_sensitive,
    )?;
    let prompt = format!(
        "System instruction:\n{}\n\nUser content:\n{}",
        system_prompt,
        &content[..content.len().min(12000)]
    );

    if plan.allow_local {
        match run_local_generation(app, &plan, prompt.clone(), 2200).await {
            Ok(output) => return Ok(output),
            Err(error) => {
                if !plan.allow_cloud {
                    return Err(error);
                }
                eprintln!(
                    "[Clipnova Local AI] Local compose transform failed, falling back to cloud: {}",
                    error
                );
            }
        }
    }

    if !plan.allow_cloud {
        return Err("Local generation is unavailable and cloud fallback is blocked".to_string());
    }

    ai::compose_ai_transform(system_prompt, content, cloud_config).await
}

fn build_plan(
    app: &tauri::AppHandle,
    kind: LocalAiTaskKind,
    cloud_config: &AiConfig,
    privacy_sensitive: bool,
) -> Result<LocalAiRoutePlan, String> {
    let config = load_config_for_app(app)?;
    let hardware = probe_hardware()?;
    let effective_profile = resolve_effective_profile_for_app(app)?;
    let runtime_backend = local_ai_runtime_packages::resolve_active_runtime_backend(app)
        .map(runtime_backend_to_string);
    let backend_hint = runtime_backend.unwrap_or_else(|| hardware.best_backend_hint.clone());
    let cloud_capability_supported = match kind {
        LocalAiTaskKind::Generation => {
            ai::provider_supports_task(&cloud_config.provider, ai::AiTaskCapability::Generation)
        }
        LocalAiTaskKind::Embedding => {
            ai::provider_supports_task(&cloud_config.provider, ai::AiTaskCapability::Embedding)
        }
        LocalAiTaskKind::Ocr => {
            ai::provider_supports_task(&cloud_config.provider, ai::AiTaskCapability::Ocr)
        }
    };

    let local_requested = matches!(config.mode, LocalAiMode::LocalOnly | LocalAiMode::Hybrid);
    let cloud_requested = matches!(config.mode, LocalAiMode::CloudOnly | LocalAiMode::Hybrid);
    let allow_local = match kind {
        LocalAiTaskKind::Ocr => true,
        _ => local_requested && !config.safe_mode,
    };
    let allow_cloud = cloud_requested
        && cloud_capability_supported
        && match config.sensitive_policy {
            SensitiveDataPolicy::AllowCloud => true,
            SensitiveDataPolicy::NeverSend => !privacy_sensitive,
            SensitiveDataPolicy::AskEveryTime => false,
        };

    if kind == LocalAiTaskKind::Generation
        && matches!(
            effective_profile,
            crate::local_ai::LocalAiProfileId::CpuFirst
        )
        && !config.keep_generation_warm
    {
        // CPU-first stays allowed, but only on-demand; no extra gating needed here.
    }

    Ok(LocalAiRoutePlan {
        config,
        effective_profile,
        backend_hint,
        allow_local,
        allow_cloud,
        cloud_capability_supported,
    })
}

async fn run_local_generation(
    app: &tauri::AppHandle,
    plan: &LocalAiRoutePlan,
    prompt: String,
    max_tokens: u32,
) -> Result<String, String> {
    let selected = select_local_model(app, plan, LocalAiModelLane::Generation)?;

    let keep_warm = lane_should_stay_warm(&plan.config, LocalAiLaneId::Generation);
    let backend = plan.backend_hint.clone();
    let model_path = selected.path.display().to_string();
    let app_handle = app.clone();

    tauri::async_runtime::spawn_blocking(move || {
        let runtime_state = app_handle.state::<Mutex<LocalAiRuntimeManager>>();
        crate::local_ai_runtime::run_generation_with_model(
            &runtime_state,
            &app_handle,
            &model_path,
            &backend,
            prompt,
            max_tokens,
            !keep_warm,
        )
    })
    .await
    .map_err(|error| error.to_string())?
}

async fn run_local_embeddings(
    app: &tauri::AppHandle,
    plan: &LocalAiRoutePlan,
    texts: Vec<String>,
) -> Result<(Vec<Vec<f32>>, String), String> {
    let selected = select_local_model(app, plan, LocalAiModelLane::Embedding)?;

    let model_name = selected.entry.name.clone();
    let vectors = run_local_embeddings_with_selected(app, plan, &selected, texts).await?;

    Ok((vectors, model_name))
}

fn runtime_backend_to_string(backend: LocalAiRuntimeBackend) -> String {
    match backend {
        LocalAiRuntimeBackend::Cpu => "cpu".to_string(),
        LocalAiRuntimeBackend::Vulkan => "vulkan".to_string(),
        LocalAiRuntimeBackend::Cuda => "cuda".to_string(),
    }
}

fn cloud_model_label(config: &AiConfig) -> String {
    config
        .model
        .clone()
        .unwrap_or_else(|| match config.provider {
            ai::AiProvider::OpenAI => "text-embedding-3-small".to_string(),
            ai::AiProvider::Gemini => "gemini-embedding-001".to_string(),
            ai::AiProvider::Anthropic => "anthropic-no-embeddings".to_string(),
            ai::AiProvider::Groq => "groq-no-embeddings".to_string(),
            ai::AiProvider::Ollama => "nomic-embed-text".to_string(),
        })
}

#[cfg(test)]
mod tests {
    use super::{
        build_image_meta_from_ocr_text, classify_category_from_embeddings,
        cloud_image_processing_allowed, cloud_model_label, cloud_ocr_allowed, merge_clip_meta,
        prefer_local_ocr_first, runtime_backend_to_string, should_use_embedding_categorization,
        CategoryPrototypeEmbedding, LocalAiRoutePlan,
    };
    use crate::ai::{AiClipMeta, AiConfig, AiProvider};
    use crate::local_ai::{LocalAiConfig, LocalAiMode, LocalAiProfileId};
    use crate::local_ai_runtime_packages::LocalAiRuntimeBackend;

    #[test]
    fn runtime_backend_maps_to_worker_hint() {
        assert_eq!(runtime_backend_to_string(LocalAiRuntimeBackend::Cpu), "cpu");
        assert_eq!(
            runtime_backend_to_string(LocalAiRuntimeBackend::Vulkan),
            "vulkan"
        );
        assert_eq!(
            runtime_backend_to_string(LocalAiRuntimeBackend::Cuda),
            "cuda"
        );
    }

    #[test]
    fn cloud_model_label_uses_provider_defaults() {
        assert_eq!(
            cloud_model_label(&AiConfig {
                provider: AiProvider::OpenAI,
                api_key: String::new(),
                auto_categorize: false,
                auto_summary: false,
                model: None,
                base_url: None,
            }),
            "text-embedding-3-small"
        );
        assert_eq!(
            cloud_model_label(&AiConfig {
                provider: AiProvider::Ollama,
                api_key: String::new(),
                auto_categorize: false,
                auto_summary: false,
                model: None,
                base_url: None,
            }),
            "nomic-embed-text"
        );
    }

    #[test]
    fn image_ocr_text_builds_meaningful_meta() {
        let meta = build_image_meta_from_ocr_text("https://example.com/reset\nUse code 123456");
        assert_eq!(meta.category.as_deref(), Some("Web"));
        assert!(meta.suggested_tags.iter().any(|tag| tag == "image"));
        assert!(meta.suggested_tags.iter().any(|tag| tag == "ocr"));
        assert_eq!(meta.summary.as_deref(), Some("https://example.com/reset"));
    }

    #[test]
    fn empty_ocr_text_falls_back_to_generic_image_meta() {
        let meta = build_image_meta_from_ocr_text(crate::ai::IMAGE_OCR_EMPTY_TEXT);
        assert_eq!(meta.category.as_deref(), Some("Media"));
        assert_eq!(meta.summary.as_deref(), Some("Image clip"));
        assert_eq!(meta.suggested_tags, vec!["image".to_string()]);
    }

    #[test]
    fn cloud_image_processing_requires_gemini_and_cloud_route() {
        let plan = LocalAiRoutePlan {
            config: LocalAiConfig::default(),
            effective_profile: LocalAiProfileId::Baseline6Gb,
            backend_hint: "cuda".to_string(),
            allow_local: true,
            allow_cloud: true,
            cloud_capability_supported: true,
        };
        let gemini = AiConfig {
            provider: AiProvider::Gemini,
            api_key: "gemini-key".to_string(),
            auto_categorize: false,
            auto_summary: false,
            model: None,
            base_url: None,
        };
        let openai = AiConfig {
            provider: AiProvider::OpenAI,
            api_key: "openai-key".to_string(),
            auto_categorize: false,
            auto_summary: false,
            model: None,
            base_url: None,
        };

        assert!(cloud_image_processing_allowed(&plan, &gemini));
        assert!(!cloud_image_processing_allowed(&plan, &openai));
        assert!(!cloud_image_processing_allowed(
            &LocalAiRoutePlan {
                allow_cloud: false,
                ..plan.clone()
            },
            &gemini
        ));
    }

    #[test]
    fn cloud_ocr_requires_supported_provider_and_cloud_route() {
        let plan = LocalAiRoutePlan {
            config: LocalAiConfig::default(),
            effective_profile: LocalAiProfileId::Baseline6Gb,
            backend_hint: "cuda".to_string(),
            allow_local: true,
            allow_cloud: true,
            cloud_capability_supported: true,
        };
        let gemini = AiConfig {
            provider: AiProvider::Gemini,
            api_key: "gemini-key".to_string(),
            auto_categorize: false,
            auto_summary: false,
            model: None,
            base_url: None,
        };
        let openai = AiConfig {
            provider: AiProvider::OpenAI,
            api_key: "openai-key".to_string(),
            auto_categorize: false,
            auto_summary: false,
            model: None,
            base_url: None,
        };

        assert!(cloud_ocr_allowed(&plan, &gemini));
        assert!(!cloud_ocr_allowed(&plan, &openai));
        assert!(!cloud_ocr_allowed(
            &LocalAiRoutePlan {
                allow_cloud: false,
                ..plan.clone()
            },
            &gemini
        ));
    }

    #[test]
    fn ocr_prefers_local_first_for_private_or_local_only_modes() {
        let hybrid = LocalAiRoutePlan {
            config: LocalAiConfig::default(),
            effective_profile: LocalAiProfileId::Baseline6Gb,
            backend_hint: "cuda".to_string(),
            allow_local: true,
            allow_cloud: true,
            cloud_capability_supported: true,
        };
        let local_only = LocalAiRoutePlan {
            config: LocalAiConfig {
                mode: LocalAiMode::LocalOnly,
                ..LocalAiConfig::default()
            },
            ..hybrid.clone()
        };

        assert!(prefer_local_ocr_first(&hybrid, true));
        assert!(prefer_local_ocr_first(&local_only, false));
        assert!(!prefer_local_ocr_first(&hybrid, false));
    }

    #[test]
    fn merge_clip_meta_preserves_offline_tags_and_intent() {
        let offline = AiClipMeta {
            category: Some("Note".to_string()),
            summary: Some("Offline summary".to_string()),
            suggested_tags: vec!["todo".to_string(), "local".to_string()],
            intent: Some("email".to_string()),
        };
        let generated = AiClipMeta {
            category: Some("Documentation".to_string()),
            summary: Some("Generated summary".to_string()),
            suggested_tags: vec!["docs".to_string()],
            intent: None,
        };

        let merged = merge_clip_meta(offline, Some(generated), Some("Development".to_string()));

        assert_eq!(merged.category.as_deref(), Some("Development"));
        assert_eq!(merged.summary.as_deref(), Some("Generated summary"));
        assert_eq!(merged.intent.as_deref(), Some("email"));
        assert!(merged.suggested_tags.iter().any(|tag| tag == "docs"));
        assert!(merged.suggested_tags.iter().any(|tag| tag == "todo"));
        assert!(merged.suggested_tags.iter().any(|tag| tag == "local"));
    }

    #[test]
    fn classify_category_from_embeddings_requires_confident_margin() {
        let ambiguous = vec![
            CategoryPrototypeEmbedding {
                category: "Development",
                embedding: vec![1.0, 0.0, 0.0],
            },
            CategoryPrototypeEmbedding {
                category: "Documentation",
                embedding: vec![0.99, 0.01, 0.0],
            },
        ];
        let confident = vec![
            CategoryPrototypeEmbedding {
                category: "Development",
                embedding: vec![1.0, 0.0, 0.0],
            },
            CategoryPrototypeEmbedding {
                category: "Documentation",
                embedding: vec![0.0, 1.0, 0.0],
            },
        ];

        assert_eq!(
            classify_category_from_embeddings(&[1.0, 0.0, 0.0], &ambiguous),
            None
        );
        assert_eq!(
            classify_category_from_embeddings(&[1.0, 0.0, 0.0], &confident),
            Some("Development".to_string())
        );
    }

    #[test]
    fn embedding_categorization_skips_contact_and_url_only_inputs() {
        let contact = AiClipMeta {
            category: Some("Contact".to_string()),
            summary: None,
            suggested_tags: Vec::new(),
            intent: Some("email".to_string()),
        };
        let normal = AiClipMeta {
            category: Some("Note".to_string()),
            summary: None,
            suggested_tags: Vec::new(),
            intent: None,
        };

        assert!(!should_use_embedding_categorization(
            "john@example.com",
            "text",
            &contact,
        ));
        assert!(!should_use_embedding_categorization(
            "https://clipnova.app/docs",
            "text",
            &normal,
        ));
        assert!(should_use_embedding_categorization(
            "A longer note about implementing semantic search with categories and retrieval hints.",
            "text",
            &normal,
        ));
    }
}
