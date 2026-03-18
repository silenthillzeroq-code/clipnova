import { useState, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { IconShield, IconDelete, IconPlus, IconCheck, IconClose } from '../common/BrutalIcons';
import i18n from '../../i18n';
import './SettingsView.css';

type SettingsTab = 'appearance' | 'language' | 'ai' | 'security' | 'hotkeys' | 'storage' | 'sync' | 'excluded_apps' | 'extension';

const TABS: SettingsTab[] = ['appearance', 'language', 'ai', 'security', 'hotkeys', 'storage', 'sync', 'excluded_apps', 'extension'];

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

  // Security state
  const [hasPin, setHasPin] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [clearOnLockEnabled, setClearOnLockEnabled] = useState(false);
  const [autoExpireHours, setAutoExpireHours] = useState('24');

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

  // Extension state
  const [extStatus, setExtStatus] = useState<{ connected: number; browsers: string[] }>({ connected: 0, browsers: [] });
  const [autoTagRules, setAutoTagRules] = useState<{ id: string; domain_pattern: string; tag: string }[]>([]);
  const [newRuleDomain, setNewRuleDomain] = useState('');
  const [newRuleTag, setNewRuleTag] = useState('');

  // Theme state
  const [currentTheme, setCurrentTheme] = useState(
    () => localStorage.getItem('clipnova_theme') || 'dark-default'
  );

  // Load configs
  useEffect(() => {
    const loadConfigs = async () => {
      try {
        const [aiConfig, pinStatus, clearConfig, syncConfig, excludedConfig] = await Promise.all([
          invoke<{ provider: string; api_key: string; model: string; base_url: string; auto_categorize: boolean; auto_summary: boolean }>('load_ai_config', {}),
          invoke<boolean>('has_pin', {}),
          invoke<{ enabled: boolean; auto_expire_hours: number }>('get_clear_on_lock_config', {}),
          invoke<{ url: string; username: string; password: string; enabled: boolean }>('load_sync_config', {}),
          invoke<{ excluded_apps: string[] }>('get_excluded_apps_config', {}),
        ]);
        setAiProvider(aiConfig.provider || 'openai');
        setAiApiKey(aiConfig.api_key || '');
        setAiModel(aiConfig.model || '');
        setAiBaseUrl(aiConfig.base_url || '');
        setAiAutoCategorize(aiConfig.auto_categorize);
        setAiAutoSummary(aiConfig.auto_summary);
        setHasPin(pinStatus);
        setClearOnLockEnabled(clearConfig.enabled);
        setAutoExpireHours(String(clearConfig.auto_expire_hours || 24));
        setSyncUrl(syncConfig.url || '');
        setSyncUsername(syncConfig.username || '');
        setSyncPassword(syncConfig.password || '');
        setSyncEnabled(syncConfig.enabled);
        setExcludedApps(excludedConfig.excluded_apps || []);
      } catch (error) {
        console.error('[SettingsView] loadConfigs failed:', error);
      }
    };
    loadConfigs();
  }, []);

  // ── Handlers ────────────────────────────────

  const handleThemeChange = useCallback((themeId: string) => {
    setCurrentTheme(themeId);
    document.documentElement.setAttribute('data-theme', themeId);
    localStorage.setItem('clipnova_theme', themeId);

    // Sync theme to extension via both HTTP (fallback) and WebSocket (live)
    const locale = localStorage.getItem('clipnova_locale') || i18n.language || 'en';
    invoke('sync_extension_prefs', { themeId, locale }).catch(() => {});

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
      invoke('broadcast_theme_to_extension', { tokens }).catch(() => {});
    });
  }, []);

  const handleLanguageChange = useCallback((lang: string) => {
    i18n.changeLanguage(lang);
    localStorage.setItem('clipnova_locale', lang);
    invoke('sync_extension_prefs', { themeId: currentTheme, locale: lang }).catch(() => {});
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
        config: { enabled: clearOnLockEnabled, auto_expire_hours: Number(autoExpireHours) || 24 },
      });
    } catch (error) {
      console.error('[SettingsView] save_clear_on_lock_config failed:', error);
    }
  }, [clearOnLockEnabled, autoExpireHours]);

  const handleApplyHotkey = useCallback(async () => {
    try {
      await invoke('re_register_hotkey', { modifiers: hotkeyModifiers, key: hotkeyKey });
    } catch (error) {
      console.error('[SettingsView] re_register_hotkey failed:', error);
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
          <button className="cn-settings__btn" onClick={handleValidateAiKey}>
            <IconShield size={12} />
            <span>{t('settings.ai.validate')}</span>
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
          <span className="cn-settings__label">{t('settings.security.auto_expire')}</span>
          <input
            className="cn-settings__input"
            type="number"
            value={autoExpireHours}
            onChange={(e) => setAutoExpireHours(e.target.value)}
            style={{ maxWidth: 80 }}
          />
        </div>
        <button className="cn-settings__btn" onClick={handleSaveClearOnLock}>
          <span>{t('actions.save')}</span>
        </button>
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
          placeholder="Ctrl+Shift"
        />
      </div>
      <div className="cn-settings__row">
        <span className="cn-settings__label">{t('settings.hotkeys.key')}</span>
        <input
          className="cn-settings__input"
          value={hotkeyKey}
          onChange={(e) => setHotkeyKey(e.target.value)}
          placeholder="V"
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
    <div className="cn-settings__group">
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
  );

  // ── EXTENSION ────────────────────────────

  const loadExtensionStatus = useCallback(async () => {
    try {
      const status = await invoke<{ connected_clients: number; browsers: { browser: string; version: string }[] }>('get_extension_status', {});
      setExtStatus({
        connected: status.connected_clients,
        browsers: status.browsers.map(b => `${b.browser} ${b.version}`),
      });
    } catch { setExtStatus({ connected: 0, browsers: [] }); }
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
    </div>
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
