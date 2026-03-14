import { useI18n } from '../../i18n';

const HOTKEYS = [
    { key: 'Ctrl+Space', action: 'hotkeys.commandPalette' },
    { key: 'Ctrl+Shift+V', action: 'hotkeys.quickPaste' },
    { key: 'Ctrl+C', action: 'hotkeys.copy' },
    { key: 'Ctrl+F', action: 'hotkeys.search' },
    { key: 'Delete', action: 'hotkeys.deleteClip' },
    { key: 'Enter', action: 'hotkeys.copyClip' },
    { key: 'Ctrl+N', action: 'hotkeys.newNote' },
    { key: 'Ctrl+,', action: 'hotkeys.settings' },
    { key: 'Escape', action: 'hotkeys.close' },
];

export function SettingsHotkeys() {
    const { t } = useI18n();

    return (
        <div className="settings-section">
            <h3 className="settings-section__title">{t('settings.hotkeys.title')}</h3>
            <div className="settings-hotkeys-list">
                {HOTKEYS.map(hk => (
                    <div key={hk.key} className="settings-hotkey-row">
                        <kbd className="settings-hotkey-key">{hk.key}</kbd>
                        <span className="settings-hotkey-action">{t(hk.action)}</span>
                    </div>
                ))}
            </div>
        </div>
    );
}
