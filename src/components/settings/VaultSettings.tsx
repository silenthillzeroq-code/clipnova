import { useState } from 'react';
import { useI18n } from '../../i18n';
import { invoke } from '@tauri-apps/api/core';

export function VaultSettings() {
    const { t } = useI18n();
    const [currentPin, setCurrentPin] = useState('');
    const [newPin, setNewPin] = useState('');
    const [confirmPin, setConfirmPin] = useState('');
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');

    const hasPin = !!localStorage.getItem('clipnova-pin-hash');

    const handleSetPin = async () => {
        setError('');
        setSuccess('');
        if (newPin.length < 4) { setError(t('settings.security.pinTooShort')); return; }
        if (newPin !== confirmPin) { setError(t('settings.security.pinMismatch')); return; }
        try {
            await invoke('set_vault_pin', { pin: newPin });
            localStorage.setItem('clipnova-pin-hash', 'set');
            setSuccess(t('settings.security.pinSet'));
            setNewPin(''); setConfirmPin(''); setCurrentPin('');
        } catch (e: any) { setError(String(e)); }
    };

    const handleRemovePin = async () => {
        setError('');
        try {
            await invoke('remove_vault_pin', { currentPin });
            localStorage.removeItem('clipnova-pin-hash');
            setSuccess(t('settings.security.pinRemoved'));
            setCurrentPin('');
        } catch (e: any) { setError(String(e)); }
    };

    return (
        <div className="settings-section">
            <h3 className="settings-section__title">{t('settings.security.vault')}</h3>
            {hasPin ? (
                <>
                    <div className="settings-field">
                        <label>{t('settings.security.currentPin')}</label>
                        <input type="password" value={currentPin} onChange={e => setCurrentPin(e.target.value)} maxLength={8} />
                    </div>
                    <button className="settings-btn settings-btn--danger" onClick={handleRemovePin}>{t('settings.security.removePin')}</button>
                </>
            ) : (
                <>
                    <div className="settings-field">
                        <label>{t('settings.security.newPin')}</label>
                        <input type="password" value={newPin} onChange={e => setNewPin(e.target.value)} maxLength={8} />
                    </div>
                    <div className="settings-field">
                        <label>{t('settings.security.confirmPin')}</label>
                        <input type="password" value={confirmPin} onChange={e => setConfirmPin(e.target.value)} maxLength={8} />
                    </div>
                    <button className="settings-btn" onClick={handleSetPin}>{t('settings.security.setPin')}</button>
                </>
            )}
            {error && <div className="settings-error">{error}</div>}
            {success && <div className="settings-success">{success}</div>}
        </div>
    );
}
