import { useState } from 'react';
import { Database } from 'lucide-react';
import * as api from '../../lib/tauri';
import { useClipStore } from '../../store/clipStore';
import { useI18n } from '../../i18n';
import { useConfirm } from '../ui/useConfirm';
import { ConfirmModal } from '../ui/ConfirmModal';

type AutoDeleteInterval = 'off' | '1d' | '7d' | '30d' | '90d' | '365d';
const AUTO_DELETE_KEY = 'clipnova-auto-delete';
const INTERVALS: { value: AutoDeleteInterval; days: number | null }[] = [
    { value: 'off', days: null },
    { value: '1d', days: 1 },
    { value: '7d', days: 7 },
    { value: '30d', days: 30 },
    { value: '90d', days: 90 },
    { value: '365d', days: 365 },
];

export function SettingsStorage() {
    const { t } = useI18n();
    const { stats, fetchStats, clearHistory } = useClipStore();
    const [cleanupMsg, setCleanupMsg] = useState('');
    const [confirmState, showConfirm] = useConfirm();
    const [autoDelete, setAutoDelete] = useState<AutoDeleteInterval>(() =>
        (localStorage.getItem(AUTO_DELETE_KEY) as AutoDeleteInterval) || 'off'
    );

    const handleAutoDeleteChange = async (interval: AutoDeleteInterval) => {
        setAutoDelete(interval);
        localStorage.setItem(AUTO_DELETE_KEY, interval);
        const entry = INTERVALS.find(i => i.value === interval);
        if (entry?.days) {
            const count = await api.cleanupOldClips(entry.days);
            if (count > 0) {
                setCleanupMsg(t('settings.clipsCleanedCount', { count: String(count) }));
                fetchStats();
                setTimeout(() => setCleanupMsg(''), 3000);
            }
        }
    };

    const intervalLabel = (iv: AutoDeleteInterval) => {
        if (iv === 'off') return t('settings.neverClear');
        const d = INTERVALS.find(i => i.value === iv)?.days;
        return d ? `${d} ${t('settings.days')}` : iv;
    };

    return (
        <>
            <section className="settings-section">
                <h3 className="section-title">
                    <Database size={14} style={{ marginRight: '6px', opacity: 0.7 }} />
                    {t('settings.storage')}
                </h3>
                {stats && (
                    <div className="settings-stats-row">
                        <span>{t('settings.totalClips')}: <strong>{stats.total}</strong></span>
                        <span>{t('stats.today')}: <strong>{stats.today}</strong></span>
                    </div>
                )}

                <div className="settings-row">
                    <div className="settings-row__info">
                        <span className="settings-row__label">{t('settings.autoClear')}</span>
                        <span className="settings-row__hint">{t('settings.autoClearDesc')}</span>
                    </div>
                    <select
                        className="settings-select"
                        value={autoDelete}
                        onChange={e => handleAutoDeleteChange(e.target.value as AutoDeleteInterval)}
                        style={{ maxWidth: '160px' }}
                    >
                        {INTERVALS.map(iv => (
                            <option key={iv.value} value={iv.value}>{intervalLabel(iv.value)}</option>
                        ))}
                    </select>
                </div>
                {cleanupMsg && <div className="settings-success-msg">{cleanupMsg}</div>}

                {/* Export / Import (native file dialogs) */}
                <div className="settings-export-row">
                    <button className="settings-action-btn settings-export-btn" onClick={async () => {
                        try {
                            const msg = await api.exportClipsJson();
                            setCleanupMsg(msg);
                            setTimeout(() => setCleanupMsg(''), 4000);
                        } catch (e) {
                            if (String(e) !== 'Export cancelled') console.error(e);
                        }
                    }}>
                        📥 {t('settings.exportJson')}
                    </button>
                    <button className="settings-action-btn settings-export-btn" onClick={async () => {
                        try {
                            const msg = await api.exportClipsCsv();
                            setCleanupMsg(msg);
                            setTimeout(() => setCleanupMsg(''), 4000);
                        } catch (e) {
                            if (String(e) !== 'Export cancelled') console.error(e);
                        }
                    }}>
                        📥 {t('settings.exportCsv')}
                    </button>
                    <button className="settings-action-btn settings-export-btn" onClick={async () => {
                        try {
                            const count = await api.importClipsJson();
                            setCleanupMsg(t('settings.importedCount', { count: String(count) }));
                            fetchStats();
                            setTimeout(() => setCleanupMsg(''), 4000);
                        } catch (e) {
                            if (String(e) !== 'Import cancelled') {
                                console.error(e);
                                setCleanupMsg(t('settings.importError', { error: String(e) }));
                            }
                        }
                    }}>
                        📤 {t('settings.importJson')}
                    </button>
                </div>

                <button className="settings-danger-btn" onClick={() => {
                    showConfirm({ title: t('confirm.clearTitle'), message: t('confirm.clearAll'), variant: 'danger', confirmLabel: t('actions.clear') }, () => clearHistory());
                }}>
                    {t('settings.clearAll')}
                </button>
            </section>
            <ConfirmModal {...confirmState} />
        </>
    );
}
