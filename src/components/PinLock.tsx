import { useState, useEffect, useCallback } from 'react';
import { verifyPin, hasPin } from '../lib/tauri';
import { useI18n } from '../i18n';
import './PinLock.css';

const PIN_LENGTH = 4;

interface PinLockProps {
    onUnlock: () => void;
}

export function PinLock({ onUnlock }: PinLockProps) {
    const { t } = useI18n();
    const [pin, setPin] = useState('');
    const [error, setError] = useState(false);
    const [pinRequired, setPinRequired] = useState<boolean | null>(null);

    // Check if PIN is required
    useEffect(() => {
        hasPin().then(setPinRequired).catch(() => setPinRequired(false));
    }, []);

    const handleVerify = useCallback(async (fullPin: string) => {
        try {
            const ok = await verifyPin(fullPin);
            if (ok) {
                onUnlock();
            } else {
                setError(true);
                setPin('');
                setTimeout(() => setError(false), 600);
            }
        } catch {
            setError(true);
            setPin('');
            setTimeout(() => setError(false), 600);
        }
    }, [onUnlock]);

    const handleKey = useCallback((digit: string) => {
        if (error) return;
        const next = pin + digit;
        setPin(next);
        if (next.length === PIN_LENGTH) {
            handleVerify(next);
        }
    }, [pin, error, handleVerify]);

    const handleBackspace = useCallback(() => {
        setPin(prev => prev.slice(0, -1));
        setError(false);
    }, []);

    // Keyboard support
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if (e.key >= '0' && e.key <= '9') {
                handleKey(e.key);
            } else if (e.key === 'Backspace') {
                handleBackspace();
            }
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [handleKey, handleBackspace]);

    // If PIN not required, auto-unlock (via useEffect to avoid setState-during-render)
    useEffect(() => {
        if (pinRequired === false) {
            onUnlock();
        }
    }, [pinRequired, onUnlock]);

    if (pinRequired === null || pinRequired === false) return null;

    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '←'];

    return (
        <div className="pin-lock">
            <div className="pin-lock__icon">🔒</div>
            <h2 className="pin-lock__title">{t('pinLock.title')}</h2>
            <p className="pin-lock__subtitle">{t('pinLock.subtitle')}</p>

            <div className="pin-lock__dots">
                {Array.from({ length: PIN_LENGTH }).map((_, i) => (
                    <div
                        key={i}
                        className={`pin-lock__dot ${i < pin.length ? 'pin-lock__dot--filled' : ''} ${error ? 'pin-lock__dot--error' : ''}`}
                    />
                ))}
            </div>

            <div className="pin-lock__error">
                {error ? t('pinLock.error') : '\u00A0'}
            </div>

            <div className="pin-lock__keypad">
                {keys.map((key, i) => {
                    if (key === '') return <div key={i} />;
                    if (key === '←') {
                        return (
                            <button key={i} className="pin-lock__key pin-lock__key--action" onClick={handleBackspace}>
                                ←
                            </button>
                        );
                    }
                    return (
                        <button key={i} className="pin-lock__key" onClick={() => handleKey(key)}>
                            {key}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
