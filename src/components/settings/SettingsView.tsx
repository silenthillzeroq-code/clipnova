import { useState, useCallback, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { IconShield, IconDelete, IconPlus, IconCheck, IconClose } from '../common/BrutalIcons';
import i18n from '../../i18n';
import type { AiConfig, ClearOnLockConfig, ExcludedAppsConfig, HotkeyConfig, SyncConfig } from '../../lib/types';
import { getAiReadiness } from '../../lib/aiCapabilities';
import './SettingsView.css';

type SettingsTab = 'appearance' | 'language' | 'ai' | 'security' | 'hotkeys' | 'storage' | 'sync' | 'excluded_apps' | 'extension' | 'collections';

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
  { id: 'catppuccin-frappe', name: 'FRAPPÉ', colors: ['#303446', '#383c50', '#8caaee'] },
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

const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Español' },
  { code: 'de', name: 'Deutsch' },
  { code: 'fr', name: 'Français' },
  { code: 'zh', name: '中文' },
  { code: 'pl', name: 'Polski' },
  { code: 'ru', name: 'Русский' },
  { code: 'uk', name: 'Українська' },
];

const AI_PROVIDERS = ['openai', 'gemini', 'anthropic', 'ollama'];

function parseHotkeyModifiers(value: string): string[] {
  return value
    .split(/[+,]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function SettingsView() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance');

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
  const [hotkeyModifiers, setHotkeyModifiers] = useState('');
  const [hotkeyKey, setHotkeyKey] = useState('');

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
        setHotkeyModifiers((hotkeyConfig.modifiers || []).join('+'));
        setHotkeyKey(hotkeyConfig.key || '');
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

  const aiDraftConfig = useMemo<AiConfig>(() => ({
    provider: aiProvider,
    api_key: aiApiKey,
    model: aiModel || null,
    base_url: aiBaseUrl || null,
    auto_categorize: aiAutoCategorize,
    auto_summary: aiAutoSummary,
  }), [aiProvider, aiApiKey, aiModel, aiBaseUrl, aiAutoCategorize, aiAutoSummary]);

  const aiReadiness = useMemo(() => getAiReadiness(aiDraftConfig), [aiDraftConfig]);

  const aiSummaryKey = useMemo(() => {
    if (!aiReadiness.isConfigured && aiReadiness.provider.requiresApiKey) {
      return 'settings.ai.summary_needs_key';
    }
    if (aiReadiness.provider.isLocal) {
      return 'settings.ai.summary_local';
    }
    if (!aiReadiness.provider.supportsSemanticSearch) {
      return 'settings.ai.summary_no_embeddings';
    }
    return 'settings.ai.summary_ready';
  }, [aiReadiness]);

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

  const handleApplyHotkey = useCallback(async () => {
    try {
      const modifiers = parseHotkeyModifiers(hotkeyModifiers);
      const trimmedKey = hotkeyKey.trim().toUpperCase();
      if (trimmedKey.length === 0) return;

      await invoke('save_hotkey_config', {
        config: { modifiers, key: trimmedKey },
      });
      await invoke('re_register_hotkey', { modifiers, key: trimmedKey });
      setHotkeyModifiers(modifiers.join('+'));
      setHotkeyKey(trimmedKey);
    } catch (error) {
      console.error('[SettingsView] apply hotkey failed:', error);
    }
  }, [hotkeyModifiers, hotkeyKey]);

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
            <>
              {theme.category && (
                <div key={`cat-${theme.category}`} className="cn-settings__theme-category">
                  {theme.category}
                </div>
              )}
              <div
                key={theme.id}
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
            </>
          ))}
        </div>
      </div>
    </>
  );

  const renderLanguage = () => (
    <div className="cn-settings__group">
      <div className="cn-settings__group-title">{t('settings.appearance.language')}</div>
      {LANGUAGES.map((lang) => (
        <div key={lang.code} className="cn-settings__row">
          <span className="cn-settings__label">{lang.name}</span>
          <button
            className={`cn-settings__btn${i18n.language === lang.code ? '' : ''}`}
            onClick={() => handleLanguageChange(lang.code)}
          >
            {i18n.language === lang.code ? <IconCheck size={12} /> : null}
            <span>{i18n.language === lang.code ? t('settings.appearance.current') : ''}</span>
          </button>
        </div>
      ))}
    </div>
  );

  const renderAi = () => (
    <>
      <div className="cn-settings__group">
        <div className="cn-settings__group-title">{t('settings.ai.status')}</div>
        <div className="cn-settings__badge-row">
          <span className="cn-settings__badge">{aiReadiness.provider.label}</span>
          <span className="cn-settings__badge">
            {t(aiReadiness.provider.isLocal ? 'settings.ai.local_provider' : 'settings.ai.cloud_provider')}
          </span>
          <span className={`cn-settings__badge${aiReadiness.isConfigured ? '' : ' cn-settings__badge--danger'}`}>
            {t(aiReadiness.isConfigured ? 'settings.ai.status_ready' : 'settings.ai.status_needs_setup')}
          </span>
        </div>
        <span className="cn-settings__hint">{t(aiSummaryKey)}</span>
        {aiNotice && (
          <span className={`cn-settings__badge${aiNotice === 'embeddings_failed' ? ' cn-settings__badge--danger' : ''}`}>
            {t(`settings.ai.${aiNotice}`)}
          </span>
        )}
      </div>

      <div className="cn-settings__group">
        <div className="cn-settings__group-title">{t('settings.ai.capabilities')}</div>
        <div className="cn-settings__capability-list">
          {aiReadiness.capabilities.map((capability) => (
            <div key={capability.id} className="cn-settings__capability-row">
              <span className="cn-settings__label">
                {t(`settings.ai.capability_labels.${capability.id}`)}
              </span>
              <span
                className={`cn-settings__badge${capability.status === 'ready' || capability.status === 'available'
                  ? ''
                  : ' cn-settings__badge--danger'
                  }`}
              >
                {t(`settings.ai.capability_${capability.status}`)}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="cn-settings__group">
        <div className="cn-settings__group-title">{t('labels.ai')}</div>
        <div className="cn-settings__row">
          <span className="cn-settings__label">{t('settings.ai.provider')}</span>
          <select
            className="cn-settings__select"
            value={aiProvider}
            onChange={(e) => setAiProvider(e.target.value)}
          >
            {AI_PROVIDERS.map((p) => (
              <option key={p} value={p}>{p.toUpperCase()}</option>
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
          {aiKeyValid !== null && (
            <span className={`cn-settings__badge${aiKeyValid ? '' : ' cn-settings__badge--danger'}`}>
              {aiKeyValid ? t('settings.ai.valid') : t('settings.ai.invalid')}
            </span>
          )}
          <button className="cn-settings__btn" onClick={handleSaveAi}>
            <span>{t('settings.ai.save')}</span>
          </button>
        </div>
      </div>
    </>
  );

  const renderSecurity = () => (
    <>
      <div className="cn-settings__group">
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
              placeholder="PIN"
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
      <div className="cn-settings__group">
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
      <div className="cn-settings__group">
        <div className="cn-settings__group-title">{t('settings.security.expire_sensitive', 'Auto-Expire Sensitive Clips')}</div>
        <span className="cn-settings__hint">{t('settings.security.expire_sensitive_desc', 'Automatically delete clips flagged as sensitive (passwords, tokens, keys) after a set period.')}</span>
        <div className="cn-settings__row">
          <span className="cn-settings__label">{t('settings.security.expire_enabled', 'Enable Auto-Expire')}</span>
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
              <span className="cn-settings__label">{t('settings.security.expire_hours', 'Max Age (hours)')}</span>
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
                <span>{t('settings.security.expire_now', 'Expire Now')}</span>
              </button>
              {expireResult !== null && (
                <span className="cn-settings__badge">
                  {t('settings.storage.deleted', 'Deleted')}: {expireResult}
                </span>
              )}
            </div>
          </>
        )}
      </div>
      <div className="cn-settings__group">
        <div className="cn-settings__group-title">{t('settings.security.saved_forms', '📝 Saved Forms')}</div>
        <span className="cn-settings__hint">{t('settings.security.saved_forms_desc', 'Form Memory captures form data when you submit forms in the browser extension. Manage captured data and per-domain controls here.')}</span>
        <div className="cn-settings__row">
          <span className="cn-settings__label">{t('settings.security.form_memory_enabled', 'Enable Form Memory')}</span>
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
        <span className="cn-settings__badge">{t('settings.security.total_sessions', 'Total saved')}: {fmStats.total_sessions}</span>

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
                  title={t('settings.security.clear_domain', 'Clear')}
                >
                  <span>🗑️</span>
                </button>
                <button
                  className="cn-settings__btn cn-settings__btn--sm"
                  onClick={async () => {
                    await invoke('form_memory_block_domain', { domain: d.domain }).catch(() => { });
                    setFmBlockedDomains((prev) => prev.includes(d.domain) ? prev : [...prev, d.domain]);
                  }}
                  title={t('settings.security.block_domain', 'Block')}
                >
                  <span>⛔</span>
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Blocked domains */}
        {fmBlockedDomains.length > 0 && (
          <>
            <div className="cn-settings__group-title" style={{ marginTop: 8, fontSize: 11 }}>
              {t('settings.security.blocked_domains', 'Blocked Domains')}
            </div>
            <div className="cn-settings__fm-table">
              {fmBlockedDomains.map((d) => (
                <div key={d} className="cn-settings__fm-row">
                  <span className="cn-settings__fm-domain">⛔ {d}</span>
                  <button
                    className="cn-settings__btn cn-settings__btn--sm"
                    onClick={async () => {
                      await invoke('form_memory_unblock_domain', { domain: d }).catch(() => { });
                      setFmBlockedDomains((prev) => prev.filter((x) => x !== d));
                    }}
                  >
                    <span>{t('settings.security.unblock', 'Unblock')}</span>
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
            placeholder={t('settings.security.block_domain_placeholder', 'example.com')}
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
            <span>⛔ {t('settings.security.block', 'Block')}</span>
          </button>
        </div>
      </div>
    </>
  );

  const renderHotkeys = () => (
    <div className="cn-settings__group">
      <div className="cn-settings__group-title">{t('settings.hotkeys.global_hotkey')}</div>
      <div className="cn-settings__row">
        <span className="cn-settings__label">{t('settings.hotkeys.modifiers')}</span>
        <input
          className="cn-settings__input"
          value={hotkeyModifiers}
          onChange={(e) => setHotkeyModifiers(e.target.value)}
          placeholder={t('settings.hotkeys.modifiers_placeholder', 'Ctrl+Shift')}
        />
      </div>
      <div className="cn-settings__row">
        <span className="cn-settings__label">{t('settings.hotkeys.key')}</span>
        <input
          className="cn-settings__input"
          value={hotkeyKey}
          onChange={(e) => setHotkeyKey(e.target.value)}
          placeholder={t('settings.hotkeys.key_placeholder', 'V')}
        />
      </div>
      <button className="cn-settings__btn" onClick={handleApplyHotkey}>
        <span>{t('settings.hotkeys.apply')}</span>
      </button>
    </div>
  );

  const renderStorage = () => (
    <div className="cn-settings__group">
      <div className="cn-settings__group-title">{t('settings.storage.cleanup')}</div>
      <div className="cn-settings__row">
        <span className="cn-settings__label">{t('settings.storage.days')}</span>
        <input
          className="cn-settings__input"
          type="number"
          value={cleanupDays}
          onChange={(e) => setCleanupDays(e.target.value)}
          style={{ maxWidth: 80 }}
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
        <div className="cn-settings__group-title">{t('settings.excluded.apps_title', 'Excluded Apps')}</div>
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
        <div className="cn-settings__group-title">{t('settings.excluded.urls_title', 'Blacklisted URLs')}</div>
        <span className="cn-settings__hint">{t('settings.excluded.urls_desc', 'Clips from these URLs/domains will not be saved. Use domain fragments like "facebook.com".')}</span>
        <div className="cn-settings__row">
          <input
            className="cn-settings__input"
            value={newBlacklistUrl}
            onChange={(e) => setNewBlacklistUrl(e.target.value)}
            placeholder={t('settings.excluded.url_placeholder', 'e.g. facebook.com')}
            onKeyDown={(e) => e.key === 'Enter' && handleAddBlacklistUrl()}
          />
          <button className="cn-settings__btn" onClick={handleAddBlacklistUrl}>
            <IconPlus size={12} />
            <span>{t('settings.excluded.add')}</span>
          </button>
        </div>
        {blacklistedUrls.length === 0 ? (
          <span className="cn-settings__label">{t('settings.excluded.no_urls', 'No blacklisted URLs')}</span>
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
    <div className="cn-settings__section">
      {/* WS Connection Status */}
      <span className="cn-settings__section-title">{t('settings.extension.connection')}</span>
      <div className="cn-settings__row">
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
            🔑 {t('settings.extension.auth_failures', 'Auth Failures')}: {extStatus.authFailures}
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

      {/* Auto-Tag Rules */}
      <span className="cn-settings__section-title">{t('settings.extension.auto_tag_rules')}</span>
      <span className="cn-settings__label">{t('settings.extension.auto_tag_desc')}</span>
      <div className="cn-settings__row">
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
            <span className="cn-settings__app-name">{rule.domain_pattern} → {rule.tag}</span>
            <button className="cn-settings__btn cn-settings__btn--danger" onClick={() => handleDeleteAutoTagRule(rule.id)}>
              <IconClose size={12} />
            </button>
          </div>
        ))
      )}

      {/* WebSocket Port */}
      <div className="cn-settings__row" style={{ marginTop: '12px' }}>
        <span className="cn-settings__label">WebSocket:</span>
        <span className="cn-settings__label">ws://localhost:59210</span>
      </div>

      {/* Auth Token */}
      <span className="cn-settings__section-title">{t('settings.extension.token_title', '🔑 Auth Token')}</span>
      <span className="cn-settings__hint">{t('settings.extension.token_desc', 'Copy this token and paste it in the browser extension to authorize the connection.')}</span>
      <div className="cn-settings__row">
        <input
          className="cn-settings__input"
          type="password"
          value={wsToken}
          readOnly
          style={{ fontFamily: 'monospace', letterSpacing: '0.05em' }}
          onClick={(e) => (e.target as HTMLInputElement).type = 'text'}
          onBlur={(e) => (e.target as HTMLInputElement).type = 'password'}
        />
        <button className="cn-settings__btn" onClick={() => {
          navigator.clipboard.writeText(wsToken);
        }}>
          <span>📋 {t('actions.copy', 'Copy')}</span>
        </button>
        <button className="cn-settings__btn cn-settings__btn--danger" onClick={async () => {
          try {
            const newToken = await invoke<string>('regenerate_ws_token', {});
            setWsToken(newToken);
            loadExtensionStatus();
          } catch (e) { console.error('[Settings] regenerate ws token:', e); }
        }}>
          <span>🔄 {t('settings.extension.regenerate', 'Regenerate')}</span>
        </button>
      </div>
    </div>
  );

  const renderCollections = () => (
    <>
      <div className="cn-settings__group">
        <div className="cn-settings__group-title">{t('settings.collections.title', 'Smart Collections')}</div>
        <span className="cn-settings__hint">{t('settings.collections.desc', 'Create rule-based collections that automatically match clips by content type, source, tags, etc.')}</span>
      </div>

      <div className="cn-settings__group">
        <div className="cn-settings__group-title">{t('settings.collections.new', 'New Collection')}</div>
        <div className="cn-settings__row">
          <input
            className="cn-settings__input"
            value={newCollName}
            onChange={(e) => setNewCollName(e.target.value)}
            placeholder={t('settings.collections.name_placeholder', 'Collection Name')}
          />
          <input
            className="cn-settings__input"
            value={newCollIcon}
            onChange={(e) => setNewCollIcon(e.target.value)}
            style={{ maxWidth: 50, textAlign: 'center' }}
          />
        </div>

        <div className="cn-settings__row">
          <span className="cn-settings__label">{t('settings.collections.match_mode', 'Match Mode')}</span>
          <button
            className={`cn-settings__toggle${newCollMatchAll ? ' cn-settings__toggle--on' : ''}`}
            onClick={() => setNewCollMatchAll((v) => !v)}
          >
            <div className="cn-settings__toggle-dot" />
          </button>
          <span className="cn-settings__hint" style={{ marginLeft: 8 }}>
            {newCollMatchAll ? 'AND (all rules must match)' : 'OR (any rule can match)'}
          </span>
        </div>

        {newCollRules.map((rule, idx) => (
          <div key={idx} className="cn-settings__row" style={{ gap: 4, flexWrap: 'wrap' }}>
            <select
              className="cn-settings__select"
              value={rule.field}
              onChange={(e) => {
                const r = [...newCollRules];
                r[idx] = { ...r[idx], field: e.target.value };
                setNewCollRules(r);
              }}
            >
              <option value="content_type">Content Type</option>
              <option value="source_app">Source App</option>
              <option value="source_url">Source URL</option>
              <option value="content">Content</option>
              <option value="ai_category">AI Category</option>
              <option value="tag">Tag</option>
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
              <option value="equals">equals</option>
              <option value="contains">contains</option>
              <option value="starts_with">starts with</option>
              <option value="not_contains">not contains</option>
              <option value="regex">regex</option>
            </select>
            <input
              className="cn-settings__input"
              value={rule.value}
              onChange={(e) => {
                const r = [...newCollRules];
                r[idx] = { ...r[idx], value: e.target.value };
                setNewCollRules(r);
              }}
              placeholder="value"
              style={{ minWidth: 100 }}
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
            <span>{t('settings.collections.add_rule', 'Add Rule')}</span>
          </button>
          <button className="cn-settings__btn" onClick={handleAddSmartCollection}>
            <IconCheck size={12} />
            <span>{t('settings.collections.create', 'Create')}</span>
          </button>
        </div>
      </div>

      {smartCollections.length > 0 && (
        <div className="cn-settings__group">
          <div className="cn-settings__group-title">{t('settings.collections.existing', 'Existing Collections')}</div>
          {smartCollections.map((coll) => (
            <div key={coll.id} className="cn-settings__app-item" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
              <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="cn-settings__app-name">{coll.icon} {coll.name}</span>
                <button className="cn-settings__btn cn-settings__btn--danger" onClick={() => handleDeleteSmartCollection(coll.id)}>
                  <IconDelete size={12} />
                </button>
              </div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {coll.rules.map((rule, i) => (
                  <span key={i} className="cn-settings__badge">
                    {rule.field} {rule.operator} "{rule.value}"
                  </span>
                ))}
                <span className="cn-settings__hint" style={{ fontSize: 10 }}>
                  [{coll.match_all ? 'AND' : 'OR'}]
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
