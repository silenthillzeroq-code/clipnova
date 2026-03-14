import { useState, useEffect } from 'react';
import { useI18n } from '../../i18n';
import { loadHotkeyConfig, reRegisterHotkey } from '../../lib/tauri';

const MODIFIER_OPTIONS = ['Ctrl', 'Shift', 'Alt', 'Meta'] as const;
const KEY_OPTIONS = [
    'A','B','C','D','E','F','G','H','I','J','K','L','M','N','O','P','Q','R','S','T','U','V','W','X','Y','Z',
    'F1','F2','F3','F4','F5','F6','F7','F8','F9','F10','F11','F12',
    'Space','Enter',
];

const BUILTIN_HOTKEYS = [
    { key: 'Ctrl+Space', action: 'hotkeys.commandPalette' },
    { key: 'Alt+Shift+V', action: 'hotkeys.pastePlain' },
    { key: 'Ctrl+F', action: 'hotkeys.search' },
    { key: 'Delete', action: 'hotkeys.deleteClip' },
    { key: 'Enter', action: 'hotkeys.copyClip' },
    { key: 'Ctrl+N', action: 'hotkeys.newNote' },
    { key: 'Ctrl+,', action: 'hotkeys.settings' },
    { key: 'Escape', action: 'hotkeys.close' },
];

export function SettingsHotkeys() {
    const { t } = useI18n();
    const [modifiers, setModifiers] = useState<string[]>(['Ctrl', 'Shift']);
    const [key, setKey] = useState('A');
    const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
    const [errorMsg, setErrorMsg] = useState('');

    useEffect(() => {
        loadHotkeyConfig().then(cfg => {
            if (cfg.modifiers?.length) setModifiers(cfg.modifiers);
            if (cfg.key) setKey(cfg.key);
        }).catch(() => {});
    }, []);

    const toggleMod = (mod: string) => {
        setModifiers(prev => prev.includes(mod) ? prev.filter(m => m !== mod) : [...prev, mod]);
    };

    const handleSave = async () => {
        if (modifiers.length === 0) { setErrorMsg(t('settings.hotkeys.needModifier')); return; }
        setStatus('saving');
        setErrorMsg('');
        try {
            await reRegisterHotkey(modifiers, key);
            setStatus('saved');
            setTimeout(() => setStatus('idle'), 2000);
        } catch (e: any) {
            setErrorMsg(e?.toString() || 'Error');
            setStatus('error');
            setTimeout(() => setStatus('idle'), 3000);
        }
    };

    return (
        <div className="settings-section">
            <h3 className="settings-section__title">{t('settings.hotkeys.title')}</h3>

            <div className="settings-field">
                <label>{t('settings.hotkeys.globalToggle')}</label>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '8px' }}>
                    {MODIFIER_OPTIONS.map(mod => (
                        <button
                            key={mod}
                            className={`settings-btn ${modifiers.includes(mod) ? 'settings-btn--active' : ''}`}
                            onClick={() => toggleMod(mod)}
                            style={{
                                padding: '4px 10px', fontSize: '12px',
                                background: modifiers.includes(mod) ? 'var(--accent)' : 'var(--surface)',
                                color: modifiers.includes(mod) ? 'var(--accent-text, #fff)' : 'var(--text)',
                                border: '2px solid var(--text)',
                            }}
                        >
                            {mod}
                        </button>
                    ))}
                    <span style={{ margin: '0 4px', lineHeight: '28px', color: 'var(--text-muted)' }}>+</span>
                    <select value={key} onChange={e => setKey(e.target.value)} style={{ padding: '4px 8px', fontSize: '12px' }}>
                        {KEY_OPTIONS.map(k => <option key={k} value={k}>{k}</option>)}
                    </select>
                </div>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <kbd style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', padding: '2px 8px', border: '2px solid var(--text)', background: 'var(--surface)' }}>
                        {[...modifiers, key].join('+')}
                    </kbd>
                    <button className="settings-btn" onClick={handleSave} disabled={status === 'saving'} style={{ fontSize: '12px' }}>
                        {status === 'saving' ? '...' : status === 'saved' ? '✓' : t('settings.hotkeys.apply')}
                    </button>
                </div>
                {errorMsg && <div style={{ fontSize: '11px', color: 'var(--danger)', marginTop: '4px' }}>{errorMsg}</div>}
            </div>

            <div className="settings-field" style={{ marginTop: '16px' }}>
                <label>{t('settings.hotkeys.builtIn')}</label>
                <div className="settings-hotkeys-list">
                    {BUILTIN_HOTKEYS.map(hk => (
                        <div key={hk.key} className="settings-hotkey-row">
                            <kbd className="settings-hotkey-key">{hk.key}</kbd>
                            <span className="settings-hotkey-action">{t(hk.action)}</span>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
