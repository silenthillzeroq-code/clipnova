import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Power, Palette, Brain, Keyboard, Shield, Database } from 'lucide-react';
import { useI18n } from '../../i18n';
import { SettingsAppearance } from './SettingsAppearance';
import { SettingsAI } from './SettingsAI';
import { SettingsHotkeys } from './SettingsHotkeys';
import { SettingsStorage } from './SettingsStorage';
import { SettingsSecurity } from './SettingsSecurity';
import './SettingsPanel.css';

type SettingsTab = 'appearance' | 'ai' | 'hotkeys' | 'system' | 'security' | 'storage';

const TABS: { id: SettingsTab; labelKey: string; icon: React.ReactNode }[] = [
    { id: 'appearance', labelKey: 'settings.tabAppearance', icon: <Palette size={16} /> },
    { id: 'ai', labelKey: 'settings.tabAI', icon: <Brain size={16} /> },
    { id: 'hotkeys', labelKey: 'settings.tabHotkeys', icon: <Keyboard size={16} /> },
    { id: 'system', labelKey: 'settings.tabSystem', icon: <Power size={16} /> },
    { id: 'security', labelKey: 'settings.tabSecurity', icon: <Shield size={16} /> },
    { id: 'storage', labelKey: 'settings.tabStorage', icon: <Database size={16} /> },
];

interface SettingsPanelProps {
    isOpen: boolean;
    onClose: () => void;
    inline?: boolean;
}

export function SettingsPanel({ isOpen, onClose, inline }: SettingsPanelProps) {
    const { t } = useI18n();
    const [activeTab, setActiveTab] = useState<SettingsTab>('appearance');

    // ── Autostart state ──
    const [autoStartEnabled, setAutoStartEnabled] = useState(false);
    useEffect(() => {
        import('@tauri-apps/plugin-autostart').then(({ isEnabled }) => {
            isEnabled().then(setAutoStartEnabled).catch(() => { });
        });
    }, []);

    const handleAutoStartToggle = async (enabled: boolean) => {
        try {
            const mod = await import('@tauri-apps/plugin-autostart');
            if (enabled) {
                await mod.enable();
            } else {
                await mod.disable();
            }
            setAutoStartEnabled(enabled);
        } catch (e) {
            console.error('Autostart toggle failed:', e);
        }
    };

    const renderTabContent = () => {
        switch (activeTab) {
            case 'appearance': return <SettingsAppearance />;
            case 'ai': return <SettingsAI />;
            case 'hotkeys': return <SettingsHotkeys />;
            case 'system': return (
                <section className="settings-section">
                    <h3 className="section-title">
                        <Power size={14} style={{ marginRight: '6px', opacity: 0.7 }} />
                        {t('settings.system')}
                    </h3>
                    <div className="settings-toggle">
                        <label className="settings-toggle__label">
                            {t('settings.autostart')}
                            <input type="checkbox" checked={autoStartEnabled} onChange={e => handleAutoStartToggle(e.target.checked)} />
                            <span className="settings-toggle__switch" />
                        </label>
                    </div>
                </section>
            );
            case 'security': return <SettingsSecurity />;
            case 'storage': return <SettingsStorage />;
        }
    };

    const settingsContent = (
        <>
            <div className="settings-panel__header">
                <h2 className="settings-panel__title">{t('settings.title')}</h2>
                <button className="settings-panel__close" onClick={onClose} aria-label={t('command.close')}>
                    <X size={18} />
                </button>
            </div>
            <div className="settings-panel__body">
                <nav className="settings-panel__tabs">
                    {TABS.map(tab => (
                        <button
                            key={tab.id}
                            className={`settings-panel__tab ${activeTab === tab.id ? 'settings-panel__tab--active' : ''}`}
                            onClick={() => setActiveTab(tab.id)}
                        >
                            {tab.icon}
                            <span>{t(tab.labelKey)}</span>
                        </button>
                    ))}
                </nav>
                <div className="settings-panel__content">
                    {renderTabContent()}
                </div>
            </div>
        </>
    );

    if (inline) {
        return (
            <div className="settings-panel settings-panel--inline">
                {settingsContent}
            </div>
        );
    }

    return (
        <AnimatePresence>
            {isOpen && (
                <>
                    <motion.div
                        className="settings-overlay"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={onClose}
                    />
                    <motion.aside
                        className="settings-panel"
                        initial={{ x: '100%' }}
                        animate={{ x: 0 }}
                        exit={{ x: '100%' }}
                        transition={{ type: 'spring', damping: 25, stiffness: 300 }}
                    >
                        {settingsContent}
                    </motion.aside>
                </>
            )}
        </AnimatePresence>
    );
}
