import { Fragment, useState, useCallback, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { IconShield, IconDelete, IconPlus, IconCheck, IconClose, IconCopy, IconRefresh } from '../common/BrutalIcons';
import { useAppDialogs } from '../common/AppDialogs';
import i18n from '../../i18n';
import type {
  AiConfig,
  ClearOnLockConfig,
  ExcludedAppsConfig,
  HotkeyActionId,
  HotkeyConfig,
  LocalAiBenchmarkRunStatus,
  LocalAiBackgroundJobKind,
  LocalAiConfig,
  LocalAiModelCatalog,
  LocalAiModelCatalogEntry,
  LocalAiModelDownloadStatus,
  LocalAiQueueJobStatus,
  LocalAiQueueErrorType,
  LocalAiQueueStatus,
  LocalAiRuntimeCatalog,
  LocalAiRuntimeCatalogEntry,
  LocalAiRuntimeDownloadStatus,
  LocalAiLaneId,
  LocalAiProfileId,
  LocalAiSetupAdvanceResult,
  LocalAiSetupNextAction,
  LocalAiSetupPlan,
  LocalAiStatus,
  SettingsTabId,
  SyncConfig,
  UpdateOverview,
  UpdatePackageInspection,
} from '../../lib/types';
import { getAiReadiness } from '../../lib/aiCapabilities';
import { notifyAiConfigChanged } from '../../lib/aiReadiness';
import {
  effectiveSensitivePolicy,
  hasBenchmarkResult,
  localAiFallbackProfileDescription,
  localAiFallbackProfileLabel,
  localAiBenchmarkPhaseKey,
  localAiBenchmarkRunStateKey,
  LOCAL_AI_LANES,
  LOCAL_AI_MODES,
  LOCAL_AI_POLICIES,
  localAiBenchmarkStateKey,
  localAiDownloadStateKey,
  localAiEngineStatusKey,
  localAiLaneLabelKey,
  localAiModelStateKey,
  localAiModeDescriptionKey,
  localAiModeLabelKey,
  localAiPolicyDescriptionKey,
  localAiPolicyLabelKey,
  localAiProfileDescriptionKey,
  localAiGuidedProfileOptions,
  localAiProfileLabelKey,
  localAiQueueErrorTypeKey,
  localAiQueueKindKey,
  localAiQueuePriorityKey,
  localAiRuntimeBackendKey,
  localAiRuntimeDownloadStateKey,
  localAiRuntimeInstallStateKey,
  localAiRuntimeStateKey,
  shouldShowSensitivePolicy,
} from '../../lib/localAi';
import {
  HOTKEY_ACTIONS,
  DEFAULT_HOTKEY_CONFIG,
  bindingDisplay,
  captureHotkeyFromEvent,
  cloneHotkeyConfig,
  ensureHotkeyConfig,
  hasHotkey,
  hotkeyConflicts,
  normalizeHotkeyBinding,
} from '../../lib/hotkeys';
import './SettingsView.css';

export type SettingsTab = SettingsTabId;

const TABS: SettingsTab[] = ['appearance', 'language', 'ai', 'security', 'hotkeys', 'storage', 'updates', 'sync', 'excluded_apps', 'collections', 'extension'];
const UPDATE_PACKAGE_PATH_KEY = 'clipnova_update_package_path';

const THEMES: { id: string; name: string; colors: string[]; category?: string }[] = [
  // Dark (15)
  { id: 'dark-default', name: 'DARK', colors: ['#111111', '#1a1a1a', '#4a7cff'], category: 'DARK' },
  { id: 'terminal-green', name: 'TERMINAL', colors: ['#000000', '#001400', '#00ff41'] },
  { id: 'terminal-amber', name: 'AMBER', colors: ['#0d0800', '#150d00', '#ffb300'] },
  { id: 'cyberpunk', name: 'CYBERPUNK', colors: ['#0a0a0f', '#0f0f1a', '#f5e642'] },
  { id: 'nord', name: 'NORD', colors: ['#242933', '#2e3440', '#81a1c1'] },
  { id: 'dracula', name: 'DRACULA', colors: ['#1e1f29', '#282a36', '#bd93f9'] },
  { id: 'monokai', name: 'MONOKAI', colors: ['#1e1e1e', '#272822', '#66d9e8'] },
  { id: 'midnight-blue', name: 'MIDNIGHT', colors: ['#050d1a', '#0a1628', '#4d9fff'] },
  { id: 'blood-red', name: 'BLOOD', colors: ['#0f0000', '#1a0000', '#ff1a1a'] },
  { id: 'deep-space', name: 'SPACE', colors: ['#000508', '#040d14', '#00cfff'] },
  { id: 'obsidian', name: 'OBSIDIAN', colors: ['#080808', '#0d0d0d', '#ffffff'] },
  { id: 'catppuccin-mocha', name: 'MOCHA', colors: ['#1e1e2e', '#252536', '#89b4fa'] },
  { id: 'catppuccin-macchiato', name: 'MACCHIATO', colors: ['#24273a', '#2b2e44', '#8aadf4'] },
  { id: 'catppuccin-frappe', name: 'FRAPPE', colors: ['#303446', '#383c50', '#8caaee'] },
  { id: 'tokyo-night', name: 'TOKYO', colors: ['#1a1b26', '#1f2030', '#7aa2f7'] },
  // Light (8)
  { id: 'light-default', name: 'LIGHT', colors: ['#f0f0f0', '#f8f8f8', '#0040ff'], category: 'LIGHT' },
  { id: 'paper', name: 'PAPER', colors: ['#e8e0d0', '#f2ead8', '#1a4a8a'] },
  { id: 'newspaper', name: 'NEWSPAPER', colors: ['#e0ddd8', '#ebebeb', '#000000'] },
  { id: 'blueprint', name: 'BLUEPRINT', colors: ['#003366', '#00408a', '#ffffff'] },
  { id: 'sepia', name: 'SEPIA', colors: ['#c8a870', '#d4b88a', '#6a3010'] },
  { id: 'arctic', name: 'ARCTIC', colors: ['#dce8f5', '#eaf3fc', '#0055cc'] },
  { id: 'rose-quartz', name: 'ROSE', colors: ['#f0d8dc', '#f8e4e8', '#cc2255'] },
  { id: 'catppuccin-latte', name: 'LATTE', colors: ['#e6e9ef', '#eff1f5', '#1e66f5'] },
  // Special (4)
  { id: 'synthwave', name: 'SYNTHWAVE', colors: ['#0d0015', '#150025', '#ff71ce'], category: 'SPECIAL' },
  { id: 'forest', name: 'FOREST', colors: ['#070f07', '#0d1a0d', '#55cc55'] },
  { id: 'high-contrast', name: 'HI-CONTRAST', colors: ['#000000', '#000000', '#ffffff'] },
  { id: 'coffee', name: 'COFFEE', colors: ['#0f0a05', '#1a1008', '#c8956a'] },
  // Low-Fatigue Pack (9)
  { id: 'thermal-paper', name: 'THERMAL PAPER', colors: ['#F5F2EB', '#EDE9E0', '#C07060'], category: 'LOW-FATIGUE' },
  { id: 'tracing-paper', name: 'TRACING PAPER', colors: ['#E8EEF2', '#DDE5EB', '#6A98A1'] },
  { id: 'manila-folder', name: 'MANILA FOLDER', colors: ['#EFE3D4', '#E5D8C8', '#A67C52'] },
  { id: 'phosphor-fade', name: 'PHOSPHOR FADE', colors: ['#1E2120', '#262928', '#4A6B53'] },
  { id: 'vga-silt', name: 'VGA SILT', colors: ['#2A2726', '#322F2D', '#8C6A50'] },
  { id: 'submarine', name: 'SUBMARINE', colors: ['#1A2229', '#222A32', '#4F738A'] },
  { id: 'e-ink', name: 'E-INK', colors: ['#D6D6D6', '#CACACA', '#555555'] },
  { id: 'cardboard', name: 'CARDBOARD', colors: ['#BCAAA4', '#B09E98', '#8D6E63'] },
  { id: 'concrete', name: 'CONCRETE', colors: ['#90A4AE', '#8498A2', '#546E7A'] },
];

const LANGUAGES = ['en', 'es', 'de', 'fr', 'zh', 'pl', 'ru', 'uk'] as const;
const LANGUAGE_FALLBACK_LABELS: Record<(typeof LANGUAGES)[number], string> = {
  en: 'English',
  es: 'Español',
  de: 'Deutsch',
  fr: 'Français',
  zh: '中文',
  pl: 'Polski',
  ru: 'Русский',
  uk: 'Українська',
};

const LANGUAGE_DISPLAY_LABELS: Record<(typeof LANGUAGES)[number], string> = {
  en: 'English',
  es: 'Español',
  de: 'Deutsch',
  fr: 'Français',
  zh: '中文',
  pl: 'Polski',
  ru: 'Русский',
  uk: 'Українська',
};

const LOCAL_AI_MODE_FALLBACK_LABELS: Record<LocalAiConfig['mode'], string> = {
  no_ai: 'NO AI',
  local_only: 'LOCAL ONLY',
  hybrid: 'HYBRID',
  cloud_only: 'CLOUD ONLY',
};

const LOCAL_AI_MODE_FALLBACK_DESCRIPTIONS: Record<LocalAiConfig['mode'], string> = {
  no_ai: 'Hide AI surfaces across the app.',
  local_only: 'Keep AI private and fully offline.',
  hybrid: 'Use local AI first and cloud only when needed.',
  cloud_only: 'Keep the current cloud-first workflow.',
};

const LOCAL_AI_POLICY_FALLBACK_LABELS: Record<LocalAiConfig['sensitive_policy'], string> = {
  never_send: 'NEVER SEND',
  ask_every_time: 'ASK EVERY TIME',
  allow_cloud: 'ALLOW CLOUD',
};

const LOCAL_AI_POLICY_FALLBACK_DESCRIPTIONS: Record<LocalAiConfig['sensitive_policy'], string> = {
  never_send: 'Sensitive clips stay local only.',
  ask_every_time: 'Confirm before sending sensitive data.',
  allow_cloud: 'Allow trusted cloud providers to process it.',
};

const LOCAL_AI_SUMMARY_FALLBACKS = {
  'settings.ai.local.setup_desc': 'Configure Local AI foundation, runtime, and models to unlock offline AI features.',
  'settings.ai.summary_needs_key': 'Add an API key to enable clip processing, smart search, AI transforms, and Compose AI.',
  'settings.ai.summary_local': 'Local AI is selected. Clip processing, transforms, semantic search, and Compose AI can run without a cloud key.',
  'settings.ai.summary_ready': 'Cloud AI is configured and ready for clip processing, smart search, transforms, and Compose AI.',
  'settings.ai.summary_no_embeddings': 'This provider can process clips and transforms, but semantic search and embeddings are unavailable.',
  'settings.ai.local.mode_descriptions.no_ai': 'Hide AI surfaces across the app.',
} as const;

const LOCAL_AI_SETUP_ACTION_FALLBACKS: Record<LocalAiSetupNextAction, string> = {
  blocked_by_safe_mode: 'SAFE MODE BLOCKS SETUP',
  runtime_download_in_progress: 'RUNTIME DOWNLOAD IN PROGRESS',
  model_download_in_progress: 'MODEL DOWNLOAD IN PROGRESS',
  download_runtime: 'DOWNLOAD RUNTIME',
  activate_runtime: 'ACTIVATE RUNTIME',
  download_embedding_model: 'DOWNLOAD EMBEDDING MODEL',
  download_generation_model: 'DOWNLOAD GENERATION MODEL',
  ready: 'LOCAL AI IS READY',
  manual_attention: 'MANUAL ATTENTION REQUIRED',
};

const AI_CAPABILITY_FALLBACK_LABELS = {
  clip_processing: 'CLIP PROCESSING',
  ai_transforms: 'AI TRANSFORMS',
  smart_search: 'SMART SEARCH',
  semantic_search: 'SEMANTIC SEARCH',
  embeddings: 'EMBEDDINGS',
  ocr: 'OCR',
  compose: 'AI IN COMPOSE',
} as const;

function localAiSummaryFallback(key: string): string {
  switch (key) {
    case 'settings.ai.local.setup_desc':
      return LOCAL_AI_SUMMARY_FALLBACKS['settings.ai.local.setup_desc'];
    case 'settings.ai.summary_needs_key':
      return LOCAL_AI_SUMMARY_FALLBACKS['settings.ai.summary_needs_key'];
    case 'settings.ai.summary_local':
      return LOCAL_AI_SUMMARY_FALLBACKS['settings.ai.summary_local'];
    case 'settings.ai.summary_no_embeddings':
      return LOCAL_AI_SUMMARY_FALLBACKS['settings.ai.summary_no_embeddings'];
    case 'settings.ai.local.mode_descriptions.no_ai':
      return LOCAL_AI_SUMMARY_FALLBACKS['settings.ai.local.mode_descriptions.no_ai'];
    case 'settings.ai.summary_ready':
    default:
      return LOCAL_AI_SUMMARY_FALLBACKS['settings.ai.summary_ready'];
  }
}

const AI_PROVIDERS = ['openai', 'gemini', 'anthropic', 'ollama'];
const EMPTY_LOCAL_AI_MODEL_PATHS: Record<LocalAiLaneId, string> = {
  generation: '',
  embedding: '',
};
const EMPTY_LOCAL_AI_BENCHMARK_STATUS: LocalAiBenchmarkRunStatus = {
  state: 'idle',
  phase: 'idle',
  backend: null,
  progress: null,
  started_at: null,
  updated_at: null,
  error: null,
  generation_model_path: null,
  embedding_model_path: null,
  tested_backends: [],
  completed_backends: [],
  results: [],
};

const DEFAULT_LOCAL_AI_CONFIG: LocalAiConfig = {
  mode: 'cloud_only',
  sensitive_policy: 'never_send',
  profile_mode: 'auto',
  selected_profile: null,
  selected_generation_model_id: null,
  selected_embedding_model_id: null,
  keep_embedding_warm: true,
  keep_generation_warm: false,
  enable_vision_lane: false,
  safe_mode: false,
  crash_count_24h: 0,
  context_size: null,
  gpu_layers: null,
  flash_attention: null,
  cache_type_k: null,
  cache_type_v: null,
};

function formatStorageBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) {
    return '-';
  }
  const gb = 1024 * 1024 * 1024;
  const mb = 1024 * 1024;
  if (bytes >= gb) {
    return `${(bytes / gb).toFixed(bytes >= 10 * gb ? 0 : 1)} GB`;
  }
  if (bytes >= mb) {
    return `${Math.max(1, Math.round(bytes / mb))} MB`;
  }
  return `${bytes} B`;
}

function updateRelationBadgeClass(relation: UpdatePackageInspection['version_relation']): string {
  switch (relation) {
    case 'newer':
      return 'cn-settings__badge cn-settings__badge--ok';
    case 'older':
      return 'cn-settings__badge cn-settings__badge--danger';
    default:
      return 'cn-settings__badge cn-settings__badge--subtle';
  }
}

interface SettingsViewProps {
  requestedTab?: SettingsTab | null;
}

export function SettingsView({ requestedTab = null }: SettingsViewProps) {
  const { t } = useTranslation();
  const { showConfirm } = useAppDialogs();
  const [activeTab, setActiveTab] = useState<SettingsTab>(requestedTab ?? 'appearance');

  // AI state
  const [aiProvider, setAiProvider] = useState('openai');
  const [aiApiKey, setAiApiKey] = useState('');
  const [aiModel, setAiModel] = useState('');
  const [aiBaseUrl, setAiBaseUrl] = useState('');
  const [aiAutoCategorize, setAiAutoCategorize] = useState(false);
  const [aiAutoSummary, setAiAutoSummary] = useState(false);
  const [aiKeyValid, setAiKeyValid] = useState<boolean | null>(null);
  const [isEmbeddingClips, setIsEmbeddingClips] = useState(false);
  const [aiNotice, setAiNotice] = useState<null | 'config_saved' | 'embeddings_done' | 'embeddings_failed'>(null);
  const [localAiConfig, setLocalAiConfig] = useState<LocalAiConfig>(DEFAULT_LOCAL_AI_CONFIG);
  const [localAiStatus, setLocalAiStatus] = useState<LocalAiStatus | null>(null);
  const [localAiQueueStatus, setLocalAiQueueStatus] = useState<LocalAiQueueStatus | null>(null);
  const [localAiBenchmarkStatus, setLocalAiBenchmarkStatus] = useState<LocalAiBenchmarkRunStatus>(EMPTY_LOCAL_AI_BENCHMARK_STATUS);
  const [localAiRuntimeCatalog, setLocalAiRuntimeCatalog] = useState<LocalAiRuntimeCatalog | null>(null);
  const [localAiCatalog, setLocalAiCatalog] = useState<LocalAiModelCatalog | null>(null);
  const [localAiRuntimeDownloadStatus, setLocalAiRuntimeDownloadStatus] = useState<LocalAiRuntimeDownloadStatus | null>(null);
  const [localAiModelDownloadStatus, setLocalAiModelDownloadStatus] = useState<LocalAiModelDownloadStatus | null>(null);
  const [localAiSetupPlan, setLocalAiSetupPlan] = useState<LocalAiSetupPlan | null>(null);
  const [expandedCatalogCards, setExpandedCatalogCards] = useState<Set<string>>(new Set());
  const [localAiNotice, setLocalAiNotice] = useState('');
  const [localAiError, setLocalAiError] = useState('');
  const [localAiShowAdvanced, setLocalAiShowAdvanced] = useState(false);
  const [localAiModelPaths, setLocalAiModelPaths] = useState<Record<LocalAiLaneId, string>>(EMPTY_LOCAL_AI_MODEL_PATHS);
  const [localAiGenerationPrompt, setLocalAiGenerationPrompt] = useState('');
  const [localAiEmbeddingInput, setLocalAiEmbeddingInput] = useState('');
  const [localAiGenerationOutput, setLocalAiGenerationOutput] = useState('');
  const [localAiEmbeddingOutput, setLocalAiEmbeddingOutput] = useState('');
  const [localAiBusyLane, setLocalAiBusyLane] = useState<LocalAiLaneId | null>(null);
  const [isLocalAiGenerationRunning, setIsLocalAiGenerationRunning] = useState(false);
  const [isLocalAiEmbeddingRunning, setIsLocalAiEmbeddingRunning] = useState(false);

  // Security state
  const [hasPin, setHasPin] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [clearOnLockEnabled, setClearOnLockEnabled] = useState(false);
  const [clearClipboardOnLock, setClearClipboardOnLock] = useState(true);
  const [clearHistoryOnLock, setClearHistoryOnLock] = useState(false);
  const [expireSensitiveEnabled, setExpireSensitiveEnabled] = useState(false);
  const [expireSensitiveHours, setExpireSensitiveHours] = useState('24');
  const [expireResult, setExpireResult] = useState<number | null>(null);

  // Form Memory state
  const [fmEnabled, setFmEnabled] = useState(true);
  const [fmBlockedDomains, setFmBlockedDomains] = useState<string[]>([]);
  const [fmStats, setFmStats] = useState<{ total_sessions: number; domains: { domain: string; count: number; last_saved: number }[] }>({ total_sessions: 0, domains: [] });
  const [fmNewBlock, setFmNewBlock] = useState('');

  // Hotkeys state
  const [hotkeyConfig, setHotkeyConfig] = useState<HotkeyConfig>(() => cloneHotkeyConfig(DEFAULT_HOTKEY_CONFIG));
  const [savedHotkeyConfig, setSavedHotkeyConfig] = useState<HotkeyConfig>(() => cloneHotkeyConfig(DEFAULT_HOTKEY_CONFIG));
  const [recordingHotkeyAction, setRecordingHotkeyAction] = useState<HotkeyActionId | null>(null);
  const [hotkeySearch, setHotkeySearch] = useState('');
  const [hotkeyError, setHotkeyError] = useState('');
  const [hotkeyNotice, setHotkeyNotice] = useState('');

  // Storage state
  const [cleanupDays, setCleanupDays] = useState('30');
  const [cleanupResult, setCleanupResult] = useState<number | null>(null);

  // Sync state
  const [syncUrl, setSyncUrl] = useState('');
  const [syncUsername, setSyncUsername] = useState('');
  const [syncPassword, setSyncPassword] = useState('');
  const [syncEnabled, setSyncEnabled] = useState(false);

  // Update center state
  const [updateOverview, setUpdateOverview] = useState<UpdateOverview | null>(null);
  const [updatePackagePath, setUpdatePackagePath] = useState(
    () => localStorage.getItem(UPDATE_PACKAGE_PATH_KEY) || '',
  );
  const [updatePackageInspection, setUpdatePackageInspection] =
    useState<UpdatePackageInspection | null>(null);
  const [updateNotice, setUpdateNotice] = useState('');
  const [updateError, setUpdateError] = useState('');
  const [isLaunchingUpdatePackage, setIsLaunchingUpdatePackage] = useState(false);

  // Excluded apps state
  const [excludedApps, setExcludedApps] = useState<string[]>([]);
  const [newAppName, setNewAppName] = useState('');
  const [blacklistedUrls, setBlacklistedUrls] = useState<string[]>([]);
  const [newBlacklistUrl, setNewBlacklistUrl] = useState('');

  // Smart collections state
  interface SmartCollectionRule { field: string; operator: string; value: string; }
  interface SmartCollection { id: string; name: string; icon: string; rules: SmartCollectionRule[]; match_all: boolean; }
  const [smartCollections, setSmartCollections] = useState<SmartCollection[]>([]);
  const [newCollName, setNewCollName] = useState('');
  const [newCollIcon, setNewCollIcon] = useState('📋');
  const [newCollMatchAll, setNewCollMatchAll] = useState(true);
  const [newCollRules, setNewCollRules] = useState<SmartCollectionRule[]>([{ field: 'content_type', operator: 'equals', value: 'text' }]);

  // Extension state
  const [extStatus, setExtStatus] = useState<{ connected: number; browsers: string[]; authFailures: number }>({ connected: 0, browsers: [], authFailures: 0 });
  const [autoTagRules, setAutoTagRules] = useState<{ id: string; domain_pattern: string; tag: string }[]>([]);
  const [newRuleDomain, setNewRuleDomain] = useState('');
  const [newRuleTag, setNewRuleTag] = useState('');
  const [wsToken, setWsToken] = useState('');

  // Theme state
  const [currentTheme, setCurrentTheme] = useState(
    () => localStorage.getItem('clipnova_theme') || 'dark-default'
  );

  const refreshLocalAiStatus = useCallback(async (forceHardwareProbe = false) => {
    try {
      if (forceHardwareProbe) {
        await invoke('probe_local_ai_hardware', {});
      }
      const status = await invoke<LocalAiStatus>('get_local_ai_status', {});
      setLocalAiStatus(status);
      setLocalAiConfig(status.config);
      setLocalAiModelPaths((prev) => ({
        generation: prev.generation || status.runtime.generation.loaded_model_path || '',
        embedding: prev.embedding || status.runtime.embedding.loaded_model_path || '',
      }));
      setLocalAiError('');
      return status;
    } catch (error) {
      console.error('[SettingsView] get_local_ai_status failed:', error);
      setLocalAiError(String(error));
      return null;
    }
  }, []);

  const refreshLocalAiSetupPlan = useCallback(async (configOverride?: LocalAiConfig) => {
    try {
      const plan = await invoke<LocalAiSetupPlan>('get_local_ai_setup_plan', {
        config: configOverride ?? localAiConfig,
      });
      setLocalAiSetupPlan(plan);
      setLocalAiError('');
    } catch (error) {
      console.error('[SettingsView] get_local_ai_setup_plan failed:', error);
      setLocalAiError(String(error));
    }
  }, [localAiConfig]);

  const refreshLocalAiQueueStatus = useCallback(async () => {
    try {
      const status = await invoke<LocalAiQueueStatus>('get_local_ai_queue_status', {});
      setLocalAiQueueStatus(status);
    } catch (error) {
      console.error('[SettingsView] get_local_ai_queue_status failed:', error);
    }
  }, []);

  const refreshLocalAiBenchmarkStatus = useCallback(async () => {
    try {
      const status = await invoke<LocalAiBenchmarkRunStatus>('get_local_ai_benchmark_status', {});
      setLocalAiBenchmarkStatus(status);
    } catch (error) {
      console.error('[SettingsView] get_local_ai_benchmark_status failed:', error);
    }
  }, []);

  const refreshLocalAiRuntimeDownloadStatus = useCallback(async () => {
    try {
      const status = await invoke<LocalAiRuntimeDownloadStatus>('get_local_ai_runtime_download_status', {});
      setLocalAiRuntimeDownloadStatus(status);
    } catch (error) {
      console.error('[SettingsView] get_local_ai_runtime_download_status failed:', error);
    }
  }, []);

  const refreshLocalAiModelDownloadStatus = useCallback(async () => {
    try {
      const status = await invoke<LocalAiModelDownloadStatus>('get_local_ai_model_download_status', {});
      setLocalAiModelDownloadStatus(status);
    } catch (error) {
      console.error('[SettingsView] get_local_ai_model_download_status failed:', error);
    }
  }, []);

  const refreshLocalAiDownloadStatuses = useCallback(async () => {
    await Promise.all([
      refreshLocalAiRuntimeDownloadStatus(),
      refreshLocalAiModelDownloadStatus(),
    ]);
  }, [refreshLocalAiModelDownloadStatus, refreshLocalAiRuntimeDownloadStatus]);

  const refreshLocalAiRuntimeCatalog = useCallback(async () => {
    try {
      const catalog = await invoke<LocalAiRuntimeCatalog>('get_local_ai_runtime_catalog', {});
      setLocalAiRuntimeCatalog(catalog);
      setLocalAiError('');
    } catch (error) {
      console.error('[SettingsView] get_local_ai_runtime_catalog failed:', error);
      setLocalAiError(String(error));
    }
  }, []);

  const refreshLocalAiCatalog = useCallback(async () => {
    try {
      const catalog = await invoke<LocalAiModelCatalog>('get_local_ai_model_catalog', {});
      setLocalAiCatalog(catalog);
      setLocalAiError('');
    } catch (error) {
      console.error('[SettingsView] get_local_ai_model_catalog failed:', error);
      setLocalAiError(String(error));
    }
  }, []);

  const refreshLocalAiSetupCatalogs = useCallback(async () => {
    await Promise.all([refreshLocalAiRuntimeCatalog(), refreshLocalAiCatalog()]);
  }, [refreshLocalAiCatalog, refreshLocalAiRuntimeCatalog]);

  const refreshLocalAiAdvancedCatalogs = useCallback(async () => {
    if (!localAiShowAdvanced) {
      return;
    }
    await refreshLocalAiSetupCatalogs();
  }, [localAiShowAdvanced, refreshLocalAiSetupCatalogs]);

  const handleRefreshLocalAiDiagnostics = useCallback(async () => {
    setLocalAiNotice('');
    setLocalAiError('');
    const status = await refreshLocalAiStatus(true);
    if (!status) {
      return;
    }
    await Promise.all([
      refreshLocalAiBenchmarkStatus(),
      refreshLocalAiSetupPlan(status.config),
      refreshLocalAiDownloadStatuses(),
      refreshLocalAiAdvancedCatalogs(),
    ]);
  }, [
    refreshLocalAiAdvancedCatalogs,
    refreshLocalAiBenchmarkStatus,
    refreshLocalAiDownloadStatuses,
    refreshLocalAiSetupPlan,
    refreshLocalAiStatus,
  ]);

  // Load configs
  useEffect(() => {
    const loadConfigs = async () => {
      try {
        const [aiConfig, pinStatus, clearConfig, hotkeyConfig, syncConfig, excludedConfig] = await Promise.all([
          invoke<AiConfig>('load_ai_config', {}),
          invoke<boolean>('has_pin', {}),
          invoke<ClearOnLockConfig>('get_clear_on_lock_config', {}),
          invoke<HotkeyConfig>('load_hotkey_config', {}),
          invoke<SyncConfig>('load_sync_config', {}),
          invoke<ExcludedAppsConfig>('get_excluded_apps_config', {}),
        ]);
        setAiProvider(aiConfig.provider || 'openai');
        setAiApiKey(aiConfig.api_key || '');
        setAiModel(aiConfig.model || '');
        setAiBaseUrl(aiConfig.base_url || '');
        setAiAutoCategorize(aiConfig.auto_categorize);
        setAiAutoSummary(aiConfig.auto_summary);
        setHasPin(pinStatus);
        setClearOnLockEnabled(clearConfig.enabled);
        setClearClipboardOnLock(clearConfig.clear_clipboard);
        setClearHistoryOnLock(clearConfig.clear_history);
        const normalizedHotkeys = ensureHotkeyConfig(hotkeyConfig);
        setHotkeyConfig(normalizedHotkeys);
        setSavedHotkeyConfig(cloneHotkeyConfig(normalizedHotkeys));
        setSyncUrl(syncConfig.url || '');
        setSyncUsername(syncConfig.username || '');
        setSyncPassword(syncConfig.password || '');
        setSyncEnabled(syncConfig.enabled);
        setExcludedApps(excludedConfig.excluded_apps || []);
        setBlacklistedUrls(excludedConfig.excluded_urls || []);
        // Load smart collections
        try {
          const colls = await invoke<SmartCollection[]>('get_smart_collections', {});
          setSmartCollections(colls);
        } catch { /* ignore */ }
      } catch (error) {
        console.error('[SettingsView] loadConfigs failed:', error);
      }
    };
    loadConfigs();
  }, []);

  useEffect(() => {
    if (requestedTab && TABS.includes(requestedTab)) {
      setActiveTab(requestedTab);
    }
  }, [requestedTab]);

  useEffect(() => {
    if (activeTab !== 'ai') {
      return;
    }

    void refreshLocalAiSetupPlan(localAiConfig);
  }, [
    activeTab,
    localAiConfig.mode,
    localAiConfig.sensitive_policy,
    localAiConfig.profile_mode,
    localAiConfig.selected_profile,
    localAiConfig.selected_generation_model_id,
    localAiConfig.selected_embedding_model_id,
    localAiConfig.keep_embedding_warm,
    localAiConfig.keep_generation_warm,
    localAiConfig.enable_vision_lane,
    localAiConfig.safe_mode,
    refreshLocalAiSetupPlan,
  ]);

  useEffect(() => {
    if (activeTab !== 'ai') {
      return undefined;
    }

    let mounted = true;
    const unlisteners: UnlistenFn[] = [];

    const subscribe = async () => {
      const baseEvents = [
        'local-ai-progress',
        'local-ai-complete',
        'local-ai-error',
        'local-ai-queue-status',
        'local-ai-status-refresh',
      ] as const;

      for (const eventName of baseEvents) {
        const unlisten = await listen(eventName, () => {
          if (mounted) {
            if (eventName === 'local-ai-status-refresh') {
              void (async () => {
                const status = await refreshLocalAiStatus();
                void refreshLocalAiBenchmarkStatus();
                void refreshLocalAiDownloadStatuses();
                if (status?.setup_orchestration.state && status.setup_orchestration.state !== 'idle') {
                  void refreshLocalAiSetupPlan(status.config);
                }
              })();
            } else {
              void refreshLocalAiQueueStatus();
            }
          }
        });
        unlisteners.push(unlisten);
      }

      unlisteners.push(
        await listen<LocalAiBenchmarkRunStatus>('local-ai-benchmark-status', (event) => {
          if (mounted) {
            setLocalAiBenchmarkStatus(event.payload);
            if (event.payload.state !== 'running') {
              void refreshLocalAiStatus(true);
            }
            void refreshLocalAiSetupPlan();
          }
        }),
      );

      unlisteners.push(
        await listen<LocalAiModelDownloadStatus>('local-ai-model-download-status', (event) => {
          if (!mounted) {
            return;
          }
          setLocalAiModelDownloadStatus(event.payload);
          setLocalAiCatalog((current) =>
            current
              ? {
                ...current,
                download: event.payload,
              }
              : current,
          );
        }),
      );

      unlisteners.push(
        await listen('local-ai-model-catalog-refresh', () => {
          if (!mounted) {
            return;
          }
          void refreshLocalAiModelDownloadStatus();
          void refreshLocalAiSetupPlan();
          void refreshLocalAiCatalog();
        }),
      );

      unlisteners.push(
        await listen<LocalAiRuntimeDownloadStatus>('local-ai-runtime-download-status', (event) => {
          if (!mounted) {
            return;
          }
          setLocalAiRuntimeDownloadStatus(event.payload);
          setLocalAiRuntimeCatalog((current) =>
            current
              ? {
                ...current,
                download: event.payload,
              }
              : current,
          );
        }),
      );

      unlisteners.push(
        await listen('local-ai-runtime-catalog-refresh', () => {
          if (!mounted) {
            return;
          }
          void refreshLocalAiRuntimeDownloadStatus();
          void refreshLocalAiSetupPlan();
          void refreshLocalAiRuntimeCatalog();
        }),
      );
    };

    void subscribe();
    void (async () => {
      const status = await refreshLocalAiStatus();
      const mode = status?.config.mode ?? localAiConfig.mode;
      const usesLocalRuntime = mode === 'local_only' || mode === 'hybrid';
      if (!usesLocalRuntime) {
        return;
      }
      void refreshLocalAiQueueStatus();
      void refreshLocalAiBenchmarkStatus();
      void refreshLocalAiSetupPlan(status?.config ?? localAiConfig);
      void refreshLocalAiDownloadStatuses();
      void refreshLocalAiSetupCatalogs();
    })();

    return () => {
      mounted = false;
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, [
    activeTab,
    localAiConfig.mode,
    localAiShowAdvanced,
    refreshLocalAiAdvancedCatalogs,
    refreshLocalAiCatalog,
    refreshLocalAiBenchmarkStatus,
    refreshLocalAiDownloadStatuses,
    refreshLocalAiModelDownloadStatus,
    refreshLocalAiQueueStatus,
    refreshLocalAiRuntimeDownloadStatus,
    refreshLocalAiRuntimeCatalog,
    refreshLocalAiStatus,
    refreshLocalAiSetupPlan,
  ]);

  const aiDraftConfig = useMemo<AiConfig>(() => ({
    provider: aiProvider,
    api_key: aiApiKey,
    model: aiModel || null,
    base_url: aiBaseUrl || null,
    auto_categorize: aiAutoCategorize,
    auto_summary: aiAutoSummary,
  }), [aiProvider, aiApiKey, aiModel, aiBaseUrl, aiAutoCategorize, aiAutoSummary]);

  const aiReadiness = useMemo(
    () => getAiReadiness(aiDraftConfig, {
      localConfig: localAiConfig,
      localStatus: localAiStatus,
      localSetupPlan: localAiSetupPlan,
    }),
    [aiDraftConfig, localAiConfig, localAiSetupPlan, localAiStatus],
  );

  const collectionFieldLabels = useMemo(() => ({
    content_type: t('settings.collections.fields.content_type'),
    source_app: t('settings.collections.fields.source_app'),
    source_url: t('settings.collections.fields.source_url'),
    content: t('settings.collections.fields.content'),
    ai_category: t('settings.collections.fields.ai_category'),
    tag: t('settings.collections.fields.tag'),
  }), [t]);

  const collectionOperatorLabels = useMemo(() => ({
    equals: t('settings.collections.operators.equals'),
    contains: t('settings.collections.operators.contains'),
    starts_with: t('settings.collections.operators.starts_with'),
    not_contains: t('settings.collections.operators.not_contains'),
    regex: t('settings.collections.operators.regex'),
  }), [t]);

  const themeCategoryLabels = useMemo(() => ({
    DARK: t('settings.appearance.theme_categories.dark'),
    LIGHT: t('settings.appearance.theme_categories.light'),
    SPECIAL: t('settings.appearance.theme_categories.special'),
    'LOW-FATIGUE': t('settings.appearance.theme_categories.low_fatigue'),
  }), [t]);

  const aiProviderLabels = useMemo(() => ({
    openai: t('settings.ai.providers.openai'),
    gemini: t('settings.ai.providers.gemini'),
    anthropic: t('settings.ai.providers.anthropic'),
    ollama: t('settings.ai.providers.ollama'),
  }), [t]);

  const translateOrFallback = useCallback((key: string, fallback: string) => {
    const translated = t(key, { defaultValue: fallback });
    return translated === key ? fallback : translated;
  }, [t]);

  const languageLabel = useCallback(
    (langCode: (typeof LANGUAGES)[number]) => LANGUAGE_DISPLAY_LABELS[langCode] ?? LANGUAGE_FALLBACK_LABELS[langCode],
    [],
  );

  const aiSummaryKey = useMemo(() => {
    if (aiReadiness.mode === 'no_ai') {
      return localAiModeDescriptionKey('no_ai');
    }
    if (!aiReadiness.canUseAnyAi && aiReadiness.mode === 'local_only') {
      return 'settings.ai.local.setup_desc';
    }
    if (!aiReadiness.cloudConfigured && (aiReadiness.mode === 'cloud_only' || aiReadiness.mode === 'hybrid')) {
      return 'settings.ai.summary_needs_key';
    }
    if (aiReadiness.routeKind === 'local' || aiReadiness.routeKind === 'hybrid') {
      return 'settings.ai.summary_local';
    }
    if (!aiReadiness.provider.supportsSemanticSearch) {
      return 'settings.ai.summary_no_embeddings';
    }
    return 'settings.ai.summary_ready';
  }, [aiReadiness]);

  const aiStatusKey = useMemo(() => {
    if (aiReadiness.mode === 'no_ai') {
      return 'settings.ai.status_disabled';
    }
    return aiReadiness.canUseAnyAi
      ? 'settings.ai.status_ready'
      : 'settings.ai.status_needs_setup';
  }, [aiReadiness]);

  const localAiEffectivePolicy = useMemo(
    () => effectiveSensitivePolicy(localAiConfig),
    [localAiConfig],
  );

  const localAiSelectedProfileId = useMemo<LocalAiProfileId>(
    () => (
      localAiConfig.profile_mode === 'manual'
        ? (localAiConfig.selected_profile ?? localAiStatus?.hardware.recommended_profile ?? 'baseline_6gb')
        : (localAiStatus?.effective_profile ?? localAiStatus?.hardware.recommended_profile ?? 'baseline_6gb')
    ),
    [localAiConfig.profile_mode, localAiConfig.selected_profile, localAiStatus],
  );

  const localAiSelectedProfile = useMemo(
    () => localAiStatus?.profiles.find((profile) => profile.id === localAiSelectedProfileId) ?? null,
    [localAiSelectedProfileId, localAiStatus],
  );
  const localAiActiveModelIds = useMemo(
    () => ({
      generation: localAiConfig.selected_generation_model_id ?? localAiSetupPlan?.generation_model?.model_id ?? null,
      embedding: localAiConfig.selected_embedding_model_id ?? localAiSetupPlan?.embedding_model?.model_id ?? null,
    }),
    [
      localAiConfig.selected_embedding_model_id,
      localAiConfig.selected_generation_model_id,
      localAiSetupPlan?.embedding_model?.model_id,
      localAiSetupPlan?.generation_model?.model_id,
    ],
  );
  const localAiRecommendedProfileId = localAiStatus?.hardware.recommended_profile ?? 'baseline_6gb';
  const localAiGuidedProfileIds = useMemo(
    () => localAiGuidedProfileOptions(localAiSelectedProfileId, localAiRecommendedProfileId),
    [localAiRecommendedProfileId, localAiSelectedProfileId],
  );
  const localAiGuidedProfiles = useMemo(
    () => localAiGuidedProfileIds
      .map((profileId) => localAiStatus?.profiles.find((profile) => profile.id === profileId) ?? null)
      .filter((profile): profile is NonNullable<typeof profile> => profile !== null),
    [localAiGuidedProfileIds, localAiStatus],
  );

  const localAiProfileLabel = useCallback((profileId: LocalAiProfileId) => {
    const profile = localAiStatus?.profiles.find((entry) => entry.id === profileId);
    const key = localAiProfileLabelKey(profileId);
    const fallback = profile?.label ?? localAiFallbackProfileLabel(profileId);
    return translateOrFallback(key, fallback);
  }, [localAiStatus, translateOrFallback]);

  const localAiProfileDescription = useCallback((profileId: LocalAiProfileId) => {
    const profile = localAiStatus?.profiles.find((entry) => entry.id === profileId);
    const key = localAiProfileDescriptionKey(profileId);
    const fallback = profile?.description ?? localAiFallbackProfileDescription(profileId);
    return translateOrFallback(key, fallback);
  }, [localAiStatus, translateOrFallback]);

  const localAiModeLabel = useCallback(
    (mode: LocalAiConfig['mode']) =>
      translateOrFallback(localAiModeLabelKey(mode), LOCAL_AI_MODE_FALLBACK_LABELS[mode]),
    [translateOrFallback],
  );

  const localAiModeDescription = useCallback(
    (mode: LocalAiConfig['mode']) =>
      translateOrFallback(localAiModeDescriptionKey(mode), LOCAL_AI_MODE_FALLBACK_DESCRIPTIONS[mode]),
    [translateOrFallback],
  );

  const localAiPolicyLabel = useCallback(
    (policy: LocalAiConfig['sensitive_policy']) =>
      translateOrFallback(localAiPolicyLabelKey(policy), LOCAL_AI_POLICY_FALLBACK_LABELS[policy]),
    [translateOrFallback],
  );

  const localAiPolicyDescription = useCallback(
    (policy: LocalAiConfig['sensitive_policy']) =>
      translateOrFallback(localAiPolicyDescriptionKey(policy), LOCAL_AI_POLICY_FALLBACK_DESCRIPTIONS[policy]),
    [translateOrFallback],
  );

  const aiSummaryText = useMemo(
    () => translateOrFallback(aiSummaryKey, localAiSummaryFallback(aiSummaryKey)),
    [aiSummaryKey, translateOrFallback],
  );

  const localAiModelLaneLabel = useCallback((lane: LocalAiModelCatalogEntry['lane']) => {
    if (lane === 'vision') {
      return 'VISION';
    }
    return t(localAiLaneLabelKey(lane), {
      defaultValue: lane.toUpperCase(),
    });
  }, [t]);

  const localAiQueueJobKindLabel = useCallback((kind: LocalAiBackgroundJobKind) => {
    return t(localAiQueueKindKey(kind));
  }, [t]);

  const localAiQueueErrorTypeLabel = useCallback((errorType: LocalAiQueueErrorType | null | undefined) => {
    if (!errorType) {
      return '';
    }
    return t(localAiQueueErrorTypeKey(errorType), {
      defaultValue: errorType.replace(/_/g, ' ').toUpperCase(),
    });
  }, [t]);

  const formatLocalAiTimestamp = useCallback((value: string | null | undefined) => {
    if (!value) {
      return '-';
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return value;
    }
    return new Intl.DateTimeFormat(i18n.language, {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }, [i18n.language]);

  const localAiQueuePreview = useMemo<LocalAiQueueJobStatus[]>(
    () => localAiQueueStatus?.pending.slice(0, 5) ?? [],
    [localAiQueueStatus],
  );

  const localAiBenchmarkRunning = localAiBenchmarkStatus.state === 'running';
  const localAiBenchmarkProgress = localAiBenchmarkStatus.progress !== null && localAiBenchmarkStatus.progress !== undefined
    ? `${Math.round(localAiBenchmarkStatus.progress * 100)}%`
    : null;
  const localAiBenchmarkBackendLabel = localAiBenchmarkStatus.backend
    ? t(localAiRuntimeBackendKey(localAiBenchmarkStatus.backend as 'cpu' | 'vulkan' | 'cuda'), {
      defaultValue: localAiBenchmarkStatus.backend.toUpperCase(),
    })
    : null;
  const localAiPreferredBackendLabel =
    localAiStatus?.benchmark_cache.best_backend?.toUpperCase()
    ?? localAiStatus?.hardware.best_backend_hint?.toUpperCase()
    ?? 'CPU';

  const localAiRuntimeById = useMemo(
    () => new Map((localAiRuntimeCatalog?.runtimes ?? []).map((runtime) => [runtime.id, runtime])),
    [localAiRuntimeCatalog],
  );

  const localAiModelById = useMemo(
    () => new Map((localAiCatalog?.models ?? []).map((model) => [model.id, model])),
    [localAiCatalog],
  );

  const localAiSetupDownloadItems = useMemo(() => {
    const items: Array<{ id: string; label: string; sizeBytes: number; kind: 'runtime' | 'model' }> = [];

    const runtimeEntry = localAiSetupPlan?.runtime
      ? (localAiRuntimeById.get(localAiSetupPlan.runtime.runtime_id) ?? null)
      : null;
    const generationEntry = localAiSetupPlan?.generation_model
      ? (localAiModelById.get(localAiSetupPlan.generation_model.model_id) ?? null)
      : null;
    const embeddingEntry = localAiSetupPlan?.embedding_model
      ? (localAiModelById.get(localAiSetupPlan.embedding_model.model_id) ?? null)
      : null;

    if (
      localAiSetupPlan?.runtime
      && !localAiSetupPlan.runtime_ready
      && !(runtimeEntry?.installed ?? localAiSetupPlan.runtime.installed)
    ) {
      items.push({
        id: localAiSetupPlan.runtime.runtime_id,
        label: runtimeEntry?.label ?? localAiSetupPlan.runtime.label,
        sizeBytes: runtimeEntry?.archives.reduce((sum, archive) => sum + archive.size_bytes, 0) ?? 0,
        kind: 'runtime',
      });
    }

    if (
      localAiSetupPlan?.generation_model
      && !localAiSetupPlan.generation_ready
      && !(generationEntry?.installed_path ?? localAiSetupPlan.generation_model.installed_path)
    ) {
      items.push({
        id: localAiSetupPlan.generation_model.model_id,
        label: generationEntry?.name ?? localAiSetupPlan.generation_model.name,
        sizeBytes: generationEntry?.size_bytes ?? 0,
        kind: 'model',
      });
    }

    if (
      localAiSetupPlan?.embedding_model
      && !localAiSetupPlan.embedding_ready
      && !(embeddingEntry?.installed_path ?? localAiSetupPlan.embedding_model.installed_path)
    ) {
      items.push({
        id: localAiSetupPlan.embedding_model.model_id,
        label: embeddingEntry?.name ?? localAiSetupPlan.embedding_model.name,
        sizeBytes: embeddingEntry?.size_bytes ?? 0,
        kind: 'model',
      });
    }

    return items;
  }, [
    localAiModelById,
    localAiRuntimeById,
    localAiSetupPlan,
  ]);

  const localAiSetupDownloadBytes = useMemo(
    () => localAiSetupDownloadItems.reduce((sum, item) => sum + item.sizeBytes, 0),
    [localAiSetupDownloadItems],
  );

  const localAiResolvedRuntimeDownload = localAiRuntimeCatalog?.download ?? localAiRuntimeDownloadStatus;
  const localAiResolvedModelDownload = localAiCatalog?.download ?? localAiModelDownloadStatus;

  const localAiActiveDownloadSummary = useMemo(() => {
    if (
      localAiResolvedRuntimeDownload
      && ['downloading', 'verifying', 'extracting'].includes(localAiResolvedRuntimeDownload.state)
    ) {
      const runtimeEntry = localAiRuntimeCatalog?.runtimes.find(
        (runtime) => runtime.id === localAiResolvedRuntimeDownload.runtime_id,
      ) ?? null;
      return {
        kind: 'runtime' as const,
        label: runtimeEntry?.label ?? localAiSetupPlan?.runtime?.label ?? (localAiResolvedRuntimeDownload.runtime_id ?? 'Runtime'),
        state: localAiResolvedRuntimeDownload.state,
        receivedBytes: localAiResolvedRuntimeDownload.received_bytes,
        totalBytes: localAiResolvedRuntimeDownload.total_bytes,
        progress: localAiResolvedRuntimeDownload.progress,
        speedBytesPerSec: localAiResolvedRuntimeDownload.speed_bytes_per_sec,
      };
    }

    if (
      localAiResolvedModelDownload
      && ['downloading', 'verifying'].includes(localAiResolvedModelDownload.state)
    ) {
      const modelEntry = localAiCatalog?.models.find((model) => model.id === localAiResolvedModelDownload.model_id) ?? null;
      const setupPlanModel =
        localAiSetupPlan?.generation_model?.model_id === localAiResolvedModelDownload.model_id
          ? localAiSetupPlan.generation_model
          : localAiSetupPlan?.embedding_model?.model_id === localAiResolvedModelDownload.model_id
            ? localAiSetupPlan.embedding_model
            : null;
      return {
        kind: 'model' as const,
        label: modelEntry?.name ?? setupPlanModel?.name ?? (localAiResolvedModelDownload.model_id ?? 'Model'),
        state: localAiResolvedModelDownload.state,
        receivedBytes: localAiResolvedModelDownload.received_bytes,
        totalBytes: localAiResolvedModelDownload.total_bytes,
        progress: localAiResolvedModelDownload.progress,
        speedBytesPerSec: localAiResolvedModelDownload.speed_bytes_per_sec,
      };
    }

    return null;
  }, [
    localAiCatalog,
    localAiResolvedModelDownload,
    localAiResolvedRuntimeDownload,
    localAiRuntimeCatalog,
    localAiSetupPlan,
  ]);

  const localAiSetupSession = localAiStatus?.setup_orchestration ?? null;
  const localAiSetupSessionState = localAiSetupSession?.state ?? 'idle';
  const localAiSetupSessionActive =
    localAiSetupSessionState === 'running' || localAiSetupSessionState === 'waiting_for_download';
  const localAiSetupSessionCanResume = localAiSetupSessionState === 'waiting_for_user';
  const localAiSetupCurrentAction =
    localAiSetupSession?.current_action ?? localAiSetupPlan?.next_action ?? 'ready';

  const localAiSetupCanAdvance = useMemo(() => {
    if (!localAiSetupPlan) {
      return false;
    }
    return (
      localAiSetupPlan.next_action === 'download_runtime'
      || localAiSetupPlan.next_action === 'activate_runtime'
      || localAiSetupPlan.next_action === 'download_embedding_model'
      || localAiSetupPlan.next_action === 'download_generation_model'
    );
  }, [localAiSetupPlan]);
  const localAiUsesLocalRuntime =
    localAiConfig.mode === 'local_only' || localAiConfig.mode === 'hybrid';
  const localAiUsesCloud =
    localAiConfig.mode === 'cloud_only' || localAiConfig.mode === 'hybrid';
  const localAiSetupNeedsInstall = Boolean(localAiUsesLocalRuntime && localAiSetupPlan && !localAiSetupPlan.ready_for_local_tasks);
  const localAiSetupNeedsCalibration = Boolean(
    localAiUsesLocalRuntime
    && localAiSetupPlan?.ready_for_local_tasks
    && localAiSetupPlan.benchmark_required
    && localAiStatus?.benchmark_cache.state !== 'ready',
  );
  const localAiRuntimeDownloadBusy = useMemo(
    () =>
      localAiResolvedRuntimeDownload !== null
      && ['downloading', 'verifying', 'extracting'].includes(localAiResolvedRuntimeDownload.state),
    [localAiResolvedRuntimeDownload],
  );
  const localAiModelDownloadBusy = useMemo(
    () =>
      localAiResolvedModelDownload !== null
      && ['downloading', 'verifying'].includes(localAiResolvedModelDownload.state),
    [localAiResolvedModelDownload],
  );
  const localAiAnyDownloadBusy = localAiRuntimeDownloadBusy || localAiModelDownloadBusy;
  const localAiDownloadBusyNotice = localAiRuntimeDownloadBusy
    ? t('settings.ai.local.setup_notice_runtime_download_in_progress')
    : t('settings.ai.local.setup_notice_model_download_in_progress');
  const localAiShowQueue =
    localAiShowAdvanced || Boolean(localAiQueueStatus?.running || localAiQueueStatus?.pending_count);
  const localAiAdvancedLabel = translateOrFallback(
    'settings.ai.local.advanced_controls',
    localAiShowAdvanced ? 'HIDE ADVANCED CONTROLS' : 'SHOW ADVANCED CONTROLS',
  );

  useEffect(() => {
    if (!localAiUsesLocalRuntime && localAiShowAdvanced) {
      setLocalAiShowAdvanced(false);
    }
  }, [localAiShowAdvanced, localAiUsesLocalRuntime]);

  useEffect(() => {
    if (
      activeTab !== 'ai'
      || !localAiUsesLocalRuntime
      || (!localAiShowAdvanced && !localAiSetupNeedsInstall && !localAiSetupSessionActive && !localAiAnyDownloadBusy)
    ) {
      return;
    }
    void refreshLocalAiSetupCatalogs();
  }, [
    activeTab,
    localAiAnyDownloadBusy,
    localAiSetupNeedsInstall,
    localAiSetupSessionActive,
    localAiShowAdvanced,
    localAiUsesLocalRuntime,
    refreshLocalAiSetupCatalogs,
  ]);

  const localAiSetupActionLabelKey = useCallback((action: LocalAiSetupNextAction) => {
    switch (action) {
      case 'download_runtime':
        return 'settings.ai.local.setup_action_download_runtime';
      case 'activate_runtime':
        return 'settings.ai.local.setup_action_activate_runtime';
      case 'download_embedding_model':
        return 'settings.ai.local.setup_action_download_embedding';
      case 'download_generation_model':
        return 'settings.ai.local.setup_action_download_generation';
      case 'runtime_download_in_progress':
      case 'model_download_in_progress':
        return 'settings.ai.local.setup_action_wait';
      case 'blocked_by_safe_mode':
        return 'settings.ai.local.setup_action_blocked';
      case 'manual_attention':
        return 'settings.ai.local.setup_action_manual';
      case 'ready':
      default:
        return 'settings.ai.local.setup_action_ready';
    }
  }, []);

  const localAiSetupActionLabel = useCallback((action: LocalAiSetupNextAction) => {
    const key = localAiSetupActionLabelKey(action);
    return translateOrFallback(key, LOCAL_AI_SETUP_ACTION_FALLBACKS[action]);
  }, [localAiSetupActionLabelKey, translateOrFallback]);

  const localAiSetupActionHint = useMemo(() => {
    if (!localAiUsesLocalRuntime || !localAiSetupPlan || localAiSetupPlan.ready_for_local_tasks) {
      return null;
    }
    return localAiSetupActionLabel(localAiSetupCurrentAction);
  }, [
    localAiSetupActionLabel,
    localAiSetupCurrentAction,
    localAiSetupPlan,
    localAiUsesLocalRuntime,
  ]);

  const aiPrimaryStatusText = useMemo(
    () => localAiSetupActionHint ?? translateOrFallback(
      aiStatusKey,
      aiReadiness.canUseAnyAi ? 'READY' : aiReadiness.mode === 'no_ai' ? 'DISABLED' : 'NEEDS SETUP',
    ),
    [aiReadiness.canUseAnyAi, aiReadiness.mode, aiStatusKey, localAiSetupActionHint, translateOrFallback],
  );

  const localAiSetupActionNoticeKey = useCallback((action: LocalAiSetupNextAction) => {
    switch (action) {
      case 'download_runtime':
        return 'settings.ai.local.setup_notice_runtime_download_started';
      case 'activate_runtime':
        return 'settings.ai.local.setup_notice_runtime_activated';
      case 'download_embedding_model':
        return 'settings.ai.local.setup_notice_embedding_download_started';
      case 'download_generation_model':
        return 'settings.ai.local.setup_notice_generation_download_started';
      case 'runtime_download_in_progress':
        return 'settings.ai.local.setup_notice_runtime_download_in_progress';
      case 'model_download_in_progress':
        return 'settings.ai.local.setup_notice_model_download_in_progress';
      case 'blocked_by_safe_mode':
        return 'settings.ai.local.setup_notice_blocked';
      case 'manual_attention':
        return 'settings.ai.local.setup_notice_manual';
      case 'ready':
      default:
        return 'settings.ai.local.setup_notice_ready';
    }
  }, []);

  const hotkeyConflictsMap = useMemo(() => hotkeyConflicts(hotkeyConfig), [hotkeyConfig]);

  const conflictingHotkeyActions = useMemo(() => {
    const ids = new Set<HotkeyActionId>();
    Object.values(hotkeyConflictsMap).forEach((actionIds) => {
      actionIds.forEach((actionId) => ids.add(actionId));
    });
    return ids;
  }, [hotkeyConflictsMap]);

  const hotkeyGroups = useMemo(() => {
    const groups: Record<'window' | 'quickpaste' | 'sections' | 'settings' | 'system', Array<(typeof HOTKEY_ACTIONS)[number]>> = {
      window: [],
      quickpaste: [],
      sections: [],
      settings: [],
      system: [],
    };

    for (const action of HOTKEY_ACTIONS) {
      groups[action.group].push(action);
    }

    return groups;
  }, []);

  const hotkeyDirty = useMemo(
    () => JSON.stringify(ensureHotkeyConfig(hotkeyConfig)) !== JSON.stringify(ensureHotkeyConfig(savedHotkeyConfig)),
    [hotkeyConfig, savedHotkeyConfig],
  );

  const filteredHotkeyGroups = useMemo(() => {
    const query = hotkeySearch.trim().toLowerCase();
    if (!query) {
      return hotkeyGroups;
    }

    return {
      window: hotkeyGroups.window.filter((action) => {
        const haystack = `${t(action.labelKey)} ${t(action.descriptionKey)}`.toLowerCase();
        return haystack.includes(query);
      }),
      quickpaste: hotkeyGroups.quickpaste.filter((action) => {
        const haystack = `${t(action.labelKey)} ${t(action.descriptionKey)}`.toLowerCase();
        return haystack.includes(query);
      }),
      sections: hotkeyGroups.sections.filter((action) => {
        const haystack = `${t(action.labelKey)} ${t(action.descriptionKey)}`.toLowerCase();
        return haystack.includes(query);
      }),
      settings: hotkeyGroups.settings.filter((action) => {
        const haystack = `${t(action.labelKey)} ${t(action.descriptionKey)}`.toLowerCase();
        return haystack.includes(query);
      }),
      system: hotkeyGroups.system.filter((action) => {
        const haystack = `${t(action.labelKey)} ${t(action.descriptionKey)}`.toLowerCase();
        return haystack.includes(query);
      }),
    };
  }, [hotkeyGroups, hotkeySearch, t]);

  const hotkeyStats = useMemo(() => ({
    total: HOTKEY_ACTIONS.length,
    assigned: HOTKEY_ACTIONS.filter((action) => hasHotkey(hotkeyConfig.bindings[action.id])).length,
    enabled: HOTKEY_ACTIONS.filter((action) => hotkeyConfig.bindings[action.id]?.enabled).length,
    conflicts: Object.keys(hotkeyConflictsMap).length,
  }), [hotkeyConfig, hotkeyConflictsMap]);

  useEffect(() => {
    if (!recordingHotkeyAction) return undefined;

    const handleKeyCapture = (event: KeyboardEvent) => {
      const captured = captureHotkeyFromEvent(event);
      if (!captured) return;

      event.preventDefault();
      event.stopPropagation();
      setHotkeyError('');
      setHotkeyNotice('');

      if (captured === 'cancel') {
        setRecordingHotkeyAction(null);
        return;
      }

      if (captured === 'clear') {
        setHotkeyConfig((prev) => {
          const next = cloneHotkeyConfig(prev);
          next.bindings[recordingHotkeyAction] = { enabled: false, modifiers: [], key: null };
          return next;
        });
        setRecordingHotkeyAction(null);
        return;
      }

      setHotkeyConfig((prev) => {
        const next = cloneHotkeyConfig(prev);
        next.bindings[recordingHotkeyAction] = normalizeHotkeyBinding(captured);
        return next;
      });
      setRecordingHotkeyAction(null);
    };

    window.addEventListener('keydown', handleKeyCapture, true);
    return () => window.removeEventListener('keydown', handleKeyCapture, true);
  }, [recordingHotkeyAction]);

  // ── Handlers ────────────────────────────────

  const handleThemeChange = useCallback((themeId: string) => {
    setCurrentTheme(themeId);
    document.documentElement.setAttribute('data-theme', themeId);
    localStorage.setItem('clipnova_theme', themeId);

    // Sync theme to extension via both HTTP (fallback) and WebSocket (live)
    const locale = localStorage.getItem('clipnova_locale') || i18n.language || 'en';
    invoke('sync_extension_prefs', { themeId, locale }).catch(() => { });

    // Broadcast theme tokens to extension via WebSocket
    requestAnimationFrame(() => {
      const cs = getComputedStyle(document.documentElement);
      const tokens: Record<string, string> = {};
      const vars = [
        '--bg-main', '--bg-panel', '--bg-editor', '--border',
        '--text-main', '--text-muted', '--text-invert',
        '--accent-1', '--accent-1-text', '--accent-2', '--accent-3',
        '--font-ui', '--font-data', '--font-condensed', '--font-content',
      ];
      for (const v of vars) {
        tokens[v] = cs.getPropertyValue(v).trim();
      }
      tokens['theme-id'] = themeId;
      invoke('broadcast_theme_to_extension', { tokens }).catch(() => { });
    });
  }, []);

  const handleLanguageChange = useCallback((lang: string) => {
    i18n.changeLanguage(lang);
    localStorage.setItem('clipnova_locale', lang);
    invoke('sync_extension_prefs', { themeId: currentTheme, locale: lang }).catch(() => { });
  }, [currentTheme]);

  const handleSaveAi = useCallback(async () => {
    try {
      await invoke('save_ai_config', {
        provider: aiProvider,
        apiKey: aiApiKey,
        model: aiModel || null,
        baseUrl: aiBaseUrl || null,
        autoCategorize: aiAutoCategorize,
        autoSummary: aiAutoSummary,
      });
      notifyAiConfigChanged();
      setAiNotice('config_saved');
    } catch (error) {
      console.error('[SettingsView] save_ai_config failed:', error);
    }
  }, [aiProvider, aiApiKey, aiModel, aiBaseUrl, aiAutoCategorize, aiAutoSummary]);

  const handleValidateAiKey = useCallback(async () => {
    try {
      const result = await invoke<{ valid: boolean }>('validate_ai_key', {
        provider: aiProvider,
        apiKey: aiApiKey,
        baseUrl: aiBaseUrl || null,
      });
      setAiKeyValid(result.valid);
    } catch (error) {
      console.error('[SettingsView] validate_ai_key failed:', error);
      setAiKeyValid(false);
    }
  }, [aiProvider, aiApiKey, aiBaseUrl]);

  const handleEmbedClips = useCallback(async () => {
    try {
      setIsEmbeddingClips(true);
      setAiNotice(null);
      await invoke('embed_clips', {});
      setAiNotice('embeddings_done');
    } catch (error) {
      console.error('[SettingsView] embed_clips failed:', error);
      setAiNotice('embeddings_failed');
    } finally {
      setIsEmbeddingClips(false);
    }
  }, []);

  const persistLocalAiConfig = useCallback(async (configToSave: LocalAiConfig) => {
    try {
      setLocalAiNotice('');
      setLocalAiError('');
      await invoke('save_local_ai_config', {
        config: {
          ...configToSave,
          sensitive_policy: effectiveSensitivePolicy(configToSave),
          selected_profile: configToSave.profile_mode === 'manual' ? configToSave.selected_profile : null,
        },
      });
      await refreshLocalAiStatus();
      await refreshLocalAiSetupPlan(configToSave);
      notifyAiConfigChanged();
      setLocalAiNotice(t('settings.ai.local.saved'));
      return true;
    } catch (error) {
      console.error('[SettingsView] save_local_ai_config failed:', error);
      setLocalAiError(String(error));
      return false;
    }
  }, [refreshLocalAiSetupPlan, refreshLocalAiStatus, t]);

  const handleSaveLocalAi = useCallback(async () => {
    await persistLocalAiConfig(localAiConfig);
  }, [localAiConfig, persistLocalAiConfig]);

  const applyLocalAiConfigUpdate = useCallback((nextConfig: LocalAiConfig) => {
    setLocalAiConfig(nextConfig);
    void persistLocalAiConfig(nextConfig);
  }, [persistLocalAiConfig]);

  const handleClearLocalAiBenchmark = useCallback(async () => {
    try {
      setLocalAiNotice('');
      setLocalAiError('');
      await invoke('clear_local_ai_benchmark_cache', {});
      await refreshLocalAiStatus();
      await refreshLocalAiBenchmarkStatus();
      await refreshLocalAiSetupPlan();
      setLocalAiNotice(t('settings.ai.local.benchmark_cleared'));
    } catch (error) {
      console.error('[SettingsView] clear_local_ai_benchmark_cache failed:', error);
      setLocalAiError(String(error));
    }
  }, [refreshLocalAiBenchmarkStatus, refreshLocalAiSetupPlan, refreshLocalAiStatus, t]);

  const handleRunLocalAiBenchmark = useCallback(async () => {
    try {
      if (localAiAnyDownloadBusy || localAiSetupSessionActive) {
        setLocalAiError('');
        setLocalAiNotice(localAiDownloadBusyNotice);
        return;
      }
      if (!localAiSetupPlan?.ready_for_local_tasks) {
        setLocalAiNotice('');
        setLocalAiError(t('settings.ai.local.setup_not_ready'));
        return;
      }
      setLocalAiNotice('');
      setLocalAiError('');
      const status = await invoke<LocalAiBenchmarkRunStatus>('run_local_ai_benchmark', {
        generationModelPath: localAiModelPaths.generation.trim() || null,
        embeddingModelPath: localAiModelPaths.embedding.trim() || null,
      });
      setLocalAiBenchmarkStatus(status);
      await Promise.all([refreshLocalAiSetupPlan(), refreshLocalAiStatus(), refreshLocalAiDownloadStatuses()]);
      setLocalAiNotice(t('settings.ai.local.benchmark_started'));
    } catch (error) {
      console.error('[SettingsView] run_local_ai_benchmark failed:', error);
      const message = String(error);
      if (
        message.includes('runtime is not installed')
        || message.includes('installed or manually selected local model')
      ) {
        setLocalAiError(t('settings.ai.local.setup_not_ready'));
      } else {
        setLocalAiError(message);
      }
    }
  }, [
    localAiAnyDownloadBusy,
    localAiDownloadBusyNotice,
    localAiModelPaths.embedding,
    localAiModelPaths.generation,
    localAiSetupPlan?.ready_for_local_tasks,
    localAiSetupSessionActive,
    refreshLocalAiDownloadStatuses,
    refreshLocalAiSetupPlan,
    refreshLocalAiStatus,
    t,
  ]);

  const handleCancelLocalAiBenchmark = useCallback(async () => {
    try {
      setLocalAiNotice('');
      setLocalAiError('');
      const status = await invoke<LocalAiBenchmarkRunStatus>('cancel_local_ai_benchmark', {});
      setLocalAiBenchmarkStatus(status);
      await refreshLocalAiSetupPlan();
      setLocalAiNotice(t('settings.ai.local.benchmark_cancel_requested'));
    } catch (error) {
      console.error('[SettingsView] cancel_local_ai_benchmark failed:', error);
      setLocalAiError(String(error));
    }
  }, [refreshLocalAiSetupPlan, t]);

  const handleResetLocalAiSafeMode = useCallback(async () => {
    try {
      setLocalAiNotice('');
      setLocalAiError('');
      await invoke('reset_local_ai_safe_mode', {});
      await refreshLocalAiStatus();
      await refreshLocalAiSetupPlan();
      setLocalAiNotice(t('settings.ai.local.safe_mode_reset_notice'));
    } catch (error) {
      console.error('[SettingsView] reset_local_ai_safe_mode failed:', error);
      setLocalAiError(String(error));
    }
  }, [refreshLocalAiSetupPlan, refreshLocalAiStatus, t]);

  const handleAdvanceLocalAiSetup = useCallback(async () => {
    try {
      if (localAiAnyDownloadBusy) {
        setLocalAiError('');
        setLocalAiNotice(localAiDownloadBusyNotice);
        return;
      }
      setLocalAiNotice('');
      setLocalAiError('');
      const result = await invoke<LocalAiSetupAdvanceResult>('advance_local_ai_setup', {
        config: {
          ...localAiConfig,
          sensitive_policy: effectiveSensitivePolicy(localAiConfig),
          selected_profile: localAiConfig.profile_mode === 'manual' ? localAiConfig.selected_profile : null,
        },
      });
      setLocalAiSetupPlan(result.plan);
      await Promise.all([
        refreshLocalAiStatus(),
        refreshLocalAiDownloadStatuses(),
        refreshLocalAiSetupCatalogs(),
      ]);
      setLocalAiNotice(t(localAiSetupActionNoticeKey(result.orchestration.current_action ?? result.action)));
    } catch (error) {
      console.error('[SettingsView] advance_local_ai_setup failed:', error);
      setLocalAiError(String(error));
    }
  }, [
    localAiAnyDownloadBusy,
    localAiConfig,
    localAiDownloadBusyNotice,
    localAiSetupActionNoticeKey,
    refreshLocalAiDownloadStatuses,
    refreshLocalAiSetupCatalogs,
    refreshLocalAiStatus,
    t,
  ]);

  const handleCancelLocalAiSetup = useCallback(async () => {
    try {
      setLocalAiNotice('');
      setLocalAiError('');
      await invoke('cancel_local_ai_setup', {});
      await Promise.all([refreshLocalAiStatus(), refreshLocalAiSetupPlan()]);
      await Promise.all([refreshLocalAiDownloadStatuses(), refreshLocalAiSetupCatalogs()]);
      setLocalAiNotice(t('settings.ai.local.setup_notice_cancelled'));
    } catch (error) {
      console.error('[SettingsView] cancel_local_ai_setup failed:', error);
      setLocalAiError(String(error));
    }
  }, [
    refreshLocalAiDownloadStatuses,
    refreshLocalAiSetupCatalogs,
    refreshLocalAiSetupPlan,
    refreshLocalAiStatus,
    t,
  ]);

  const handleCancelLocalAiQueueJob = useCallback(async (jobId: string) => {
    try {
      setLocalAiNotice('');
      setLocalAiError('');
      const status = await invoke<LocalAiQueueStatus>('cancel_local_ai_queue_job', { jobId });
      setLocalAiQueueStatus(status);
    } catch (error) {
      console.error('[SettingsView] cancel_local_ai_queue_job failed:', error);
      setLocalAiError(String(error));
    }
  }, []);

  const handleClearLocalAiQueue = useCallback(async () => {
    try {
      setLocalAiNotice('');
      setLocalAiError('');
      const status = await invoke<LocalAiQueueStatus>('clear_local_ai_queue', {});
      setLocalAiQueueStatus(status);
    } catch (error) {
      console.error('[SettingsView] clear_local_ai_queue failed:', error);
      setLocalAiError(String(error));
    }
  }, []);

  const handleLocalAiLaneAction = useCallback(async (
    lane: LocalAiLaneId,
    action: 'start' | 'ping' | 'stop',
  ) => {
    try {
      setLocalAiBusyLane(lane);
      setLocalAiNotice('');
      setLocalAiError('');
      const command =
        action === 'start'
          ? 'local_ai_start_lane'
          : action === 'ping'
            ? 'local_ai_ping_lane'
            : 'local_ai_stop_lane';
      await invoke(command, { lane });
      await refreshLocalAiStatus();
      setLocalAiNotice(`${t(localAiLaneLabelKey(lane))}: ${t(`settings.ai.local.${action}_lane`)}`);
    } catch (error) {
      console.error(`[SettingsView] ${action} local ai lane failed:`, error);
      setLocalAiError(String(error));
    } finally {
      setLocalAiBusyLane((current) => (current === lane ? null : current));
    }
  }, [refreshLocalAiStatus, t]);

  const handlePickLocalAiModel = useCallback(async (lane: LocalAiLaneId) => {
    try {
      setLocalAiNotice('');
      setLocalAiError('');
      const pickedPath = await invoke<string | null>('pick_local_ai_model_file', {});
      if (!pickedPath) return;
      setLocalAiModelPaths((prev) => ({
        ...prev,
        [lane]: pickedPath,
      }));
    } catch (error) {
      console.error('[SettingsView] pick_local_ai_model_file failed:', error);
      setLocalAiError(String(error));
    }
  }, []);

  const handleLoadLocalAiModel = useCallback(async (lane: LocalAiLaneId) => {
    const modelPath = localAiModelPaths[lane]?.trim();
    if (!modelPath) {
      setLocalAiNotice('');
      setLocalAiError(t('settings.ai.local.model_path_required'));
      return false;
    }

    try {
      setLocalAiBusyLane(lane);
      setLocalAiNotice('');
      setLocalAiError('');
      await invoke('local_ai_load_model', {
        lane,
        path: modelPath,
        gpu: localAiStatus?.benchmark_cache.best_backend ?? localAiStatus?.hardware.best_backend_hint ?? 'auto',
      });
      await refreshLocalAiStatus();
      setLocalAiNotice(`${t(localAiLaneLabelKey(lane))}: ${t('settings.ai.local.model_loaded_notice')}`);
      return true;
    } catch (error) {
      console.error('[SettingsView] local_ai_load_model failed:', error);
      setLocalAiError(String(error));
      return false;
    } finally {
      setLocalAiBusyLane((current) => (current === lane ? null : current));
    }
  }, [localAiModelPaths, localAiStatus, refreshLocalAiStatus, t]);

  const handleUnloadLocalAiModel = useCallback(async (lane: LocalAiLaneId) => {
    try {
      setLocalAiBusyLane(lane);
      setLocalAiNotice('');
      setLocalAiError('');
      await invoke('local_ai_unload_model', { lane });
      await refreshLocalAiStatus();
      setLocalAiNotice(`${t(localAiLaneLabelKey(lane))}: ${t('settings.ai.local.model_unloaded_notice')}`);
    } catch (error) {
      console.error('[SettingsView] local_ai_unload_model failed:', error);
      setLocalAiError(String(error));
    } finally {
      setLocalAiBusyLane((current) => (current === lane ? null : current));
    }
  }, [refreshLocalAiStatus, t]);

  const handleCancelLocalAiLaneJob = useCallback(async (lane: LocalAiLaneId) => {
    try {
      setLocalAiBusyLane(lane);
      setLocalAiNotice('');
      setLocalAiError('');
      await invoke('local_ai_cancel_lane_job', { lane });
      await refreshLocalAiStatus();
      setLocalAiNotice(`${t(localAiLaneLabelKey(lane))}: ${t('settings.ai.local.job_cancelled_notice')}`);
    } catch (error) {
      console.error('[SettingsView] local_ai_cancel_lane_job failed:', error);
      setLocalAiError(String(error));
    } finally {
      setLocalAiBusyLane((current) => (current === lane ? null : current));
    }
  }, [refreshLocalAiStatus, t]);

  const handleRunLocalAiGenerationTest = useCallback(async () => {
    try {
      if (localAiAnyDownloadBusy || localAiSetupSessionActive) {
        setLocalAiError('');
        setLocalAiNotice(localAiDownloadBusyNotice);
        return;
      }
      if (!localAiSetupPlan?.generation_ready) {
        setLocalAiNotice('');
        setLocalAiError(t('settings.ai.local.setup_not_ready'));
        return;
      }
      setIsLocalAiGenerationRunning(true);
      setLocalAiNotice('');
      setLocalAiError('');
      setLocalAiGenerationOutput('');

      const prompt = localAiGenerationPrompt.trim() || t('settings.ai.local.test_prompt_default');
      const output = await invoke<string>('local_ai_generate_text', {
        prompt,
        maxTokens: 160,
        privacySensitive: true,
      });
      setLocalAiGenerationOutput(output || t('settings.ai.local.output_empty'));
      setLocalAiNotice(t('settings.ai.local.generation_test_done'));
      await refreshLocalAiStatus();
    } catch (error) {
      console.error('[SettingsView] local_ai_generate_text failed:', error);
      const message = String(error);
      if (message.includes('Local generation is unavailable and cloud fallback is blocked')) {
        setLocalAiError(t('settings.ai.local.setup_not_ready'));
      } else {
        setLocalAiError(message);
      }
    } finally {
      setIsLocalAiGenerationRunning(false);
    }
  }, [
    localAiAnyDownloadBusy,
    localAiDownloadBusyNotice,
    localAiGenerationPrompt,
    localAiSetupPlan?.generation_ready,
    localAiSetupSessionActive,
    refreshLocalAiStatus,
    t,
  ]);

  const handleRunLocalAiEmbeddingTest = useCallback(async () => {
    try {
      if (localAiAnyDownloadBusy || localAiSetupSessionActive) {
        setLocalAiError('');
        setLocalAiNotice(localAiDownloadBusyNotice);
        return;
      }
      if (!localAiSetupPlan?.embedding_ready) {
        setLocalAiNotice('');
        setLocalAiError(t('settings.ai.local.setup_not_ready'));
        return;
      }
      setIsLocalAiEmbeddingRunning(true);
      setLocalAiNotice('');
      setLocalAiError('');
      setLocalAiEmbeddingOutput('');

      const input = localAiEmbeddingInput.trim() || t('settings.ai.local.test_input_default');
      const vectors = await invoke<number[][]>('local_ai_embed_texts', {
        texts: [input],
        privacySensitive: true,
      });
      const firstVector = vectors[0] ?? [];
      const preview = firstVector
        .slice(0, 6)
        .map((value) => Number(value).toFixed(4))
        .join(', ');
      setLocalAiEmbeddingOutput(
        t('settings.ai.local.embedding_result_value', {
          count: vectors.length,
          dims: firstVector.length,
          preview: preview || '-',
        }),
      );
      setLocalAiNotice(t('settings.ai.local.embedding_test_done'));
      await refreshLocalAiStatus();
    } catch (error) {
      console.error('[SettingsView] local_ai_embed_texts failed:', error);
      const message = String(error);
      if (message.includes('Local embedding is unavailable and cloud fallback is blocked')) {
        setLocalAiError(t('settings.ai.local.setup_not_ready'));
      } else {
        setLocalAiError(message);
      }
    } finally {
      setIsLocalAiEmbeddingRunning(false);
    }
  }, [
    localAiAnyDownloadBusy,
    localAiDownloadBusyNotice,
    localAiEmbeddingInput,
    localAiSetupPlan?.embedding_ready,
    localAiSetupSessionActive,
    refreshLocalAiStatus,
    t,
  ]);

  const handleDownloadLocalAiModel = useCallback(async (model: LocalAiModelCatalogEntry) => {
    try {
      if (localAiAnyDownloadBusy) {
        setLocalAiError('');
        setLocalAiNotice(localAiDownloadBusyNotice);
        return;
      }
      setLocalAiNotice('');
      setLocalAiError('');
      const accepted = model.license_accepted || await showConfirm({
        message: t('settings.ai.local.catalog_license_confirm', {
          name: model.name,
          license: model.license_name,
        }),
        dangerous: false,
      });
      if (!accepted) {
        return;
      }
      await invoke('download_local_ai_model', {
        modelId: model.id,
        acceptLicense: true,
      });
      await Promise.all([refreshLocalAiCatalog(), refreshLocalAiModelDownloadStatus(), refreshLocalAiSetupPlan()]);
      setLocalAiNotice(t('settings.ai.local.catalog_download_notice', { name: model.name }));
    } catch (error) {
      console.error('[SettingsView] download_local_ai_model failed:', error);
      const message = String(error);
      if (message.includes('download is already in progress')) {
        setLocalAiError('');
        setLocalAiNotice(localAiDownloadBusyNotice);
      } else {
        setLocalAiError(message);
      }
    }
  }, [
    localAiAnyDownloadBusy,
    localAiDownloadBusyNotice,
    refreshLocalAiCatalog,
    refreshLocalAiModelDownloadStatus,
    refreshLocalAiSetupPlan,
    showConfirm,
    t,
  ]);

  const handleCancelLocalAiDownload = useCallback(async () => {
    try {
      setLocalAiNotice('');
      setLocalAiError('');
      await invoke('cancel_local_ai_model_download', {});
      await Promise.all([refreshLocalAiCatalog(), refreshLocalAiModelDownloadStatus(), refreshLocalAiSetupPlan()]);
    } catch (error) {
      console.error('[SettingsView] cancel_local_ai_model_download failed:', error);
      setLocalAiError(String(error));
    }
  }, [refreshLocalAiCatalog, refreshLocalAiModelDownloadStatus, refreshLocalAiSetupPlan]);

  const handleDeleteLocalAiModel = useCallback(async (model: LocalAiModelCatalogEntry) => {
    try {
      setLocalAiNotice('');
      setLocalAiError('');
      const confirmed = await showConfirm({
        message: t('settings.ai.local.catalog_delete_confirm', { name: model.name }),
        dangerous: true,
      });
      if (!confirmed) {
        return;
      }
      const activeLane = model.lane !== 'vision' && localAiActiveModelIds[model.lane] === model.id
        ? model.lane
        : null;
      await invoke('delete_local_ai_model', { modelId: model.id });
      await Promise.all([refreshLocalAiStatus(), refreshLocalAiCatalog(), refreshLocalAiSetupPlan()]);
      if (model.lane !== 'vision' && model.installed_path) {
        const lane = model.lane;
        setLocalAiModelPaths((prev) => ({
          ...prev,
          [lane]: prev[lane] === model.installed_path ? '' : prev[lane],
        }));
      }
      setLocalAiNotice(
        activeLane
          ? t('settings.ai.local.catalog_active_deleted_notice', {
            lane: localAiModelLaneLabel(activeLane),
            name: model.name,
          })
          : t('settings.ai.local.catalog_model_deleted', { name: model.name }),
      );
    } catch (error) {
      console.error('[SettingsView] delete_local_ai_model failed:', error);
      setLocalAiError(String(error));
    }
  }, [localAiActiveModelIds, localAiModelLaneLabel, refreshLocalAiCatalog, refreshLocalAiSetupPlan, refreshLocalAiStatus, showConfirm, t]);

  const handleUseInstalledLocalAiModel = useCallback(async (model: LocalAiModelCatalogEntry) => {
    if (!model.installed_path || model.lane === 'vision') {
      return;
    }
    const nextConfig: LocalAiConfig = {
      ...localAiConfig,
      selected_generation_model_id: model.lane === 'generation'
        ? model.id
        : localAiConfig.selected_generation_model_id,
      selected_embedding_model_id: model.lane === 'embedding'
        ? model.id
        : localAiConfig.selected_embedding_model_id,
    };
    const saved = await persistLocalAiConfig(nextConfig);
    if (!saved) {
      return;
    }
    setLocalAiModelPaths((prev) => ({
      ...prev,
      [model.lane]: model.installed_path ?? '',
    }));
    setLocalAiNotice(
      t('settings.ai.local.catalog_active_notice', {
        lane: localAiModelLaneLabel(model.lane),
        name: model.name,
      }),
    );
    setLocalAiError('');
  }, [localAiConfig, localAiModelLaneLabel, persistLocalAiConfig, t]);

  const handleDownloadLocalAiRuntime = useCallback(async (runtime: LocalAiRuntimeCatalogEntry) => {
    try {
      if (localAiAnyDownloadBusy) {
        setLocalAiError('');
        setLocalAiNotice(localAiDownloadBusyNotice);
        return;
      }
      setLocalAiNotice('');
      setLocalAiError('');
      await invoke('download_local_ai_runtime', { runtimeId: runtime.id });
      await Promise.all([refreshLocalAiRuntimeCatalog(), refreshLocalAiRuntimeDownloadStatus(), refreshLocalAiSetupPlan()]);
      setLocalAiNotice(
        t('settings.ai.local.catalog_download_notice', { name: runtime.label }),
      );
    } catch (error) {
      console.error('[SettingsView] download_local_ai_runtime failed:', error);
      const message = String(error);
      if (message.includes('download is already in progress')) {
        setLocalAiError('');
        setLocalAiNotice(localAiDownloadBusyNotice);
      } else {
        setLocalAiError(message);
      }
    }
  }, [
    localAiAnyDownloadBusy,
    localAiDownloadBusyNotice,
    refreshLocalAiRuntimeCatalog,
    refreshLocalAiRuntimeDownloadStatus,
    refreshLocalAiSetupPlan,
    t,
  ]);

  const handleCancelLocalAiRuntimeDownload = useCallback(async () => {
    try {
      setLocalAiNotice('');
      setLocalAiError('');
      await invoke('cancel_local_ai_runtime_download', {});
      await Promise.all([refreshLocalAiRuntimeCatalog(), refreshLocalAiRuntimeDownloadStatus(), refreshLocalAiSetupPlan()]);
    } catch (error) {
      console.error('[SettingsView] cancel_local_ai_runtime_download failed:', error);
      setLocalAiError(String(error));
    }
  }, [refreshLocalAiRuntimeCatalog, refreshLocalAiRuntimeDownloadStatus, refreshLocalAiSetupPlan]);

  const handleActivateLocalAiRuntime = useCallback(async (runtime: LocalAiRuntimeCatalogEntry) => {
    try {
      setLocalAiNotice('');
      setLocalAiError('');
      await invoke('activate_local_ai_runtime', { runtimeId: runtime.id });
      await Promise.all([refreshLocalAiRuntimeCatalog(), refreshLocalAiStatus(), refreshLocalAiSetupPlan()]);
      setLocalAiNotice(
        t('settings.ai.local.runtime_activated_notice', { name: runtime.label }),
      );
    } catch (error) {
      console.error('[SettingsView] activate_local_ai_runtime failed:', error);
      setLocalAiError(String(error));
    }
  }, [refreshLocalAiRuntimeCatalog, refreshLocalAiSetupPlan, refreshLocalAiStatus, t]);

  const handleDeleteLocalAiRuntime = useCallback(async (runtime: LocalAiRuntimeCatalogEntry) => {
    try {
      setLocalAiNotice('');
      setLocalAiError('');
      const confirmed = await showConfirm({
        message: t('settings.ai.local.catalog_delete_confirm', { name: runtime.label }),
        dangerous: true,
      });
      if (!confirmed) {
        return;
      }
      await invoke('delete_local_ai_runtime', { runtimeId: runtime.id });
      await Promise.all([refreshLocalAiRuntimeCatalog(), refreshLocalAiStatus(), refreshLocalAiSetupPlan()]);
      setLocalAiNotice(
        t('settings.ai.local.runtime_deleted_notice', { name: runtime.label }),
      );
    } catch (error) {
      console.error('[SettingsView] delete_local_ai_runtime failed:', error);
      setLocalAiError(String(error));
    }
  }, [refreshLocalAiRuntimeCatalog, refreshLocalAiSetupPlan, refreshLocalAiStatus, showConfirm, t]);

  const handleSetPin = useCallback(async () => {
    if (!pinInput) return;
    try {
      await invoke('set_pin', { pin: pinInput });
      setHasPin(true);
      setPinInput('');
    } catch (error) {
      console.error('[SettingsView] set_pin failed:', error);
    }
  }, [pinInput]);

  const handleRemovePin = useCallback(async () => {
    try {
      await invoke('remove_pin', {});
      setHasPin(false);
    } catch (error) {
      console.error('[SettingsView] remove_pin failed:', error);
    }
  }, []);

  const handleSaveClearOnLock = useCallback(async () => {
    try {
      await invoke('save_clear_on_lock_config', {
        config: {
          enabled: clearOnLockEnabled,
          clear_clipboard: clearClipboardOnLock,
          clear_history: clearHistoryOnLock,
        },
      });
    } catch (error) {
      console.error('[SettingsView] save_clear_on_lock_config failed:', error);
    }
  }, [clearOnLockEnabled, clearClipboardOnLock, clearHistoryOnLock]);

  const handleExpireSensitive = useCallback(async () => {
    try {
      const hours = Number(expireSensitiveHours) || 24;
      const deleted = await invoke<number>('expire_sensitive_clips', { maxAgeHours: hours });
      setExpireResult(deleted);
    } catch (error) {
      console.error('[SettingsView] expire_sensitive_clips failed:', error);
    }
  }, [expireSensitiveHours]);

  const handleStartHotkeyCapture = useCallback((actionId: HotkeyActionId) => {
    setRecordingHotkeyAction((prev) => (prev === actionId ? null : actionId));
    setHotkeyNotice('');
    setHotkeyError('');
  }, []);

  const handleToggleHotkeyEnabled = useCallback((actionId: HotkeyActionId) => {
    const current = hotkeyConfig.bindings[actionId];
    if (!current) return;

    if (!current.key) {
      setRecordingHotkeyAction(actionId);
      setHotkeyNotice('');
      setHotkeyError('');
      return;
    }

    setHotkeyConfig((prev) => {
      const next = cloneHotkeyConfig(prev);
      next.bindings[actionId] = normalizeHotkeyBinding({
        ...next.bindings[actionId],
        enabled: !next.bindings[actionId].enabled,
      });
      return next;
    });
    setHotkeyNotice('');
    setHotkeyError('');
  }, [hotkeyConfig]);

  const handleClearHotkey = useCallback((actionId: HotkeyActionId) => {
    setHotkeyConfig((prev) => {
      const next = cloneHotkeyConfig(prev);
      next.bindings[actionId] = { enabled: false, modifiers: [], key: null };
      return next;
    });
    setRecordingHotkeyAction((prev) => (prev === actionId ? null : prev));
    setHotkeyNotice('');
    setHotkeyError('');
  }, []);

  const handleResetHotkey = useCallback((actionId: HotkeyActionId) => {
    setHotkeyConfig((prev) => {
      const next = cloneHotkeyConfig(prev);
      next.bindings[actionId] = { ...DEFAULT_HOTKEY_CONFIG.bindings[actionId] };
      return next;
    });
    setRecordingHotkeyAction((prev) => (prev === actionId ? null : prev));
    setHotkeyNotice('');
    setHotkeyError('');
  }, []);

  const handleResetAllHotkeys = useCallback(() => {
    setHotkeyConfig(cloneHotkeyConfig(DEFAULT_HOTKEY_CONFIG));
    setRecordingHotkeyAction(null);
    setHotkeyError('');
    setHotkeyNotice('');
  }, []);

  const handleRevertHotkeys = useCallback(() => {
    setHotkeyConfig(cloneHotkeyConfig(savedHotkeyConfig));
    setRecordingHotkeyAction(null);
    setHotkeyError('');
    setHotkeyNotice('');
  }, [savedHotkeyConfig]);

  const handleApplyHotkeys = useCallback(async () => {
    if (recordingHotkeyAction) {
      setHotkeyError(t('settings.hotkeys.finish_recording'));
      return;
    }

    if (Object.keys(hotkeyConflictsMap).length > 0) {
      setHotkeyError(t('settings.hotkeys.conflicts_detected'));
      return;
    }

    try {
      const normalized = await invoke<HotkeyConfig>('re_register_hotkey', {
        config: hotkeyConfig,
      });
      const ensured = ensureHotkeyConfig(normalized);
      setHotkeyConfig(ensured);
      setSavedHotkeyConfig(cloneHotkeyConfig(ensured));
      setHotkeyError('');
      setHotkeyNotice(t('settings.hotkeys.saved'));
    } catch (error) {
      console.error('[SettingsView] apply hotkeys failed:', error);
      setHotkeyNotice('');
      setHotkeyError(String(error));
    }
  }, [recordingHotkeyAction, hotkeyConflictsMap, hotkeyConfig, t]);

  const handleCleanup = useCallback(async () => {
    try {
      const deleted = await invoke<number>('cleanup_old_clips', { days: Number(cleanupDays) || 30 });
      setCleanupResult(deleted);
    } catch (error) {
      console.error('[SettingsView] cleanup_old_clips failed:', error);
    }
  }, [cleanupDays]);

  const handleSaveSync = useCallback(async () => {
    try {
      await invoke('save_sync_config', {
        config: { url: syncUrl, username: syncUsername, password: syncPassword, enabled: syncEnabled },
      });
    } catch (error) {
      console.error('[SettingsView] save_sync_config failed:', error);
    }
  }, [syncUrl, syncUsername, syncPassword, syncEnabled]);

  const loadUpdateOverview = useCallback(async () => {
    try {
      const overview = await invoke<UpdateOverview>('get_update_overview', {});
      setUpdateOverview(overview);
      setUpdateError('');
      return overview;
    } catch (error) {
      console.error('[SettingsView] get_update_overview failed:', error);
      setUpdateError(String(error));
      return null;
    }
  }, []);

  const inspectSelectedUpdatePackage = useCallback(async (path: string) => {
    const trimmed = path.trim();
    if (!trimmed) {
      setUpdatePackageInspection(null);
      setUpdateError('');
      return null;
    }

    try {
      const inspection = await invoke<UpdatePackageInspection>('inspect_update_package', { path: trimmed });
      setUpdatePackageInspection(inspection);
      setUpdateError(inspection.error || '');
      return inspection;
    } catch (error) {
      console.error('[SettingsView] inspect_update_package failed:', error);
      setUpdatePackageInspection(null);
      setUpdateError(String(error));
      return null;
    }
  }, []);

  const handlePickUpdatePackage = useCallback(async () => {
    try {
      const selectedPath = await invoke<string | null>('pick_update_package', {});
      if (!selectedPath) {
        return;
      }

      setUpdatePackagePath(selectedPath);
      localStorage.setItem(UPDATE_PACKAGE_PATH_KEY, selectedPath);
      setUpdateNotice(t('settings.updates.package_selected'));
      setUpdateError('');
      await inspectSelectedUpdatePackage(selectedPath);
    } catch (error) {
      console.error('[SettingsView] pick_update_package failed:', error);
      setUpdateError(t('settings.updates.pick_failed'));
    }
  }, [inspectSelectedUpdatePackage, t]);

  const handleRefreshUpdatePackage = useCallback(async () => {
    setUpdateNotice('');
    await loadUpdateOverview();
    await inspectSelectedUpdatePackage(updatePackagePath);
  }, [inspectSelectedUpdatePackage, loadUpdateOverview, updatePackagePath]);

  const handleCopyUpdateValue = useCallback(async (value: string, successKey: string) => {
    if (!value.trim()) {
      return;
    }

    try {
      await navigator.clipboard.writeText(value);
      setUpdateNotice(t(successKey));
      setUpdateError('');
    } catch (error) {
      console.error('[SettingsView] copy update value failed:', error);
      setUpdateError(t('settings.updates.copy_failed'));
    }
  }, [t]);

  const handleOpenUpdateFolder = useCallback(async (path: string) => {
    if (!path.trim()) {
      return;
    }

    try {
      await invoke('open_folder_in_explorer', { path });
      setUpdateError('');
    } catch (error) {
      console.error('[SettingsView] open_folder_in_explorer failed:', error);
      setUpdateError(t('settings.updates.open_failed'));
    }
  }, [t]);

  const handleLaunchUpdatePackage = useCallback(async () => {
    const trimmed = updatePackagePath.trim();
    if (!trimmed) {
      setUpdateError(t('settings.updates.package_required'));
      return;
    }

    try {
      setIsLaunchingUpdatePackage(true);
      setUpdateNotice(t('settings.updates.launching'));
      setUpdateError('');
      await invoke('launch_update_package', { path: trimmed });
    } catch (error) {
      console.error('[SettingsView] launch_update_package failed:', error);
      setUpdateNotice('');
      setUpdateError(t('settings.updates.launch_failed'));
      setIsLaunchingUpdatePackage(false);
    }
  }, [t, updatePackagePath]);

  const handleAddExcludedApp = useCallback(async () => {
    if (!newAppName.trim()) return;
    try {
      await invoke('add_excluded_app', { appName: newAppName.trim() });
      setExcludedApps((prev) => [...prev, newAppName.trim()]);
      setNewAppName('');
    } catch (error) {
      console.error('[SettingsView] add_excluded_app failed:', error);
    }
  }, [newAppName]);

  const handleRemoveExcludedApp = useCallback(async (appName: string) => {
    try {
      await invoke('remove_excluded_app', { appName });
      setExcludedApps((prev) => prev.filter((a) => a !== appName));
    } catch (error) {
      console.error('[SettingsView] remove_excluded_app failed:', error);
    }
  }, []);

  const handleAddBlacklistUrl = useCallback(async () => {
    if (!newBlacklistUrl.trim()) return;
    try {
      const result = await invoke<ExcludedAppsConfig>('add_blacklisted_url', { urlPattern: newBlacklistUrl.trim() });
      setBlacklistedUrls(result.excluded_urls || []);
      setNewBlacklistUrl('');
    } catch (error) {
      console.error('[SettingsView] add_blacklisted_url failed:', error);
    }
  }, [newBlacklistUrl]);

  const handleRemoveBlacklistUrl = useCallback(async (urlPattern: string) => {
    try {
      const result = await invoke<ExcludedAppsConfig>('remove_blacklisted_url', { urlPattern });
      setBlacklistedUrls(result.excluded_urls || []);
    } catch (error) {
      console.error('[SettingsView] remove_blacklisted_url failed:', error);
    }
  }, []);

  const handleAddSmartCollection = useCallback(async () => {
    if (!newCollName.trim() || newCollRules.length === 0) return;
    const id = crypto.randomUUID();
    const coll: SmartCollection = { id, name: newCollName.trim(), icon: newCollIcon, rules: newCollRules, match_all: newCollMatchAll };
    const updated = [...smartCollections, coll];
    try {
      await invoke('save_smart_collections', { collections: updated });
      setSmartCollections(updated);
      setNewCollName('');
      setNewCollRules([{ field: 'content_type', operator: 'equals', value: 'text' }]);
    } catch (error) {
      console.error('[SettingsView] save_smart_collections failed:', error);
    }
  }, [newCollName, newCollIcon, newCollRules, newCollMatchAll, smartCollections]);

  const handleDeleteSmartCollection = useCallback(async (id: string) => {
    const updated = smartCollections.filter((c) => c.id !== id);
    try {
      await invoke('save_smart_collections', { collections: updated });
      setSmartCollections(updated);
    } catch (error) {
      console.error('[SettingsView] delete smart collection failed:', error);
    }
  }, [smartCollections]);

  // ── Tab renderers ───────────────────────────

  const renderAppearance = () => (
    <>
      <div className="cn-settings__group">
        <div className="cn-settings__group-title">{t('settings.appearance.theme')}</div>
        <div className="cn-settings__theme-grid">
          {THEMES.map((theme) => (
            <Fragment key={theme.id}>
              {theme.category && (
                <div className="cn-settings__theme-category">
                  {themeCategoryLabels[theme.category as keyof typeof themeCategoryLabels] ?? theme.category}
                </div>
              )}
              <div
                className={`cn-settings__theme-card${currentTheme === theme.id ? ' cn-settings__theme-card--active' : ''}`}
                onClick={() => handleThemeChange(theme.id)}
              >
                <div className="cn-settings__theme-preview">
                  {theme.colors.map((color, i) => (
                    <div key={i} className="cn-settings__theme-preview-swatch" style={{ background: color }} />
                  ))}
                </div>
                <span className="cn-settings__theme-name">{theme.name}</span>
              </div>
            </Fragment>
          ))}
        </div>
      </div>
    </>
  );

  const renderLanguage = () => (
    <div className="cn-settings__group cn-settings__group--panel">
      <div className="cn-settings__group-title">{t('settings.appearance.language')}</div>
      <div className="cn-settings__choice-grid">
        {LANGUAGES.map((langCode) => {
          const isCurrent = i18n.language === langCode;
          return (
            <button
              key={langCode}
              className={`cn-settings__choice-card${isCurrent ? ' cn-settings__choice-card--active' : ''}`}
              onClick={() => handleLanguageChange(langCode)}
            >
              <span className="cn-settings__choice-name cn-settings__choice-name--language">
                {languageLabel(langCode)}
              </span>
              {isCurrent ? (
                <span className="cn-settings__badge">
                  <IconCheck size={12} />
                  <span>{t('settings.appearance.current')}</span>
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderAi = () => (
    <>
      <div className="cn-settings__panel-grid cn-settings__panel-grid--two">
        <div className="cn-settings__group cn-settings__group--panel">
          <div className="cn-settings__group-title">{t('settings.ai.local.title')}</div>
          <div className="cn-settings__group-title cn-settings__group-title--subtle">
            {t('settings.ai.local.mode')}
          </div>
          <div className="cn-settings__choice-grid">
            {LOCAL_AI_MODES.map((mode) => (
              <button
                key={mode}
                className={`cn-settings__choice-card${localAiConfig.mode === mode ? ' cn-settings__choice-card--active' : ''}`}
                onClick={() => {
                  const nextConfig: LocalAiConfig = {
                    ...localAiConfig,
                    mode,
                    sensitive_policy: mode === 'local_only' ? 'never_send' : localAiConfig.sensitive_policy,
                  };
                  applyLocalAiConfigUpdate(nextConfig);
                  setLocalAiNotice('');
                  setLocalAiError('');
                }}
              >
                <span className="cn-settings__choice-name">{localAiModeLabel(mode)}</span>
                <span className="cn-settings__hint">{localAiModeDescription(mode)}</span>
              </button>
            ))}
          </div>

          {shouldShowSensitivePolicy(localAiConfig) ? (
            <>
              <div className="cn-settings__group-title cn-settings__group-title--subtle">
                {t('settings.ai.local.sensitive_policy')}
              </div>
              <div className="cn-settings__choice-grid">
                {LOCAL_AI_POLICIES.map((policy) => (
                  <button
                    key={policy}
                    className={`cn-settings__choice-card${localAiEffectivePolicy === policy ? ' cn-settings__choice-card--active' : ''}`}
                    onClick={() => {
                      const nextConfig: LocalAiConfig = {
                        ...localAiConfig,
                        sensitive_policy: policy,
                      };
                      applyLocalAiConfigUpdate(nextConfig);
                      setLocalAiNotice('');
                      setLocalAiError('');
                    }}
                  >
                    <span className="cn-settings__choice-name">{localAiPolicyLabel(policy)}</span>
                    <span className="cn-settings__hint">{localAiPolicyDescription(policy)}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <span className="cn-settings__hint">{localAiPolicyDescription(localAiEffectivePolicy)}</span>
          )}
        </div>

        {(localAiNotice || localAiError || localAiActiveDownloadSummary) ? (
          <div className="cn-settings__group cn-settings__group--panel">
            <div className="cn-settings__group-title">{t('settings.ai.local.runtime')}</div>
            {localAiNotice ? (
              <span className="cn-settings__badge">{localAiNotice}</span>
            ) : null}
            {localAiError ? (
              <span className="cn-settings__badge cn-settings__badge--danger">{localAiError}</span>
            ) : null}
            {localAiActiveDownloadSummary ? (
              <>
                <div className="cn-settings__badge-row">
                  <span className="cn-settings__badge">
                    {localAiActiveDownloadSummary.kind === 'runtime'
                      ? t('settings.ai.local.runtime')
                      : t('settings.ai.local.catalog_lane')}: {localAiActiveDownloadSummary.label}
                  </span>
                  <span className="cn-settings__badge cn-settings__badge--subtle">
                    {localAiActiveDownloadSummary.progress !== null && localAiActiveDownloadSummary.progress !== undefined
                      ? `${Math.round(localAiActiveDownloadSummary.progress * 100)}%`
                      : t('status.loading')}
                  </span>
                </div>
                <span className="cn-settings__hint cn-settings__hint--settings-summary">
                  {t('settings.ai.local.catalog_progress')}: {formatStorageBytes(localAiActiveDownloadSummary.receivedBytes)}
                  {localAiActiveDownloadSummary.totalBytes
                    ? ` / ${formatStorageBytes(localAiActiveDownloadSummary.totalBytes)}`
                    : ''}
                </span>
                {localAiActiveDownloadSummary.speedBytesPerSec ? (
                  <span className="cn-settings__hint cn-settings__hint--settings-summary">
                    {formatStorageBytes(Math.round(localAiActiveDownloadSummary.speedBytesPerSec))}/s
                  </span>
                ) : null}
                <div className="cn-settings__actions">
                  {localAiActiveDownloadSummary.kind === 'runtime' ? (
                    <button className="cn-settings__btn cn-settings__btn--danger" onClick={() => void handleCancelLocalAiRuntimeDownload()}>
                      <span>{t('settings.ai.local.catalog_cancel')}</span>
                    </button>
                  ) : (
                    <button className="cn-settings__btn cn-settings__btn--danger" onClick={() => void handleCancelLocalAiDownload()}>
                      <span>{t('settings.ai.local.catalog_cancel')}</span>
                    </button>
                  )}
                </div>
              </>
            ) : null}
          </div>
        ) : null}

        {localAiUsesLocalRuntime && localAiStatus?.config.safe_mode ? (
          <div className="cn-settings__group cn-settings__group--panel">
            <div className="cn-settings__row cn-settings__row--wrap">
              <div className="cn-settings__stack">
                <span className="cn-settings__label">{t('settings.ai.local.safe_mode_title')}</span>
                <span className="cn-settings__hint cn-settings__hint--settings-summary">
                  {t('settings.ai.local.safe_mode_desc', {
                    count: localAiStatus.config.crash_count_24h,
                  })}
                </span>
              </div>
              <div className="cn-settings__badge-row">
                <span className="cn-settings__badge cn-settings__badge--danger">
                  {t('settings.ai.local.safe_mode_crash_count', {
                    count: localAiStatus.config.crash_count_24h,
                  })}
                </span>
                <button className="cn-settings__btn" onClick={() => void handleResetLocalAiSafeMode()}>
                  <span>{t('settings.ai.local.safe_mode_reset')}</span>
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {localAiUsesLocalRuntime && localAiSetupPlan ? (
          <div className="cn-settings__group cn-settings__group--panel">
            <div className="cn-settings__group-title">{t('settings.ai.local.setup_title')}</div>
            <span className="cn-settings__hint cn-settings__hint--settings-summary">
              {localAiSetupNeedsInstall
                ? t('settings.ai.local.setup_desc')
                : localAiSetupNeedsCalibration
                  ? localAiSetupPlan.benchmark_reason
                  : aiSummaryText}
            </span>
            <div className="cn-settings__badge-row">
              <span className={`cn-settings__badge${localAiSetupPlan.ready_for_local_tasks ? ' cn-settings__badge--ok' : ''}`}>
                {t(localAiSetupPlan.ready_for_local_tasks ? 'settings.ai.local.setup_ready' : 'settings.ai.local.setup_not_ready')}
              </span>
              <span className="cn-settings__badge">
                {localAiProfileLabel(localAiSetupPlan.effective_profile)}
              </span>
              <span className="cn-settings__badge cn-settings__badge--subtle">
                {t(localAiBenchmarkStateKey(localAiSetupPlan.benchmark_state))}
              </span>
              {localAiSetupSession && localAiSetupSession.state !== 'idle' ? (
                <span className={`cn-settings__badge${localAiSetupSession.state === 'completed' ? ' cn-settings__badge--ok' : localAiSetupSession.state === 'error' ? ' cn-settings__badge--danger' : ''}`}>
                  {t(`settings.ai.local.setup_orchestration_state.${localAiSetupSession.state}`)}
                </span>
              ) : null}
              {localAiSetupPlan.blocked_by_safe_mode ? (
                <span className="cn-settings__badge cn-settings__badge--danger">
                  {t('settings.ai.local.safe_mode_title')}
                </span>
              ) : null}
            </div>
            <div className="cn-settings__status-list">
              <div className="cn-settings__status-row">
                <span className="cn-settings__label">{t('settings.ai.local.recommended_profile')}</span>
                <span className="cn-settings__value">{localAiProfileLabel(localAiRecommendedProfileId)}</span>
              </div>
              <div className="cn-settings__status-row">
                <span className="cn-settings__label">{t('settings.ai.local.selected_profile')}</span>
                <span className="cn-settings__value">{localAiProfileLabel(localAiSelectedProfileId)}</span>
              </div>
              <div className="cn-settings__status-row">
                <span className="cn-settings__label">{t('settings.ai.local.runtime')}</span>
                <span className="cn-settings__value">
                  {localAiSetupPlan.runtime?.label ?? t('settings.ai.local.setup_missing')}
                </span>
              </div>
              <div className="cn-settings__status-row">
                <span className="cn-settings__label">{t('settings.ai.local.generation_model')}</span>
                <span className="cn-settings__value">
                  {localAiSetupPlan.generation_model?.name ?? '-'}
                </span>
              </div>
              <div className="cn-settings__status-row">
                <span className="cn-settings__label">{t('settings.ai.local.embedding_model')}</span>
                <span className="cn-settings__value">
                  {localAiSetupPlan.embedding_model?.name ?? '-'}
                </span>
              </div>
              {localAiSetupDownloadItems.length ? (
                <div className="cn-settings__status-row">
                  <span className="cn-settings__label">{t('settings.ai.local.catalog_size')}</span>
                  <span className="cn-settings__value">
                    {formatStorageBytes(localAiSetupDownloadBytes)} ({localAiSetupDownloadItems.length})
                  </span>
                </div>
              ) : null}
            </div>
            {localAiGuidedProfiles.length ? (
              <>
                <div className="cn-settings__group-title cn-settings__group-title--subtle">
                  {t('settings.ai.local.profile')}
                </div>
                <div className="cn-settings__choice-grid cn-settings__choice-grid--setup-profiles">
                  {localAiGuidedProfiles.map((profile) => {
                    const isActive = localAiSelectedProfileId === profile.id;
                    const isRecommended = localAiRecommendedProfileId === profile.id;
                    return (
                      <button
                        key={profile.id}
                        className={`cn-settings__choice-card${isActive ? ' cn-settings__choice-card--active' : ''}`}
                        onClick={() => applyLocalAiConfigUpdate({
                          ...localAiConfig,
                          profile_mode: 'manual',
                          selected_profile: profile.id,
                        })}
                      >
                        <span className="cn-settings__choice-name">
                          {localAiProfileLabel(profile.id)}
                        </span>
                        <span className="cn-settings__hint">{localAiProfileDescription(profile.id)}</span>
                        <div className="cn-settings__badge-row">
                          <span className="cn-settings__badge">{profile.min_system_ram_gb} GB RAM</span>
                          {profile.recommended_vram_gb ? (
                            <span className="cn-settings__badge">{profile.recommended_vram_gb}+ GB VRAM</span>
                          ) : (
                            <span className="cn-settings__badge">CPU</span>
                          )}
                          {isRecommended ? (
                            <span className="cn-settings__badge cn-settings__badge--ok">
                              {t('settings.ai.local.recommended_badge')}
                            </span>
                          ) : null}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : null}
            {localAiSetupDownloadItems.length ? (
              <span className="cn-settings__hint cn-settings__hint--settings-summary">
                {localAiSetupDownloadItems.map((item) => item.label).join(' / ')}
              </span>
            ) : null}
            <div className="cn-settings__badge-row">
              <span className={`cn-settings__badge${localAiBenchmarkStatus.state === 'error' ? ' cn-settings__badge--danger' : ''}`}>
                {t(localAiBenchmarkRunStateKey(localAiBenchmarkStatus.state))}
              </span>
              {localAiBenchmarkBackendLabel ? (
                <span className="cn-settings__badge">{localAiBenchmarkBackendLabel}</span>
              ) : null}
              {localAiBenchmarkProgress ? (
                <span className="cn-settings__badge cn-settings__badge--subtle">{localAiBenchmarkProgress}</span>
              ) : null}
            </div>
            <div className="cn-settings__row cn-settings__row--wrap">
              <div className="cn-settings__stack">
                <span className="cn-settings__label">{t('settings.ai.local.setup_next_step')}</span>
                <span className="cn-settings__hint">
                  {localAiSetupActionLabel(localAiSetupCurrentAction)}
                </span>
                {localAiSetupSession?.message ? (
                  <span className="cn-settings__hint cn-settings__hint--settings-summary">
                    {localAiSetupSession.message}
                  </span>
                ) : null}
                {localAiSetupSession?.last_error ? (
                  <span className="cn-settings__hint cn-settings__hint--settings-summary">
                    {localAiSetupSession.last_error}
                  </span>
                ) : null}
              </div>
              <div className="cn-settings__actions">
                <button className="cn-settings__btn" onClick={() => void handleRefreshLocalAiDiagnostics()}>
                  <IconRefresh size={12} />
                  <span>{t('actions.refresh')}</span>
                </button>
                {localAiSetupSessionActive ? (
                  <button className="cn-settings__btn cn-settings__btn--danger" onClick={() => void handleCancelLocalAiSetup()}>
                    <span>{t('actions.cancel')}</span>
                  </button>
                ) : null}
                {!localAiSetupSessionActive && localAiSetupNeedsInstall && (localAiSetupCanAdvance || localAiSetupSessionCanResume) ? (
                  <button className="cn-settings__btn" onClick={() => void handleAdvanceLocalAiSetup()}>
                    <span>{localAiSetupActionLabel(localAiSetupCurrentAction)}</span>
                  </button>
                ) : null}
                {!localAiSetupNeedsInstall && localAiBenchmarkRunning ? (
                  <button className="cn-settings__btn cn-settings__btn--danger" onClick={() => void handleCancelLocalAiBenchmark()}>
                    <span>{t('settings.ai.local.cancel_benchmark')}</span>
                  </button>
                ) : null}
                {!localAiSetupNeedsInstall && !localAiBenchmarkRunning && localAiSetupNeedsCalibration ? (
                  <button className="cn-settings__btn" onClick={() => void handleRunLocalAiBenchmark()}>
                    <span>{t('settings.ai.local.run_benchmark')}</span>
                  </button>
                ) : null}
                <button
                  className={`cn-settings__btn${localAiShowAdvanced ? ' cn-settings__btn--active' : ''}`}
                  onClick={() => setLocalAiShowAdvanced((value) => !value)}
                >
                  <span>{localAiAdvancedLabel}</span>
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {localAiUsesLocalRuntime && localAiShowAdvanced ? (
          <div className="cn-settings__group cn-settings__group--panel">
            <div className="cn-settings__group-title">{t('settings.ai.local.runtime')}</div>
            <div className="cn-settings__badge-row">
              <span className="cn-settings__badge">
                {t(localAiEngineStatusKey(localAiStatus?.worker.status ?? 'missing'))}
              </span>
              <span className="cn-settings__badge">
                {localAiPreferredBackendLabel}
              </span>
              {localAiStatus?.config.crash_count_24h ? (
                <span className={`cn-settings__badge${localAiStatus.config.safe_mode ? ' cn-settings__badge--danger' : ''}`}>
                  {t('settings.ai.local.safe_mode_crash_count', {
                    count: localAiStatus.config.crash_count_24h,
                  })}
                </span>
              ) : null}
              <span className={`cn-settings__badge${hasBenchmarkResult(localAiStatus?.benchmark_cache ?? {
                state: 'not_run',
                cpu_tps: null,
                vulkan_tps: null,
                cuda_tps: null,
                best_backend: null,
                recommended_profile: null,
                generation_ok: null,
                vision_ok: null,
                timestamp: null,
                note: null,
              }) ? '' : ' cn-settings__badge--danger'}`}>
                {t(localAiBenchmarkStateKey(localAiStatus?.benchmark_cache.state ?? 'not_run'))}
              </span>
            </div>
            {localAiStatus ? (
              <>
                <div className="cn-settings__status-list">
                  <div className="cn-settings__status-row">
                    <span className="cn-settings__label">{t('settings.ai.local.system_ram')}</span>
                    <span className="cn-settings__value">{Math.max(1, Math.round(localAiStatus.hardware.system_ram_mb / 1024))} GB</span>
                  </div>
                  <div className="cn-settings__status-row">
                    <span className="cn-settings__label">{t('settings.ai.local.recommended_profile')}</span>
                    <span className="cn-settings__value">{localAiProfileLabel(localAiStatus.hardware.recommended_profile)}</span>
                  </div>
                  <div className="cn-settings__status-row">
                    <span className="cn-settings__label">{t('settings.ai.local.selected_profile')}</span>
                    <span className="cn-settings__value">{localAiProfileLabel(localAiSelectedProfileId)}</span>
                  </div>
                  {localAiStatus.worker.worker_path ? (
                    <div className="cn-settings__status-row">
                      <span className="cn-settings__label">{t('settings.ai.local.worker_path')}</span>
                      <span className="cn-settings__value cn-settings__value--mono">{localAiStatus.worker.worker_path}</span>
                    </div>
                  ) : null}
                  <div className="cn-settings__status-row">
                    <span className="cn-settings__label">{t('settings.ai.local.runtime_path')}</span>
                    <span className="cn-settings__value cn-settings__value--mono">
                      {localAiStatus.worker.runtime_path ?? t('settings.ai.local.runtime_missing')}
                    </span>
                  </div>
                </div>
                <span className="cn-settings__hint cn-settings__hint--settings-summary">
                  {localAiStatus.hardware.benchmark_reason}
                </span>
                <div className="cn-settings__device-list">
                  {LOCAL_AI_LANES.map((lane) => {
                    const laneStatus = localAiStatus.runtime[lane];
                    const lanePath = localAiModelPaths[lane];
                    const isLaneBusy = localAiBusyLane === lane;
                    const laneHasProcess = laneStatus.pid !== null;
                    const laneCanPing =
                      laneHasProcess
                      || laneStatus.state === 'starting'
                      || laneStatus.state === 'ready';
                    const laneCanStart =
                      !laneHasProcess
                      && laneStatus.state !== 'starting'
                      && laneStatus.state !== 'ready';
                    const laneCanStop =
                      laneHasProcess
                      || laneStatus.state === 'starting'
                      || laneStatus.current_job_id !== null;
                    return (
                      <div key={lane} className="cn-settings__device-item cn-settings__lane-card">
                        <div className="cn-settings__row cn-settings__row--wrap">
                          <span className="cn-settings__label">
                            {t(localAiLaneLabelKey(lane), { defaultValue: lane.toUpperCase() })}
                          </span>
                          <div className="cn-settings__badge-row">
                            <span className={`cn-settings__badge${laneStatus.state === 'error' ? ' cn-settings__badge--danger' : ''}`}>
                              {t(localAiRuntimeStateKey(laneStatus.state), { defaultValue: laneStatus.state.toUpperCase() })}
                            </span>
                            {laneStatus.backend ? (
                              <span className="cn-settings__badge">{laneStatus.backend.toUpperCase()}</span>
                            ) : null}
                            {laneStatus.model_loaded ? (
                              <span className="cn-settings__badge">{t('settings.ai.local.model_loaded')}</span>
                            ) : null}
                          </div>
                        </div>
                        <div className="cn-settings__group">
                          <span className="cn-settings__label">{t('settings.ai.local.model_path')}</span>
                          <div className="cn-settings__model-actions">
                            <input
                              className="cn-settings__input cn-settings__input--mono"
                              value={lanePath}
                              onChange={(event) =>
                                setLocalAiModelPaths((prev) => ({
                                  ...prev,
                                  [lane]: event.target.value,
                                }))
                              }
                              placeholder={t('settings.ai.local.model_path_placeholder')}
                            />
                            <button
                              className="cn-settings__btn"
                              onClick={() => handlePickLocalAiModel(lane)}
                              disabled={isLaneBusy}
                            >
                              <span>{t('settings.ai.local.browse_model')}</span>
                            </button>
                            <button
                              className="cn-settings__btn"
                              onClick={() => void handleLoadLocalAiModel(lane)}
                              disabled={isLaneBusy}
                            >
                              <span>{t('settings.ai.local.load_model')}</span>
                            </button>
                            <button
                              className="cn-settings__btn"
                              onClick={() => void handleUnloadLocalAiModel(lane)}
                              disabled={isLaneBusy || !laneStatus.model_loaded}
                            >
                              <span>{t('settings.ai.local.unload_model')}</span>
                            </button>
                          </div>
                        </div>
                        <div className="cn-settings__actions">
                          <button
                            className="cn-settings__btn"
                            onClick={() => handleLocalAiLaneAction(lane, 'start')}
                            disabled={isLaneBusy || !laneCanStart}
                          >
                            <span>{t('settings.ai.local.start_lane')}</span>
                          </button>
                          <button
                            className="cn-settings__btn"
                            onClick={() => handleLocalAiLaneAction(lane, 'ping')}
                            disabled={isLaneBusy || !laneCanPing}
                          >
                            <span>{t('settings.ai.local.ping_lane')}</span>
                          </button>
                          <button
                            className="cn-settings__btn"
                            onClick={() => handleLocalAiLaneAction(lane, 'stop')}
                            disabled={isLaneBusy || !laneCanStop}
                          >
                            <span>{t('settings.ai.local.stop_lane')}</span>
                          </button>
                          {laneStatus.current_job_id ? (
                            <button
                              className="cn-settings__btn cn-settings__btn--danger"
                              onClick={() => void handleCancelLocalAiLaneJob(lane)}
                              disabled={isLaneBusy}
                            >
                              <span>{t('settings.ai.local.cancel_job')}</span>
                            </button>
                          ) : null}
                        </div>
                        <div className="cn-settings__status-list">
                          <div className="cn-settings__status-row">
                            <span className="cn-settings__label">{t('settings.ai.local.pid')}</span>
                            <span className="cn-settings__value">{laneStatus.pid ?? '-'}</span>
                          </div>
                          <div className="cn-settings__status-row">
                            <span className="cn-settings__label">{t('settings.ai.local.protocol_version')}</span>
                            <span className="cn-settings__value">{laneStatus.protocol_version ?? '-'}</span>
                          </div>
                          <div className="cn-settings__status-row">
                            <span className="cn-settings__label">{t('settings.ai.local.worker_version')}</span>
                            <span className="cn-settings__value cn-settings__value--mono">{laneStatus.worker_version ?? '-'}</span>
                          </div>
                          <div className="cn-settings__status-row">
                            <span className="cn-settings__label">{t('settings.ai.local.capabilities')}</span>
                            <span className="cn-settings__value">{laneStatus.capabilities.join(', ') || '-'}</span>
                          </div>
                          <div className="cn-settings__status-row">
                            <span className="cn-settings__label">{t('settings.ai.local.backends')}</span>
                            <span className="cn-settings__value">{laneStatus.backends.join(', ') || '-'}</span>
                          </div>
                          <div className="cn-settings__status-row">
                            <span className="cn-settings__label">{t('settings.ai.local.loaded_model_path')}</span>
                            <span className="cn-settings__value cn-settings__value--mono">
                              {laneStatus.loaded_model_path ?? '-'}
                            </span>
                          </div>
                          <div className="cn-settings__status-row">
                            <span className="cn-settings__label">{t('settings.ai.local.current_job')}</span>
                            <span className="cn-settings__value cn-settings__value--mono">{laneStatus.current_job_id ?? '-'}</span>
                          </div>
                          <div className="cn-settings__status-row">
                            <span className="cn-settings__label">{t('settings.ai.local.memory_usage')}</span>
                            <span className="cn-settings__value">
                              {laneStatus.memory_mb ? `${Math.max(1, Math.round(laneStatus.memory_mb / 1024))} GB` : '-'}
                            </span>
                          </div>
                          {laneStatus.last_error ? (
                            <div className="cn-settings__status-row">
                              <span className="cn-settings__label">{t('settings.ai.local.last_error')}</span>
                              <span className="cn-settings__value cn-settings__value--mono">{laneStatus.last_error}</span>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {localAiStatus.hardware.gpu_adapters.length > 0 ? (
                  <div className="cn-settings__device-list">
                    {localAiStatus.hardware.gpu_adapters.map((adapter) => (
                      <div key={`${adapter.vendor}-${adapter.name}`} className="cn-settings__device-item">
                        <div className="cn-settings__row cn-settings__row--wrap">
                          <span className="cn-settings__label">{adapter.name}</span>
                          <div className="cn-settings__badge-row">
                            <span className="cn-settings__badge">{adapter.vendor.toUpperCase()}</span>
                            {adapter.dedicated_vram_mb ? (
                              <span className="cn-settings__badge">
                                {Math.max(1, Math.round(adapter.dedicated_vram_mb / 1024))} GB VRAM
                              </span>
                            ) : null}
                            <span className="cn-settings__badge">
                              {adapter.backend_candidates.join(' / ').toUpperCase()}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <span className="cn-settings__hint">{t('settings.ai.local.no_gpu')}</span>
                )}
              </>
            ) : (
              <span className="cn-settings__hint">{t('status.loading')}</span>
            )}
          </div>
        ) : null}
      </div>

      {localAiUsesLocalRuntime && localAiShowQueue ? (
        <div className="cn-settings__group cn-settings__group--panel">
          <div className="cn-settings__group-title">{t('settings.ai.local.queue_title')}</div>
          <span className="cn-settings__hint cn-settings__hint--settings-summary">
            {t('settings.ai.local.queue_desc')}
          </span>
          <div className="cn-settings__badge-row">
            <span className="cn-settings__badge">
              {t('settings.ai.local.queue_pending')}: {localAiQueueStatus?.pending_count ?? 0}
            </span>
            <span className={`cn-settings__badge${localAiQueueStatus?.idle_ready ? ' cn-settings__badge--ok' : ''}`}>
              {t(localAiQueueStatus?.idle_ready ? 'settings.ai.local.queue_idle_ready' : 'settings.ai.local.queue_waiting_for_idle')}
            </span>
            <span className="cn-settings__badge cn-settings__badge--subtle">
              {localAiQueueStatus?.running
                ? t('settings.ai.local.current_job')
                : t('settings.ai.local.queue_running_none')}
            </span>
          </div>
          {localAiQueueStatus?.running ? (
            <div className="cn-settings__device-item cn-settings__queue-item">
              <div className="cn-settings__row cn-settings__row--wrap">
                <span className="cn-settings__choice-name">
                  {localAiQueueJobKindLabel(localAiQueueStatus.running.kind)}
                </span>
                <div className="cn-settings__badge-row">
                  <span className="cn-settings__badge">
                    {t(localAiQueuePriorityKey(localAiQueueStatus.running.priority))}
                  </span>
                  <span className="cn-settings__badge cn-settings__badge--ok">
                    {t('settings.ai.local.current_job')}
                  </span>
                  {localAiQueueStatus.running.retry_count > 0 ? (
                    <span className="cn-settings__badge cn-settings__badge--subtle">
                      {t('settings.ai.local.queue_attempt', {
                        current: localAiQueueStatus.running.retry_count,
                        total: localAiQueueStatus.running.max_retries,
                      })}
                    </span>
                  ) : null}
                  {localAiQueueStatus.running.last_error_type ? (
                    <span className="cn-settings__badge cn-settings__badge--danger">
                      {localAiQueueErrorTypeLabel(localAiQueueStatus.running.last_error_type)}
                    </span>
                  ) : null}
                </div>
              </div>
              <span className="cn-settings__value cn-settings__value--mono">{localAiQueueStatus.running.clip_id}</span>
              {(localAiQueueStatus.running.next_retry_at || localAiQueueStatus.running.last_error_message) ? (
                <div className="cn-settings__queue-meta">
                  {localAiQueueStatus.running.next_retry_at ? (
                    <span className="cn-settings__queue-caption">
                      {t('settings.ai.local.queue_next_retry')}: {formatLocalAiTimestamp(localAiQueueStatus.running.next_retry_at)}
                    </span>
                  ) : null}
                  {localAiQueueStatus.running.last_error_message ? (
                    <span className="cn-settings__queue-caption cn-settings__hint--mono">
                      {t('settings.ai.local.queue_last_error')}: {localAiQueueStatus.running.last_error_message}
                    </span>
                  ) : null}
                </div>
              ) : null}
              <div className="cn-settings__actions">
                <button
                  className="cn-settings__btn cn-settings__btn--danger"
                  onClick={() => void handleCancelLocalAiQueueJob(localAiQueueStatus.running!.id)}
                >
                  <span>{t('actions.cancel')}</span>
                </button>
              </div>
            </div>
          ) : null}
          {localAiQueuePreview.length ? (
            <div className="cn-settings__device-list">
              {localAiQueuePreview.map((job) => (
                <div key={job.id} className="cn-settings__device-item cn-settings__queue-item">
                  <div className="cn-settings__row cn-settings__row--wrap">
                    <span className="cn-settings__choice-name">{localAiQueueJobKindLabel(job.kind)}</span>
                    <div className="cn-settings__badge-row">
                      <span className="cn-settings__badge">{t(localAiQueuePriorityKey(job.priority))}</span>
                      {job.retry_count > 0 ? (
                        <span className="cn-settings__badge cn-settings__badge--subtle">
                          {t('settings.ai.local.queue_attempt', {
                            current: job.retry_count,
                            total: job.max_retries,
                          })}
                        </span>
                      ) : null}
                      {job.last_error_type ? (
                        <span className="cn-settings__badge cn-settings__badge--danger">
                          {localAiQueueErrorTypeLabel(job.last_error_type)}
                        </span>
                      ) : null}
                      {job.next_retry_at ? (
                        <span className="cn-settings__badge cn-settings__badge--subtle">
                          {t('settings.ai.local.queue_next_retry')}: {formatLocalAiTimestamp(job.next_retry_at)}
                        </span>
                      ) : null}
                      {job.requires_idle && !localAiQueueStatus?.idle_ready && !job.next_retry_at ? (
                        <span className="cn-settings__badge cn-settings__badge--subtle">
                          {t('settings.ai.local.queue_waiting_for_idle')}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <span className="cn-settings__value cn-settings__value--mono">{job.clip_id}</span>
                  {job.last_error_message ? (
                    <span className="cn-settings__queue-caption cn-settings__hint--mono">
                      {t('settings.ai.local.queue_last_error')}: {job.last_error_message}
                    </span>
                  ) : null}
                  <div className="cn-settings__actions">
                    <button
                      className="cn-settings__btn cn-settings__btn--danger"
                      onClick={() => void handleCancelLocalAiQueueJob(job.id)}
                    >
                      <span>{t('actions.cancel')}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <span className="cn-settings__hint">{t('settings.ai.local.queue_empty')}</span>
          )}
          {(localAiQueueStatus?.running || localAiQueueStatus?.pending_count) ? (
            <div className="cn-settings__actions">
              <button className="cn-settings__btn cn-settings__btn--danger" onClick={() => void handleClearLocalAiQueue()}>
                <span>{localAiQueueStatus?.running ? t('actions.clear') : t('settings.ai.local.queue_clear_pending')}</span>
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {localAiUsesLocalRuntime && localAiShowAdvanced ? (
        <div className="cn-settings__group cn-settings__group--panel">
          <div className="cn-settings__group-title">{t('settings.ai.local.profile')}</div>
          <div className="cn-settings__actions">
            <button
              className={`cn-settings__btn${localAiConfig.profile_mode === 'auto' ? ' cn-settings__btn--active' : ''}`}
              onClick={() => applyLocalAiConfigUpdate({
                ...localAiConfig,
                profile_mode: 'auto',
                selected_profile: null,
              })}
            >
              <span>{t('settings.ai.local.auto_profile')}</span>
            </button>
            <button
              className={`cn-settings__btn${localAiConfig.profile_mode === 'manual' ? ' cn-settings__btn--active' : ''}`}
              onClick={() => applyLocalAiConfigUpdate({
                ...localAiConfig,
                profile_mode: 'manual',
                selected_profile: localAiConfig.selected_profile ?? localAiStatus?.hardware.recommended_profile ?? 'baseline_6gb',
              })}
            >
              <span>{t('settings.ai.local.manual_profile')}</span>
            </button>
            <button className="cn-settings__btn" onClick={handleClearLocalAiBenchmark}>
              <span>{t('settings.ai.local.clear_benchmark')}</span>
            </button>
            <button className="cn-settings__btn" onClick={handleSaveLocalAi}>
              <span>{t('settings.ai.local.save')}</span>
            </button>
          </div>
          {localAiNotice ? <span className="cn-settings__badge">{localAiNotice}</span> : null}
          {localAiError ? <span className="cn-settings__badge cn-settings__badge--danger">{localAiError}</span> : null}
          <div className="cn-settings__badge-row">
            <span className={`cn-settings__badge${localAiBenchmarkStatus.state === 'error' ? ' cn-settings__badge--danger' : ''}`}>
              {t(localAiBenchmarkRunStateKey(localAiBenchmarkStatus.state))}
            </span>
            {localAiBenchmarkBackendLabel ? (
              <span className="cn-settings__badge">{localAiBenchmarkBackendLabel}</span>
            ) : null}
            {localAiBenchmarkProgress ? (
              <span className="cn-settings__badge cn-settings__badge--subtle">{localAiBenchmarkProgress}</span>
            ) : null}
            {localAiBenchmarkStatus.completed_backends.length ? (
              <span className="cn-settings__badge cn-settings__badge--subtle">
                {localAiBenchmarkStatus.completed_backends.join(' / ').toUpperCase()}
              </span>
            ) : null}
          </div>
          {localAiBenchmarkStatus.state !== 'idle' ? (
            <div className="cn-settings__status-list">
              <div className="cn-settings__status-row">
                <span className="cn-settings__label">{t('settings.ai.local.benchmark_phase_label')}</span>
                <span className="cn-settings__value">{t(localAiBenchmarkPhaseKey(localAiBenchmarkStatus.phase))}</span>
              </div>
              {localAiBenchmarkStatus.generation_model_path ? (
                <div className="cn-settings__status-row">
                  <span className="cn-settings__label">{t('settings.ai.local.generation_model')}</span>
                  <span className="cn-settings__value cn-settings__value--mono">{localAiBenchmarkStatus.generation_model_path}</span>
                </div>
              ) : null}
              {localAiBenchmarkStatus.embedding_model_path ? (
                <div className="cn-settings__status-row">
                  <span className="cn-settings__label">{t('settings.ai.local.embedding_model')}</span>
                  <span className="cn-settings__value cn-settings__value--mono">{localAiBenchmarkStatus.embedding_model_path}</span>
                </div>
              ) : null}
              {localAiBenchmarkStatus.error ? (
                <div className="cn-settings__status-row">
                  <span className="cn-settings__label">{t('settings.ai.local.last_error')}</span>
                  <span className="cn-settings__value cn-settings__value--mono">{localAiBenchmarkStatus.error}</span>
                </div>
              ) : null}
            </div>
          ) : null}
          <div className="cn-settings__choice-grid cn-settings__choice-grid--profiles">
            {localAiStatus?.profiles.map((profile) => {
              const isActive = localAiSelectedProfileId === profile.id;
              const isRecommended = localAiStatus.hardware.recommended_profile === profile.id;
              return (
                <button
                  key={profile.id}
                  className={`cn-settings__choice-card${isActive ? ' cn-settings__choice-card--active' : ''}`}
                  onClick={() => applyLocalAiConfigUpdate({
                    ...localAiConfig,
                    profile_mode: 'manual',
                    selected_profile: profile.id,
                  })}
                >
                  <span className="cn-settings__choice-name">
                    {localAiProfileLabel(profile.id)}
                  </span>
                  <span className="cn-settings__hint">{localAiProfileDescription(profile.id)}</span>
                  <div className="cn-settings__badge-row">
                    <span className="cn-settings__badge">{profile.min_system_ram_gb} GB RAM</span>
                    {profile.recommended_vram_gb ? (
                      <span className="cn-settings__badge">{profile.recommended_vram_gb}+ GB VRAM</span>
                    ) : (
                      <span className="cn-settings__badge">CPU</span>
                    )}
                    {isRecommended ? (
                      <span className="cn-settings__badge">{t('settings.ai.local.recommended_badge')}</span>
                    ) : null}
                  </div>
                  <div className="cn-settings__stack">
                    <span className="cn-settings__hint">
                      {t('settings.ai.local.generation_model')}: {profile.generation_default_model ?? '-'}
                    </span>
                    <span className="cn-settings__hint">
                      {t('settings.ai.local.embedding_model')}: {profile.embedding_default_model}
                    </span>
                    {profile.ocr_default_model ? (
                      <span className="cn-settings__hint">
                        {t('settings.ai.local.ocr_model')}: {profile.ocr_default_model}
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
          {localAiSelectedProfile ? (
            <div className="cn-settings__status-list">
              <div className="cn-settings__status-row">
                <span className="cn-settings__label">{t('settings.ai.local.generation_model')}</span>
                <span className="cn-settings__value">{localAiSelectedProfile.generation_default_model ?? '-'}</span>
              </div>
              <div className="cn-settings__status-row">
                <span className="cn-settings__label">{t('settings.ai.local.embedding_model')}</span>
                <span className="cn-settings__value">{localAiSelectedProfile.embedding_default_model}</span>
              </div>
              <div className="cn-settings__status-row">
                <span className="cn-settings__label">{t('settings.ai.local.ocr_model')}</span>
                <span className="cn-settings__value">{localAiSelectedProfile.ocr_default_model ?? '-'}</span>
              </div>
            </div>
          ) : null}
          <div className="cn-settings__panel-grid cn-settings__panel-grid--two">
            <div className="cn-settings__row">
              <div className="cn-settings__stack">
                <span className="cn-settings__label">{t('settings.ai.local.keep_embedding_warm')}</span>
                <span className="cn-settings__hint cn-settings__hint--micro">
                  {t('settings.ai.local.keep_embedding_warm_hint')}
                </span>
              </div>
              <button
                className={`cn-settings__toggle${localAiConfig.keep_embedding_warm ? ' cn-settings__toggle--on' : ''}`}
                onClick={() => applyLocalAiConfigUpdate({
                  ...localAiConfig,
                  keep_embedding_warm: !localAiConfig.keep_embedding_warm,
                })}
              >
                <div className="cn-settings__toggle-dot" />
              </button>
            </div>
            <div className="cn-settings__row">
              <div className="cn-settings__stack">
                <span className="cn-settings__label">{t('settings.ai.local.keep_generation_warm')}</span>
                <span className="cn-settings__hint cn-settings__hint--micro">
                  {t('settings.ai.local.keep_generation_warm_hint')}
                </span>
              </div>
              <button
                className={`cn-settings__toggle${localAiConfig.keep_generation_warm ? ' cn-settings__toggle--on' : ''}`}
                onClick={() => applyLocalAiConfigUpdate({
                  ...localAiConfig,
                  keep_generation_warm: !localAiConfig.keep_generation_warm,
                })}
              >
                <div className="cn-settings__toggle-dot" />
              </button>
            </div>
            <div className="cn-settings__row">
              <span className="cn-settings__label">{t('settings.ai.local.enable_vision_lane')}</span>
              <button
                className={`cn-settings__toggle${localAiConfig.enable_vision_lane ? ' cn-settings__toggle--on' : ''}`}
                onClick={() => applyLocalAiConfigUpdate({
                  ...localAiConfig,
                  enable_vision_lane: !localAiConfig.enable_vision_lane,
                })}
              >
                <div className="cn-settings__toggle-dot" />
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {localAiUsesLocalRuntime && !localAiSetupPlan ? (
        <div className="cn-settings__group cn-settings__group--panel">
          <div className="cn-settings__group-title">{t('settings.ai.local.runtime')}</div>
          <span className="cn-settings__hint cn-settings__hint--settings-summary">
            {aiSummaryText}
          </span>
          <div className="cn-settings__status-list">
            <div className="cn-settings__status-row">
              <span className="cn-settings__label">{t('settings.ai.local.selected_profile')}</span>
              <span className="cn-settings__value">{localAiProfileLabel(localAiSelectedProfileId)}</span>
            </div>
            <div className="cn-settings__status-row">
              <span className="cn-settings__label">{t('settings.ai.local.runtime')}</span>
              <span className="cn-settings__value">
                {localAiStatus?.worker.runtime_path ? t('settings.ai.local.setup_ready') : t('settings.ai.local.setup_missing')}
              </span>
            </div>
            <div className="cn-settings__status-row">
              <span className="cn-settings__label">{t('settings.ai.local.catalog_size')}</span>
              <span className="cn-settings__value">
                {localAiSetupDownloadItems.length
                  ? `${formatStorageBytes(localAiSetupDownloadBytes)} (${localAiSetupDownloadItems.length})`
                  : '-'}
              </span>
            </div>
          </div>
          <div className="cn-settings__badge-row">
            <span className={`cn-settings__badge${localAiBenchmarkStatus.state === 'error' ? ' cn-settings__badge--danger' : ''}`}>
              {t(localAiBenchmarkRunStateKey(localAiBenchmarkStatus.state))}
            </span>
            {localAiBenchmarkBackendLabel ? (
              <span className="cn-settings__badge">{localAiBenchmarkBackendLabel}</span>
            ) : null}
            {localAiBenchmarkProgress ? (
              <span className="cn-settings__badge cn-settings__badge--subtle">{localAiBenchmarkProgress}</span>
            ) : null}
          </div>
          <div className="cn-settings__actions">
            <button className="cn-settings__btn" onClick={() => void handleRefreshLocalAiDiagnostics()}>
              <IconRefresh size={12} />
              <span>{t('actions.refresh')}</span>
            </button>
            <button
              className="cn-settings__btn"
              onClick={() => void handleRunLocalAiBenchmark()}
              disabled={localAiBenchmarkRunning}
            >
              <span>{t('settings.ai.local.run_benchmark')}</span>
            </button>
            <button
              className="cn-settings__btn cn-settings__btn--danger"
              onClick={() => void handleCancelLocalAiBenchmark()}
              disabled={!localAiBenchmarkRunning}
            >
              <span>{t('settings.ai.local.cancel_benchmark')}</span>
            </button>
          </div>
        </div>
      ) : null}

      {localAiUsesLocalRuntime && localAiShowAdvanced ? (
        <div className="cn-settings__group cn-settings__group--panel">
          <div className="cn-settings__group-title">{t('settings.ai.local.runtime_catalog_title')}</div>
          <span className="cn-settings__hint cn-settings__hint--settings-summary">
            {t('settings.ai.local.runtime_catalog_desc')}
          </span>
          <div className="cn-settings__status-list">
            <div className="cn-settings__status-row">
              <span className="cn-settings__label">{t('settings.ai.local.catalog_storage')}</span>
              <span className="cn-settings__value cn-settings__value--mono">
                {localAiRuntimeCatalog?.storage_dir ?? '-'}
              </span>
            </div>
            <div className="cn-settings__status-row">
              <span className="cn-settings__label">{t('settings.ai.local.runtime_path')}</span>
              <span className="cn-settings__value cn-settings__value--mono">
                {localAiRuntimeCatalog?.active_server_path ?? t('settings.ai.local.runtime_missing')}
              </span>
            </div>
            <div className="cn-settings__status-row">
              <span className="cn-settings__label">{t('settings.ai.local.catalog_progress')}</span>
              <div className="cn-settings__badge-row">
                <span className={`cn-settings__badge${localAiRuntimeCatalog?.download.state === 'error' ? ' cn-settings__badge--danger' : ''}`}>
                  {t(localAiRuntimeDownloadStateKey(localAiRuntimeCatalog?.download.state ?? 'idle'))}
                </span>
                {localAiRuntimeCatalog?.download.runtime_id ? (
                  <span className="cn-settings__badge cn-settings__badge--subtle">
                    {localAiRuntimeCatalog.download.runtime_id}
                  </span>
                ) : null}
                {localAiRuntimeCatalog?.download.archive_id ? (
                  <span className="cn-settings__badge cn-settings__badge--subtle">
                    {localAiRuntimeCatalog.download.archive_id}
                  </span>
                ) : null}
                {localAiRuntimeCatalog?.download.progress !== null && localAiRuntimeCatalog?.download.progress !== undefined ? (
                  <span className="cn-settings__badge">
                    {Math.round(localAiRuntimeCatalog.download.progress * 100)}%
                  </span>
                ) : null}
              </div>
            </div>
          </div>
          {localAiRuntimeCatalog?.download.error ? (
            <span className="cn-settings__badge cn-settings__badge--danger">
              {localAiRuntimeCatalog.download.error}
            </span>
          ) : null}
          {localAiRuntimeCatalog?.runtimes.length ? (
            <div className="cn-settings__catalog-grid">
              {localAiRuntimeCatalog.runtimes.map((runtime) => {
                const totalRuntimeBytes = runtime.archives.reduce((sum, archive) => sum + archive.size_bytes, 0);
                const isDownloading = localAiRuntimeCatalog.download.runtime_id === runtime.id
                  && ['downloading', 'verifying', 'extracting'].includes(localAiRuntimeCatalog.download.state);
                return (
                  <div key={runtime.id} className="cn-settings__catalog-card">
                    <div className="cn-settings__row cn-settings__row--wrap">
                      <div className="cn-settings__stack">
                        <span className="cn-settings__choice-name">{runtime.label}</span>
                        <span className="cn-settings__hint">{runtime.description}</span>
                      </div>
                      <div className="cn-settings__badge-row">
                        <span className={`cn-settings__badge${runtime.active ? ' cn-settings__badge--ok' : ''}`}>
                          {t(localAiRuntimeInstallStateKey(runtime.state))}
                        </span>
                        <span className="cn-settings__badge">
                          {t(localAiRuntimeBackendKey(runtime.backend))}
                        </span>
                        {runtime.active ? (
                          <span className="cn-settings__badge cn-settings__badge--ok">
                            {t('settings.ai.local.runtime_active_badge')}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <div className="cn-settings__badge-row">
                      <span className="cn-settings__badge">
                        {t('settings.ai.local.catalog_size')}: {formatStorageBytes(totalRuntimeBytes)}
                      </span>
                      <span className="cn-settings__badge">
                        {t('settings.ai.local.catalog_min_ram')}: {runtime.min_system_ram_gb} GB
                      </span>
                      {runtime.min_vram_gb ? (
                        <span className="cn-settings__badge">
                          {t('settings.ai.local.catalog_min_vram')}: {runtime.min_vram_gb}+ GB
                        </span>
                      ) : null}
                    </div>
                    <div className="cn-settings__badge-row">
                      {runtime.recommended_profiles.map((profileId) => (
                        <span key={`${runtime.id}-${profileId}`} className="cn-settings__badge cn-settings__badge--subtle">
                          {localAiProfileLabel(profileId)}
                        </span>
                      ))}
                    </div>
                    {runtime.server_path ? (
                      <div className="cn-settings__status-list">
                        <div className="cn-settings__status-row">
                          <span className="cn-settings__label">{t('settings.ai.local.runtime_path')}</span>
                          <span className="cn-settings__value cn-settings__value--mono">{runtime.server_path}</span>
                        </div>
                      </div>
                    ) : null}
                    {isDownloading ? (
                      <span className="cn-settings__hint">
                        {t('settings.ai.local.catalog_progress')}: {formatStorageBytes(localAiRuntimeCatalog.download.received_bytes)}
                        {localAiRuntimeCatalog.download.total_bytes ? ` / ${formatStorageBytes(localAiRuntimeCatalog.download.total_bytes)}` : ''}
                      </span>
                    ) : null}
                    <div className="cn-settings__actions">
                      {!isDownloading && runtime.state === 'not_installed' ? (
                        <button
                          className="cn-settings__btn"
                          onClick={() => void handleDownloadLocalAiRuntime(runtime)}
                          disabled={localAiAnyDownloadBusy}
                        >
                          <span>{t('settings.ai.local.catalog_download')}</span>
                        </button>
                      ) : null}
                      {isDownloading ? (
                        <button className="cn-settings__btn cn-settings__btn--danger" onClick={() => void handleCancelLocalAiRuntimeDownload()}>
                          <span>{t('settings.ai.local.catalog_cancel')}</span>
                        </button>
                      ) : null}
                      {runtime.installed && !runtime.active ? (
                        <button className="cn-settings__btn" onClick={() => void handleActivateLocalAiRuntime(runtime)}>
                          <span>{t('settings.ai.local.runtime_activate')}</span>
                        </button>
                      ) : null}
                      {runtime.installed ? (
                        <button className="cn-settings__btn cn-settings__btn--danger" onClick={() => void handleDeleteLocalAiRuntime(runtime)}>
                          <span>{t('settings.ai.local.catalog_delete')}</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <span className="cn-settings__hint">{t('settings.ai.local.catalog_no_models')}</span>
          )}
        </div>
      ) : null}

      {localAiUsesLocalRuntime ? (
        <div className="cn-settings__group cn-settings__group--panel">
          <div className="cn-settings__group-title">{t('settings.ai.local.model_catalog_title')}</div>
          <span className="cn-settings__hint cn-settings__hint--settings-summary">
            {t('settings.ai.local.model_catalog_desc')}
          </span>
          <div className="cn-settings__status-list">
            <div className="cn-settings__status-row">
              <span className="cn-settings__label">{t('settings.ai.local.catalog_storage')}</span>
              <span className="cn-settings__value cn-settings__value--mono">
                {localAiCatalog?.storage_dir ?? '-'}
              </span>
            </div>
            <div className="cn-settings__status-row">
              <span className="cn-settings__label">{t('settings.ai.local.catalog_progress')}</span>
              <div className="cn-settings__badge-row">
                <span className={`cn-settings__badge${localAiCatalog?.download.state === 'error' ? ' cn-settings__badge--danger' : ''}`}>
                  {t(localAiDownloadStateKey(localAiCatalog?.download.state ?? 'idle'))}
                </span>
                {localAiCatalog?.download.model_id ? (
                  <span className="cn-settings__badge cn-settings__badge--subtle">
                    {localAiCatalog.download.model_id}
                  </span>
                ) : null}
                {localAiCatalog?.download.progress !== null && localAiCatalog?.download.progress !== undefined ? (
                  <span className="cn-settings__badge">
                    {Math.round(localAiCatalog.download.progress * 100)}%
                  </span>
                ) : null}
              </div>
            </div>
          </div>
          {localAiCatalog?.download.error ? (
            <span className="cn-settings__badge cn-settings__badge--danger">
              {localAiCatalog.download.error}
            </span>
          ) : null}
          {localAiCatalog?.models.length ? (
            <div className="cn-settings__catalog-list">
              {localAiCatalog.models.map((model) => {
                const isDownloading = localAiCatalog.download.model_id === model.id
                  && ['downloading', 'verifying'].includes(localAiCatalog.download.state);
                const canUseInstalled = Boolean(model.installed_path && model.lane !== 'vision');
                const activeLaneModelId = model.lane === 'vision' ? null : localAiActiveModelIds[model.lane];
                const isActiveModel = activeLaneModelId === model.id;
                const hasLaneOverride = model.lane === 'vision'
                  ? false
                  : (model.lane === 'generation'
                    ? Boolean(localAiConfig.selected_generation_model_id)
                    : Boolean(localAiConfig.selected_embedding_model_id));
                const laneHasDifferentActiveModel = Boolean(activeLaneModelId && activeLaneModelId !== model.id);
                const isExpanded = expandedCatalogCards.has(model.id) || isDownloading;
                const toggleExpand = () => {
                  setExpandedCatalogCards((prev) => {
                    const next = new Set(prev);
                    if (next.has(model.id)) {
                      next.delete(model.id);
                    } else {
                      next.add(model.id);
                    }
                    return next;
                  });
                };
                return (
                  <div key={model.id} className={`cn-settings__catalog-card${isExpanded ? ' cn-settings__catalog-card--open' : ''}`}>
                    <div className="cn-settings__catalog-card-header" onClick={toggleExpand}>
                      <div className="cn-settings__row cn-settings__row--wrap">
                        <span className="cn-settings__choice-name">{model.name}</span>
                        <span className="cn-settings__hint">{model.variant}</span>
                        <span className="cn-settings__hint">{formatStorageBytes(model.size_bytes)}</span>
                      </div>
                      <div className="cn-settings__badge-row">
                        <span className={`cn-settings__badge${model.state === 'revoked' ? ' cn-settings__badge--danger' : ''}`}>
                          {t(localAiModelStateKey(model.state))}
                        </span>
                        {isActiveModel ? (
                          <span className="cn-settings__badge cn-settings__badge--ok">
                            {t('settings.ai.local.catalog_active_badge')}
                          </span>
                        ) : null}
                        {isDownloading ? (
                          <span className="cn-settings__badge">
                            {Math.round((localAiCatalog.download.progress ?? 0) * 100)}%
                          </span>
                        ) : null}
                      </div>
                      <span className="cn-settings__catalog-card-chevron">{isExpanded ? '▲' : '▼'}</span>
                    </div>
                    {isExpanded ? (
                      <div className="cn-settings__catalog-card-body">
                        <div className="cn-settings__badge-row">
                          <span className="cn-settings__badge">
                            {t('settings.ai.local.catalog_lane')}: {localAiModelLaneLabel(model.lane)}
                          </span>
                          {model.mmproj_file_name ? (
                            <span className="cn-settings__badge cn-settings__badge--ok">
                              + OCR / Vision
                            </span>
                          ) : null}
                          <span className="cn-settings__badge">
                            {t('settings.ai.local.catalog_license')}: {model.license_name}
                          </span>
                          <span className="cn-settings__badge">
                            {t('settings.ai.local.catalog_min_ram')}: {model.min_system_ram_gb} GB
                          </span>
                          {model.min_vram_gb ? (
                            <span className="cn-settings__badge">
                              {t('settings.ai.local.catalog_min_vram')}: {model.min_vram_gb}+ GB
                            </span>
                          ) : null}
                        </div>
                        <div className="cn-settings__badge-row">
                          {model.recommended_profiles.map((profileId) => (
                            <span key={`${model.id}-${profileId}`} className="cn-settings__badge cn-settings__badge--subtle">
                              {localAiProfileLabel(profileId)}
                            </span>
                          ))}
                        </div>
                        {model.installed_path ? (
                          <div className="cn-settings__status-list">
                            <div className="cn-settings__status-row">
                              <span className="cn-settings__label">{t('settings.ai.local.loaded_model_path')}</span>
                              <span className="cn-settings__value cn-settings__value--mono">{model.installed_path}</span>
                            </div>
                          </div>
                        ) : null}
                        {isDownloading ? (
                          <span className="cn-settings__hint">
                            {t('settings.ai.local.catalog_progress')}: {formatStorageBytes(localAiCatalog.download.received_bytes)}
                            {localAiCatalog.download.total_bytes ? ` / ${formatStorageBytes(localAiCatalog.download.total_bytes)}` : ''}
                          </span>
                        ) : null}
                        <div className="cn-settings__actions">
                          {!isDownloading && model.state === 'not_downloaded' ? (
                            <button
                              className="cn-settings__btn"
                              onClick={() => void handleDownloadLocalAiModel(model)}
                              disabled={localAiAnyDownloadBusy}
                            >
                              <span>{t('settings.ai.local.catalog_download')}</span>
                            </button>
                          ) : null}
                          {isDownloading ? (
                            <button className="cn-settings__btn cn-settings__btn--danger" onClick={() => void handleCancelLocalAiDownload()}>
                              <span>{t('settings.ai.local.catalog_cancel')}</span>
                            </button>
                          ) : null}
                          {canUseInstalled && !isActiveModel ? (
                            <button className="cn-settings__btn" onClick={() => void handleUseInstalledLocalAiModel(model)}>
                              <span>
                                {t(
                                  hasLaneOverride || laneHasDifferentActiveModel
                                    ? 'settings.ai.local.catalog_replace_active'
                                    : 'settings.ai.local.catalog_set_active',
                                  { lane: localAiModelLaneLabel(model.lane) },
                                )}
                              </span>
                            </button>
                          ) : null}
                          {model.installed_path ? (
                            <button className="cn-settings__btn cn-settings__btn--danger" onClick={() => void handleDeleteLocalAiModel(model)}>
                              <span>{t('settings.ai.local.catalog_delete')}</span>
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <span className="cn-settings__hint">{t('settings.ai.local.catalog_no_models')}</span>
          )}
        </div>
      ) : null}

      {localAiUsesLocalRuntime ? (
        <div className="cn-settings__group cn-settings__group--panel">
          <div className="cn-settings__group-title">{translateOrFallback('settings.ai.local.inference_title', 'RECOMMENDED SETTINGS')}</div>
          <span className="cn-settings__hint cn-settings__hint--settings-summary">
            {translateOrFallback('settings.ai.local.inference_desc', 'Fine-tune inference parameters for your hardware. Defaults work well for 6 GB VRAM.')}
          </span>
          <div className="cn-settings__status-list">
            <div className="cn-settings__status-row">
              <span className="cn-settings__label">{translateOrFallback('settings.ai.local.inference_context', 'Context Size')}</span>
              <select
                className="cn-settings__select"
                value={localAiConfig.context_size ?? ''}
                onChange={(event) => {
                  const value = event.target.value ? Number(event.target.value) : null;
                  applyLocalAiConfigUpdate({ ...localAiConfig, context_size: value });
                }}
              >
                <option value="">{translateOrFallback('settings.ai.local.inference_auto', 'Auto (4096)')}</option>
                <option value="2048">2 048</option>
                <option value="4096">4 096</option>
                <option value="8192">8 192</option>
                <option value="16384">16 384</option>
                <option value="32768">32 768</option>
              </select>
            </div>
            <div className="cn-settings__status-row">
              <span className="cn-settings__label">{translateOrFallback('settings.ai.local.inference_gpu_layers', 'GPU Layers')}</span>
              <select
                className="cn-settings__select"
                value={localAiConfig.gpu_layers ?? ''}
                onChange={(event) => {
                  const value = event.target.value ? Number(event.target.value) : null;
                  applyLocalAiConfigUpdate({ ...localAiConfig, gpu_layers: value });
                }}
              >
                <option value="">{translateOrFallback('settings.ai.local.inference_auto_gpu', 'Auto (all)')}</option>
                <option value="0">0 (CPU)</option>
                <option value="10">10</option>
                <option value="20">20</option>
                <option value="30">30</option>
                <option value="40">40</option>
                <option value="999">999 (max)</option>
              </select>
            </div>
            <div className="cn-settings__status-row">
              <span className="cn-settings__label">Flash Attention</span>
              <button
                className={`cn-settings__btn cn-settings__btn--sm${localAiConfig.flash_attention !== false ? ' cn-settings__btn--active' : ''}`}
                onClick={() => applyLocalAiConfigUpdate({
                  ...localAiConfig,
                  flash_attention: localAiConfig.flash_attention === false ? null : false,
                })}
              >
                <span>{localAiConfig.flash_attention !== false ? 'ON' : 'OFF'}</span>
              </button>
            </div>
            <div className="cn-settings__status-row">
              <span className="cn-settings__label">{translateOrFallback('settings.ai.local.inference_cache_k', 'KV Cache K')}</span>
              <select
                className="cn-settings__select"
                value={localAiConfig.cache_type_k ?? ''}
                onChange={(event) => {
                  const value = event.target.value || null;
                  applyLocalAiConfigUpdate({ ...localAiConfig, cache_type_k: value });
                }}
              >
                <option value="">f16 (default)</option>
                <option value="q8_0">q8_0</option>
                <option value="q4_0">q4_0</option>
              </select>
            </div>
            <div className="cn-settings__status-row">
              <span className="cn-settings__label">{translateOrFallback('settings.ai.local.inference_cache_v', 'KV Cache V')}</span>
              <select
                className="cn-settings__select"
                value={localAiConfig.cache_type_v ?? ''}
                onChange={(event) => {
                  const value = event.target.value || null;
                  applyLocalAiConfigUpdate({ ...localAiConfig, cache_type_v: value });
                }}
              >
                <option value="">f16 (default)</option>
                <option value="q8_0">q8_0</option>
                <option value="q4_0">q4_0</option>
              </select>
            </div>
          </div>
        </div>
      ) : null}

      {localAiUsesLocalRuntime && localAiShowAdvanced ? (
        <div className="cn-settings__panel-grid cn-settings__panel-grid--two">
          <div className="cn-settings__group cn-settings__group--panel">
            <div className="cn-settings__group-title">{t('settings.ai.local.generation_smoke')}</div>
            <span className="cn-settings__hint">
              {t('settings.ai.local.test_prompt')}
            </span>
            <textarea
              className="cn-settings__textarea"
              value={localAiGenerationPrompt}
              onChange={(event) => setLocalAiGenerationPrompt(event.target.value)}
              placeholder={t('settings.ai.local.test_prompt_default')}
            />
            <div className="cn-settings__actions">
              <button
                className="cn-settings__btn"
                onClick={() => void handleRunLocalAiGenerationTest()}
                disabled={isLocalAiGenerationRunning || !localAiSetupPlan?.generation_ready}
              >
                <span>{t('settings.ai.local.run_generation_test')}</span>
              </button>
            </div>
            <div className="cn-settings__group-title cn-settings__group-title--subtle">
              {t('settings.ai.local.generation_result')}
            </div>
            <pre className="cn-settings__output">
              {localAiGenerationOutput || t('settings.ai.local.output_empty')}
            </pre>
          </div>

          <div className="cn-settings__group cn-settings__group--panel">
            <div className="cn-settings__group-title">{t('settings.ai.local.embedding_smoke')}</div>
            <span className="cn-settings__hint">
              {t('settings.ai.local.test_input')}
            </span>
            <textarea
              className="cn-settings__textarea"
              value={localAiEmbeddingInput}
              onChange={(event) => setLocalAiEmbeddingInput(event.target.value)}
              placeholder={t('settings.ai.local.test_input_default')}
            />
            <div className="cn-settings__actions">
              <button
                className="cn-settings__btn"
                onClick={() => void handleRunLocalAiEmbeddingTest()}
                disabled={isLocalAiEmbeddingRunning || !localAiSetupPlan?.embedding_ready}
              >
                <span>{t('settings.ai.local.run_embedding_test')}</span>
              </button>
            </div>
            <div className="cn-settings__group-title cn-settings__group-title--subtle">
              {t('settings.ai.local.embedding_result')}
            </div>
            <pre className="cn-settings__output">
              {localAiEmbeddingOutput || t('settings.ai.local.output_empty')}
            </pre>
          </div>
        </div>
      ) : null}

      <div className="cn-settings__panel-grid cn-settings__panel-grid--two">
        <div className="cn-settings__group cn-settings__group--panel">
          <div className="cn-settings__group-title">{t('settings.ai.status')}</div>
          <div className="cn-settings__badge-row">
            <span className="cn-settings__badge">
              {localAiModeLabel(aiReadiness.mode)}
            </span>
            <span className="cn-settings__badge cn-settings__badge--subtle">
              {t(`settings.ai.route_labels.${aiReadiness.routeKind}`, {
                defaultValue: aiReadiness.routeKind.toUpperCase(),
              })}
            </span>
            {aiReadiness.mode !== 'local_only' ? (
              <span className="cn-settings__badge">
                {aiProviderLabels[aiReadiness.provider.id as keyof typeof aiProviderLabels] ?? aiReadiness.provider.label}
              </span>
            ) : null}
            {shouldShowSensitivePolicy(localAiConfig) ? (
              <span className="cn-settings__badge cn-settings__badge--subtle">
                {localAiPolicyLabel(aiReadiness.sensitivePolicy)}
              </span>
            ) : null}
            <span className={`cn-settings__badge${aiReadiness.canUseAnyAi
              ? ' cn-settings__badge--ok'
              : aiReadiness.mode === 'no_ai'
                ? ' cn-settings__badge--subtle'
                : ' cn-settings__badge--danger'}`}>
              {aiPrimaryStatusText}
            </span>
          </div>
          <span className="cn-settings__hint cn-settings__hint--settings-summary">{aiSummaryText}</span>
          {aiNotice && (
            <span className={`cn-settings__badge${aiNotice === 'embeddings_failed' ? ' cn-settings__badge--danger' : ''}`}>
              {t(`settings.ai.${aiNotice}`)}
            </span>
          )}
        </div>

        <div className="cn-settings__group cn-settings__group--panel">
          <div className="cn-settings__group-title">{t('settings.ai.capabilities')}</div>
          <div className="cn-settings__capability-list">
            {aiReadiness.capabilities.map((capability) => (
              <div key={capability.id} className="cn-settings__capability-row">
                <div className="cn-settings__stack">
                  <span className="cn-settings__capability-label">
                    {t(`settings.ai.capability_labels.${capability.id}`, {
                      defaultValue: AI_CAPABILITY_FALLBACK_LABELS[capability.id as keyof typeof AI_CAPABILITY_FALLBACK_LABELS]
                        ?? capability.id.replace(/_/g, ' ').toUpperCase(),
                    })}
                  </span>
                  <span className="cn-settings__hint">
                    {capability.enabled
                      ? t(`settings.ai.route_labels.${capability.routeKind}`, {
                        defaultValue: capability.routeKind.toUpperCase(),
                      })
                      : localAiSetupActionHint ?? translateOrFallback(aiStatusKey, 'NEEDS SETUP')}
                  </span>
                </div>
                <div className="cn-settings__badge-row">
                  <span
                    className={`cn-settings__badge${capability.status === 'ready' || capability.status === 'available'
                      ? ' cn-settings__badge--ok'
                      : capability.status === 'blocked_mode'
                        ? ' cn-settings__badge--subtle'
                        : ' cn-settings__badge--danger'
                      }`}
                  >
                    {t(`settings.ai.capability_${capability.status}`, {
                      defaultValue: capability.status.replace(/_/g, ' ').toUpperCase(),
                    })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {localAiUsesCloud ? (
        <div className="cn-settings__group cn-settings__group--panel">
          <div className="cn-settings__group-title">{t('settings.ai.cloud_title')}</div>
          <div className="cn-settings__row">
            <span className="cn-settings__label">{t('settings.ai.provider')}</span>
            <select
              className="cn-settings__select"
              value={aiProvider}
              onChange={(e) => setAiProvider(e.target.value)}
            >
              {AI_PROVIDERS.map((p) => (
                <option key={p} value={p}>
                  {aiProviderLabels[p as keyof typeof aiProviderLabels] ?? p.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
          <div className="cn-settings__row">
            <span className="cn-settings__label">{t('settings.ai.api_key')}</span>
            <input
              className="cn-settings__input"
              type="password"
              value={aiApiKey}
              onChange={(e) => setAiApiKey(e.target.value)}
            />
          </div>
          <div className="cn-settings__row">
            <span className="cn-settings__label">{t('settings.ai.model')}</span>
            <input
              className="cn-settings__input"
              value={aiModel}
              onChange={(e) => setAiModel(e.target.value)}
            />
          </div>
          {aiProvider === 'ollama' && (
            <div className="cn-settings__row">
              <span className="cn-settings__label">{t('settings.ai.base_url')}</span>
              <input
                className="cn-settings__input"
                value={aiBaseUrl}
                onChange={(e) => setAiBaseUrl(e.target.value)}
              />
            </div>
          )}
          <div className="cn-settings__row">
            <span className="cn-settings__label">{t('settings.ai.auto_categorize')}</span>
            <button
              className={`cn-settings__toggle${aiAutoCategorize ? ' cn-settings__toggle--on' : ''}`}
              onClick={() => setAiAutoCategorize((v) => !v)}
            >
              <div className="cn-settings__toggle-dot" />
            </button>
          </div>
          <div className="cn-settings__row">
            <span className="cn-settings__label">{t('settings.ai.auto_summary')}</span>
            <button
              className={`cn-settings__toggle${aiAutoSummary ? ' cn-settings__toggle--on' : ''}`}
              onClick={() => setAiAutoSummary((v) => !v)}
            >
              <div className="cn-settings__toggle-dot" />
            </button>
          </div>
          <div className="cn-settings__row">
            <div className="cn-settings__actions">
              <button
                className="cn-settings__btn"
                onClick={handleValidateAiKey}
                disabled={!aiReadiness.canValidate}
              >
                <IconShield size={12} />
                <span>{t('settings.ai.validate')}</span>
              </button>
              <button
                className="cn-settings__btn"
                onClick={handleEmbedClips}
                disabled={!aiReadiness.canManageEmbeddings || isEmbeddingClips}
              >
                <span>{t(isEmbeddingClips ? 'settings.ai.embeddings_running' : 'settings.ai.embed_clips')}</span>
              </button>
              <button className="cn-settings__btn" onClick={handleSaveAi}>
                <span>{t('settings.ai.save')}</span>
              </button>
            </div>
          </div>
          <div className="cn-settings__row cn-settings__row--wrap">
            {aiKeyValid !== null && (
              <span className={`cn-settings__badge${aiKeyValid ? '' : ' cn-settings__badge--danger'}`}>
                {aiKeyValid ? t('settings.ai.valid') : t('settings.ai.invalid')}
              </span>
            )}
          </div>
        </div>
      ) : null}
    </>
  );

  const renderSecurity = () => (
    <>
      <div className="cn-settings__panel-grid cn-settings__panel-grid--two">
        <div className="cn-settings__group cn-settings__group--panel">
          <div className="cn-settings__group-title">{t('settings.security.pin')}</div>
          <div className="cn-settings__row">
            <span className="cn-settings__badge">{hasPin ? t('settings.security.pin_set') : t('settings.security.no_pin')}</span>
          </div>
          {!hasPin && (
            <div className="cn-settings__row">
              <input
                className="cn-settings__input"
                type="password"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder={t('settings.security.pin_placeholder')}
              />
              <button className="cn-settings__btn" onClick={handleSetPin}>
                <span>{t('settings.security.set_pin')}</span>
              </button>
            </div>
          )}
          {hasPin && (
            <button className="cn-settings__btn cn-settings__btn--danger" onClick={handleRemovePin}>
              <span>{t('settings.security.remove_pin')}</span>
            </button>
          )}
        </div>

        <div className="cn-settings__group cn-settings__group--panel">
          <div className="cn-settings__group-title">{t('settings.security.clear_on_lock')}</div>
          <div className="cn-settings__row">
            <span className="cn-settings__label">{t('settings.security.clear_on_lock')}</span>
            <button
              className={`cn-settings__toggle${clearOnLockEnabled ? ' cn-settings__toggle--on' : ''}`}
              onClick={() => setClearOnLockEnabled((v) => !v)}
            >
              <div className="cn-settings__toggle-dot" />
            </button>
          </div>
          <div className="cn-settings__row">
            <span className="cn-settings__label">{t('settings.security.clear_clipboard')}</span>
            <button
              className={`cn-settings__toggle${clearClipboardOnLock ? ' cn-settings__toggle--on' : ''}`}
              onClick={() => setClearClipboardOnLock((v) => !v)}
            >
              <div className="cn-settings__toggle-dot" />
            </button>
          </div>
          <div className="cn-settings__row">
            <span className="cn-settings__label">{t('settings.security.clear_history')}</span>
            <button
              className={`cn-settings__toggle${clearHistoryOnLock ? ' cn-settings__toggle--on' : ''}`}
              onClick={() => setClearHistoryOnLock((v) => !v)}
            >
              <div className="cn-settings__toggle-dot" />
            </button>
          </div>
          <button className="cn-settings__btn" onClick={handleSaveClearOnLock}>
            <span>{t('actions.save')}</span>
          </button>
        </div>
      </div>

      <div className="cn-settings__group cn-settings__group--panel">
        <div className="cn-settings__group-title">{t('settings.security.expire_sensitive')}</div>
        <span className="cn-settings__hint">{t('settings.security.expire_sensitive_desc')}</span>
        <div className="cn-settings__row">
          <span className="cn-settings__label">{t('settings.security.expire_enabled')}</span>
          <button
            className={`cn-settings__toggle${expireSensitiveEnabled ? ' cn-settings__toggle--on' : ''}`}
            onClick={() => setExpireSensitiveEnabled((v) => !v)}
          >
            <div className="cn-settings__toggle-dot" />
          </button>
        </div>
        {expireSensitiveEnabled && (
          <>
            <div className="cn-settings__row">
              <span className="cn-settings__label">{t('settings.security.expire_hours')}</span>
              <select
                className="cn-settings__select"
                value={expireSensitiveHours}
                onChange={(e) => setExpireSensitiveHours(e.target.value)}
              >
                <option value="1">1h</option>
                <option value="6">6h</option>
                <option value="12">12h</option>
                <option value="24">24h</option>
                <option value="48">48h</option>
                <option value="168">7d</option>
              </select>
            </div>
            <div className="cn-settings__row">
              <button className="cn-settings__btn cn-settings__btn--danger" onClick={handleExpireSensitive}>
                <IconDelete size={12} />
                <span>{t('settings.security.expire_now')}</span>
              </button>
              {expireResult !== null && (
                <span className="cn-settings__badge">
                  {t('settings.storage.deleted')}: {expireResult}
                </span>
              )}
            </div>
          </>
        )}
      </div>

      <div className="cn-settings__group cn-settings__group--panel">
        <div className="cn-settings__group-title">{t('settings.security.saved_forms')}</div>
        <span className="cn-settings__hint">{t('settings.security.saved_forms_desc')}</span>
        <div className="cn-settings__row">
          <span className="cn-settings__label">{t('settings.security.form_memory_enabled')}</span>
          <button
            className={`cn-settings__toggle${fmEnabled ? ' cn-settings__toggle--on' : ''}`}
            onClick={async () => {
              const next = !fmEnabled;
              setFmEnabled(next);
              await invoke('form_memory_set_enabled', { enabled: next }).catch(() => { });
            }}
          >
            <div className="cn-settings__toggle-dot" />
          </button>
        </div>
        <span className="cn-settings__badge">{t('settings.security.total_sessions')}: {fmStats.total_sessions}</span>

        {/* Domain stats table */}
        {fmStats.domains.length > 0 && (
          <div className="cn-settings__fm-table">
            {fmStats.domains.map((d) => (
              <div key={d.domain} className="cn-settings__fm-row">
                <span className="cn-settings__fm-domain">{d.domain}</span>
                <span className="cn-settings__badge">{d.count}</span>
                <button
                  className="cn-settings__btn cn-settings__btn--sm"
                  onClick={async () => {
                    await invoke('form_memory_clear_domain', { domain: d.domain }).catch(() => { });
                    const stats = await invoke<typeof fmStats>('form_memory_stats', {}).catch(() => null);
                    if (stats) setFmStats(stats);
                  }}
                  title={t('settings.security.clear_domain')}
                >
                  <IconDelete size={12} />
                </button>
                <button
                  className="cn-settings__btn cn-settings__btn--sm"
                  onClick={async () => {
                    await invoke('form_memory_block_domain', { domain: d.domain }).catch(() => { });
                    setFmBlockedDomains((prev) => prev.includes(d.domain) ? prev : [...prev, d.domain]);
                  }}
                  title={t('settings.security.block_domain')}
                >
                  <IconShield size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Blocked domains */}
        {fmBlockedDomains.length > 0 && (
          <>
            <div className="cn-settings__group-title cn-settings__group-title--subtle">
              {t('settings.security.blocked_domains')}
            </div>
            <div className="cn-settings__fm-table">
              {fmBlockedDomains.map((d) => (
                <div key={d} className="cn-settings__fm-row">
                  <span className="cn-settings__fm-domain">{d}</span>
                  <button
                    className="cn-settings__btn cn-settings__btn--sm"
                    onClick={async () => {
                      await invoke('form_memory_unblock_domain', { domain: d }).catch(() => { });
                      setFmBlockedDomains((prev) => prev.filter((x) => x !== d));
                    }}
                  >
                    <span>{t('settings.security.unblock')}</span>
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Add blocked domain */}
        <div className="cn-settings__row">
          <input
            className="cn-settings__input"
            value={fmNewBlock}
            onChange={(e) => setFmNewBlock(e.target.value)}
            placeholder={t('settings.security.block_domain_placeholder')}
            onKeyDown={async (e) => {
              if (e.key === 'Enter' && fmNewBlock.trim()) {
                await invoke('form_memory_block_domain', { domain: fmNewBlock.trim() }).catch(() => { });
                setFmBlockedDomains((prev) => prev.includes(fmNewBlock.trim()) ? prev : [...prev, fmNewBlock.trim()]);
                setFmNewBlock('');
              }
            }}
          />
          <button
            className="cn-settings__btn"
            onClick={async () => {
              if (!fmNewBlock.trim()) return;
              await invoke('form_memory_block_domain', { domain: fmNewBlock.trim() }).catch(() => { });
              setFmBlockedDomains((prev) => prev.includes(fmNewBlock.trim()) ? prev : [...prev, fmNewBlock.trim()]);
              setFmNewBlock('');
            }}
          >
            <IconShield size={12} />
            <span>{t('settings.security.block')}</span>
          </button>
        </div>
      </div>
    </>
  );

  const renderHotkeys = () => (
    <>
      <div className="cn-settings__group cn-settings__group--panel">
        <div className="cn-settings__group-title">{t('settings.hotkeys.title')}</div>
        <span className="cn-settings__hint cn-settings__hint--settings-summary">{t('settings.hotkeys.summary')}</span>
        <div className="cn-settings__badge-row">
          <span className="cn-settings__badge">
            {hotkeyStats.total} {t('settings.hotkeys.total_count')}
          </span>
          <span className="cn-settings__badge">
            {hotkeyStats.assigned} {t('settings.hotkeys.assigned_count')}
          </span>
          <span className="cn-settings__badge">
            {hotkeyStats.enabled} {t('settings.hotkeys.enabled_count')}
          </span>
          {hotkeyStats.conflicts > 0 ? (
            <span className="cn-settings__badge cn-settings__badge--danger">
              {hotkeyStats.conflicts} {t('settings.hotkeys.conflict_count')}
            </span>
          ) : null}
        </div>
        <input
          className="cn-settings__input cn-settings__input--full"
          value={hotkeySearch}
          onChange={(event) => setHotkeySearch(event.target.value)}
          placeholder={t('settings.hotkeys.search_placeholder')}
        />
        <div className="cn-settings__actions">
          {hotkeyNotice ? <span className="cn-settings__badge">{hotkeyNotice}</span> : null}
          {hotkeyError ? <span className="cn-settings__badge cn-settings__badge--danger">{hotkeyError}</span> : null}
          {recordingHotkeyAction ? (
            <span className="cn-settings__badge cn-settings__badge--danger">
              {t('settings.hotkeys.recording_hint')}
            </span>
          ) : null}
          {Object.keys(hotkeyConflictsMap).length > 0 ? (
            <span className="cn-settings__badge cn-settings__badge--danger">
              {t('settings.hotkeys.conflicts_detected')}
            </span>
          ) : null}
        </div>
        <div className="cn-settings__actions">
          <button className="cn-settings__btn" onClick={handleResetAllHotkeys}>
            <span>{t('settings.hotkeys.buttons.reset_all')}</span>
          </button>
          <button className="cn-settings__btn" onClick={handleRevertHotkeys} disabled={!hotkeyDirty}>
            <span>{t('settings.hotkeys.buttons.revert')}</span>
          </button>
          <button className="cn-settings__btn" onClick={handleApplyHotkeys} disabled={!hotkeyDirty}>
            <span>{t('settings.hotkeys.buttons.apply')}</span>
          </button>
        </div>
      </div>

      <div className="cn-settings__hotkey-groups">
        {(['window', 'quickpaste', 'sections', 'settings', 'system'] as const).map((groupId) => (
          <div key={groupId} className="cn-settings__group cn-settings__group--panel">
            <div className="cn-settings__group-title">{t(`settings.hotkeys.groups.${groupId}`)}</div>
            <div className="cn-settings__hotkey-list">
              {filteredHotkeyGroups[groupId].map((action) => {
                const binding = hotkeyConfig.bindings[action.id];
                const isConflicted = conflictingHotkeyActions.has(action.id);
                const isRecording = recordingHotkeyAction === action.id;
                const actionLabel = t(action.labelKey, {
                  defaultValue: action.id.replace(/_/g, ' ').toUpperCase(),
                });
                const actionDescription = t(action.descriptionKey, {
                  defaultValue: action.id.replace(/_/g, ' '),
                });

                return (
                  <div
                    key={action.id}
                    className={[
                      'cn-settings__hotkey-row',
                      isRecording ? 'cn-settings__hotkey-row--recording' : '',
                      isConflicted ? 'cn-settings__hotkey-row--conflict' : '',
                    ].filter(Boolean).join(' ')}
                  >
                    <div className="cn-settings__hotkey-main">
                      <span className="cn-settings__hotkey-label">{actionLabel}</span>
                      <span className="cn-settings__hotkey-description">{actionDescription}</span>
                    </div>
                    <div className="cn-settings__hotkey-binding">
                      <span className={`cn-settings__badge cn-settings__hotkey-value${hasHotkey(binding) ? '' : ' cn-settings__badge--danger'}`}>
                        {isRecording
                          ? t('settings.hotkeys.press_shortcut')
                          : bindingDisplay(binding, t('settings.hotkeys.not_set'))}
                      </span>
                      <div className="cn-settings__badge-row">
                        <span className={`cn-settings__badge${binding.enabled ? '' : ' cn-settings__badge--danger'}`}>
                          {t(binding.enabled ? 'settings.hotkeys.enabled' : 'settings.hotkeys.disabled')}
                        </span>
                        {isConflicted ? (
                          <span className="cn-settings__badge cn-settings__badge--danger">
                            {t('settings.hotkeys.conflict')}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="cn-settings__hotkey-controls">
                      <button className="cn-settings__btn cn-settings__btn--sm" onClick={() => handleStartHotkeyCapture(action.id)}>
                        <span>{t(isRecording ? 'actions.cancel' : 'settings.hotkeys.buttons.record')}</span>
                      </button>
                      <button
                        className="cn-settings__btn cn-settings__btn--sm"
                        onClick={() => handleToggleHotkeyEnabled(action.id)}
                      >
                        <span>{t(binding.enabled ? 'settings.hotkeys.buttons.disable' : 'settings.hotkeys.buttons.enable')}</span>
                      </button>
                      <button
                        className="cn-settings__btn cn-settings__btn--sm"
                        onClick={() => handleResetHotkey(action.id)}
                      >
                        <span>{t('settings.hotkeys.buttons.reset_action')}</span>
                      </button>
                      <button
                        className="cn-settings__btn cn-settings__btn--sm cn-settings__btn--danger"
                        onClick={() => handleClearHotkey(action.id)}
                        disabled={!hasHotkey(binding)}
                      >
                        <span>{t('settings.hotkeys.buttons.clear')}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
              {hotkeySearch.trim() && filteredHotkeyGroups[groupId].length === 0 ? (
                <span className="cn-settings__hint cn-settings__hint--micro">
                  {t('settings.hotkeys.no_results')}
                </span>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </>
  );

  const renderStorage = () => (
    <div className="cn-settings__group">
      <div className="cn-settings__group-title">{t('settings.storage.cleanup')}</div>
      <div className="cn-settings__row">
        <span className="cn-settings__label">{t('settings.storage.days')}</span>
        <input
          className="cn-settings__input cn-settings__input--compact"
          type="number"
          value={cleanupDays}
          onChange={(e) => setCleanupDays(e.target.value)}
        />
      </div>
      <div className="cn-settings__row">
        <button className="cn-settings__btn cn-settings__btn--danger" onClick={handleCleanup}>
          <IconDelete size={12} />
          <span>{t('settings.storage.run_cleanup')}</span>
        </button>
        {cleanupResult !== null && (
          <span className="cn-settings__badge">
            {t('settings.storage.deleted')}: {cleanupResult}
          </span>
        )}
      </div>
    </div>
  );

  const renderUpdates = () => (
    <>
      <div className="cn-settings__group cn-settings__group--panel">
        <div className="cn-settings__group-title">{t('settings.updates.overview_title')}</div>
        <span className="cn-settings__hint">{t('settings.updates.overview_desc')}</span>
        <div className="cn-settings__status-list">
          <div className="cn-settings__row">
            <span className="cn-settings__label">{t('settings.updates.current_version')}</span>
            <span className="cn-settings__value cn-settings__value--mono">
              {updateOverview?.current_version || '-'}
            </span>
          </div>
          <div className="cn-settings__row">
            <span className="cn-settings__label">{t('settings.updates.install_dir')}</span>
            <span className="cn-settings__value cn-settings__value--mono">
              {updateOverview?.install_dir || '-'}
            </span>
          </div>
          <div className="cn-settings__row">
            <span className="cn-settings__label">{t('settings.updates.data_dir')}</span>
            <span className="cn-settings__value cn-settings__value--mono">
              {updateOverview?.data_dir || '-'}
            </span>
          </div>
          <div className="cn-settings__row">
            <span className="cn-settings__label">{t('settings.updates.executable_path')}</span>
            <span className="cn-settings__value cn-settings__value--mono">
              {updateOverview?.executable_path || '-'}
            </span>
          </div>
        </div>
        <div className="cn-settings__badge-row">
          <span className="cn-settings__badge cn-settings__badge--ok">
            {t('settings.updates.safe_badge')}
          </span>
          <span className="cn-settings__badge cn-settings__badge--subtle">
            {t('settings.updates.bundle_badge')}
          </span>
        </div>
        <span className="cn-settings__hint">{t('settings.updates.safety_note')}</span>
        <div className="cn-settings__actions">
          <button
            className="cn-settings__btn"
            disabled={!updateOverview?.install_dir}
            onClick={() => void handleCopyUpdateValue(updateOverview?.install_dir || '', 'settings.updates.install_copied')}
          >
            <IconCopy size={12} />
            <span>{t('settings.updates.copy_install_dir')}</span>
          </button>
          <button
            className="cn-settings__btn"
            disabled={!updateOverview?.install_dir}
            onClick={() => void handleOpenUpdateFolder(updateOverview?.install_dir || '')}
          >
            <span>{t('settings.updates.open_install_dir')}</span>
          </button>
          <button
            className="cn-settings__btn"
            disabled={!updateOverview?.data_dir}
            onClick={() => void handleOpenUpdateFolder(updateOverview?.data_dir || '')}
          >
            <span>{t('settings.updates.open_data_dir')}</span>
          </button>
        </div>
      </div>

      <div className="cn-settings__group cn-settings__group--panel">
        <div className="cn-settings__group-title">{t('settings.updates.package_title')}</div>
        <span className="cn-settings__hint">{t('settings.updates.package_desc')}</span>
        <div className="cn-settings__row cn-settings__row--wrap">
          <input
            className="cn-settings__input cn-settings__input--full cn-settings__input--mono"
            onChange={(event) => {
              setUpdatePackagePath(event.target.value);
              setUpdateNotice('');
            }}
            placeholder={t('settings.updates.package_placeholder')}
            value={updatePackagePath}
          />
        </div>
        <div className="cn-settings__actions">
          <button className="cn-settings__btn" onClick={() => void handlePickUpdatePackage()}>
            <span>{t('settings.updates.pick_package')}</span>
          </button>
          <button
            className="cn-settings__btn"
            disabled={!updatePackagePath.trim()}
            onClick={() => void handleRefreshUpdatePackage()}
          >
            <IconRefresh size={12} />
            <span>{t('actions.refresh')}</span>
          </button>
          <button
            className="cn-settings__btn"
            disabled={!updatePackagePath.trim()}
            onClick={() => void handleCopyUpdateValue(updatePackagePath, 'settings.updates.package_copied')}
          >
            <IconCopy size={12} />
            <span>{t('settings.updates.copy_package_path')}</span>
          </button>
        </div>

        {updatePackageInspection && (
          <>
            <div className="cn-settings__badge-row">
              <span className="cn-settings__badge">
                {t(`settings.updates.package_kind.${updatePackageInspection.package_kind}`)}
              </span>
              <span className={updateRelationBadgeClass(updatePackageInspection.version_relation)}>
                {t(`settings.updates.relation.${updatePackageInspection.version_relation}`)}
              </span>
              <span
                className={`cn-settings__badge${updatePackageInspection.can_launch ? ' cn-settings__badge--ok' : ' cn-settings__badge--danger'}`}
              >
                {updatePackageInspection.can_launch
                  ? t('settings.updates.ready_badge')
                  : t('settings.updates.invalid_badge')}
              </span>
            </div>
            <div className="cn-settings__status-list">
              <div className="cn-settings__row">
                <span className="cn-settings__label">{t('settings.updates.package_version')}</span>
                <span className="cn-settings__value cn-settings__value--mono">
                  {updatePackageInspection.package_version || t('settings.updates.version_unknown')}
                </span>
              </div>
              <div className="cn-settings__row">
                <span className="cn-settings__label">{t('settings.updates.resolved_updater')}</span>
                <span className="cn-settings__value cn-settings__value--mono">
                  {updatePackageInspection.updater_path || t('settings.updates.version_unknown')}
                </span>
              </div>
            </div>
          </>
        )}

        {updateError && (
          <span className="cn-settings__badge cn-settings__badge--danger">
            <span>{updateError}</span>
          </span>
        )}
        {updateNotice && (
          <span className="cn-settings__badge cn-settings__badge--ok">
            <span>{updateNotice}</span>
          </span>
        )}

        <div className="cn-settings__actions">
          <button
            className="cn-settings__btn"
            disabled={!updatePackageInspection?.path}
            onClick={() => void handleOpenUpdateFolder(
              updatePackageInspection?.can_launch
                ? (updatePackageInspection?.updater_path || updatePackageInspection?.path || '')
                : (updatePackageInspection?.path || '')
            )}
          >
            <span>{t('settings.updates.open_package_folder')}</span>
          </button>
          <button
            className="cn-settings__btn cn-settings__btn--active"
            disabled={!updatePackageInspection?.can_launch || isLaunchingUpdatePackage}
            onClick={() => void handleLaunchUpdatePackage()}
          >
            <span>
              {isLaunchingUpdatePackage
                ? t('settings.updates.launching')
                : t('settings.updates.launch_updater')}
            </span>
          </button>
        </div>
      </div>
    </>
  );

  const renderSync = () => (
    <div className="cn-settings__group">
      <div className="cn-settings__row">
        <span className="cn-settings__label">{t('settings.sync.enabled')}</span>
        <button
          className={`cn-settings__toggle${syncEnabled ? ' cn-settings__toggle--on' : ''}`}
          onClick={() => setSyncEnabled((v) => !v)}
        >
          <div className="cn-settings__toggle-dot" />
        </button>
      </div>
      <div className="cn-settings__row">
        <span className="cn-settings__label">{t('settings.sync.webdav_url')}</span>
        <input className="cn-settings__input" value={syncUrl} onChange={(e) => setSyncUrl(e.target.value)} />
      </div>
      <div className="cn-settings__row">
        <span className="cn-settings__label">{t('settings.sync.username')}</span>
        <input className="cn-settings__input" value={syncUsername} onChange={(e) => setSyncUsername(e.target.value)} />
      </div>
      <div className="cn-settings__row">
        <span className="cn-settings__label">{t('settings.sync.password')}</span>
        <input className="cn-settings__input" type="password" value={syncPassword} onChange={(e) => setSyncPassword(e.target.value)} />
      </div>
      <button className="cn-settings__btn" onClick={handleSaveSync}>
        <span>{t('actions.save')}</span>
      </button>
    </div>
  );

  const renderExcludedApps = () => (
    <>
      <div className="cn-settings__group">
        <div className="cn-settings__group-title">{t('settings.excluded.apps_title')}</div>
        <div className="cn-settings__row">
          <input
            className="cn-settings__input"
            value={newAppName}
            onChange={(e) => setNewAppName(e.target.value)}
            placeholder={t('settings.excluded.app_name')}
          />
          <button className="cn-settings__btn" onClick={handleAddExcludedApp}>
            <IconPlus size={12} />
            <span>{t('settings.excluded.add')}</span>
          </button>
        </div>
        {excludedApps.length === 0 ? (
          <span className="cn-settings__label">{t('settings.excluded.no_apps')}</span>
        ) : (
          excludedApps.map((app) => (
            <div key={app} className="cn-settings__app-item">
              <span className="cn-settings__app-name">{app}</span>
              <button className="cn-settings__btn cn-settings__btn--danger" onClick={() => handleRemoveExcludedApp(app)}>
                <IconClose size={12} />
              </button>
            </div>
          ))
        )}
      </div>

      <div className="cn-settings__group">
        <div className="cn-settings__group-title">{t('settings.excluded.urls_title')}</div>
        <span className="cn-settings__hint">{t('settings.excluded.urls_desc')}</span>
        <div className="cn-settings__row">
          <input
            className="cn-settings__input"
            value={newBlacklistUrl}
            onChange={(e) => setNewBlacklistUrl(e.target.value)}
            placeholder={t('settings.excluded.url_placeholder')}
            onKeyDown={(e) => e.key === 'Enter' && handleAddBlacklistUrl()}
          />
          <button className="cn-settings__btn" onClick={handleAddBlacklistUrl}>
            <IconPlus size={12} />
            <span>{t('settings.excluded.add')}</span>
          </button>
        </div>
        {blacklistedUrls.length === 0 ? (
          <span className="cn-settings__label">{t('settings.excluded.no_urls')}</span>
        ) : (
          blacklistedUrls.map((url) => (
            <div key={url} className="cn-settings__app-item">
              <span className="cn-settings__app-name">{url}</span>
              <button className="cn-settings__btn cn-settings__btn--danger" onClick={() => handleRemoveBlacklistUrl(url)}>
                <IconClose size={12} />
              </button>
            </div>
          ))
        )}
      </div>
    </>
  );

  // ── EXTENSION ────────────────────────────

  const loadExtensionStatus = useCallback(async () => {
    try {
      const status = await invoke<{ connected_clients: number; browsers: { browser: string; version: string }[]; auth_failures: number }>('get_extension_status', {});
      setExtStatus({
        connected: status.connected_clients,
        browsers: status.browsers.map(b => `${b.browser} ${b.version}`),
        authFailures: status.auth_failures || 0,
      });
    } catch { setExtStatus({ connected: 0, browsers: [], authFailures: 0 }); }
  }, []);

  const loadAutoTagRules = useCallback(async () => {
    try {
      const rules = await invoke<{ id: string; domain_pattern: string; tag: string }[]>('list_auto_tag_rules', {});
      setAutoTagRules(rules);
    } catch { setAutoTagRules([]); }
  }, []);

  const handleAddAutoTagRule = useCallback(async () => {
    if (!newRuleDomain.trim() || !newRuleTag.trim()) return;
    try {
      await invoke('create_auto_tag_rule', { domainPattern: newRuleDomain.trim(), tag: newRuleTag.trim() });
      setNewRuleDomain('');
      setNewRuleTag('');
      loadAutoTagRules();
    } catch (e) { console.error('[Settings] add auto-tag rule:', e); }
  }, [newRuleDomain, newRuleTag, loadAutoTagRules]);

  const handleDeleteAutoTagRule = useCallback(async (id: string) => {
    try {
      await invoke('delete_auto_tag_rule', { id });
      loadAutoTagRules();
    } catch (e) { console.error('[Settings] delete auto-tag rule:', e); }
  }, [loadAutoTagRules]);

  useEffect(() => {
    if (activeTab !== 'updates') {
      return;
    }

    void loadUpdateOverview();
  }, [activeTab, loadUpdateOverview]);

  useEffect(() => {
    if (activeTab !== 'updates') {
      return;
    }

    const trimmed = updatePackagePath.trim();
    if (trimmed) {
      localStorage.setItem(UPDATE_PACKAGE_PATH_KEY, trimmed);
    } else {
      localStorage.removeItem(UPDATE_PACKAGE_PATH_KEY);
      setUpdatePackageInspection(null);
      setUpdateError('');
      return;
    }

    const timeout = window.setTimeout(() => {
      void inspectSelectedUpdatePackage(trimmed);
    }, 240);

    return () => {
      window.clearTimeout(timeout);
    };
  }, [activeTab, inspectSelectedUpdatePackage, updatePackagePath]);

  // Load extension data when tab is selected
  useEffect(() => {
    if (activeTab === 'extension') {
      loadExtensionStatus();
      loadAutoTagRules();
      invoke<string>('get_ws_token', {}).then(setWsToken).catch(() => { });
    }
    if (activeTab === 'security') {
      invoke<{ enabled: boolean; blocked_domains: string[] }>('form_memory_get_config', {}).then((cfg) => {
        setFmEnabled(cfg.enabled);
        setFmBlockedDomains(cfg.blocked_domains);
      }).catch(() => { });
      invoke<{ total_sessions: number; domains: { domain: string; count: number; last_saved: number }[] }>('form_memory_stats', {}).then(setFmStats).catch(() => { });
    }
  }, [activeTab, loadExtensionStatus, loadAutoTagRules]);

  const renderExtension = () => (
    <>
      <div className="cn-settings__group cn-settings__group--panel">
        <div className="cn-settings__group-title">{t('settings.extension.connection')}</div>
        <div className="cn-settings__row cn-settings__row--wrap">
          <span className="cn-settings__label">{t('settings.extension.status')}:</span>
          <span className={`cn-settings__ext-status${extStatus.connected > 0 ? ' cn-settings__ext-status--ok' : ''}`}>
            {extStatus.connected > 0
              ? `${t('settings.extension.connected')} (${extStatus.connected})`
              : t('settings.extension.disconnected')
            }
          </span>
          <button className="cn-settings__btn" onClick={loadExtensionStatus}>
            <span>{t('settings.extension.refresh')}</span>
          </button>
        </div>
        {extStatus.authFailures > 0 && (
          <div className="cn-settings__row">
            <span className="cn-settings__badge cn-settings__badge--danger">
              <IconShield size={12} />
              <span>{t('settings.extension.auth_failures')}: {extStatus.authFailures}</span>
            </span>
          </div>
        )}
        {extStatus.browsers.length > 0 && (
          <div className="cn-settings__ext-browsers">
            {extStatus.browsers.map((b, i) => (
              <span key={i} className="cn-settings__ext-browser">{b}</span>
            ))}
          </div>
        )}
        <div className="cn-settings__row cn-settings__row--spaced cn-settings__row--wrap">
          <span className="cn-settings__label">{t('settings.extension.websocket_url')}:</span>
          <span className="cn-settings__value cn-settings__value--mono">ws://localhost:59210</span>
        </div>
      </div>

      <div className="cn-settings__group cn-settings__group--panel">
        <div className="cn-settings__group-title">{t('settings.extension.auto_tag_rules')}</div>
        <span className="cn-settings__hint">{t('settings.extension.auto_tag_desc')}</span>
        <div className="cn-settings__row cn-settings__row--wrap">
          <input
            className="cn-settings__input"
            value={newRuleDomain}
            onChange={(e) => setNewRuleDomain(e.target.value)}
            placeholder={t('settings.extension.domain_placeholder')}
          />
          <input
            className="cn-settings__input"
            value={newRuleTag}
            onChange={(e) => setNewRuleTag(e.target.value)}
            placeholder={t('settings.extension.tag_placeholder')}
          />
          <button className="cn-settings__btn" onClick={handleAddAutoTagRule}>
            <IconPlus size={12} />
            <span>{t('settings.extension.add_rule')}</span>
          </button>
        </div>
        {autoTagRules.length === 0 ? (
          <span className="cn-settings__label">{t('settings.extension.no_rules')}</span>
        ) : (
          autoTagRules.map((rule) => (
            <div key={rule.id} className="cn-settings__app-item">
              <span className="cn-settings__app-name">{rule.domain_pattern} -&gt; {rule.tag}</span>
              <button className="cn-settings__btn cn-settings__btn--danger" onClick={() => handleDeleteAutoTagRule(rule.id)}>
                <IconClose size={12} />
              </button>
            </div>
          ))
        )}
      </div>

      <div className="cn-settings__group cn-settings__group--panel">
        <div className="cn-settings__group-title">{t('settings.extension.token_title')}</div>
        <span className="cn-settings__hint">{t('settings.extension.token_desc')}</span>
        <div className="cn-settings__row cn-settings__row--wrap">
          <input
            className="cn-settings__input cn-settings__input--mono"
            type="password"
            value={wsToken}
            readOnly
            onClick={(e) => (e.target as HTMLInputElement).type = 'text'}
            onBlur={(e) => (e.target as HTMLInputElement).type = 'password'}
          />
          <button className="cn-settings__btn" onClick={() => {
            navigator.clipboard.writeText(wsToken);
          }}>
            <IconCopy size={12} />
            <span>{t('actions.copy')}</span>
          </button>
          <button className="cn-settings__btn cn-settings__btn--danger" onClick={async () => {
            try {
              const newToken = await invoke<string>('regenerate_ws_token', {});
              setWsToken(newToken);
              loadExtensionStatus();
            } catch (e) { console.error('[Settings] regenerate ws token:', e); }
          }}>
            <IconRefresh size={12} />
            <span>{t('settings.extension.regenerate')}</span>
          </button>
        </div>
      </div>
    </>
  );

  const renderCollections = () => (
    <>
      <div className="cn-settings__group cn-settings__group--panel">
        <div className="cn-settings__group-title">{t('settings.collections.title')}</div>
        <span className="cn-settings__hint">{t('settings.collections.desc')}</span>
      </div>

      <div className="cn-settings__group cn-settings__group--panel">
        <div className="cn-settings__group-title">{t('settings.collections.new')}</div>
        <div className="cn-settings__row">
          <input
            className="cn-settings__input"
            value={newCollName}
            onChange={(e) => setNewCollName(e.target.value)}
            placeholder={t('settings.collections.name_placeholder')}
          />
          <input
            className="cn-settings__input cn-settings__input--tiny"
            value={newCollIcon}
            onChange={(e) => setNewCollIcon(e.target.value)}
          />
        </div>

        <div className="cn-settings__row">
          <span className="cn-settings__label">{t('settings.collections.match_mode')}</span>
          <button
            className={`cn-settings__toggle${newCollMatchAll ? ' cn-settings__toggle--on' : ''}`}
            onClick={() => setNewCollMatchAll((v) => !v)}
          >
            <div className="cn-settings__toggle-dot" />
          </button>
          <span className="cn-settings__hint cn-settings__hint--inline">
            {newCollMatchAll ? t('settings.collections.match_all') : t('settings.collections.match_any')}
          </span>
        </div>

        {newCollRules.map((rule, idx) => (
          <div key={idx} className="cn-settings__row cn-settings__row--compact cn-settings__row--wrap">
            <select
              className="cn-settings__select"
              value={rule.field}
              onChange={(e) => {
                const r = [...newCollRules];
                r[idx] = { ...r[idx], field: e.target.value };
                setNewCollRules(r);
              }}
            >
              <option value="content_type">{collectionFieldLabels.content_type}</option>
              <option value="source_app">{collectionFieldLabels.source_app}</option>
              <option value="source_url">{collectionFieldLabels.source_url}</option>
              <option value="content">{collectionFieldLabels.content}</option>
              <option value="ai_category">{collectionFieldLabels.ai_category}</option>
              <option value="tag">{collectionFieldLabels.tag}</option>
            </select>
            <select
              className="cn-settings__select"
              value={rule.operator}
              onChange={(e) => {
                const r = [...newCollRules];
                r[idx] = { ...r[idx], operator: e.target.value };
                setNewCollRules(r);
              }}
            >
              <option value="equals">{collectionOperatorLabels.equals}</option>
              <option value="contains">{collectionOperatorLabels.contains}</option>
              <option value="starts_with">{collectionOperatorLabels.starts_with}</option>
              <option value="not_contains">{collectionOperatorLabels.not_contains}</option>
              <option value="regex">{collectionOperatorLabels.regex}</option>
            </select>
            <input
              className="cn-settings__input cn-settings__input--rule"
              value={rule.value}
              onChange={(e) => {
                const r = [...newCollRules];
                r[idx] = { ...r[idx], value: e.target.value };
                setNewCollRules(r);
              }}
              placeholder={t('settings.collections.value_placeholder')}
            />
            {newCollRules.length > 1 && (
              <button
                className="cn-settings__btn cn-settings__btn--danger"
                onClick={() => setNewCollRules(newCollRules.filter((_, i) => i !== idx))}
              >
                <IconClose size={12} />
              </button>
            )}
          </div>
        ))}

        <div className="cn-settings__row">
          <button className="cn-settings__btn" onClick={() => setNewCollRules([...newCollRules, { field: 'content_type', operator: 'equals', value: '' }])}>
            <IconPlus size={12} />
            <span>{t('settings.collections.add_rule')}</span>
          </button>
          <button className="cn-settings__btn" onClick={handleAddSmartCollection}>
            <IconCheck size={12} />
            <span>{t('settings.collections.create')}</span>
          </button>
        </div>
      </div>

      {smartCollections.length > 0 && (
        <div className="cn-settings__group cn-settings__group--panel">
          <div className="cn-settings__group-title">{t('settings.collections.existing')}</div>
          {smartCollections.map((coll) => (
            <div key={coll.id} className="cn-settings__app-item cn-settings__collection-card">
              <div className="cn-settings__collection-head">
                <span className="cn-settings__app-name">{coll.icon} {coll.name}</span>
                <button className="cn-settings__btn cn-settings__btn--danger" onClick={() => handleDeleteSmartCollection(coll.id)}>
                  <IconDelete size={12} />
                </button>
              </div>
              <div className="cn-settings__collection-rules">
                {coll.rules.map((rule, i) => (
                  <span key={i} className="cn-settings__badge">
                    {(collectionFieldLabels[rule.field as keyof typeof collectionFieldLabels] ?? rule.field)} {(collectionOperatorLabels[rule.operator as keyof typeof collectionOperatorLabels] ?? rule.operator)} "{rule.value}"
                  </span>
                ))}
                <span className="cn-settings__hint cn-settings__hint--micro">
                  [{coll.match_all ? t('settings.collections.match_all_short') : t('settings.collections.match_any_short')}]
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );

  const TAB_RENDERERS: Record<SettingsTab, () => React.ReactNode> = {
    appearance: renderAppearance,
    language: renderLanguage,
    ai: renderAi,
    security: renderSecurity,
    hotkeys: renderHotkeys,
    storage: renderStorage,
    updates: renderUpdates,
    sync: renderSync,
    excluded_apps: renderExcludedApps,
    collections: renderCollections,
    extension: renderExtension,
  };

  return (
    <div className="cn-settings">
      <div className="cn-settings__header">
        <span className="cn-settings__title">{t('settings.title')}</span>
      </div>
      <div className="cn-settings__tabs">
        {TABS.map((tab) => (
          <button
            key={tab}
            className={`cn-settings__tab${activeTab === tab ? ' cn-settings__tab--active' : ''}`}
            onClick={() => setActiveTab(tab)}
          >
            {t(`settings.tabs.${tab}`)}
          </button>
        ))}
      </div>
      <div className="cn-settings__content">
        {TAB_RENDERERS[activeTab]()}
      </div>
    </div>
  );
}
