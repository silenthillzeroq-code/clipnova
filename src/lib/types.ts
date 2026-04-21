export interface Clip {
  id: string;
  content: string;
  content_type: 'text' | 'code' | 'link' | 'image' | 'file' | 'files';
  content_hash: string;
  created_at: string;
  updated_at: string;
  pinned: boolean;
  favorited: boolean;
  privacy_flag: boolean;
  deleted: boolean;
  source_app: string | null;
  source_url: string | null;
  source_title: string | null;
  ai_category: string | null;
  ai_summary: string | null;
  code_language: string | null;
  file_name: string | null;
  file_size: string | null;
  favicon: string | null;
  og_image: string | null;
  og_description: string | null;
  page_language: string | null;
  via_extension: boolean;
  tags: string[];
  source_file_name: string | null;
  source_file_path: string | null;
  source_file_kind: string | null;  // 'local' | 'wsl' | 'network' | 'unsaved'
  source_file_meta: string | null;  // JSON: {confidence, method}
  source_project_name: string | null;
  source_project_path: string | null;
  ocr_text?: string | null;
  ocr_status?: 'none' | 'pending' | 'processing' | 'ready' | 'empty' | 'error' | null;
  ocr_updated_at?: string | null;
  ocr_error?: string | null;
  image_width?: number;
  image_height?: number;
  // File copy metadata (content_type = 'files')
  file_operation?: string | null;      // 'copy' | 'cut'
  file_source_dir?: string | null;
  file_count?: number | null;
  move_status?: string | null;         // 'original' | 'pending' | 'source_deleted' | 'partial_move'
}

export interface SourceFileActionProbe {
  has_path: boolean;
  exists: boolean;
  can_copy_path: boolean;
  can_reveal_in_explorer: boolean;
  can_open_file: boolean;
}

export interface Note {
  id: string;
  title: string;
  content: string;
  folder: string | null;
  tags: string[];
  privacy_flag: boolean;
  source_clip_ids: string[];
  is_favorite: boolean;
  is_pinned: boolean;
  word_count: number;
  created_at: string;
  updated_at: string;
}

export interface NoteVersion {
  id: string;
  note_id: string;
  title: string;
  content: string;
  privacy_flag: boolean;
  source_clip_ids: string[];
  is_auto: boolean;
  created_at: string;
}

export interface ComposeDocument {
  id: string;
  title: string;
  template: string | null;
  created_at: string;
  updated_at: string;
}

export interface ComposeBlock {
  id: string;
  document_id: string;
  block_type: string;
  content: string | null;
  meta: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  sort_order: number;
  source_clip_id: string | null;
  pinned_clip_ids: string | null;
  created_at: string;
  updated_at: string;
}

export interface ComposeSeededDocumentResult {
  document: ComposeDocument;
  blocks: ComposeBlock[];
}

export interface ComposeSnapshot {
  id: string;
  document_id: string;
  name: string;
  blocks_json: string;
  created_at: string;
}

export type ComposePresentationThemeId = 'default' | 'light' | 'dark' | 'sepia';

export interface ComposeDraftBlockSpec {
  blockType: string;
  content: string | null;
  meta?: string | null;
  sourceClipId?: string | null;
  width?: number;
  height?: number;
  pinnedClipIds?: string | null;
}

export type FileType = 'document' | 'image' | 'video' | 'audio' | 'archive' | 'code' | 'config' | 'folder' | 'other';
export type FileOperation = 'copy' | 'cut';

export interface FileEntry {
  name: string;
  path: string;
  extension: string;
  size: number;
  file_type: FileType;
  modified_at: number;
  is_directory: boolean;
}

export interface FileClipData {
  files: FileEntry[];
  operation: FileOperation;
  source_dir: string;
  total_size: number;
}

export interface ClipStats {
  total: number;
  today: number;
  text_count: number;
  image_count: number;
  link_count: number;
  code_count: number;
  file_count: number;
}

export interface WeeklyStats {
  total: number;
  by_day: [string, number][];
  by_type: [string, number][];
  top_sources: [string, number][];
}

export interface CollectionInfo {
  id: string;
  name: string;
  icon: string | null;
  clip_count: number;
  created_at: string;
}

export interface Snippet {
  id: string;
  title: string;
  content: string;
  category: string;
  is_favorite: boolean;
  use_count: number;
  created_at: string;
  updated_at: string;
}

export interface VaultEntry {
  id: string;
  title: string;
  username: string;
  url: string;
  notes: string;
  category: string;
  is_favorite: boolean;
  auto_type_profile: string;
  created_at: number;
  updated_at: number;
}

export interface VaultEntryFull {
  entry: VaultEntry;
  password: string;
}

export type VaultImportStrategy = 'skip_conflicts' | 'update_existing' | 'keep_both';

export interface VaultImportSummary {
  source: string;
  strategy: VaultImportStrategy;
  processed: number;
  created: number;
  updated: number;
  kept_both: number;
  skipped_duplicates: number;
  skipped_conflicts: number;
  duplicate_samples: string[];
  conflict_samples: string[];
}

export interface VaultSuggestionReason {
  field: string;
  keyword: string;
  weight: number;
}

export interface VaultSuggestedEntry {
  entry: VaultEntry;
  score: number;
  matched_keywords: string[];
  reasons: VaultSuggestionReason[];
}

export interface VaultSuggestionResult {
  window_title: string;
  keywords: string[];
  entries: VaultSuggestedEntry[];
}

export interface VaultDetectedPasswordPayload {
  clip_id: string | null;
  password: string;
  source_app: string | null;
  source_title: string | null;
  source_url: string | null;
  suggested_title: string;
  detected_at: number;
}

export interface VaultHardeningStatus {
  mode: 'dpapi_only' | 'session_gate_only' | 'wrapped_master_key';
  has_master_password: boolean;
  wrapped_key_active: boolean;
  total_entries: number;
  protected_entries: number;
  legacy_entries: number;
}

export interface AiConfig {
  provider: string;
  api_key: string;
  model: string | null;
  base_url: string | null;
  auto_categorize: boolean;
  auto_summary: boolean;
}

export interface AiModelInfo {
  id: string;
  name: string;
  description: string | null;
}

export interface AiValidationResult {
  valid: boolean;
  message: string;
  models: AiModelInfo[];
}

export type LocalAiMode = 'no_ai' | 'local_only' | 'hybrid' | 'cloud_only';
export type SensitiveDataPolicy = 'never_send' | 'ask_every_time' | 'allow_cloud';
export type LocalAiProfileMode = 'auto' | 'manual';
export type LocalAiProfileId =
  | 'cpu_first'
  | 'd_gpu_4gb'
  | 'baseline_6gb'
  | 'performance_8gb'
  | 'workstation_16gb';
export type LocalAiBenchmarkState = 'not_run' | 'ready' | 'unavailable';
export type LocalAiBenchmarkRunState = 'idle' | 'running' | 'completed' | 'cancelled' | 'error';
export type LocalAiBenchmarkPhase =
  | 'idle'
  | 'preparing'
  | 'starting_backend'
  | 'loading_embedding'
  | 'benchmarking_embedding'
  | 'loading_generation'
  | 'benchmarking_generation'
  | 'restoring'
  | 'finalizing';
export type LocalAiEngineStatus = 'bundled' | 'missing' | 'safe_mode';
export type LocalAiLaneId = 'generation' | 'embedding';
export type LocalAiRuntimeState = 'stopped' | 'starting' | 'ready' | 'error';
export type LocalAiModelLane = 'generation' | 'embedding' | 'vision';
export type LocalAiModelInstallState = 'not_downloaded' | 'downloading' | 'downloaded' | 'revoked';
export type LocalAiModelDownloadState = 'idle' | 'downloading' | 'verifying' | 'completed' | 'cancelled' | 'error';
export type LocalAiRuntimeBackend = 'cpu' | 'vulkan' | 'cuda';
export type LocalAiQueuePriority = 'medium' | 'low';
export type LocalAiBackgroundJobKind = 'process_clip' | 'embed_clip';
export type LocalAiQueueErrorType =
  | 'model_not_found'
  | 'out_of_memory'
  | 'timeout'
  | 'engine_crashed'
  | 'model_busy'
  | 'inference_error';
export type LocalAiRuntimeInstallState = 'not_installed' | 'downloading' | 'installed';
export type LocalAiRuntimeDownloadState =
  | 'idle'
  | 'downloading'
  | 'verifying'
  | 'extracting'
  | 'completed'
  | 'cancelled'
  | 'error';
export type LocalAiSetupNextAction =
  | 'blocked_by_safe_mode'
  | 'runtime_download_in_progress'
  | 'model_download_in_progress'
  | 'download_runtime'
  | 'activate_runtime'
  | 'download_embedding_model'
  | 'download_generation_model'
  | 'ready'
  | 'manual_attention';
export type LocalAiSetupOrchestrationState =
  | 'idle'
  | 'running'
  | 'waiting_for_download'
  | 'waiting_for_user'
  | 'completed'
  | 'cancelled'
  | 'error';

export interface LocalAiConfig {
  mode: LocalAiMode;
  sensitive_policy: SensitiveDataPolicy;
  profile_mode: LocalAiProfileMode;
  selected_profile: LocalAiProfileId | null;
  selected_generation_model_id: string | null;
  selected_embedding_model_id: string | null;
  keep_embedding_warm: boolean;
  keep_generation_warm: boolean;
  enable_vision_lane: boolean;
  safe_mode: boolean;
  crash_count_24h: number;
  context_size?: number | null;
  gpu_layers?: number | null;
  flash_attention?: boolean | null;
  cache_type_k?: string | null;
  cache_type_v?: string | null;
}

export interface LocalAiProfile {
  id: LocalAiProfileId;
  label: string;
  description: string;
  min_system_ram_gb: number;
  recommended_vram_gb: number | null;
  generation_default_model: string | null;
  generation_alternatives: string[];
  embedding_default_model: string;
  embedding_alternatives: string[];
  ocr_default_model: string | null;
  ocr_alternatives: string[];
}

export interface LocalAiBenchmarkCache {
  state: LocalAiBenchmarkState;
  cpu_tps: number | null;
  vulkan_tps: number | null;
  cuda_tps: number | null;
  best_backend: string | null;
  recommended_profile: LocalAiProfileId | null;
  generation_ok: boolean | null;
  vision_ok: boolean | null;
  timestamp: string | null;
  note: string | null;
}

export interface LocalAiBenchmarkBackendResult {
  backend: string;
  score_tps: number;
  generation_tps: number | null;
  embedding_tps: number | null;
  generation_ok: boolean | null;
  embedding_ok: boolean | null;
  note: string | null;
}

export interface LocalAiBenchmarkRunStatus {
  state: LocalAiBenchmarkRunState;
  phase: LocalAiBenchmarkPhase;
  backend: string | null;
  progress: number | null;
  started_at: string | null;
  updated_at: string | null;
  error: string | null;
  generation_model_path: string | null;
  embedding_model_path: string | null;
  tested_backends: string[];
  completed_backends: string[];
  results: LocalAiBenchmarkBackendResult[];
}

export interface LocalAiGpuAdapter {
  name: string;
  vendor: string;
  dedicated_vram_mb: number | null;
  shared_vram_mb: number | null;
  is_integrated: boolean;
  is_discrete: boolean;
  backend_candidates: string[];
}

export interface LocalAiHardwareProbe {
  platform: string;
  arch: string;
  system_ram_mb: number;
  gpu_adapters: LocalAiGpuAdapter[];
  has_discrete_gpu: boolean;
  best_backend_hint: string;
  recommended_profile: LocalAiProfileId;
  benchmark_required: boolean;
  benchmark_reason: string;
}

export interface LocalAiWorkerInfo {
  status: LocalAiEngineStatus;
  worker_path: string | null;
  runtime_path: string | null;
}

export interface LocalAiLaneRuntimeStatus {
  lane: LocalAiLaneId;
  state: LocalAiRuntimeState;
  pid: number | null;
  protocol_version: number | null;
  worker_version: string | null;
  capabilities: string[];
  backends: string[];
  backend: string | null;
  model_loaded: boolean;
  memory_mb: number | null;
  loaded_model_path: string | null;
  current_job_id: string | null;
  last_error: string | null;
  last_event_at: string | null;
  last_pong_at: string | null;
}

export interface LocalAiRuntimeStatus {
  generation: LocalAiLaneRuntimeStatus;
  embedding: LocalAiLaneRuntimeStatus;
}

export interface LocalAiQueueJobStatus {
  id: string;
  clip_id: string;
  kind: LocalAiBackgroundJobKind;
  priority: LocalAiQueuePriority;
  requires_idle: boolean;
  queued_at: string;
  retry_count: number;
  max_retries: number;
  next_retry_at: string | null;
  last_error_type: LocalAiQueueErrorType | null;
  last_error_message: string | null;
}

export interface LocalAiQueueStatus {
  pending_count: number;
  idle_ready: boolean;
  last_hot_path_activity_at: string;
  running: LocalAiQueueJobStatus | null;
  pending: LocalAiQueueJobStatus[];
}

export interface LocalAiStatus {
  config: LocalAiConfig;
  profiles: LocalAiProfile[];
  hardware: LocalAiHardwareProbe;
  benchmark_cache: LocalAiBenchmarkCache;
  worker: LocalAiWorkerInfo;
  runtime: LocalAiRuntimeStatus;
  setup_orchestration: LocalAiSetupOrchestrationStatus;
  effective_profile: LocalAiProfileId;
  using_recommended_profile: boolean;
}

export interface LocalAiSetupOrchestrationStatus {
  state: LocalAiSetupOrchestrationState;
  current_action: LocalAiSetupNextAction | null;
  started_at: string | null;
  updated_at: string | null;
  steps_completed: number;
  message: string | null;
  last_error: string | null;
}

export interface LocalAiSetupPlanRuntime {
  runtime_id: string;
  label: string;
  backend: LocalAiRuntimeBackend;
  description: string;
  installed: boolean;
  active: boolean;
  install_dir: string | null;
  server_path: string | null;
}

export interface LocalAiSetupPlanModel {
  model_id: string;
  lane: LocalAiModelLane;
  name: string;
  variant: string;
  license_name: string;
  installed: boolean;
  installed_path: string | null;
  required: boolean;
  loaded_on_lane: boolean;
}

export interface LocalAiSetupPlan {
  effective_profile: LocalAiProfileId;
  using_recommended_profile: boolean;
  benchmark_required: boolean;
  benchmark_reason: string;
  benchmark_state: LocalAiBenchmarkState;
  blocked_by_safe_mode: boolean;
  runtime_ready: boolean;
  generation_ready: boolean;
  embedding_ready: boolean;
  ready_for_local_tasks: boolean;
  next_action: LocalAiSetupNextAction;
  runtime: LocalAiSetupPlanRuntime | null;
  generation_model: LocalAiSetupPlanModel | null;
  embedding_model: LocalAiSetupPlanModel | null;
}

export interface LocalAiSetupAdvanceResult {
  action: LocalAiSetupNextAction;
  plan: LocalAiSetupPlan;
  orchestration: LocalAiSetupOrchestrationStatus;
}

export interface LocalAiModelRegistryEntry {
  id: string;
  lane: LocalAiModelLane;
  name: string;
  variant: string;
  repo_id: string;
  file_name: string;
  download_url: string;
  sha256: string;
  size_bytes: number;
  license_id: string;
  license_name: string;
  min_system_ram_gb: number;
  min_vram_gb: number | null;
  recommended_profiles: LocalAiProfileId[];
  mmproj_file_name?: string | null;
}

export interface LocalAiModelDownloadStatus {
  state: LocalAiModelDownloadState;
  model_id: string | null;
  received_bytes: number;
  total_bytes: number | null;
  progress: number | null;
  speed_bytes_per_sec: number | null;
  started_at: string | null;
  updated_at: string | null;
  final_path: string | null;
  error: string | null;
}

export interface LocalAiModelCatalogEntry {
  id: string;
  lane: LocalAiModelLane;
  name: string;
  variant: string;
  repo_id: string;
  file_name: string;
  download_url: string;
  sha256: string;
  size_bytes: number;
  license_id: string;
  license_name: string;
  min_system_ram_gb: number;
  min_vram_gb: number | null;
  recommended_profiles: LocalAiProfileId[];
  mmproj_file_name?: string | null;
  state: LocalAiModelInstallState;
  installed_path: string | null;
  installed_bytes: number | null;
  license_accepted: boolean;
  revoked: boolean;
}

export interface LocalAiModelCatalog {
  version: number;
  storage_dir: string;
  revoked_models: string[];
  download: LocalAiModelDownloadStatus;
  models: LocalAiModelCatalogEntry[];
}

export interface LocalAiRuntimeArchive {
  id: string;
  label: string;
  file_name: string;
  download_url: string;
  sha256: string;
  size_bytes: number;
}

export interface LocalAiRuntimeCatalogEntry {
  id: string;
  label: string;
  backend: LocalAiRuntimeBackend;
  platform: string;
  arch: string;
  release_tag: string;
  description: string;
  min_system_ram_gb: number;
  min_vram_gb: number | null;
  recommended_profiles: LocalAiProfileId[];
  archives: LocalAiRuntimeArchive[];
  state: LocalAiRuntimeInstallState;
  installed: boolean;
  active: boolean;
  install_dir: string | null;
  server_path: string | null;
}

export interface LocalAiRuntimeDownloadStatus {
  state: LocalAiRuntimeDownloadState;
  runtime_id: string | null;
  archive_id: string | null;
  received_bytes: number;
  total_bytes: number | null;
  progress: number | null;
  speed_bytes_per_sec: number | null;
  started_at: string | null;
  updated_at: string | null;
  install_dir: string | null;
  error: string | null;
}

export interface LocalAiRuntimeCatalog {
  version: number;
  storage_dir: string;
  active_runtime_id: string | null;
  active_server_path: string | null;
  download: LocalAiRuntimeDownloadStatus;
  runtimes: LocalAiRuntimeCatalogEntry[];
}

export interface TransformInfo {
  id: string;
  name: string;
  description: string;
  icon?: string;
  requires_ai?: boolean;
}

export type HotkeyActionId =
  | 'toggle_main_window'
  | 'open_home'
  | 'open_search'
  | 'show_quickpaste'
  | 'paste_plain_text'
  | 'paste_stack_next'
  | 'paste_stack_previous'
  | 'paste_stack_cancel'
  | 'paste_stack_resume'
  | 'paste_stack_restart'
  | 'paste_stack_dismiss'
  | 'open_notes'
  | 'open_compose'
  | 'open_tools'
  | 'open_settings'
  | 'open_settings_appearance'
  | 'open_settings_language'
  | 'open_settings_ai'
  | 'open_settings_security'
  | 'open_settings_hotkeys'
  | 'open_settings_storage'
  | 'open_settings_updates'
  | 'open_settings_sync'
  | 'open_settings_excluded_apps'
  | 'open_settings_collections'
  | 'open_settings_extension'
  | 'open_stats'
  | 'open_collections'
  | 'open_vault'
  | 'toggle_monitoring';

export interface HotkeyBinding {
  enabled: boolean;
  modifiers: string[];
  key: string | null;
}

export interface HotkeyConfig {
  bindings: Record<HotkeyActionId, HotkeyBinding>;
}

export interface SyncConfig {
  enabled: boolean;
  url: string;
  username: string;
  password: string;
}

export type UpdatePackageKind = 'updater_exe' | 'release_manifest' | 'unknown';
export type UpdateVersionRelation = 'newer' | 'same' | 'older' | 'unknown';

export interface UpdateOverview {
  current_version: string;
  install_dir: string;
  executable_path: string;
  data_dir: string;
}

export interface UpdatePackageInspection {
  path: string;
  exists: boolean;
  package_kind: UpdatePackageKind;
  package_version: string | null;
  current_version: string;
  version_relation: UpdateVersionRelation;
  updater_path: string | null;
  can_launch: boolean;
  error: string | null;
}

export interface ClearOnLockConfig {
  enabled: boolean;
  clear_clipboard: boolean;
  clear_history: boolean;
}

export interface ExcludedAppsConfig {
  excluded_apps: string[];
  excluded_titles: string[];
  excluded_urls: string[];
  auto_clear_seconds: number;
}

export interface LinkPreview {
  url: string;
  title: string | null;
  description: string | null;
  image: string | null;
}

export interface ClipboardWorkflow {
  id: string;
  name: string;
  trigger_type: string;
  trigger_value: string;
  action_type: string;
  action_value: string;
  priority: number;
  enabled: boolean;
}

export interface TextExpander {
  id: string;
  trigger: string;
  expansion: string;
  description: string;
}

export type SectionId = 'compose' | 'notes' | 'tools' | 'settings' | 'stats' | 'search' | 'collections' | 'vault' | 'files';

export interface ImageOcrQueueStatus {
  total_images: number;
  none_count: number;
  pending_count: number;
  processing_count: number;
  ready_count: number;
  empty_count: number;
  error_count: number;
}

export interface GeneralConfig {
  max_history_clips: number;
  max_image_bytes: number;
  max_image_resolution: number;
  polling_interval_ms: number;
  sounds_enabled: boolean;
  sound_on_copy: boolean;
  sound_on_paste: boolean;
  sound_volume: number;
  disable_win_clipboard_history: boolean;
  replace_win_v: boolean;
  auto_ocr_images: boolean;
}

export type SettingsTabId =
  | 'general'
  | 'appearance'
  | 'language'
  | 'ai'
  | 'security'
  | 'hotkeys'
  | 'storage'
  | 'updates'
  | 'sync'
  | 'excluded_apps'
  | 'extension'
  | 'collections';

export type ViewMode = 'matrix' | 'list' | 'calendar';

export type SelectionWorkflowMode = 'plain' | 'summary' | 'structure' | 'report';

/** Per-clip AI action history (spec §13.3). */
export interface ClipAiAction {
  id: number;
  clip_id: string;
  action: string;
  route: 'local' | 'cloud' | 'none';
  model: string;
  sensitive: boolean;
  created_at: number;
}
