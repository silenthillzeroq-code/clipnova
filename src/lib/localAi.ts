import type {
  LocalAiBenchmarkCache,
  LocalAiBenchmarkPhase,
  LocalAiBenchmarkRunState,
  LocalAiBenchmarkState,
  LocalAiBackgroundJobKind,
  LocalAiConfig,
  LocalAiModelDownloadState,
  LocalAiModelInstallState,
  LocalAiQueueErrorType,
  LocalAiQueuePriority,
  LocalAiRuntimeDownloadState,
  LocalAiRuntimeInstallState,
  LocalAiEngineStatus,
  LocalAiLaneId,
  LocalAiMode,
  LocalAiProfileId,
  LocalAiRuntimeState,
  SensitiveDataPolicy,
} from './types';

export const LOCAL_AI_MODES: LocalAiMode[] = ['no_ai', 'local_only', 'hybrid', 'cloud_only'];

export const LOCAL_AI_POLICIES: SensitiveDataPolicy[] = [
  'never_send',
  'ask_every_time',
  'allow_cloud',
];

export const LOCAL_AI_PROFILE_IDS: LocalAiProfileId[] = [
  'cpu_first',
  'd_gpu_4gb',
  'baseline_6gb',
  'performance_8gb',
  'workstation_16gb',
];

export const LOCAL_AI_LANES: LocalAiLaneId[] = ['generation', 'embedding'];

export function localAiModeLabelKey(mode: LocalAiMode): string {
  return `settings.ai.local.mode_labels.${mode}`;
}

export function localAiModeDescriptionKey(mode: LocalAiMode): string {
  return `settings.ai.local.mode_descriptions.${mode}`;
}

export function localAiPolicyLabelKey(policy: SensitiveDataPolicy): string {
  return `settings.ai.local.policy_labels.${policy}`;
}

export function localAiPolicyDescriptionKey(policy: SensitiveDataPolicy): string {
  return `settings.ai.local.policy_descriptions.${policy}`;
}

export function localAiProfileLabelKey(profile: LocalAiProfileId): string {
  return `settings.ai.local.profile_labels.${profile}`;
}

export function localAiProfileDescriptionKey(profile: LocalAiProfileId): string {
  return `settings.ai.local.profile_descriptions.${profile}`;
}

export function localAiEngineStatusKey(status: LocalAiEngineStatus): string {
  return `settings.ai.local.engine_status.${status}`;
}

export function localAiBenchmarkStateKey(state: LocalAiBenchmarkState): string {
  return `settings.ai.local.benchmark_state.${state}`;
}

export function localAiBenchmarkRunStateKey(state: LocalAiBenchmarkRunState): string {
  return `settings.ai.local.benchmark_run_state.${state}`;
}

export function localAiBenchmarkPhaseKey(phase: LocalAiBenchmarkPhase): string {
  return `settings.ai.local.benchmark_phase.${phase}`;
}

export function localAiLaneLabelKey(lane: LocalAiLaneId): string {
  return `settings.ai.local.lane_labels.${lane}`;
}

export function localAiRuntimeStateKey(state: LocalAiRuntimeState): string {
  return `settings.ai.local.runtime_state.${state}`;
}

export function localAiModelStateKey(state: LocalAiModelInstallState): string {
  return `settings.ai.local.model_state.${state}`;
}

export function localAiDownloadStateKey(state: LocalAiModelDownloadState): string {
  return `settings.ai.local.download_state.${state}`;
}

export function localAiRuntimeInstallStateKey(state: LocalAiRuntimeInstallState): string {
  return `settings.ai.local.runtime_install_state.${state}`;
}

export function localAiRuntimeDownloadStateKey(state: LocalAiRuntimeDownloadState): string {
  return `settings.ai.local.runtime_download_state.${state}`;
}

export function localAiRuntimeBackendKey(backend: 'cpu' | 'vulkan' | 'cuda'): string {
  return `settings.ai.local.runtime_backend.${backend}`;
}

export function localAiQueueKindKey(kind: LocalAiBackgroundJobKind): string {
  return `settings.ai.local.queue_kind.${kind}`;
}

export function localAiQueuePriorityKey(priority: LocalAiQueuePriority): string {
  return `settings.ai.local.queue_priority.${priority}`;
}

export function localAiQueueErrorTypeKey(errorType: LocalAiQueueErrorType): string {
  return `settings.ai.local.queue_error_type.${errorType}`;
}

export function isLocalAiModeLockedToLocal(config: LocalAiConfig): boolean {
  return config.mode === 'local_only';
}

export function shouldShowSensitivePolicy(config: LocalAiConfig): boolean {
  return config.mode !== 'no_ai' && config.mode !== 'local_only';
}

export function effectiveSensitivePolicy(config: LocalAiConfig): SensitiveDataPolicy {
  return config.mode === 'local_only' ? 'never_send' : config.sensitive_policy;
}

export function hasBenchmarkResult(cache: LocalAiBenchmarkCache): boolean {
  return cache.state === 'ready';
}
