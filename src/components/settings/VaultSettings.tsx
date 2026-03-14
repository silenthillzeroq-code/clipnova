import { useState, useEffect } from 'react';
import { useI18n } from '../../i18n';
import { invoke } from '@tauri-apps/api/core';

export function VaultSettings() {
    const { t } = useI18n();
    const [pinExists, setPinExists] = useState(false);
    const [currentPin, setCurrentPin] = useState('');
    const [newPin, setNewPin] = useState('');
    const [confirmPin, setConfirmPin] = useState('');
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');

    useEffect(() => {
        invoke<boolean>('has_pin').then(setPinExists).catch(() => {});
    }, []);

    const handleSetPin = async () => {
        setError(''); setSuccess('');
        if (!/^\d{4,8}$/.test(newPin)) { setError(t('settings.security.pinTooShort')); return; }
        if (newPin !== confirmPin) { setError(t('settings.security.pinMismatch')); return; }
        if (pinExists) {
            const ok = await invoke<boolean>('verify_pin', { pin: currentPin }).catch(() => false);
            if (!ok) { setError(t('settings.security.pinWrong')); return; }
        }
        try {
            await invoke('set_pin', { pin: newPin });
            setPinExists(true);
            setSuccess(t('settings.security.pinSet'));
            setNewPin(''); setConfirmPin(''); setCurrentPin('');
        } catch (e: any) { setError(String(e)); }
    };

    const handleRemovePin = async () => {
        setError(''); setSuccess('');
        const ok = await invoke<boolean>('verify_pin', { pin: currentPin }).catch(() => false);
        if (!ok) { setError(t('settings.security.pinWrong')); return; }
        try {
            await invoke('remove_pin');
            setPinExists(false);
            setSuccess(t('settings.security.pinRemoved'));
            setCurrentPin('');
        } catch (e: any) { setError(String(e)); }
    };

    const pinInput = (label: string, value: string, setter: (v: string) => void) => (
        <div className="settings-field">
            <label>{label}</label>
            <input
                type="password"
                inputMode="numeric"
                value={value}
                onChange={e => setter(e.target.value.replace(/\D/g, '').slice(0, 8))}
                maxLength={8}
                placeholder="4-8 digits"
                style={{ width: '120px', textAlign: 'center', fontFamily: 'var(--font-mono)', letterSpacing: '0.2em' }}
            />
        </div>
    );

    return (
        <div className="settings-section">
            <h3 className="settings-section__title">{t('settings.security.vault')}</h3>
            {pinExists && pinInput(t('settings.security.currentPin'), currentPin, setCurrentPin)}
            {pinInput(t('settings.security.newPin'), newPin, setNewPin)}
            {pinInput(t('settings.security.confirmPin'), confirmPin, setConfirmPin)}
            <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                <button className="settings-btn" onClick={handleSetPin}>
                    {pinExists ? t('settings.security.changePin') : t('settings.security.setPin')}
                </button>
                {pinExists && (
                    <button className="settings-btn" onClick={handleRemovePin}
                        style={{ background: 'var(--danger, #ef4444)', color: '#fff' }}>
                        {t('settings.security.removePin')}
                    </button>
                )}
            </div>
            {error && <div style={{ color: 'var(--danger, #ef4444)', fontSize: '12px', marginTop: '6px' }}>{error}</div>}
            {success && <div style={{ color: 'var(--color-success, #22c55e)', fontSize: '12px', marginTop: '6px' }}>{success}</div>}
        </div>
    );
}
