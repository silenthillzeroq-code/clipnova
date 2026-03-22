import { Fragment, useState, useCallback, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { IconShield, IconDelete, IconPlus, IconCheck, IconClose, IconCopy, IconRefresh } from '../common/BrutalIcons';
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
} from '../../lib/types';
import { getAiReadiness } from '../../lib/aiCapabilities';
import { notifyAiConfigChanged } from '../../lib/aiReadiness';
import {
  effectiveSensitivePolicy,
  hasBenchmarkResult,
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

const TABS: SettingsTab[] = ['appearance', 'language', 'ai', 'security', 'hotkeys', 'storage', 'sync', 'excluded_apps', 'collections', 'extension'];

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
  keep_embedding_warm: true,
  keep_generation_warm: false,
  enable_vision_lane: false,
  safe_mode: false,
  crash_count_24h: 0,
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

interface SettingsViewProps {
  requestedTab?: SettingsTab | null;
}

export function SettingsView({ requestedTab = null }: SettingsViewProps) {
  const { t } = useTranslation();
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
  const [localAiSetupPlan, setLocalAiSetupPlan] = useState<LocalAiSetupPlan | null>(null);
  const [localAiNotice, setLocalAiNotice] = useState('');
  const [localAiError, setLocalAiError] = useState('');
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

  const refreshLocalAiStatus = useCallback(async () => {
    try {
      const status = await invoke<LocalAiStatus>('get_local_ai_status', {});
      setLocalAiStatus(status);
      setLocalAiConfig(status.config);
      setLocalAiModelPaths((prev) => ({
        generation: prev.generation || status.runtime.generation.loaded_model_path || '',
        embedding: prev.embedding || status.runtime.embedding.loaded_model_path || '',
      }));
      setLocalAiError('');
    } catch (error) {
      console.error('[SettingsView] get_local_ai_status failed:', error);
      setLocalAiError(String(error));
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

  // Load configs
  useEffect(() => {
    const loadConfigs = async () => {
      try {
        const [aiConfig, pinStatus, clearConfig, hotkeyConfig, syncConfig, excludedConfig, localStatus, localQueueStatus, localBenchmarkStatus, localRuntimeCatalog, localCatalog] = await Promise.all([
          invoke<AiConfig>('load_ai_config', {}),
          invoke<boolean>('has_pin', {}),
          invoke<ClearOnLockConfig>('get_clear_on_lock_config', {}),
          invoke<HotkeyConfig>('load_hotkey_config', {}),
          invoke<SyncConfig>('load_sync_config', {}),
          invoke<ExcludedAppsConfig>('get_excluded_apps_config', {}),
          invoke<LocalAiStatus>('get_local_ai_status', {}),
          invoke<LocalAiQueueStatus>('get_local_ai_queue_status', {}),
          invoke<LocalAiBenchmarkRunStatus>('get_local_ai_benchmark_status', {}),
          invoke<LocalAiRuntimeCatalog>('get_local_ai_runtime_catalog', {}),
          invoke<LocalAiModelCatalog>('get_local_ai_model_catalog', {}),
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
        setLocalAiStatus(localStatus);
        setLocalAiQueueStatus(localQueueStatus);
        setLocalAiBenchmarkStatus(localBenchmarkStatus);
        setLocalAiRuntimeCatalog(localRuntimeCatalog);
        setLocalAiCatalog(localCatalog);
        setLocalAiConfig(localStatus.config);
        setLocalAiModelPaths((prev) => ({
          generation: prev.generation || localStatus.runtime.generation.loaded_model_path || '',
          embedding: prev.embedding || localStatus.runtime.embedding.loaded_model_path || '',
        }));
        const setupPlan = await invoke<LocalAiSetupPlan>('get_local_ai_setup_plan', {
          config: localStatus.config,
        });
        setLocalAiSetupPlan(setupPlan);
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
  }, [activeTab, localAiConfig, refreshLocalAiSetupPlan]);

  useEffect(() => {
    if (activeTab !== 'ai') {
      return undefined;
    }

    let mounted = true;
    const unlisteners: UnlistenFn[] = [];

    const subscribe = async () => {
      const queueEvents = [
        'local-ai-progress',
        'local-ai-complete',
        'local-ai-error',
        'local-ai-queue-status',
        'local-ai-status-refresh',
      ] as const;

      for (const eventName of queueEvents) {
        const unlisten = await listen(eventName, () => {
          if (mounted) {
            if (eventName === 'local-ai-status-refresh') {
              void refreshLocalAiStatus();
              void refreshLocalAiBenchmarkStatus();
              void refreshLocalAiSetupPlan();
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
            void refreshLocalAiSetupPlan();
          }
        }),
      );

      unlisteners.push(
        await listen<LocalAiModelDownloadStatus>('local-ai-model-download-status', (event) => {
          if (!mounted) {
            return;
          }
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
          if (mounted) {
            void refreshLocalAiCatalog();
            void refreshLocalAiSetupPlan();
          }
        }),
      );

      unlisteners.push(
        await listen<LocalAiRuntimeDownloadStatus>('local-ai-runtime-download-status', (event) => {
          if (!mounted) {
            return;
          }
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
          if (mounted) {
            void refreshLocalAiRuntimeCatalog();
            void refreshLocalAiSetupPlan();
          }
        }),
      );
    };

    void subscribe();
    void refreshLocalAiQueueStatus();
    void refreshLocalAiBenchmarkStatus();
    void refreshLocalAiStatus();
    void refreshLocalAiCatalog();
    void refreshLocalAiRuntimeCatalog();
    void refreshLocalAiSetupPlan();

    return () => {
      mounted = false;
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, [
    activeTab,
    refreshLocalAiCatalog,
    refreshLocalAiBenchmarkStatus,
    refreshLocalAiQueueStatus,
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
    (langCode: (typeof LANGUAGES)[number]) => LANGUAGE_FALLBACK_LABELS[langCode],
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

  const localAiProfileLabel = useCallback((profileId: LocalAiProfileId) => {
    const profile = localAiStatus?.profiles.find((entry) => entry.id === profileId);
    const key = localAiProfileLabelKey(profileId);
    const fallback = profile?.label ?? profileId.toUpperCase();
    return translateOrFallback(key, fallback);
  }, [localAiStatus, translateOrFallback]);

  const localAiProfileDescription = useCallback((profileId: LocalAiProfileId) => {
    const profile = localAiStatus?.profiles.find((entry) => entry.id === profileId);
    const key = localAiProfileDescriptionKey(profileId);
    const fallback = profile?.description ?? '';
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

  const localAiRuntimeById = useMemo(
    () => new Map((localAiRuntimeCatalog?.runtimes ?? []).map((runtime) => [runtime.id, runtime])),
    [localAiRuntimeCatalog],
  );

  const localAiModelById = useMemo(
    () => new Map((localAiCatalog?.models ?? []).map((model) => [model.id, model])),
    [localAiCatalog],
  );

  const localAiSetupRuntimeEntry = useMemo(
    () => (
      localAiSetupPlan?.runtime
        ? (localAiRuntimeById.get(localAiSetupPlan.runtime.runtime_id) ?? null)
        : null
    ),
    [localAiRuntimeById, localAiSetupPlan],
  );

  const localAiSetupGenerationEntry = useMemo(
    () => (
      localAiSetupPlan?.generation_model
        ? (localAiModelById.get(localAiSetupPlan.generation_model.model_id) ?? null)
        : null
    ),
    [localAiModelById, localAiSetupPlan],
  );

  const localAiSetupEmbeddingEntry = useMemo(
    () => (
      localAiSetupPlan?.embedding_model
        ? (localAiModelById.get(localAiSetupPlan.embedding_model.model_id) ?? null)
        : null
    ),
    [localAiModelById, localAiSetupPlan],
  );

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

  const handleSaveLocalAi = useCallback(async () => {
    try {
      setLocalAiNotice('');
      setLocalAiError('');
      await invoke('save_local_ai_config', {
        config: {
          ...localAiConfig,
          sensitive_policy: effectiveSensitivePolicy(localAiConfig),
          selected_profile: localAiConfig.profile_mode === 'manual' ? localAiConfig.selected_profile : null,
        },
      });
      await refreshLocalAiStatus();
      await refreshLocalAiSetupPlan(localAiConfig);
      notifyAiConfigChanged();
      setLocalAiNotice(t('settings.ai.local.saved'));
    } catch (error) {
      console.error('[SettingsView] save_local_ai_config failed:', error);
      setLocalAiError(String(error));
    }
  }, [localAiConfig, refreshLocalAiSetupPlan, refreshLocalAiStatus, t]);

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
      setLocalAiNotice('');
      setLocalAiError('');
      const status = await invoke<LocalAiBenchmarkRunStatus>('run_local_ai_benchmark', {
        generationModelPath: localAiModelPaths.generation.trim() || null,
        embeddingModelPath: localAiModelPaths.embedding.trim() || null,
      });
      setLocalAiBenchmarkStatus(status);
      await refreshLocalAiSetupPlan();
      setLocalAiNotice(t('settings.ai.local.benchmark_started'));
    } catch (error) {
      console.error('[SettingsView] run_local_ai_benchmark failed:', error);
      setLocalAiError(String(error));
    }
  }, [localAiModelPaths.embedding, localAiModelPaths.generation, refreshLocalAiSetupPlan, t]);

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
        refreshLocalAiRuntimeCatalog(),
        refreshLocalAiCatalog(),
      ]);
      setLocalAiNotice(t(localAiSetupActionNoticeKey(result.orchestration.current_action ?? result.action)));
    } catch (error) {
      console.error('[SettingsView] advance_local_ai_setup failed:', error);
      setLocalAiError(String(error));
    }
  }, [
    localAiConfig,
    localAiSetupActionNoticeKey,
    refreshLocalAiCatalog,
    refreshLocalAiRuntimeCatalog,
    refreshLocalAiStatus,
    t,
  ]);

  const handleCancelLocalAiSetup = useCallback(async () => {
    try {
      setLocalAiNotice('');
      setLocalAiError('');
      await invoke('cancel_local_ai_setup', {});
      await Promise.all([
        refreshLocalAiStatus(),
        refreshLocalAiRuntimeCatalog(),
        refreshLocalAiCatalog(),
        refreshLocalAiSetupPlan(),
      ]);
      setLocalAiNotice(t('settings.ai.local.setup_notice_cancelled'));
    } catch (error) {
      console.error('[SettingsView] cancel_local_ai_setup failed:', error);
      setLocalAiError(String(error));
    }
  }, [
    refreshLocalAiCatalog,
    refreshLocalAiRuntimeCatalog,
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
        gpu: localAiStatus?.hardware.best_backend_hint ?? 'auto',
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

  const ensureLocalAiLaneLoaded = useCallback(async (lane: LocalAiLaneId) => {
    if (localAiStatus?.runtime[lane].model_loaded) {
      return true;
    }
    return handleLoadLocalAiModel(lane);
  }, [handleLoadLocalAiModel, localAiStatus]);

  const handleRunLocalAiGenerationTest = useCallback(async () => {
    try {
      setIsLocalAiGenerationRunning(true);
      setLocalAiNotice('');
      setLocalAiError('');
      setLocalAiGenerationOutput('');

      const loaded = await ensureLocalAiLaneLoaded('generation');
      if (!loaded) return;

      const prompt = localAiGenerationPrompt.trim() || t('settings.ai.local.test_prompt_default');
      const output = await invoke<string>('local_ai_generate_text', {
        prompt,
        maxTokens: 160,
      });
      setLocalAiGenerationOutput(output || t('settings.ai.local.output_empty'));
      setLocalAiNotice(t('settings.ai.local.generation_test_done'));
      await refreshLocalAiStatus();
    } catch (error) {
      console.error('[SettingsView] local_ai_generate_text failed:', error);
      setLocalAiError(String(error));
    } finally {
      setIsLocalAiGenerationRunning(false);
    }
  }, [ensureLocalAiLaneLoaded, localAiGenerationPrompt, refreshLocalAiStatus, t]);

  const handleRunLocalAiEmbeddingTest = useCallback(async () => {
    try {
      setIsLocalAiEmbeddingRunning(true);
      setLocalAiNotice('');
      setLocalAiError('');
      setLocalAiEmbeddingOutput('');

      const loaded = await ensureLocalAiLaneLoaded('embedding');
      if (!loaded) return;

      const input = localAiEmbeddingInput.trim() || t('settings.ai.local.test_input_default');
      const vectors = await invoke<number[][]>('local_ai_embed_texts', {
        texts: [input],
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
      setLocalAiError(String(error));
    } finally {
      setIsLocalAiEmbeddingRunning(false);
    }
  }, [ensureLocalAiLaneLoaded, localAiEmbeddingInput, refreshLocalAiStatus, t]);

  const handleDownloadLocalAiModel = useCallback(async (model: LocalAiModelCatalogEntry) => {
    try {
      setLocalAiNotice('');
      setLocalAiError('');
      const accepted = model.license_accepted || window.confirm(
        t('settings.ai.local.catalog_license_confirm', {
          name: model.name,
          license: model.license_name,
        }),
      );
      if (!accepted) {
        return;
      }
      await invoke('download_local_ai_model', {
        modelId: model.id,
        acceptLicense: true,
      });
      await Promise.all([refreshLocalAiCatalog(), refreshLocalAiSetupPlan()]);
      setLocalAiNotice(t('settings.ai.local.catalog_download_notice', { name: model.name }));
    } catch (error) {
      console.error('[SettingsView] download_local_ai_model failed:', error);
      setLocalAiError(String(error));
    }
  }, [refreshLocalAiCatalog, refreshLocalAiSetupPlan, t]);

  const handleCancelLocalAiDownload = useCallback(async () => {
    try {
      setLocalAiNotice('');
      setLocalAiError('');
      await invoke('cancel_local_ai_model_download', {});
      await Promise.all([refreshLocalAiCatalog(), refreshLocalAiSetupPlan()]);
    } catch (error) {
      console.error('[SettingsView] cancel_local_ai_model_download failed:', error);
      setLocalAiError(String(error));
    }
  }, [refreshLocalAiCatalog, refreshLocalAiSetupPlan]);

  const handleDeleteLocalAiModel = useCallback(async (model: LocalAiModelCatalogEntry) => {
    try {
      setLocalAiNotice('');
      setLocalAiError('');
      const confirmed = window.confirm(
        t('settings.ai.local.catalog_delete_confirm', { name: model.name }),
      );
      if (!confirmed) {
        return;
      }
      await invoke('delete_local_ai_model', { modelId: model.id });
      await Promise.all([refreshLocalAiCatalog(), refreshLocalAiSetupPlan()]);
      setLocalAiNotice(t('settings.ai.local.catalog_model_deleted', { name: model.name }));
    } catch (error) {
      console.error('[SettingsView] delete_local_ai_model failed:', error);
      setLocalAiError(String(error));
    }
  }, [refreshLocalAiCatalog, refreshLocalAiSetupPlan, t]);

  const handleUseInstalledLocalAiModel = useCallback((model: LocalAiModelCatalogEntry) => {
    if (!model.installed_path || model.lane === 'vision') {
      return;
    }
    setLocalAiModelPaths((prev) => ({
      ...prev,
      [model.lane]: model.installed_path ?? '',
    }));
    setLocalAiNotice(
      t('settings.ai.local.catalog_model_selected', {
        lane: t(localAiLaneLabelKey(model.lane)),
        name: model.name,
      }),
    );
    setLocalAiError('');
  }, [t]);

  const handleDownloadLocalAiRuntime = useCallback(async (runtime: LocalAiRuntimeCatalogEntry) => {
    try {
      setLocalAiNotice('');
      setLocalAiError('');
      await invoke('download_local_ai_runtime', { runtimeId: runtime.id });
      await Promise.all([refreshLocalAiRuntimeCatalog(), refreshLocalAiSetupPlan()]);
      setLocalAiNotice(
        t('settings.ai.local.catalog_download_notice', { name: runtime.label }),
      );
    } catch (error) {
      console.error('[SettingsView] download_local_ai_runtime failed:', error);
      setLocalAiError(String(error));
    }
  }, [refreshLocalAiRuntimeCatalog, refreshLocalAiSetupPlan, t]);

  const handleCancelLocalAiRuntimeDownload = useCallback(async () => {
    try {
      setLocalAiNotice('');
      setLocalAiError('');
      await invoke('cancel_local_ai_runtime_download', {});
      await Promise.all([refreshLocalAiRuntimeCatalog(), refreshLocalAiSetupPlan()]);
    } catch (error) {
      console.error('[SettingsView] cancel_local_ai_runtime_download failed:', error);
      setLocalAiError(String(error));
    }
  }, [refreshLocalAiRuntimeCatalog, refreshLocalAiSetupPlan]);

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
        const confirmed = window.confirm(
          t('settings.ai.local.catalog_delete_confirm', { name: runtime.label }),
        );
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
  }, [refreshLocalAiRuntimeCatalog, refreshLocalAiSetupPlan, refreshLocalAiStatus, t]);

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
                  setLocalAiConfig((prev) => ({
                    ...prev,
                    mode,
                    sensitive_policy: mode === 'local_only' ? 'never_send' : prev.sensitive_policy,
                  }));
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
                      setLocalAiConfig((prev) => ({ ...prev, sensitive_policy: policy }));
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

          {localAiStatus?.config.safe_mode ? (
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

          {localAiSetupPlan ? (
            <div className="cn-settings__group cn-settings__group--panel">
              <div className="cn-settings__group-title">{t('settings.ai.local.setup_title')}</div>
              <span className="cn-settings__hint cn-settings__hint--settings-summary">
                {t('settings.ai.local.setup_desc')}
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
              <span className="cn-settings__hint cn-settings__hint--settings-summary">
                {localAiSetupPlan.benchmark_reason}
              </span>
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
                {localAiSetupSessionActive ? (
                  <div className="cn-settings__actions">
                    <button className="cn-settings__btn" onClick={() => void handleCancelLocalAiSetup()}>
                      <span>{t('actions.cancel')}</span>
                    </button>
                  </div>
                ) : localAiSetupCanAdvance || localAiSetupSessionCanResume ? (
                  <div className="cn-settings__actions">
                    <button className="cn-settings__btn" onClick={() => void handleAdvanceLocalAiSetup()}>
                      <span>{localAiSetupActionLabel(localAiSetupCurrentAction)}</span>
                    </button>
                  </div>
                ) : null}
              </div>
              <div className="cn-settings__catalog-grid">
                <div className="cn-settings__catalog-card">
                  <div className="cn-settings__row cn-settings__row--wrap">
                    <div className="cn-settings__stack">
                      <span className="cn-settings__choice-name">{t('settings.ai.local.runtime')}</span>
                      <span className="cn-settings__hint">
                        {localAiSetupPlan.runtime?.label ?? t('settings.ai.local.setup_missing')}
                      </span>
                    </div>
                    <div className="cn-settings__badge-row">
                      <span className={`cn-settings__badge${localAiSetupPlan.runtime_ready ? ' cn-settings__badge--ok' : ''}`}>
                        {t(localAiSetupPlan.runtime_ready ? 'settings.ai.local.setup_ready' : 'settings.ai.local.setup_not_ready')}
                      </span>
                      {localAiSetupPlan.runtime ? (
                        <span className="cn-settings__badge">
                          {t(localAiRuntimeBackendKey(localAiSetupPlan.runtime.backend))}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  {localAiSetupPlan.runtime ? (
                    <>
                      <span className="cn-settings__hint">{localAiSetupPlan.runtime.description}</span>
                      <div className="cn-settings__badge-row">
                        {localAiSetupPlan.runtime.active ? (
                          <span className="cn-settings__badge cn-settings__badge--ok">
                            {t('settings.ai.local.runtime_active_badge')}
                          </span>
                        ) : null}
                        {localAiSetupPlan.runtime.installed ? (
                          <span className="cn-settings__badge">
                            {t(localAiRuntimeInstallStateKey('installed'))}
                          </span>
                        ) : (
                          <span className="cn-settings__badge cn-settings__badge--danger">
                            {t('settings.ai.local.setup_missing')}
                          </span>
                        )}
                      </div>
                      {!localAiSetupPlan.runtime_ready && localAiSetupRuntimeEntry ? (
                        <div className="cn-settings__actions">
                          {!localAiSetupRuntimeEntry.installed ? (
                            <button className="cn-settings__btn" onClick={() => void handleDownloadLocalAiRuntime(localAiSetupRuntimeEntry)}>
                              <span>{t('settings.ai.local.catalog_download')}</span>
                            </button>
                          ) : null}
                          {localAiSetupRuntimeEntry.installed && !localAiSetupRuntimeEntry.active ? (
                            <button className="cn-settings__btn" onClick={() => void handleActivateLocalAiRuntime(localAiSetupRuntimeEntry)}>
                              <span>{t('settings.ai.local.runtime_activate')}</span>
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </>
                  ) : null}
                </div>

                {[localAiSetupPlan.generation_model, localAiSetupPlan.embedding_model].filter(Boolean).map((planModel) => {
                  const item = planModel!;
                  const catalogEntry =
                    item.lane === 'generation' ? localAiSetupGenerationEntry : localAiSetupEmbeddingEntry;
                  const labelKey =
                    item.lane === 'generation'
                      ? 'settings.ai.local.generation_model'
                      : 'settings.ai.local.embedding_model';
                  const laneReady =
                    item.lane === 'generation'
                      ? localAiSetupPlan.generation_ready
                      : localAiSetupPlan.embedding_ready;

                  return (
                    <div key={item.model_id} className="cn-settings__catalog-card">
                      <div className="cn-settings__row cn-settings__row--wrap">
                        <div className="cn-settings__stack">
                          <span className="cn-settings__choice-name">{t(labelKey)}</span>
                          <span className="cn-settings__hint">{item.name}</span>
                        </div>
                        <div className="cn-settings__badge-row">
                          <span className={`cn-settings__badge${laneReady ? ' cn-settings__badge--ok' : ''}`}>
                            {t(laneReady ? 'settings.ai.local.setup_ready' : 'settings.ai.local.setup_not_ready')}
                          </span>
                          {item.required ? null : (
                            <span className="cn-settings__badge cn-settings__badge--subtle">
                              {t('settings.ai.local.setup_optional')}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="cn-settings__badge-row">
                        <span className="cn-settings__badge">{item.variant}</span>
                        <span className="cn-settings__badge">{item.license_name}</span>
                        {item.loaded_on_lane ? (
                          <span className="cn-settings__badge cn-settings__badge--ok">
                            {t('settings.ai.local.model_loaded')}
                          </span>
                        ) : null}
                      </div>
                      {item.installed_path ? (
                        <span className="cn-settings__hint cn-settings__hint--mono">
                          {item.installed_path}
                        </span>
                      ) : (
                        <span className="cn-settings__hint">{t('settings.ai.local.setup_missing')}</span>
                      )}
                      {!laneReady && catalogEntry ? (
                        <div className="cn-settings__actions">
                          {!catalogEntry.installed_path ? (
                            <button className="cn-settings__btn" onClick={() => void handleDownloadLocalAiModel(catalogEntry)}>
                              <span>{t('settings.ai.local.catalog_download')}</span>
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="cn-settings__group cn-settings__group--panel">
            <div className="cn-settings__group-title">{t('settings.ai.local.runtime')}</div>
            <div className="cn-settings__badge-row">
              <span className="cn-settings__badge">
                {t(localAiEngineStatusKey(localAiStatus?.worker.status ?? 'missing'))}
            </span>
            <span className="cn-settings__badge">
              {localAiStatus?.hardware.best_backend_hint?.toUpperCase() ?? 'CPU'}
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
                          disabled={isLaneBusy}
                        >
                          <span>{t('settings.ai.local.start_lane')}</span>
                        </button>
                        <button
                          className="cn-settings__btn"
                          onClick={() => handleLocalAiLaneAction(lane, 'ping')}
                          disabled={isLaneBusy}
                        >
                          <span>{t('settings.ai.local.ping_lane')}</span>
                        </button>
                        <button
                          className="cn-settings__btn"
                          onClick={() => handleLocalAiLaneAction(lane, 'stop')}
                          disabled={isLaneBusy}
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
      </div>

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
        {localAiQueueStatus?.pending_count ? (
          <div className="cn-settings__actions">
            <button className="cn-settings__btn cn-settings__btn--danger" onClick={() => void handleClearLocalAiQueue()}>
              <span>{t('settings.ai.local.queue_clear_pending')}</span>
            </button>
          </div>
        ) : null}
      </div>

      <div className="cn-settings__group cn-settings__group--panel">
        <div className="cn-settings__group-title">{t('settings.ai.local.profile')}</div>
        <div className="cn-settings__actions">
          <button
            className={`cn-settings__btn${localAiConfig.profile_mode === 'auto' ? ' cn-settings__btn--active' : ''}`}
            onClick={() => setLocalAiConfig((prev) => ({ ...prev, profile_mode: 'auto', selected_profile: null }))}
          >
            <span>{t('settings.ai.local.auto_profile')}</span>
          </button>
          <button
            className={`cn-settings__btn${localAiConfig.profile_mode === 'manual' ? ' cn-settings__btn--active' : ''}`}
            onClick={() =>
              setLocalAiConfig((prev) => ({
                ...prev,
                profile_mode: 'manual',
                selected_profile: prev.selected_profile ?? localAiStatus?.hardware.recommended_profile ?? 'baseline_6gb',
              }))
            }
          >
            <span>{t('settings.ai.local.manual_profile')}</span>
          </button>
          <button className="cn-settings__btn" onClick={refreshLocalAiStatus}>
            <IconRefresh size={12} />
            <span>{t('actions.refresh')}</span>
          </button>
          <button className="cn-settings__btn" onClick={handleClearLocalAiBenchmark}>
            <span>{t('settings.ai.local.clear_benchmark')}</span>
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
                onClick={() =>
                  setLocalAiConfig((prev) => ({
                    ...prev,
                    profile_mode: 'manual',
                    selected_profile: profile.id,
                  }))
                }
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
            <span className="cn-settings__label">{t('settings.ai.local.keep_embedding_warm')}</span>
            <button
              className={`cn-settings__toggle${localAiConfig.keep_embedding_warm ? ' cn-settings__toggle--on' : ''}`}
              onClick={() => setLocalAiConfig((prev) => ({ ...prev, keep_embedding_warm: !prev.keep_embedding_warm }))}
            >
              <div className="cn-settings__toggle-dot" />
            </button>
          </div>
          <div className="cn-settings__row">
            <span className="cn-settings__label">{t('settings.ai.local.keep_generation_warm')}</span>
            <button
              className={`cn-settings__toggle${localAiConfig.keep_generation_warm ? ' cn-settings__toggle--on' : ''}`}
              onClick={() => setLocalAiConfig((prev) => ({ ...prev, keep_generation_warm: !prev.keep_generation_warm }))}
            >
              <div className="cn-settings__toggle-dot" />
            </button>
          </div>
          <div className="cn-settings__row">
            <span className="cn-settings__label">{t('settings.ai.local.enable_vision_lane')}</span>
            <button
              className={`cn-settings__toggle${localAiConfig.enable_vision_lane ? ' cn-settings__toggle--on' : ''}`}
              onClick={() => setLocalAiConfig((prev) => ({ ...prev, enable_vision_lane: !prev.enable_vision_lane }))}
            >
              <div className="cn-settings__toggle-dot" />
            </button>
          </div>
        </div>
      </div>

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
                      <button className="cn-settings__btn" onClick={() => void handleDownloadLocalAiRuntime(runtime)}>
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
          <div className="cn-settings__catalog-grid">
            {localAiCatalog.models.map((model) => {
              const isDownloading = localAiCatalog.download.model_id === model.id
                && ['downloading', 'verifying'].includes(localAiCatalog.download.state);
              const canUseInstalled = Boolean(model.installed_path && model.lane !== 'vision');
              return (
                <div key={model.id} className="cn-settings__catalog-card">
                  <div className="cn-settings__row cn-settings__row--wrap">
                    <div className="cn-settings__stack">
                      <span className="cn-settings__choice-name">{model.name}</span>
                      <span className="cn-settings__hint">{model.variant}</span>
                    </div>
                    <div className="cn-settings__badge-row">
                      <span className={`cn-settings__badge${model.state === 'revoked' ? ' cn-settings__badge--danger' : ''}`}>
                        {t(localAiModelStateKey(model.state))}
                      </span>
                      {model.revoked ? (
                        <span className="cn-settings__badge cn-settings__badge--danger">
                          {t('settings.ai.local.catalog_revoked')}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="cn-settings__badge-row">
                    <span className="cn-settings__badge">
                      {t('settings.ai.local.catalog_lane')}: {localAiModelLaneLabel(model.lane)}
                    </span>
                    <span className="cn-settings__badge">
                      {t('settings.ai.local.catalog_size')}: {formatStorageBytes(model.size_bytes)}
                    </span>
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
                      <button className="cn-settings__btn" onClick={() => void handleDownloadLocalAiModel(model)}>
                        <span>{t('settings.ai.local.catalog_download')}</span>
                      </button>
                    ) : null}
                    {isDownloading ? (
                      <button className="cn-settings__btn cn-settings__btn--danger" onClick={() => void handleCancelLocalAiDownload()}>
                        <span>{t('settings.ai.local.catalog_cancel')}</span>
                      </button>
                    ) : null}
                    {canUseInstalled ? (
                      <button className="cn-settings__btn" onClick={() => handleUseInstalledLocalAiModel(model)}>
                        <span>{t('settings.ai.local.catalog_use_model', { lane: localAiModelLaneLabel(model.lane) })}</span>
                      </button>
                    ) : null}
                    {model.installed_path ? (
                      <button className="cn-settings__btn cn-settings__btn--danger" onClick={() => void handleDeleteLocalAiModel(model)}>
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
              disabled={isLocalAiGenerationRunning}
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
              disabled={isLocalAiEmbeddingRunning}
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
              {translateOrFallback(
                aiStatusKey,
                aiReadiness.canUseAnyAi ? 'READY' : aiReadiness.mode === 'no_ai' ? 'DISABLED' : 'NEEDS SETUP',
              )}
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
                        ? t(`settings.ai.route_labels.${aiReadiness.routeKind}`, {
                          defaultValue: aiReadiness.routeKind.toUpperCase(),
                        })
                        : translateOrFallback(aiStatusKey, 'NEEDS SETUP')}
                    </span>
                  </div>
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
              ))}
          </div>
        </div>
      </div>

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
