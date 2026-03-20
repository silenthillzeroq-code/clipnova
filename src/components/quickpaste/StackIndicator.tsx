// StackIndicator.tsx — Floating indicator for Paste Stack mode
// Shows ⚡ {current}/{total} with Cancel button — themed + localized

import { useState, useEffect } from 'react';
import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { useTranslation } from 'react-i18next';
import './StackIndicator.css';

interface StackStatus {
    active: boolean;
    pointer: number;
    total: number;
    display_pointer: number;
}

export function StackIndicator() {
    const { t } = useTranslation();
    const [status, setStatus] = useState<StackStatus>({ active: true, pointer: 0, total: 0, display_pointer: 1 });
    const [done, setDone] = useState(false);

    useEffect(() => {
        const unlistenUpdate = listen<StackStatus>('stack-update', (event) => {
            setStatus(event.payload);
        });

        const unlistenComplete = listen('stack-complete', () => {
            setDone(true);
        });

        return () => {
            unlistenUpdate.then((f) => f());
            unlistenComplete.then((f) => f());
        };
    }, []);

    const handleCancel = () => {
        invoke('stack_cancel').catch(() => { });
    };

    return (
        <div className="stack-indicator">
            <span className="stack-indicator__icon">⚡</span>
            {done ? (
                <span className="stack-indicator__done">✓ {t('stack.done')}</span>
            ) : (
                <span className="stack-indicator__progress">
                    <span className="stack-indicator__current">{status.display_pointer}</span>
                    <span className="stack-indicator__sep">/</span>
                    <span className="stack-indicator__total">{status.total}</span>
                </span>
            )}
            {!done && (
                <button
                    className="stack-indicator__cancel"
                    onClick={handleCancel}
                    title={t('stack.cancel')}
                >
                    ✕
                </button>
            )}
        </div>
    );
}
