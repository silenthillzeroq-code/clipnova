import { useState, useEffect } from 'react';
import { Shield } from 'lucide-react';
import * as api from '../../lib/tauri';
import { useI18n } from '../../i18n';
import { useConfirm } from '../ui/useConfirm';
import { ConfirmModal } from '../ui/ConfirmModal';
import { VaultSettings } from './VaultSettings';

export function SettingsSecurity() {
    const { t } = useI18n();
    const [confirmState, showConfirm] = useConfirm();

    // Privacy toggles
    const [sensitiveDetection, setSensitiveDetection] = useState(true);
    const [excludePasswords, setExcludePasswords] = useState(true);
    const [excludePrivate, setExcludePrivate] = useState(false);

    // PIN lock state
    const [pinEnabled, setPinEnabled] = useState(false);
    const [pinInput, setPinInput] = useState('');
    useEffect(() => {
        api.hasPin().then(setPinEnabled).catch(() => { });
    }, []);

    // Excluded apps state
    const [excludedApps, setExcludedApps] = useState<string[]>([]);
    const [excludedTitles, setExcludedTitles] = useState<string[]>([]);
    const [autoClearSecs, setAutoClearSecs] = useState(30);
    const [newExcludedApp, setNewExcludedApp] = useState('');
    useEffect(() => {
        api.getExcludedAppsConfig().then(cfg => {
            setExcludedApps(cfg.excluded_apps);
            setExcludedTitles(cfg.excluded_titles);
            setAutoClearSecs(cfg.auto_clear_seconds);
        }).catch(() => { });
    }, []);

    // One-time view
    const [oneTimeView, setOneTimeView] = useState(() => localStorage.getItem('clipnova-one-time-view') === 'true');

    // Clear on lock state
    const [clearOnLockEnabled, setClearOnLockEnabled] = useState(false);
    const [clearOnLockHistory, setClearOnLockHistory] = useState(false);
    useEffect(() => {
        api.getClearOnLockConfig().then(cfg => {
            setClearOnLockEnabled(cfg.enabled);
            setClearOnLockHistory(cfg.clear_history);
        }).catch(() => { });
    }, []);

    return (
        <>
            {/* Privacy */}
            <section className="settings-section">
                <h3 className="section-title">
                    <Shield size={14} style={{ marginRight: '6px', opacity: 0.7 }} />
                    {t('settings.privacy')}
                </h3>
                <div className="settings-toggle">
                    <label className="settings-toggle__label">
                        {t('settings.sensitiveDetection')}
                        <input type="checkbox" checked={sensitiveDetection} onChange={e => setSensitiveDetection(e.target.checked)} />
                        <span className="settings-toggle__switch" />
                    </label>
                </div>
                <div className="settings-toggle">
                    <label className="settings-toggle__label">
                        {t('settings.excludePasswords')}
                        <input type="checkbox" checked={excludePasswords} onChange={e => setExcludePasswords(e.target.checked)} />
                        <span className="settings-toggle__switch" />
                    </label>
                </div>
                <div className="settings-toggle">
                    <label className="settings-toggle__label">
                        {t('settings.excludePrivate')}
                        <input type="checkbox" checked={excludePrivate} onChange={e => setExcludePrivate(e.target.checked)} />
                        <span className="settings-toggle__switch" />
                    </label>
                </div>
            </section>

            {/* Security */}
            <section className="settings-section">
                <h3 className="section-title">
                    <Shield size={14} style={{ marginRight: '6px', opacity: 0.7 }} />
                    {t('settings.security')}
                </h3>

                <div className="settings-row">
                    <div className="settings-row__info">
                        <span className="settings-row__label">{t('settings.pinLock')}</span>
                        <span className="settings-row__hint">{t('settings.pinLockDesc')}</span>
                    </div>
                    <div className="settings-row__action">
                        {pinEnabled ? (
                            <button className="settings-danger-btn" style={{ fontSize: '12px', padding: '4px 12px' }} onClick={() => {
                                showConfirm({ title: t('settings.pinRemoveTitle'), message: t('settings.pinRemoveMsg'), variant: 'warning', confirmLabel: t('settings.pinRemoveBtn') }, async () => {
                                    await api.removePin();
                                    setPinEnabled(false);
                                });
                            }}>
                                {t('settings.pinRemoveBtn')}
                            </button>
                        ) : (
                            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                                <input
                                    type="password"
                                    maxLength={4}
                                    placeholder={t('settings.pinPlaceholder')}
                                    value={pinInput}
                                    onChange={e => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                                    style={{ width: '70px', padding: '4px 8px', fontSize: '13px', textAlign: 'center', borderRadius: '6px', border: '1px solid var(--color-border)', background: 'var(--color-bg-base)', color: 'var(--color-text-primary)' }}
                                />
                                <button className="settings-validate-btn" style={{ fontSize: '12px', padding: '4px 12px' }} onClick={() => {
                                    if (/^\d{4}$/.test(pinInput)) {
                                        api.setPin(pinInput).then(() => { setPinEnabled(true); setPinInput(''); });
                                    }
                                }} disabled={!/^\d{4}$/.test(pinInput)}>
                                    {t('settings.pinSet')}
                                </button>
                            </div>
                        )}
                    </div>
                </div>

                <div className="settings-row">
                    <div className="settings-row__info">
                        <span className="settings-row__label">{t('settings.autoClearClipboard')}</span>
                        <span className="settings-row__hint">{t('settings.autoClearClipboardDesc')}</span>
                    </div>
                    <div className="settings-row__action">
                        <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>✅ {t('settings.active')}</span>
                    </div>
                </div>

                <div className="settings-row">
                    <div className="settings-row__info">
                        <span className="settings-row__label">{t('settings.clearOnLock')}</span>
                        <span className="settings-row__hint">{t('settings.clearOnLockDesc')}</span>
                    </div>
                    <div className="settings-row__action" style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-end' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer' }}>
                            <input type="checkbox" checked={clearOnLockEnabled} onChange={async e => {
                                const enabled = e.target.checked;
                                setClearOnLockEnabled(enabled);
                                await api.saveClearOnLockConfig({ enabled, clear_clipboard: true, clear_history: clearOnLockHistory });
                            }} />
                            {t('settings.clearOnLockClipboard')}
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', cursor: 'pointer', opacity: clearOnLockEnabled ? 1 : 0.4 }}>
                            <input type="checkbox" checked={clearOnLockHistory} disabled={!clearOnLockEnabled} onChange={async e => {
                                const hist = e.target.checked;
                                setClearOnLockHistory(hist);
                                await api.saveClearOnLockConfig({ enabled: clearOnLockEnabled, clear_clipboard: true, clear_history: hist });
                            }} />
                            {t('settings.clearOnLockHistory')}
                        </label>
                    </div>
                </div>

                <div className="settings-row">
                    <div className="settings-row__info">
                        <span className="settings-row__label">{t('settings.apiKeyEncryption')}</span>
                        <span className="settings-row__hint">{t('settings.apiKeyEncryptionDesc')}</span>
                    </div>
                    <div className="settings-row__action">
                        <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>✅ {t('settings.active')}</span>
                    </div>
                </div>

                {/* Excluded Apps */}
                <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '8px' }}>
                    <div className="settings-row__info">
                        <span className="settings-row__label">{t('settings.excludedApps')}</span>
                        <span className="settings-row__hint">{t('settings.excludedAppsDesc')}</span>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                        {excludedApps.length === 0 && (
                            <span style={{ fontSize: '11px', opacity: 0.5 }}>{t('settings.noExcludedApps')}</span>
                        )}
                        {excludedApps.map(app => (
                            <span key={app} style={{
                                display: 'inline-flex', alignItems: 'center', gap: '4px',
                                padding: '2px 8px', fontSize: '11px', fontWeight: 600,
                                background: 'var(--accent-dim)', border: '1px solid var(--text)',
                                color: 'var(--text)',
                            }}>
                                {app}
                                <button style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--danger, red)', fontSize: '13px', padding: 0, lineHeight: 1 }}
                                    onClick={async () => {
                                        const cfg = await api.removeExcludedApp(app);
                                        setExcludedApps(cfg.excluded_apps);
                                    }}>×</button>
                            </span>
                        ))}
                    </div>
                    <div style={{ display: 'flex', gap: '6px' }}>
                        <input
                            type="text"
                            placeholder={t('settings.addAppPlaceholder')}
                            value={newExcludedApp}
                            onChange={e => setNewExcludedApp(e.target.value)}
                            onKeyDown={async e => {
                                if (e.key === 'Enter' && newExcludedApp.trim()) {
                                    const cfg = await api.addExcludedApp(newExcludedApp.trim());
                                    setExcludedApps(cfg.excluded_apps);
                                    setNewExcludedApp('');
                                }
                            }}
                            style={{ flex: 1, padding: '4px 8px', fontSize: '12px', border: '1px solid var(--text)', background: 'var(--surface)', color: 'var(--text)' }}
                        />
                        <button className="settings-action-btn" style={{ fontSize: '11px', padding: '4px 10px' }}
                            onClick={async () => {
                                if (newExcludedApp.trim()) {
                                    const cfg = await api.addExcludedApp(newExcludedApp.trim());
                                    setExcludedApps(cfg.excluded_apps);
                                    setNewExcludedApp('');
                                }
                            }}>
                            + {t('settings.addApp')}
                        </button>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                        <span style={{ fontSize: '11px' }}>{t('settings.autoClearSeconds')}:</span>
                        <select
                            className="settings-select"
                            style={{ width: '80px', fontSize: '11px' }}
                            value={autoClearSecs}
                            onChange={async e => {
                                const secs = Number(e.target.value);
                                setAutoClearSecs(secs);
                                await api.saveExcludedAppsConfig({ excluded_apps: excludedApps, excluded_titles: excludedTitles, auto_clear_seconds: secs });
                            }}
                        >
                            <option value={10}>10s</option>
                            <option value={15}>15s</option>
                            <option value={30}>30s</option>
                            <option value={60}>60s</option>
                            <option value={120}>120s</option>
                        </select>
                    </div>
                </div>
            </section>
            {/* One-time View & Keychain */}
            <section className="settings-section">
                <h3 className="section-title">
                    <Shield size={14} style={{ marginRight: '6px', opacity: 0.7 }} />
                    {t('settings.advancedSecurity')}
                </h3>
                <div className="settings-toggle">
                    <label className="settings-toggle__label">
                        {t('settings.oneTimeView')}
                        <input type="checkbox" checked={oneTimeView} onChange={e => {
                            setOneTimeView(e.target.checked);
                            localStorage.setItem('clipnova-one-time-view', String(e.target.checked));
                        }} />
                        <span className="settings-toggle__switch" />
                    </label>
                    <span className="settings-toggle__hint">{t('settings.oneTimeViewDesc')}</span>
                </div>
                <div className="settings-row">
                    <div className="settings-row__info">
                        <span className="settings-row__label">{t('settings.keychainIntegration')}</span>
                        <span className="settings-row__hint">{t('settings.keychainIntegrationDesc')}</span>
                    </div>
                    <div className="settings-row__action">
                        <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>🔐 {t('settings.keychainActive')}</span>
                    </div>
                </div>
            </section>

            {/* Vault Mode */}
            <section className="settings-section">
                <VaultSettings />
            </section>

            <ConfirmModal {...confirmState} />
        </>
    );
}
