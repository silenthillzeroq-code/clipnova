use crate::ai::{self, AiClipMeta, AiConfig};
use crate::local_ai::{
    lane_should_stay_warm, load_config_for_app, probe_hardware, resolve_effective_profile_for_app,
    LocalAiLaneId, LocalAiMode, SensitiveDataPolicy,
};
use crate::local_ai_models::{self, LocalAiModelLane};
use crate::local_ai_runtime::LocalAiRuntimeManager;
use crate::local_ai_runtime_packages::{self, LocalAiRuntimeBackend};
use std::sync::Mutex;
use tauri::Manager;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum LocalAiTaskKind {
    Generation,
    Embedding,
}

#[derive(Debug, Clone)]
struct LocalAiRoutePlan {
    config: crate::local_ai::LocalAiConfig,
    effective_profile: crate::local_ai::LocalAiProfileId,
    backend_hint: String,
    allow_local: bool,
    allow_cloud: bool,
}

pub async fn process_clip(
    app: &tauri::AppHandle,
    content: &str,
    content_type: &str,
    cloud_config: &AiConfig,
    privacy_sensitive: bool,
) -> AiClipMeta {
    if content_type == "image" {
        return ai::process_clip_with_ai(content, content_type, cloud_config).await;
    }

    match build_plan(app, LocalAiTaskKind::Generation, privacy_sensitive) {
        Ok(plan) if plan.allow_local => {
            let prompt = format!(
                "{}\n\n{}",
                ai::AI_SYSTEM_PROMPT,
                ai::build_clip_analysis_prompt(content, content_type)
            );
            match run_local_generation(app, &plan, prompt, 220).await {
                Ok(raw) => match ai::parse_ai_response(&raw) {
                    Ok(mut meta) => {
                        let offline = ai::categorize_offline(content, content_type);
                        if meta.intent.is_none() {
                            meta.intent = offline.intent;
                        }
                        meta
                    }
                    Err(error) => {
                        eprintln!(
                            "[Clipnova Local AI] Failed to parse local clip metadata JSON: {}",
                            error
                        );
                        ai::categorize_offline(content, content_type)
                    }
                },
                Err(error) => {
                    eprintln!(
                        "[Clipnova Local AI] Local clip processing failed: {}",
                        error
                    );
                    if plan.allow_cloud {
                        ai::process_clip_with_ai(content, content_type, cloud_config).await
                    } else {
                        ai::categorize_offline(content, content_type)
                    }
                }
            }
        }
        Ok(plan) if plan.allow_cloud => {
            ai::process_clip_with_ai(content, content_type, cloud_config).await
        }
        Ok(_) | Err(_) => ai::categorize_offline(content, content_type),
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
    let plan = build_plan(app, LocalAiTaskKind::Embedding, privacy_sensitive)?;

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
        return Err("Local embedding is unavailable and cloud fallback is blocked".to_string());
    }

    let vectors = ai::generate_embedding(&texts.join("\n\n"), cloud_config).await?;
    Ok((vec![vectors], cloud_model_label(cloud_config)))
}

pub async fn transform_text(
    app: &tauri::AppHandle,
    content: &str,
    transform_id: &str,
    cloud_config: &AiConfig,
    privacy_sensitive: bool,
) -> Result<String, String> {
    let plan = build_plan(app, LocalAiTaskKind::Generation, privacy_sensitive)?;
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
    let plan = build_plan(app, LocalAiTaskKind::Generation, privacy_sensitive)?;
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
    privacy_sensitive: bool,
) -> Result<LocalAiRoutePlan, String> {
    let config = load_config_for_app(app)?;
    let hardware = probe_hardware()?;
    let effective_profile = resolve_effective_profile_for_app(app)?;
    let runtime_backend = local_ai_runtime_packages::resolve_active_runtime_backend(app)
        .map(runtime_backend_to_string);
    let backend_hint = runtime_backend.unwrap_or_else(|| hardware.best_backend_hint.clone());

    let local_requested = matches!(config.mode, LocalAiMode::LocalOnly | LocalAiMode::Hybrid);
    let cloud_requested = matches!(config.mode, LocalAiMode::CloudOnly | LocalAiMode::Hybrid);
    let allow_local = local_requested && !config.safe_mode;
    let allow_cloud = cloud_requested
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
    })
}

async fn run_local_generation(
    app: &tauri::AppHandle,
    plan: &LocalAiRoutePlan,
    prompt: String,
    max_tokens: u32,
) -> Result<String, String> {
    let selected = local_ai_models::resolve_preferred_model_for_profile(
        app,
        LocalAiModelLane::Generation,
        plan.effective_profile,
    )?
    .ok_or_else(|| {
        format!(
            "No installed local generation model matches profile '{}'",
            plan.effective_profile.as_str()
        )
    })?;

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
    let selected = local_ai_models::resolve_preferred_model_for_profile(
        app,
        LocalAiModelLane::Embedding,
        plan.effective_profile,
    )?
    .ok_or_else(|| {
        format!(
            "No installed local embedding model matches profile '{}'",
            plan.effective_profile.as_str()
        )
    })?;

    let model_name = selected.entry.name.clone();
    let keep_warm = lane_should_stay_warm(&plan.config, LocalAiLaneId::Embedding);
    let backend = plan.backend_hint.clone();
    let model_path = selected.path.display().to_string();
    let app_handle = app.clone();

    let vectors = tauri::async_runtime::spawn_blocking(move || {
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
    .map_err(|error| error.to_string())??;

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
            ai::AiProvider::Ollama => "nomic-embed-text".to_string(),
        })
}

#[cfg(test)]
mod tests {
    use super::{cloud_model_label, runtime_backend_to_string};
    use crate::ai::{AiConfig, AiProvider};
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
}
