import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useTranslation } from 'react-i18next';

import {
  IconArrowLeft,
  IconClose,
  IconCopy,
  IconDelete,
  IconDownload,
  IconEdit,
  IconEye,
  IconEyeOff,
  IconKey,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconShield,
  IconStar,
  IconWarning,
} from '../common/BrutalIcons';
import { useAppDialogs } from '../common/AppDialogs';
import type {
  VaultDetectedPasswordPayload,
  VaultEntry,
  VaultEntryFull,
  VaultHardeningStatus,
  VaultImportStrategy,
  VaultImportSummary,
  VaultSuggestionReason,
  VaultSuggestionResult,
} from '../../lib/types';
import './VaultWorkspace.css';

type VaultMode = 'compact' | 'full';
type VaultSurface = 'list' | 'add' | 'edit' | 'import';
type VaultLockState = 'loading' | 'setup' | 'locked' | 'unlocked';
type VaultImportFormat = 'auto' | 'chrome_csv' | 'bitwarden_json';
type VaultAutoTypeProfile =
  | 'username_tab_password'
  | 'email_tab_password'
  | 'username_tab_tab_password'
  | 'username_enter_password'
  | 'password_only'
  | 'username_only'
  | 'password_enter';

interface VaultWorkspaceProps {
  mode: VaultMode;
  pendingCapture?: VaultDetectedPasswordPayload | null;
  onPendingCaptureHandled?: () => void;
}

interface VaultFormData {
  title: string;
  username: string;
  password: string;
  url: string;
  notes: string;
  category: string;
  auto_type_profile: VaultAutoTypeProfile;
}

const CATEGORY_OPTIONS = [
  { id: 'login', icon: '[L]', i18nKey: 'vault.cat_login', fallback: 'Login' },
  { id: 'card', icon: '[C]', i18nKey: 'vault.cat_card', fallback: 'Card' },
  { id: 'note', icon: '[N]', i18nKey: 'vault.cat_note', fallback: 'Secure Note' },
  { id: 'identity', icon: '[ID]', i18nKey: 'vault.cat_identity', fallback: 'Identity' },
];

const IMPORT_FORMATS: { id: VaultImportFormat; i18nKey: string; fallback: string }[] = [
  { id: 'auto', i18nKey: 'vault.import_format_auto', fallback: 'Auto-detect' },
  { id: 'chrome_csv', i18nKey: 'vault.import_format_csv', fallback: 'Chrome CSV' },
  { id: 'bitwarden_json', i18nKey: 'vault.import_format_bitwarden', fallback: 'Bitwarden JSON' },
];

const IMPORT_STRATEGIES: { id: VaultImportStrategy; i18nKey: string; fallback: string }[] = [
  { id: 'skip_conflicts', i18nKey: 'vault.import_strategy_skip', fallback: 'Skip conflicts' },
  { id: 'update_existing', i18nKey: 'vault.import_strategy_update', fallback: 'Update existing' },
  { id: 'keep_both', i18nKey: 'vault.import_strategy_keep_both', fallback: 'Keep both' },
];

const AUTO_TYPE_PROFILES: { id: VaultAutoTypeProfile; i18nKey: string; fallback: string }[] = [
  {
    id: 'username_tab_password',
    i18nKey: 'vault.profile_username_tab_password',
    fallback: 'Username -> Tab -> Password',
  },
  {
    id: 'email_tab_password',
    i18nKey: 'vault.profile_email_tab_password',
    fallback: 'Email -> Tab -> Password',
  },
  {
    id: 'username_tab_tab_password',
    i18nKey: 'vault.profile_username_tab_tab_password',
    fallback: 'Username -> Tab -> Tab -> Password',
  },
  {
    id: 'username_enter_password',
    i18nKey: 'vault.profile_username_enter_password',
    fallback: 'Username -> Enter -> Password',
  },
  {
    id: 'password_only',
    i18nKey: 'vault.profile_password_only',
    fallback: 'Password only',
  },
  {
    id: 'username_only',
    i18nKey: 'vault.profile_username_only',
    fallback: 'Username only',
  },
  {
    id: 'password_enter',
    i18nKey: 'vault.profile_password_enter',
    fallback: 'Password -> Enter',
  },
];

function formatVaultDate(value: number): string {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString();
}

function getCategoryLabel(category: string, t: (key: string, fallback?: string) => string): string {
  const option = CATEGORY_OPTIONS.find((item) => item.id === category);
  return option ? t(option.i18nKey, option.fallback) : category.toUpperCase();
}

function getCategoryGlyph(category: string): string {
  const option = CATEGORY_OPTIONS.find((item) => item.id === category);
  return option?.icon ?? '[L]';
}

function getAutoTypeProfileLabel(
  profile: string,
  translate: (key: string, fallback?: string) => string,
): string {
  const option = AUTO_TYPE_PROFILES.find((item) => item.id === profile);
  return option ? translate(option.i18nKey, option.fallback) : profile.toUpperCase();
}

function getDetectedPasswordSourceLabel(
  payload: VaultDetectedPasswordPayload,
  translate: (key: string, fallback?: string, options?: Record<string, unknown>) => string,
): string {
  return payload.source_title
    || payload.source_url
    || payload.source_app
    || translate('vault.detected_password_unknown_source', 'Clipboard watcher');
}

function buildDetectedPasswordDraft(
  payload: VaultDetectedPasswordPayload,
  translate: (key: string, fallback?: string, options?: Record<string, unknown>) => string,
): VaultEntry & { password?: string } {
  const sourceLabel = getDetectedPasswordSourceLabel(payload, translate);
  return {
    id: payload.clip_id ?? `detected-${payload.detected_at}`,
    title: payload.suggested_title || sourceLabel,
    username: '',
    password: payload.password,
    url: payload.source_url ?? '',
    notes: translate(
      'vault.detected_password_notes',
      'Captured from {{source}} on {{date}}',
      {
        source: sourceLabel,
        date: formatVaultDate(payload.detected_at),
      },
    ),
    category: 'login',
    is_favorite: false,
    auto_type_profile: 'username_tab_password',
    created_at: payload.detected_at,
    updated_at: payload.detected_at,
  };
}

function getSuggestionReasonLabel(
  reason: VaultSuggestionReason,
  translate: (key: string, fallback?: string, options?: Record<string, unknown>) => string,
): string {
  if (reason.field === 'favorite') {
    return translate('vault.suggestion_reason_favorite', 'favorite');
  }
  if (reason.field === 'recent') {
    return translate('vault.suggestion_reason_recent', 'recent');
  }
  return translate(`vault.suggestion_reason_${reason.field}`, '{{field}}: {{keyword}}', {
    field: reason.field,
    keyword: reason.keyword,
  });
}

function detectImportFormat(fileName: string): Exclude<VaultImportFormat, 'auto'> | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.csv')) return 'chrome_csv';
  if (lower.endsWith('.json')) return 'bitwarden_json';
  return null;
}

function buildImportAccept(format: VaultImportFormat): string {
  if (format === 'chrome_csv') return '.csv,text/csv';
  if (format === 'bitwarden_json') return '.json,application/json';
  return '.csv,.json,text/csv,application/json';
}

function getTranslatedLabel(
  key: string,
  fallback: string,
  translate: (key: string, fallback: string) => string,
): string {
  return translate(key, fallback);
}

function getImportFormatLabel(
  format: string,
  translate: (key: string, fallback: string) => string,
): string {
  const option = IMPORT_FORMATS.find((item) => item.id === format);
  return option
    ? getTranslatedLabel(option.i18nKey, option.fallback, translate)
    : format.toUpperCase();
}

function getImportStrategyLabel(
  strategy: VaultImportStrategy,
  translate: (key: string, fallback: string) => string,
): string {
  const option = IMPORT_STRATEGIES.find((item) => item.id === strategy);
  return option
    ? getTranslatedLabel(option.i18nKey, option.fallback, translate)
    : strategy.toUpperCase();
}

function inferImportCommand(
  fileName: string,
  selectedFormat: VaultImportFormat,
): 'vault_import_csv' | 'vault_import_bitwarden' | null {
  if (selectedFormat === 'chrome_csv') return 'vault_import_csv';
  if (selectedFormat === 'bitwarden_json') return 'vault_import_bitwarden';

  const detected = detectImportFormat(fileName);
  if (detected === 'chrome_csv') return 'vault_import_csv';
  if (detected === 'bitwarden_json') return 'vault_import_bitwarden';
  return null;
}

function ImportSummaryCard({
  summary,
  onClose,
}: {
  summary: VaultImportSummary;
  onClose?: () => void;
}) {
  const { t } = useTranslation();
  const translateLabel = useCallback(
    (key: string, fallback: string) => t(key, fallback),
    [t],
  );

  return (
    <div className="cn-vault__summary">
      <div className="cn-vault__summary-header">
        <span className="cn-vault__summary-title">{t('vault.import_summary_title', 'IMPORT SUMMARY')}</span>
        {onClose && (
          <button className="cn-vault__icon-btn" onClick={onClose} title={t('actions.close', 'CLOSE')}>
            <IconClose size={12} />
          </button>
        )}
      </div>

      <div className="cn-vault__summary-grid">
        <div className="cn-vault__summary-stat">
          <span className="cn-vault__summary-label">{t('vault.import_processed', 'Processed')}</span>
          <span className="cn-vault__summary-value">{summary.processed}</span>
        </div>
        <div className="cn-vault__summary-stat">
          <span className="cn-vault__summary-label">{t('vault.import_created', 'Created')}</span>
          <span className="cn-vault__summary-value">{summary.created}</span>
        </div>
        <div className="cn-vault__summary-stat">
          <span className="cn-vault__summary-label">{t('vault.import_updated', 'Updated')}</span>
          <span className="cn-vault__summary-value">{summary.updated}</span>
        </div>
        <div className="cn-vault__summary-stat">
          <span className="cn-vault__summary-label">{t('vault.import_kept_both', 'Kept Both')}</span>
          <span className="cn-vault__summary-value">{summary.kept_both}</span>
        </div>
        <div className="cn-vault__summary-stat">
          <span className="cn-vault__summary-label">{t('vault.import_duplicates', 'Exact Duplicates')}</span>
          <span className="cn-vault__summary-value">{summary.skipped_duplicates}</span>
        </div>
        <div className="cn-vault__summary-stat">
          <span className="cn-vault__summary-label">{t('vault.import_conflicts_skipped', 'Skipped Conflicts')}</span>
          <span className="cn-vault__summary-value">{summary.skipped_conflicts}</span>
        </div>
      </div>

      <div className="cn-vault__summary-meta">
        <span>{getImportFormatLabel(summary.source, translateLabel)}</span>
        <span>{getImportStrategyLabel(summary.strategy, translateLabel)}</span>
      </div>

      {summary.duplicate_samples.length > 0 && (
        <div className="cn-vault__summary-list">
          <span className="cn-vault__summary-list-title">{t('vault.import_duplicate_examples', 'Duplicate examples')}</span>
          {summary.duplicate_samples.map((item) => (
            <span key={`dup-${item}`} className="cn-vault__summary-chip">{item}</span>
          ))}
        </div>
      )}

      {summary.conflict_samples.length > 0 && (
        <div className="cn-vault__summary-list">
          <span className="cn-vault__summary-list-title">{t('vault.import_conflict_examples', 'Conflict examples')}</span>
          {summary.conflict_samples.map((item) => (
            <span key={`conf-${item}`} className="cn-vault__summary-chip">{item}</span>
          ))}
        </div>
      )}
    </div>
  );
}

function VaultForm({
  initial,
  onSave,
  onCancel,
}: {
  initial?: VaultEntry & { password?: string };
  onSave: (data: VaultFormData) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [username, setUsername] = useState(initial?.username ?? '');
  const [password, setPassword] = useState(initial?.password ?? '');
  const [url, setUrl] = useState(initial?.url ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [category, setCategory] = useState(initial?.category ?? 'login');
  const [autoTypeProfile, setAutoTypeProfile] = useState<VaultAutoTypeProfile>(
    (initial?.auto_type_profile as VaultAutoTypeProfile | undefined) ?? 'username_tab_password',
  );
  const [showPassword, setShowPassword] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const handleGenerate = useCallback(async () => {
    try {
      const nextPassword = await invoke<string>('vault_generate_password', {});
      setPassword(nextPassword);
      setShowPassword(true);
    } catch (error) {
      console.error('[VaultForm] vault_generate_password failed:', error);
    }
  }, []);

  const handleSubmit = useCallback(async () => {
    setIsSaving(true);
    try {
      await onSave({ title, username, password, url, notes, category, auto_type_profile: autoTypeProfile });
    } finally {
      setIsSaving(false);
    }
  }, [autoTypeProfile, category, notes, onSave, password, title, url, username]);

  return (
    <div className="cn-vault__panel">
      <div className="cn-vault__panel-header">
        <span className="cn-vault__panel-title">
          {initial ? t('vault.edit_title', 'EDIT ENTRY') : t('vault.add_title', 'NEW ENTRY')}
        </span>
      </div>

      <div className="cn-vault__form">
        <label className="cn-vault__field">
          <span className="cn-vault__field-label">{t('vault.field_title', 'Title')}</span>
          <input className="cn-vault__input" value={title} onChange={(event) => setTitle(event.target.value)} autoFocus />
        </label>

        <label className="cn-vault__field">
          <span className="cn-vault__field-label">{t('vault.field_username', 'Username / Email')}</span>
          <input className="cn-vault__input" value={username} onChange={(event) => setUsername(event.target.value)} />
        </label>

        <label className="cn-vault__field">
          <span className="cn-vault__field-label">{t('vault.field_password', 'Password')}</span>
          <div className="cn-vault__password-row">
            <input
              className="cn-vault__input cn-vault__input--password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <button className="cn-vault__icon-btn" onClick={() => setShowPassword((prev) => !prev)} title={t('vault.toggle_password', 'Toggle password')}>
              {showPassword ? <IconEyeOff size={13} /> : <IconEye size={13} />}
            </button>
            <button className="cn-vault__icon-btn" onClick={handleGenerate} title={t('vault.generate', 'Generate password')}>
              <IconRefresh size={13} />
            </button>
          </div>
        </label>

        <label className="cn-vault__field">
          <span className="cn-vault__field-label">{t('vault.field_url', 'URL')}</span>
          <input className="cn-vault__input" value={url} onChange={(event) => setUrl(event.target.value)} />
        </label>

        <label className="cn-vault__field">
          <span className="cn-vault__field-label">{t('vault.field_notes', 'Notes')}</span>
          <textarea className="cn-vault__textarea" value={notes} onChange={(event) => setNotes(event.target.value)} rows={4} />
        </label>

        <label className="cn-vault__field">
          <span className="cn-vault__field-label">{t('vault.field_category', 'Category')}</span>
          <select className="cn-vault__select" value={category} onChange={(event) => setCategory(event.target.value)}>
            {CATEGORY_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {t(option.i18nKey, option.fallback)}
              </option>
            ))}
          </select>
        </label>

        <label className="cn-vault__field">
          <span className="cn-vault__field-label">{t('vault.field_auto_type_profile', 'Auto-fill template')}</span>
          <select
            className="cn-vault__select"
            value={autoTypeProfile}
            onChange={(event) => setAutoTypeProfile(event.target.value as VaultAutoTypeProfile)}
          >
            {AUTO_TYPE_PROFILES.map((option) => (
              <option key={option.id} value={option.id}>
                {t(option.i18nKey, option.fallback)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="cn-vault__panel-actions">
        <button className="cn-vault__btn cn-vault__btn--primary" onClick={handleSubmit} disabled={isSaving}>
          {isSaving ? t('status.loading', 'LOADING...') : t('actions.save', 'SAVE')}
        </button>
        <button className="cn-vault__btn" onClick={onCancel}>
          {t('actions.cancel', 'CANCEL')}
        </button>
      </div>
    </div>
  );
}

function ImportPanel({
  format,
  onFormatChange,
  strategy,
  onStrategyChange,
  onPickFile,
  isImporting,
  summary,
  onCloseSummary,
}: {
  format: VaultImportFormat;
  onFormatChange: (format: VaultImportFormat) => void;
  strategy: VaultImportStrategy;
  onStrategyChange: (strategy: VaultImportStrategy) => void;
  onPickFile: () => void;
  isImporting: boolean;
  summary: VaultImportSummary | null;
  onCloseSummary: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="cn-vault__panel">
      <div className="cn-vault__panel-header">
        <span className="cn-vault__panel-title">{t('vault.import_title', 'IMPORT VAULT DATA')}</span>
      </div>

      <div className="cn-vault__import-form">
        <label className="cn-vault__field">
          <span className="cn-vault__field-label">{t('vault.import_format', 'Format')}</span>
          <select className="cn-vault__select" value={format} onChange={(event) => onFormatChange(event.target.value as VaultImportFormat)}>
            {IMPORT_FORMATS.map((item) => (
              <option key={item.id} value={item.id}>
                {t(item.i18nKey, item.fallback)}
              </option>
            ))}
          </select>
        </label>

        <label className="cn-vault__field">
          <span className="cn-vault__field-label">{t('vault.import_conflicts', 'Conflict handling')}</span>
          <select className="cn-vault__select" value={strategy} onChange={(event) => onStrategyChange(event.target.value as VaultImportStrategy)}>
            {IMPORT_STRATEGIES.map((item) => (
              <option key={item.id} value={item.id}>
                {t(item.i18nKey, item.fallback)}
              </option>
            ))}
          </select>
        </label>

        <div className="cn-vault__import-hint">
          {t('vault.import_hint', 'Choose a format, select a conflict strategy, then pick a Chrome CSV or Bitwarden JSON export file.')}
        </div>
      </div>

      <div className="cn-vault__panel-actions">
        <button className="cn-vault__btn cn-vault__btn--primary" onClick={onPickFile} disabled={isImporting}>
          <IconDownload size={13} />
          <span>{isImporting ? t('status.loading', 'LOADING...') : t('vault.pick_import_file', 'PICK FILE')}</span>
        </button>
      </div>

      {summary && <ImportSummaryCard summary={summary} onClose={onCloseSummary} />}
    </div>
  );
}

export function VaultWorkspace({
  mode,
  pendingCapture = null,
  onPendingCaptureHandled,
}: VaultWorkspaceProps) {
  const { t } = useTranslation();
  const { showAlert, showConfirm } = useAppDialogs();
  const translateFallback = useCallback(
    (key: string, fallback = key, options?: Record<string, unknown>) => t(key, fallback, options),
    [t],
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const compact = mode === 'compact';

  const [entries, setEntries] = useState<VaultEntry[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [activeEntryId, setActiveEntryId] = useState<string | null>(null);
  const [activeEntry, setActiveEntry] = useState<VaultEntryFull | null>(null);
  const [surface, setSurface] = useState<VaultSurface>('list');
  const [editingEntry, setEditingEntry] = useState<(VaultEntry & { password?: string }) | null>(null);
  const [lockState, setLockState] = useState<VaultLockState>('loading');
  const [masterPassword, setMasterPassword] = useState('');
  const [masterPasswordConfirm, setMasterPasswordConfirm] = useState('');
  const [lockError, setLockError] = useState('');
  const [toast, setToast] = useState('');
  const [clearCountdown, setClearCountdown] = useState(0);
  const [contextEntryId, setContextEntryId] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<VaultSuggestionResult | null>(null);
  const [hardeningStatus, setHardeningStatus] = useState<VaultHardeningStatus | null>(null);
  const [importFormat, setImportFormat] = useState<VaultImportFormat>('auto');
  const [importStrategy, setImportStrategy] = useState<VaultImportStrategy>('skip_conflicts');
  const [importSummary, setImportSummary] = useState<VaultImportSummary | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [captureDraft, setCaptureDraft] = useState<VaultDetectedPasswordPayload | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(''), 2200);
  }, []);

  const loadEntries = useCallback(async () => {
    try {
      const result = searchQuery.trim()
        ? await invoke<VaultEntry[]>('vault_search', { query: searchQuery.trim() })
        : await invoke<VaultEntry[]>('vault_list', {});
      setEntries(showFavoritesOnly ? result.filter((entry) => entry.is_favorite) : result);
    } catch (error) {
      console.error('[VaultWorkspace] load entries failed:', error);
      setEntries([]);
    }
  }, [searchQuery, showFavoritesOnly]);

  const loadSuggestions = useCallback(async () => {
    if (!compact) {
      setSuggestions(null);
      return;
    }

    try {
      const result = await invoke<VaultSuggestionResult>('vault_suggest', {});
      setSuggestions(result.entries.length > 0 ? result : null);
    } catch (error) {
      console.error('[VaultWorkspace] vault_suggest failed:', error);
      setSuggestions(null);
    }
  }, [compact]);

  const loadHardeningStatus = useCallback(async () => {
    try {
      const status = await invoke<VaultHardeningStatus>('vault_hardening_status', {});
      setHardeningStatus(status);
    } catch (error) {
      console.error('[VaultWorkspace] vault_hardening_status failed:', error);
      setHardeningStatus(null);
    }
  }, []);

  const loadEntryDetail = useCallback(async (id: string) => {
    try {
      const full = await invoke<VaultEntryFull>('vault_get', { id });
      setActiveEntryId(id);
      setActiveEntry(full);
    } catch (error) {
      console.error('[VaultWorkspace] vault_get failed:', error);
      setActiveEntry(null);
      if (!compact) {
        await showAlert({
          title: t('sections.vault', 'VAULT'),
          message: t('vault.detail_failed', 'Failed to load the selected entry.'),
        });
      }
    }
  }, [compact, showAlert, t]);

  const refreshAll = useCallback(async () => {
    await loadHardeningStatus();
    await loadEntries();
    await loadSuggestions();
    if (activeEntryId && !compact) {
      await loadEntryDetail(activeEntryId);
    }
  }, [activeEntryId, compact, loadEntries, loadEntryDetail, loadHardeningStatus, loadSuggestions]);

  useEffect(() => {
    (async () => {
      try {
        const [status, hasMasterPassword] = await Promise.all([
          invoke<VaultHardeningStatus>('vault_hardening_status', {}),
          invoke<boolean>('vault_has_master_password', {}),
        ]);
        setHardeningStatus(status);
        if (!hasMasterPassword) {
          setLockState('setup');
          setEntries([]);
          setSuggestions(null);
          return;
        }
        const unlocked = await invoke<boolean>('vault_is_unlocked', {});
        setLockState(unlocked ? 'unlocked' : 'locked');
      } catch (error) {
        console.error('[VaultWorkspace] lock state failed:', error);
        setLockState('setup');
      }
    })();
  }, []);

  useEffect(() => {
    if (lockState === 'unlocked') {
      void refreshAll();
    } else {
      setEntries([]);
      setSuggestions(null);
      setActiveEntry(null);
      setActiveEntryId(null);
    }
  }, [lockState, refreshAll]);

  useEffect(() => {
    if (!pendingCapture) {
      return;
    }
    setCaptureDraft(pendingCapture);
    onPendingCaptureHandled?.();
  }, [onPendingCaptureHandled, pendingCapture]);

  useEffect(() => {
    if (!captureDraft || lockState !== 'unlocked') {
      return;
    }

    setEditingEntry(buildDetectedPasswordDraft(captureDraft, translateFallback));
    setSurface('add');
    setActiveEntry(null);
    setActiveEntryId(null);
    setContextEntryId(null);
  }, [captureDraft, lockState, translateFallback]);

  useEffect(() => {
    if (lockState !== 'unlocked') return;
    void loadEntries();
  }, [loadEntries, lockState]);

  useEffect(() => {
    return () => {
      if (countdownRef.current) clearInterval(countdownRef.current);
    };
  }, []);

  const filteredEntries = useMemo(() => entries, [entries]);

  const selectedEntry = useMemo(
    () => filteredEntries.find((entry) => entry.id === activeEntryId) ?? null,
    [activeEntryId, filteredEntries],
  );

  const handleSetupMasterPassword = useCallback(async () => {
    setLockError('');
    if (masterPassword.trim().length < 4) {
      setLockError(t('vault.mp_too_short', 'Password must be at least 4 characters'));
      return;
    }
    if (masterPassword !== masterPasswordConfirm) {
      setLockError(t('vault.mp_mismatch', 'Passwords do not match'));
      return;
    }
    try {
      await invoke('vault_set_master_password', { password: masterPassword });
      await loadHardeningStatus();
      setMasterPassword('');
      setMasterPasswordConfirm('');
      setLockState('unlocked');
    } catch (error) {
      setLockError(String(error));
    }
  }, [loadHardeningStatus, masterPassword, masterPasswordConfirm, t]);

  const handleUnlock = useCallback(async () => {
    setLockError('');
    try {
      const ok = await invoke<boolean>('vault_unlock', { password: masterPassword });
      if (!ok) {
        setLockError(t('vault.mp_wrong', 'Wrong password'));
        return;
      }
      await loadHardeningStatus();
      setMasterPassword('');
      setLockState('unlocked');
    } catch (error) {
      setLockError(String(error));
    }
  }, [loadHardeningStatus, masterPassword, t]);

  const handleLock = useCallback(async () => {
    try {
      await invoke('vault_lock', {});
      setLockState('locked');
      setSurface('list');
      setEditingEntry(null);
    } catch (error) {
      console.error('[VaultWorkspace] vault_lock failed:', error);
    }
  }, []);

  const handleSaveEntry = useCallback(async (data: VaultFormData) => {
    try {
      let focusEntryId: string | null = null;
      if (surface === 'edit' && editingEntry) {
        const updated = await invoke<VaultEntry>('vault_update', {
          id: editingEntry.id,
          title: data.title,
          username: data.username,
          password: data.password,
          url: data.url,
          notes: data.notes,
          category: data.category,
          autoTypeProfile: data.auto_type_profile,
        });
        focusEntryId = updated.id;
        showToast(t('vault.entry_updated', 'Entry updated'));
      } else {
        const created = await invoke<VaultEntry>('vault_create', {
          title: data.title,
          username: data.username,
          password: data.password,
          url: data.url,
          notes: data.notes,
          category: data.category,
          autoTypeProfile: data.auto_type_profile,
        });
        focusEntryId = created.id;
        showToast(t('vault.entry_created', 'Entry created'));
      }

      setSurface('list');
      setEditingEntry(null);
      setCaptureDraft(null);
      await refreshAll();
      if (!compact && focusEntryId) {
        await loadEntryDetail(focusEntryId);
      }
    } catch (error) {
      console.error('[VaultWorkspace] save entry failed:', error);
      await showAlert({
        title: t('sections.vault', 'VAULT'),
        message: t('vault.save_failed', 'Failed to save the vault entry.'),
      });
    }
  }, [compact, editingEntry, loadEntryDetail, refreshAll, showAlert, showToast, surface, t]);

  const handleEditEntry = useCallback(async (entry: VaultEntry) => {
    try {
      const full = await invoke<VaultEntryFull>('vault_get', { id: entry.id });
      setEditingEntry({ ...full.entry, password: full.password });
      setSurface('edit');
      setContextEntryId(null);
      setCaptureDraft(null);
    } catch (error) {
      console.error('[VaultWorkspace] edit entry failed:', error);
    }
  }, []);

  const handleDeleteEntry = useCallback(async (entry: VaultEntry) => {
    const shouldDelete = await showConfirm({
      title: t('actions.delete', 'DELETE'),
      message: t('vault.confirm_delete', 'Delete this vault entry?'),
      confirmLabel: t('actions.delete', 'DELETE'),
      cancelLabel: t('actions.cancel', 'CANCEL'),
      dangerous: true,
    });
    if (!shouldDelete) return;

    try {
      await invoke('vault_delete', { id: entry.id });
      if (activeEntryId === entry.id) {
        setActiveEntryId(null);
        setActiveEntry(null);
      }
      setContextEntryId(null);
      await refreshAll();
      showToast(t('vault.entry_deleted', 'Entry deleted'));
    } catch (error) {
      console.error('[VaultWorkspace] delete entry failed:', error);
    }
  }, [activeEntryId, refreshAll, showConfirm, showToast, t]);

  const handleToggleFavorite = useCallback(async (entry: VaultEntry) => {
    try {
      await invoke<VaultEntry>('vault_toggle_favorite', { id: entry.id });
      await refreshAll();
    } catch (error) {
      console.error('[VaultWorkspace] toggle favorite failed:', error);
    } finally {
      setContextEntryId(null);
    }
  }, [refreshAll]);

  const handleCopyUsername = useCallback(async (entry: VaultEntry) => {
    await navigator.clipboard.writeText(entry.username);
    showToast(t('vault.username_copied', 'Username copied'));
    setContextEntryId(null);
  }, [showToast, t]);

  const handleCopyPassword = useCallback(async (entryId: string) => {
    try {
      const result = await invoke<{ copied: boolean; clear_seconds: number }>('vault_copy_password', { id: entryId });
      if (!result.copied) return;
      setClearCountdown(result.clear_seconds);
      if (countdownRef.current) clearInterval(countdownRef.current);
      countdownRef.current = setInterval(() => {
        setClearCountdown((prev) => {
          if (prev <= 1) {
            if (countdownRef.current) clearInterval(countdownRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      showToast(t('vault.password_copied_secure', 'Password copied — clipboard clears in {{seconds}}s', { seconds: result.clear_seconds }));
    } catch (error) {
      console.error('[VaultWorkspace] vault_copy_password failed:', error);
      await showAlert({
        title: t('sections.vault', 'VAULT'),
        message: t('vault.copy_failed', 'Failed to copy the password.'),
      });
    } finally {
      setContextEntryId(null);
    }
  }, [showAlert, showToast, t]);

  const handleAutoType = useCallback(async (entry: VaultEntry) => {
    try {
      await invoke('vault_auto_type', { id: entry.id });
      showToast(t('vault.auto_typed', 'Credentials filled'));
    } catch (error) {
      console.error('[VaultWorkspace] vault_auto_type failed:', error);
      await showAlert({
        title: t('sections.vault', 'VAULT'),
        message: t('vault.auto_type_failed', 'Auto-fill failed for this entry.'),
      });
    } finally {
      setContextEntryId(null);
    }
  }, [showAlert, showToast, t]);

  const handleListEntryClick = useCallback(async (entry: VaultEntry) => {
    if (compact) {
      await handleCopyPassword(entry.id);
      return;
    }
    await loadEntryDetail(entry.id);
    setSurface('list');
  }, [compact, handleCopyPassword, loadEntryDetail]);

  const handleImportFile = useCallback(async (file: File) => {
    setIsImporting(true);
    try {
      const content = await file.text();
      const command = inferImportCommand(file.name, importFormat);
      if (!command) {
        await showAlert({
          title: t('vault.import_title', 'IMPORT VAULT DATA'),
          message: t('vault.import_unknown_format', 'Could not determine the import format. Choose Chrome CSV or Bitwarden JSON explicitly.'),
        });
        return;
      }

      const summary = await invoke<VaultImportSummary>(command, {
        ...(command === 'vault_import_csv' ? { csvContent: content } : { jsonContent: content }),
        strategy: importStrategy,
      });
      setImportSummary(summary);
      await refreshAll();
    } catch (error) {
      console.error('[VaultWorkspace] import failed:', error);
      await showAlert({
        title: t('vault.import_title', 'IMPORT VAULT DATA'),
        message: t('vault.import_failed', 'The selected file could not be imported.'),
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
      setIsImporting(false);
    }
  }, [importFormat, importStrategy, refreshAll, showAlert, t]);

  const openImportPicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileInputChange = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    await handleImportFile(file);
  }, [handleImportFile]);

  const handleCancelEditor = useCallback(() => {
    setSurface('list');
    setEditingEntry(null);
    setCaptureDraft(null);
  }, []);

  const activeCount = filteredEntries.length;
  const favoriteCount = filteredEntries.filter((entry) => entry.is_favorite).length;

  const renderCaptureNotice = () => {
    if (!captureDraft) {
      return null;
    }

    const sourceLabel = getDetectedPasswordSourceLabel(captureDraft, translateFallback);
    return (
      <div className="cn-vault__capture">
        <div className="cn-vault__capture-header">
          <span className="cn-vault__panel-title">{t('vault.detected_password_title', 'PASSWORD DETECTED')}</span>
          <button
            className="cn-vault__icon-btn"
            onClick={() => setCaptureDraft(null)}
            title={t('actions.close', 'CLOSE')}
          >
            <IconClose size={12} />
          </button>
        </div>
        <span className="cn-vault__lock-desc">
          {t(
            'vault.detected_password_banner',
            'The clipboard watcher found password-like content from {{source}}. Review the entry and save it to Vault if this is expected.',
            { source: sourceLabel },
          )}
        </span>
        <div className="cn-vault__summary-list">
          <span className="cn-vault__summary-chip">{captureDraft.suggested_title}</span>
          {captureDraft.source_url && <span className="cn-vault__summary-chip">{captureDraft.source_url}</span>}
          <span className="cn-vault__summary-chip">
            {getAutoTypeProfileLabel('username_tab_password', translateFallback)}
          </span>
        </div>
      </div>
    );
  };

  const renderHardeningPanel = (variant: 'setup' | 'locked' | 'main') => {
    if (!hardeningStatus) {
      return null;
    }

    const modeLabel = hardeningStatus.mode === 'wrapped_master_key'
      ? t('vault.hardening_mode_wrapped', 'DPAPI + WRAPPED KEY')
      : hardeningStatus.mode === 'session_gate_only'
        ? t('vault.hardening_mode_session', 'SESSION GATE ONLY')
        : t('vault.hardening_mode_dpapi', 'DPAPI ONLY');

    const description = hardeningStatus.wrapped_key_active
      ? t('vault.hardening_desc_wrapped', 'Stored passwords are protected by DPAPI plus a master-password-wrapped vault key.')
      : hardeningStatus.has_master_password
        ? t('vault.hardening_desc_session', 'Vault access is locked by the master password, but older data still needs wrapped-key protection.')
        : t('vault.hardening_desc_dpapi', 'Stored passwords currently rely on DPAPI only until a master password is configured.');

    return (
      <div className={`cn-vault__hardening cn-vault__hardening--${variant}`}>
        <div className="cn-vault__hardening-header">
          <span className="cn-vault__panel-title">{t('vault.hardening_title', 'AT-REST HARDENING')}</span>
          <span className="cn-vault__panel-badge">{modeLabel}</span>
        </div>
        <span className="cn-vault__lock-desc">{description}</span>
        <div className="cn-vault__summary-list">
          <span className="cn-vault__summary-chip">
            {t('vault.hardening_protected', 'Protected: {{count}}', { count: hardeningStatus.protected_entries })}
          </span>
          <span className="cn-vault__summary-chip">
            {t('vault.hardening_legacy', 'Legacy: {{count}}', { count: hardeningStatus.legacy_entries })}
          </span>
        </div>
      </div>
    );
  };

  if (lockState === 'loading') {
    return (
      <div className={`cn-vault cn-vault--${mode} cn-vault--lock`}>
        <IconShield size={36} />
      </div>
    );
  }

  if (lockState === 'setup') {
    return (
      <div className={`cn-vault cn-vault--${mode} cn-vault--lock`}>
        <div className="cn-vault__lock-card">
          <span className="cn-vault__lock-title">{t('vault.setup_title', 'SET UP MASTER PASSWORD')}</span>
          <span className="cn-vault__lock-desc">{t('vault.setup_desc', 'Protect Vault access with a master password before using stored credentials.')}</span>
          <span className="cn-vault__lock-desc">{t('vault.setup_hardening_hint', 'Setting the master password upgrades stored passwords to wrapped-key protection without changing their content.')}</span>
          {renderHardeningPanel('setup')}
          <input className="cn-vault__input" type="password" value={masterPassword} onChange={(event) => setMasterPassword(event.target.value)} placeholder={t('vault.mp_placeholder', 'Master Password')} autoFocus />
          <input className="cn-vault__input" type="password" value={masterPasswordConfirm} onChange={(event) => setMasterPasswordConfirm(event.target.value)} placeholder={t('vault.mp_confirm', 'Confirm Password')} />
          {lockError && <span className="cn-vault__lock-error">{lockError}</span>}
          <button className="cn-vault__btn cn-vault__btn--primary" onClick={handleSetupMasterPassword}>
            <IconKey size={13} />
            <span>{t('vault.setup_btn', 'SET MASTER PASSWORD')}</span>
          </button>
        </div>
      </div>
    );
  }

  if (lockState === 'locked') {
    return (
      <div className={`cn-vault cn-vault--${mode} cn-vault--lock`}>
        <div className="cn-vault__lock-card">
          <span className="cn-vault__lock-title">{t('vault.unlock_title', 'VAULT LOCKED')}</span>
          <span className="cn-vault__lock-desc">{t('vault.unlock_desc', 'Enter the master password to access saved credentials.')}</span>
          {renderHardeningPanel('locked')}
          <input
            className="cn-vault__input"
            type="password"
            value={masterPassword}
            onChange={(event) => setMasterPassword(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') void handleUnlock(); }}
            placeholder={t('vault.mp_placeholder', 'Master Password')}
            autoFocus
          />
          {lockError && <span className="cn-vault__lock-error">{lockError}</span>}
          <button className="cn-vault__btn cn-vault__btn--primary" onClick={handleUnlock}>
            <IconKey size={13} />
            <span>{t('vault.unlock_btn', 'UNLOCK')}</span>
          </button>
        </div>
      </div>
    );
  }

  const renderCompactContent = () => {
    if (surface === 'add' || surface === 'edit') {
      return (
        <>
          {renderCaptureNotice()}
          <VaultForm
            initial={editingEntry ?? undefined}
            onSave={handleSaveEntry}
            onCancel={handleCancelEditor}
          />
        </>
      );
    }

    if (surface === 'import') {
      return (
        <ImportPanel
          format={importFormat}
          onFormatChange={setImportFormat}
          strategy={importStrategy}
          onStrategyChange={setImportStrategy}
          onPickFile={openImportPicker}
          isImporting={isImporting}
          summary={importSummary}
          onCloseSummary={() => setImportSummary(null)}
        />
      );
    }

    return (
      <>
        <div className="cn-vault__toolbar">
          <input className="cn-vault__search" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder={t('vault.search', 'Search vault...')} />
          <button className="cn-vault__icon-btn" onClick={() => { setCaptureDraft(null); setEditingEntry(null); setSurface('add'); }} title={t('vault.add', 'Add')}>
            <IconPlus size={12} />
          </button>
          <button className="cn-vault__icon-btn" onClick={() => { setCaptureDraft(null); setSurface('import'); }} title={t('vault.import', 'Import')}>
            <IconDownload size={12} />
          </button>
          <button className="cn-vault__icon-btn" onClick={handleLock} title={t('vault.lock', 'Lock Vault')}>
            <IconShield size={12} />
          </button>
        </div>

        {clearCountdown > 0 && <div className="cn-vault__countdown">{t('vault.clipboard_clearing', 'Clipboard clears in {{seconds}}s', { seconds: clearCountdown })}</div>}
        {renderHardeningPanel('main')}

        {suggestions && suggestions.entries.length > 0 && !searchQuery.trim() && (
          <div className="cn-vault__suggestions">
            <div className="cn-vault__suggestions-title">
              {t('vault.suggest_for', 'Suggested for')} <strong>{suggestions.window_title}</strong>
            </div>
            {suggestions.keywords.length > 0 && (
              <div className="cn-vault__summary-list">
                {suggestions.keywords.map((keyword) => (
                  <span key={`kw-${keyword}`} className="cn-vault__summary-chip">{keyword}</span>
                ))}
              </div>
            )}
            {suggestions.entries.map((suggestion) => (
              <button
                key={`suggest-${suggestion.entry.id}`}
                className="cn-vault__suggestion"
                onClick={() => void handleAutoType(suggestion.entry)}
              >
                <span className="cn-vault__entry-glyph">{getCategoryGlyph(suggestion.entry.category)}</span>
                <div className="cn-vault__entry-copy">
                  <span className="cn-vault__entry-title">
                    {suggestion.entry.title || suggestion.entry.url || t('actions.untitled', 'Untitled')}
                  </span>
                  <span className="cn-vault__entry-meta">
                    {suggestion.entry.username || suggestion.entry.url}
                  </span>
                  {suggestion.reasons.length > 0 && (
                    <div className="cn-vault__reason-row">
                      {suggestion.reasons.map((reason) => (
                        <span
                          key={`${suggestion.entry.id}-${reason.field}-${reason.keyword || 'boost'}`}
                          className="cn-vault__reason-chip"
                        >
                          {getSuggestionReasonLabel(reason, translateFallback)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="cn-vault__suggestion-side">
                  <span className="cn-vault__entry-action">{t('vault.auto_type', 'AUTO-FILL')}</span>
                  <span className="cn-vault__entry-date">
                    {t('vault.suggestion_score', 'Score {{score}}', { score: suggestion.score })}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}

        <div className="cn-vault__list">
          {filteredEntries.length === 0 ? (
            <div className="cn-vault__empty">
              <IconKey size={28} />
              <span>{t('vault.empty', 'No credentials yet')}</span>
            </div>
          ) : (
            filteredEntries.map((entry) => (
              <div
                key={entry.id}
                className={`cn-vault__row${contextEntryId === entry.id ? ' cn-vault__row--active' : ''}`}
                onClick={() => void handleListEntryClick(entry)}
                onContextMenu={(event) => {
                  event.preventDefault();
                  setContextEntryId((prev) => prev === entry.id ? null : entry.id);
                }}
              >
                <span className="cn-vault__entry-glyph">{getCategoryGlyph(entry.category)}</span>
                <div className="cn-vault__entry-copy">
                  <span className="cn-vault__entry-title">{entry.is_favorite && '★ '}{entry.title || entry.url || t('actions.untitled', 'Untitled')}</span>
                  <span className="cn-vault__entry-meta">{entry.username || entry.url || t('vault.no_username', 'No username')}</span>
                </div>
                {contextEntryId === entry.id && (
                  <div className="cn-vault__context" onClick={(event) => event.stopPropagation()}>
                    <button className="cn-vault__context-btn" onClick={() => void handleCopyUsername(entry)}>{t('vault.copy_user', 'User')}</button>
                    <button className="cn-vault__context-btn" onClick={() => void handleCopyPassword(entry.id)}>{t('vault.copy_pw', 'Pass')}</button>
                    <button className="cn-vault__context-btn" onClick={() => void handleAutoType(entry)}>{t('vault.auto_type', 'Auto-fill')}</button>
                    <button className="cn-vault__context-btn" onClick={() => void handleEditEntry(entry)}>{t('actions.edit', 'Edit')}</button>
                    <button className="cn-vault__context-btn" onClick={() => void handleToggleFavorite(entry)}>{entry.is_favorite ? t('vault.remove_favorite', 'UNFAVORITE') : t('vault.mark_favorite', 'FAVORITE')}</button>
                    <button className="cn-vault__context-btn cn-vault__context-btn--danger" onClick={() => void handleDeleteEntry(entry)}>{t('actions.delete', 'DELETE')}</button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </>
    );
  };

  const renderInspector = () => {
    if (surface === 'add' || surface === 'edit') {
      return (
        <>
          {renderCaptureNotice()}
          <VaultForm
            initial={editingEntry ?? undefined}
            onSave={handleSaveEntry}
            onCancel={handleCancelEditor}
          />
        </>
      );
    }

    if (surface === 'import') {
      return (
        <ImportPanel
          format={importFormat}
          onFormatChange={setImportFormat}
          strategy={importStrategy}
          onStrategyChange={setImportStrategy}
          onPickFile={openImportPicker}
          isImporting={isImporting}
          summary={importSummary}
          onCloseSummary={() => setImportSummary(null)}
        />
      );
    }

    if (activeEntry && selectedEntry) {
      return (
        <div className="cn-vault__panel">
          <div className="cn-vault__panel-header">
            <span className="cn-vault__panel-title">{selectedEntry.title || selectedEntry.url || t('actions.untitled', 'Untitled')}</span>
            <span className="cn-vault__panel-badge">
              {getCategoryLabel(selectedEntry.category, (key, fallback = key) => t(key, fallback))}
            </span>
          </div>

          <div className="cn-vault__detail">
            <div className="cn-vault__detail-row">
              <span className="cn-vault__detail-label">{t('vault.field_username', 'Username / Email')}</span>
              <span className="cn-vault__detail-value">{selectedEntry.username || '-'}</span>
            </div>
            <div className="cn-vault__detail-row">
              <span className="cn-vault__detail-label">{t('vault.field_url', 'URL')}</span>
              <span className="cn-vault__detail-value">{selectedEntry.url || '-'}</span>
            </div>
            <div className="cn-vault__detail-row">
              <span className="cn-vault__detail-label">{t('vault.field_notes', 'Notes')}</span>
              <span className="cn-vault__detail-value cn-vault__detail-value--multiline">{selectedEntry.notes || '-'}</span>
            </div>
            <div className="cn-vault__detail-row">
              <span className="cn-vault__detail-label">{t('vault.field_auto_type_profile', 'Auto-fill template')}</span>
              <span className="cn-vault__detail-value">
                {getAutoTypeProfileLabel(selectedEntry.auto_type_profile, translateFallback)}
              </span>
            </div>
            <div className="cn-vault__detail-row">
              <span className="cn-vault__detail-label">{t('vault.created_at', 'Created')}</span>
              <span className="cn-vault__detail-value">{formatVaultDate(selectedEntry.created_at)}</span>
            </div>
            <div className="cn-vault__detail-row">
              <span className="cn-vault__detail-label">{t('vault.updated_at', 'Updated')}</span>
              <span className="cn-vault__detail-value">{formatVaultDate(selectedEntry.updated_at)}</span>
            </div>
          </div>

          <div className="cn-vault__panel-actions cn-vault__panel-actions--stacked">
            <button className="cn-vault__btn" onClick={() => void handleCopyUsername(selectedEntry)}>
              <IconCopy size={13} />
              <span>{t('vault.copy_user', 'COPY USER')}</span>
            </button>
            <button className="cn-vault__btn cn-vault__btn--primary" onClick={() => void handleCopyPassword(selectedEntry.id)}>
              <IconKey size={13} />
              <span>{t('vault.copy_pw', 'COPY PASS')}</span>
            </button>
            <button className="cn-vault__btn" onClick={() => void handleAutoType(selectedEntry)}>
              <IconArrowLeft size={13} />
              <span>{t('vault.auto_type', 'AUTO-FILL')}</span>
            </button>
            <button className="cn-vault__btn" onClick={() => void handleEditEntry(selectedEntry)}>
              <IconEdit size={13} />
              <span>{t('actions.edit', 'EDIT')}</span>
            </button>
            <button className="cn-vault__btn" onClick={() => void handleToggleFavorite(selectedEntry)}>
              <IconStar size={13} />
              <span>{selectedEntry.is_favorite ? t('vault.remove_favorite', 'REMOVE FAVORITE') : t('vault.mark_favorite', 'MARK FAVORITE')}</span>
            </button>
            <button className="cn-vault__btn cn-vault__btn--danger" onClick={() => void handleDeleteEntry(selectedEntry)}>
              <IconDelete size={13} />
              <span>{t('actions.delete', 'DELETE')}</span>
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="cn-vault__panel cn-vault__panel--empty">
        <div className="cn-vault__empty">
          <IconShield size={32} />
          <span>{t('vault.management_empty', 'Select an entry to inspect, edit, or securely copy credentials.')}</span>
        </div>
        {importSummary && <ImportSummaryCard summary={importSummary} onClose={() => setImportSummary(null)} />}
      </div>
    );
  };

  return (
    <div className={`cn-vault cn-vault--${mode}`}>
      <input
        ref={fileInputRef}
        className="cn-vault__file-input"
        type="file"
        accept={buildImportAccept(importFormat)}
        onChange={handleFileInputChange}
      />

      {compact ? (
        renderCompactContent()
      ) : (
        <>
          <div className="cn-vault__header">
            <div className="cn-vault__header-left">
              <span className="cn-vault__title">{t('sections.vault', 'VAULT')}</span>
              <span className="cn-vault__count">{activeCount}</span>
              <span className="cn-vault__subcount">{t('vault.favorites_count', { count: favoriteCount, defaultValue: `${favoriteCount} favorite(s)` })}</span>
            </div>

            <div className="cn-vault__header-actions">
              <button className={`cn-vault__btn${showFavoritesOnly ? ' cn-vault__btn--active' : ''}`} onClick={() => setShowFavoritesOnly((prev) => !prev)}>
                <IconStar size={12} />
                <span>{t('vault.favorites_only', 'FAVORITES')}</span>
              </button>
              <button className="cn-vault__btn" onClick={() => { setCaptureDraft(null); setEditingEntry(null); setSurface('add'); }}>
                <IconPlus size={12} />
                <span>{t('vault.add', 'ADD')}</span>
              </button>
              <button className="cn-vault__btn" onClick={() => { setCaptureDraft(null); setSurface('import'); }}>
                <IconDownload size={12} />
                <span>{t('vault.import', 'IMPORT')}</span>
              </button>
              <button className="cn-vault__btn" onClick={handleLock}>
                <IconShield size={12} />
                <span>{t('vault.lock', 'LOCK')}</span>
              </button>
            </div>
          </div>

          {clearCountdown > 0 && <div className="cn-vault__countdown">{t('vault.clipboard_clearing', 'Clipboard clears in {{seconds}}s', { seconds: clearCountdown })}</div>}
          {renderHardeningPanel('main')}

          <div className="cn-vault__main">
            <div className="cn-vault__sidebar">
              <div className="cn-vault__toolbar">
                <IconSearch size={12} />
                <input className="cn-vault__search" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder={t('vault.search', 'Search vault...')} />
                {searchQuery && (
                  <button className="cn-vault__icon-btn" onClick={() => setSearchQuery('')} title={t('actions.reset', 'RESET')}>
                    <IconClose size={12} />
                  </button>
                )}
              </div>

              {suggestions && suggestions.entries.length > 0 && !searchQuery.trim() && (
                <div className="cn-vault__suggestions">
                  <div className="cn-vault__suggestions-title">
                    {t('vault.suggest_for', 'Suggested for')} <strong>{suggestions.window_title}</strong>
                  </div>
                  {suggestions.entries.slice(0, 3).map((suggestion) => (
                    <button
                      key={`full-suggest-${suggestion.entry.id}`}
                      className="cn-vault__suggestion"
                      onClick={() => void handleListEntryClick(suggestion.entry)}
                    >
                      <span className="cn-vault__entry-glyph">{getCategoryGlyph(suggestion.entry.category)}</span>
                      <div className="cn-vault__entry-copy">
                        <span className="cn-vault__entry-title">
                          {suggestion.entry.title || suggestion.entry.url || t('actions.untitled', 'Untitled')}
                        </span>
                        <span className="cn-vault__entry-meta">
                          {suggestion.entry.username || suggestion.entry.url || t('vault.no_username', 'No username')}
                        </span>
                        {suggestion.reasons.length > 0 && (
                          <div className="cn-vault__reason-row">
                            {suggestion.reasons.map((reason) => (
                              <span
                                key={`full-${suggestion.entry.id}-${reason.field}-${reason.keyword || 'boost'}`}
                                className="cn-vault__reason-chip"
                              >
                                {getSuggestionReasonLabel(reason, translateFallback)}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}

              <div className="cn-vault__list">
                {filteredEntries.length === 0 ? (
                  <div className="cn-vault__empty">
                    <IconWarning size={28} />
                    <span>{t('vault.empty', 'No credentials yet')}</span>
                    <div className="cn-vault__empty-actions">
                      <button className="cn-vault__btn" onClick={() => { setCaptureDraft(null); setEditingEntry(null); setSurface('add'); }}>
                        <IconPlus size={12} />
                        <span>{t('vault.add', 'ADD')}</span>
                      </button>
                      <button className="cn-vault__btn" onClick={() => { setCaptureDraft(null); setSurface('import'); }}>
                        <IconDownload size={12} />
                        <span>{t('vault.import', 'IMPORT')}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  filteredEntries.map((entry) => (
                    <button
                      key={entry.id}
                      className={`cn-vault__row cn-vault__row--selectable${activeEntryId === entry.id ? ' cn-vault__row--selected' : ''}`}
                      onClick={() => void handleListEntryClick(entry)}
                    >
                      <span className="cn-vault__entry-glyph">{getCategoryGlyph(entry.category)}</span>
                      <div className="cn-vault__entry-copy">
                        <span className="cn-vault__entry-title">{entry.is_favorite && '★ '}{entry.title || entry.url || t('actions.untitled', 'Untitled')}</span>
                        <span className="cn-vault__entry-meta">{entry.username || entry.url || t('vault.no_username', 'No username')}</span>
                      </div>
                      <span className="cn-vault__entry-date">{formatVaultDate(entry.updated_at)}</span>
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className="cn-vault__inspector">
              {renderInspector()}
            </div>
          </div>
        </>
      )}

      {toast && <div className="cn-vault__toast">{toast}</div>}
    </div>
  );
}
