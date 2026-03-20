import { useState, useEffect, useCallback, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useTranslation } from 'react-i18next';

// ── Types ──

interface VaultEntry {
    id: string;
    title: string;
    username: string;
    url: string;
    notes: string;
    category: string;
    is_favorite: boolean;
    created_at: number;
    updated_at: number;
}

interface VaultFormData {
    title: string;
    username: string;
    password: string;
    url: string;
    notes: string;
    category: string;
}

// ── VaultForm ──

function VaultForm({
    initial,
    onSave,
    onCancel,
}: {
    initial?: VaultEntry & { password?: string };
    onSave: (data: VaultFormData) => void;
    onCancel: () => void;
}) {
    const { t } = useTranslation();
    const [title, setTitle] = useState(initial?.title ?? '');
    const [username, setUsername] = useState(initial?.username ?? '');
    const [password, setPassword] = useState(initial?.password ?? '');
    const [url, setUrl] = useState(initial?.url ?? '');
    const [notes, setNotes] = useState(initial?.notes ?? '');
    const [category, setCategory] = useState(initial?.category ?? 'login');
    const [showPw, setShowPw] = useState(false);

    const handleGenerate = async () => {
        try {
            const pw = await invoke<string>('vault_generate_password', {});
            setPassword(pw);
            setShowPw(true);
        } catch { /* ignore */ }
    };

    return (
        <div className="vault-form">
            <input
                className="vault-form__input"
                placeholder={t('vault.field_title', 'Title')}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                autoFocus
            />
            <input
                className="vault-form__input"
                placeholder={t('vault.field_username', 'Username / Email')}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
            />
            <div className="vault-form__pw-row">
                <input
                    className="vault-form__input vault-form__input--pw"
                    type={showPw ? 'text' : 'password'}
                    placeholder={t('vault.field_password', 'Password')}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                />
                <button className="vault-form__btn vault-form__btn--icon" onClick={() => setShowPw(!showPw)} title="Toggle">
                    {showPw ? '🙈' : '👁'}
                </button>
                <button className="vault-form__btn vault-form__btn--icon" onClick={handleGenerate} title={t('vault.generate', 'Generate')}>
                    🎲
                </button>
            </div>
            <input
                className="vault-form__input"
                placeholder={t('vault.field_url', 'URL')}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
            />
            <textarea
                className="vault-form__input vault-form__input--notes"
                placeholder={t('vault.field_notes', 'Notes')}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
            />
            <select className="vault-form__select" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="login">{t('vault.cat_login', 'Login')}</option>
                <option value="card">{t('vault.cat_card', 'Card')}</option>
                <option value="note">{t('vault.cat_note', 'Secure Note')}</option>
                <option value="identity">{t('vault.cat_identity', 'Identity')}</option>
            </select>
            <div className="vault-form__actions">
                <button className="vault-form__btn vault-form__btn--save" onClick={() => onSave({ title, username, password, url, notes, category })}>
                    {t('actions.save', 'Save')}
                </button>
                <button className="vault-form__btn" onClick={onCancel}>
                    {t('actions.cancel', 'Cancel')}
                </button>
            </div>
        </div>
    );
}

// ── Category icons ──

const CAT_ICONS: Record<string, string> = {
    login: '🔑',
    card: '💳',
    note: '📝',
    identity: '🪪',
};

// ── VaultTab (main export) ──

export default function VaultTab() {
    const { t } = useTranslation();
    const [entries, setEntries] = useState<VaultEntry[]>([]);
    const [search, setSearch] = useState('');
    const [formMode, setFormMode] = useState<'hidden' | 'add' | 'edit'>('hidden');
    const [editEntry, setEditEntry] = useState<(VaultEntry & { password?: string }) | null>(null);
    const [toast, setToast] = useState('');
    const [ctxId, setCtxId] = useState<string | null>(null);
    const [suggestions, setSuggestions] = useState<{ window_title: string; entries: VaultEntry[] } | null>(null);

    // ── Master Password State ──
    const [lockState, setLockState] = useState<'loading' | 'setup' | 'locked' | 'unlocked'>('loading');
    const [mpInput, setMpInput] = useState('');
    const [mpConfirm, setMpConfirm] = useState('');
    const [mpError, setMpError] = useState('');
    const [clearCountdown, setClearCountdown] = useState(0);
    const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);

    // ── Check lock state on mount ──
    useEffect(() => {
        (async () => {
            try {
                const hasMp = await invoke<boolean>('vault_has_master_password', {});
                if (!hasMp) {
                    setLockState('setup');
                    return;
                }
                const isUnlocked = await invoke<boolean>('vault_is_unlocked', {});
                setLockState(isUnlocked ? 'unlocked' : 'locked');
            } catch {
                setLockState('setup');
            }
        })();
    }, []);

    const load = useCallback(async () => {
        try {
            const list = search.trim()
                ? await invoke<VaultEntry[]>('vault_search', { query: search })
                : await invoke<VaultEntry[]>('vault_list', {});
            setEntries(list);
        } catch { setEntries([]); }
    }, [search]);

    useEffect(() => {
        if (lockState === 'unlocked') load();
    }, [load, lockState]);

    // Smart suggest: load suggestions based on active window
    useEffect(() => {
        if (lockState !== 'unlocked') return;
        const loadSuggestions = async () => {
            try {
                const result = await invoke<{ window_title: string; entries: VaultEntry[] }>('vault_suggest', {});
                if (result.entries.length > 0) setSuggestions(result);
                else setSuggestions(null);
            } catch { setSuggestions(null); }
        };
        loadSuggestions();
    }, [lockState]);

    const showToast = (msg: string) => {
        setToast(msg);
        setTimeout(() => setToast(''), 2000);
    };

    // ── Master Password handlers ──

    const handleSetupMasterPassword = async () => {
        setMpError('');
        if (mpInput.length < 4) {
            setMpError(t('vault.mp_too_short', 'Password must be at least 4 characters'));
            return;
        }
        if (mpInput !== mpConfirm) {
            setMpError(t('vault.mp_mismatch', 'Passwords do not match'));
            return;
        }
        try {
            await invoke('vault_set_master_password', { password: mpInput });
            setLockState('unlocked');
            setMpInput('');
            setMpConfirm('');
        } catch (e) {
            setMpError(String(e));
        }
    };

    const handleUnlock = async () => {
        setMpError('');
        try {
            const ok = await invoke<boolean>('vault_unlock', { password: mpInput });
            if (ok) {
                setLockState('unlocked');
                setMpInput('');
            } else {
                setMpError(t('vault.mp_wrong', 'Wrong password'));
            }
        } catch (e) {
            setMpError(String(e));
        }
    };

    const handleLock = async () => {
        try {
            await invoke('vault_lock', {});
            setLockState('locked');
            setEntries([]);
            setSuggestions(null);
        } catch { /* ignore */ }
    };

    // ── Vault CRUD handlers ──

    const handleSave = async (data: VaultFormData) => {
        try {
            if (formMode === 'edit' && editEntry) {
                await invoke('vault_update', { id: editEntry.id, title: data.title, username: data.username, password: data.password, url: data.url, notes: data.notes, category: data.category });
            } else {
                await invoke('vault_create', { title: data.title, username: data.username, password: data.password, url: data.url, notes: data.notes, category: data.category });
            }
            setFormMode('hidden');
            setEditEntry(null);
            load();
        } catch (e) { console.error('[Vault] save:', e); }
    };

    const handleEdit = async (entry: VaultEntry) => {
        try {
            const full = await invoke<{ entry: VaultEntry; password: string }>('vault_get', { id: entry.id });
            setEditEntry({ ...full.entry, password: full.password });
            setFormMode('edit');
        } catch (e) { console.error('[Vault] get:', e); }
    };

    const handleDelete = async (id: string) => {
        try {
            await invoke('vault_delete', { id });
            setCtxId(null);
            load();
        } catch (e) { console.error('[Vault] delete:', e); }
    };

    const handleCopyUsername = (entry: VaultEntry) => {
        navigator.clipboard.writeText(entry.username);
        showToast(t('vault.username_copied', 'Username copied'));
        setCtxId(null);
    };

    const handleCopyPassword = async (id: string) => {
        try {
            const result = await invoke<{ copied: boolean; clear_seconds: number }>('vault_copy_password', { id });
            if (result.copied) {
                // Start countdown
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
                showToast(t('vault.password_copied_secure', '🔑 Password copied — clipboard clears in {{seconds}}s', { seconds: result.clear_seconds }));
            }
        } catch (e) { console.error('[Vault] copy pw:', e); }
        setCtxId(null);
    };

    const handleToggleFav = async (id: string) => {
        try {
            await invoke('vault_toggle_favorite', { id });
            load();
        } catch { /* ignore */ }
        setCtxId(null);
    };

    const handleImport = () => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.csv,.json';
        input.onchange = async () => {
            const file = input.files?.[0];
            if (!file) return;
            try {
                const content = await file.text();
                let count = 0;
                if (file.name.endsWith('.csv')) {
                    count = await invoke<number>('vault_import_csv', { csvContent: content });
                } else {
                    count = await invoke<number>('vault_import_bitwarden', { jsonContent: content });
                }
                showToast(`${t('vault.imported', 'Imported')}: ${count}`);
                load();
            } catch (e) { console.error('[Vault] import:', e); }
        };
        input.click();
    };

    const handleAutoType = async (id: string) => {
        try {
            await invoke<string>('vault_auto_type', { id });
            showToast(t('vault.auto_typed', '⚡ Credentials filled'));
        } catch (e) { console.error('[Vault] auto-type:', e); }
        setCtxId(null);
    };

    // ── Setup Screen ──
    if (lockState === 'loading') {
        return <div className="vault vault--lock"><span className="vault__lock-icon">🔐</span></div>;
    }

    if (lockState === 'setup') {
        return (
            <div className="vault vault--lock">
                <span className="vault__lock-icon">🔐</span>
                <span className="vault__lock-title">{t('vault.setup_title', 'Set Up Master Password')}</span>
                <span className="vault__lock-desc">{t('vault.setup_desc', 'Protect your vault with a master password. You will need it each time you open the app.')}</span>
                <input
                    className="vault__lock-input"
                    type="password"
                    placeholder={t('vault.mp_placeholder', 'Master Password')}
                    value={mpInput}
                    onChange={(e) => setMpInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && document.getElementById('vault-mp-confirm')?.focus()}
                    autoFocus
                />
                <input
                    id="vault-mp-confirm"
                    className="vault__lock-input"
                    type="password"
                    placeholder={t('vault.mp_confirm', 'Confirm Password')}
                    value={mpConfirm}
                    onChange={(e) => setMpConfirm(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSetupMasterPassword()}
                />
                {mpError && <span className="vault__lock-error">{mpError}</span>}
                <button className="vault__lock-btn" onClick={handleSetupMasterPassword}>
                    {t('vault.setup_btn', '🔒 Set Master Password')}
                </button>
                <button className="vault__lock-skip" onClick={() => setLockState('unlocked')}>
                    {t('vault.skip_setup', 'Skip for now')}
                </button>
            </div>
        );
    }

    if (lockState === 'locked') {
        return (
            <div className="vault vault--lock">
                <span className="vault__lock-icon">🔒</span>
                <span className="vault__lock-title">{t('vault.unlock_title', 'Vault Locked')}</span>
                <input
                    className="vault__lock-input"
                    type="password"
                    placeholder={t('vault.mp_placeholder', 'Master Password')}
                    value={mpInput}
                    onChange={(e) => setMpInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleUnlock()}
                    autoFocus
                />
                {mpError && <span className="vault__lock-error">{mpError}</span>}
                <button className="vault__lock-btn" onClick={handleUnlock}>
                    {t('vault.unlock_btn', '🔓 Unlock')}
                </button>
            </div>
        );
    }

    // ── Normal vault UI (unlocked) ──

    if (formMode !== 'hidden') {
        return (
            <div className="vault">
                <VaultForm
                    initial={editEntry ?? undefined}
                    onSave={handleSave}
                    onCancel={() => { setFormMode('hidden'); setEditEntry(null); }}
                />
            </div>
        );
    }

    return (
        <div className="vault">
            {/* Header */}
            <div className="vault__header">
                <input
                    className="vault__search"
                    placeholder={t('vault.search', '🔍 Search vault...')}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                />
                <button className="vault__btn" onClick={() => { setFormMode('add'); setEditEntry(null); }}>
                    + {t('vault.add', 'Add')}
                </button>
                <button className="vault__btn vault__btn--import" onClick={handleImport}>
                    📥 {t('vault.import', 'Import')}
                </button>
                <button className="vault__btn vault__btn--lock" onClick={handleLock} title={t('vault.lock', 'Lock Vault')}>
                    🔒
                </button>
            </div>

            {/* Clipboard clear countdown */}
            {clearCountdown > 0 && (
                <div className="vault__countdown">
                    🔑 {t('vault.clipboard_clearing', 'Clipboard clears in {{seconds}}s', { seconds: clearCountdown })}
                </div>
            )}

            {/* Smart Suggestions */}
            {suggestions && suggestions.entries.length > 0 && !search.trim() && (
                <div className="vault__suggest">
                    <div className="vault__suggest-header">
                        ⚡ {t('vault.suggest_for', 'Suggested for')} <strong>{suggestions.window_title}</strong>
                    </div>
                    {suggestions.entries.map((entry) => (
                        <div
                            key={`suggest-${entry.id}`}
                            className="vault__item vault__item--suggest"
                            onClick={() => handleAutoType(entry.id)}
                        >
                            <span className="vault__item-icon">{CAT_ICONS[entry.category] || '🔑'}</span>
                            <div className="vault__item-info">
                                <span className="vault__item-title">{entry.title}</span>
                                <span className="vault__item-user">{entry.username}</span>
                            </div>
                            <span className="vault__autotype-badge" title={t('vault.auto_type', 'Auto-fill')}>⚡</span>
                        </div>
                    ))}
                </div>
            )}

            {/* List */}
            {entries.length === 0 ? (
                <div className="vault__empty">
                    <span>🔐</span>
                    <span>{t('vault.empty', 'No credentials yet')}</span>
                </div>
            ) : (
                <div className="vault__list">
                    {entries.map((entry) => (
                        <div
                            key={entry.id}
                            className={`vault__item${ctxId === entry.id ? ' vault__item--ctx' : ''}`}
                            onClick={() => handleCopyPassword(entry.id)}
                            onContextMenu={(e) => {
                                e.preventDefault();
                                setCtxId(ctxId === entry.id ? null : entry.id);
                            }}
                        >
                            <span className="vault__item-icon">{CAT_ICONS[entry.category] || '🔑'}</span>
                            <div className="vault__item-info">
                                <span className="vault__item-title">
                                    {entry.is_favorite && '⭐ '}{entry.title || entry.url}
                                </span>
                                <span className="vault__item-user">{entry.username}</span>
                            </div>
                            {/* Context actions */}
                            {ctxId === entry.id && (
                                <div className="vault__ctx" onClick={(e) => e.stopPropagation()}>
                                    <button onClick={() => handleCopyUsername(entry)}>👤 {t('vault.copy_user', 'User')}</button>
                                    <button onClick={() => handleCopyPassword(entry.id)}>🔑 {t('vault.copy_pw', 'Pass')}</button>
                                    <button onClick={() => handleAutoType(entry.id)}>⚡ {t('vault.auto_type', 'Auto-fill')}</button>
                                    <button onClick={() => handleEdit(entry)}>✏️ {t('actions.edit', 'Edit')}</button>
                                    <button onClick={() => handleToggleFav(entry.id)}>{entry.is_favorite ? '💔' : '⭐'}</button>
                                    <button onClick={() => handleDelete(entry.id)}>🗑️</button>
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}

            {/* Toast */}
            {toast && <div className="vault__toast">{toast}</div>}
        </div>
    );
}
