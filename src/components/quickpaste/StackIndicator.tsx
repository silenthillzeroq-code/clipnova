// StackIndicator.tsx — Floating indicator for Paste Stack mode
// Shows progress and gives direct control over cancel/resume/restart.

import { useState, useEffect } from 'react';
import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useTranslation } from 'react-i18next';
import './StackIndicator.css';

type StackMode = 'idle' | 'active' | 'paused' | 'completed';

interface StackStatus {
    active: boolean;
    pointer: number;
    total: number;
    display_pointer: number;
    mode: StackMode;
    can_resume: boolean;
    can_restart: boolean;
}

export function StackIndicator() {
    const { t } = useTranslation();
    const [status, setStatus] = useState<StackStatus>({
        active: true,
        pointer: 0,
        total: 0,
        display_pointer: 1,
        mode: 'active',
        can_resume: false,
        can_restart: false,
    });

    useEffect(() => {
        getCurrentWindow().show().catch(() => { });

        invoke<StackStatus>('stack_status')
            .then(setStatus)
            .catch(() => { });

        const unlistenUpdate = listen<StackStatus>('stack-update', (event) => {
            setStatus(event.payload);
        });

        const unlistenComplete = listen<StackStatus>('stack-complete', (event) => {
            setStatus(event.payload);
        });

        return () => {
            unlistenUpdate.then((f) => f());
            unlistenComplete.then((f) => f());
        };
    }, []);

    const handleCancel = () => {
        invoke('stack_cancel').catch(() => { });
    };

    const handleResume = () => {
        invoke('stack_resume').catch(() => { });
    };

    const handleRestart = () => {
        invoke('stack_restart').catch(() => { });
    };

    const handleDismiss = () => {
        invoke('stack_dismiss').catch(() => { });
    };

    const renderStatus = () => {
        if (status.mode === 'completed') {
            return (
                <span className="stack-indicator__state stack-indicator__state--done">
                    ✓ {t('stack.done')}
                </span>
            );
        }

        if (status.mode === 'paused') {
            return (
                <span className="stack-indicator__state stack-indicator__state--paused">
                    {t('stack.paused')} {status.display_pointer}/{status.total}
                </span>
            );
        }

        return (
            <span className="stack-indicator__progress">
                <span className="stack-indicator__current">{status.display_pointer}</span>
                <span className="stack-indicator__sep">/</span>
                <span className="stack-indicator__total">{status.total}</span>
            </span>
        );
    };

    return (
        <div className="stack-indicator">
            <div className="stack-indicator__summary">
                <span className="stack-indicator__icon">⚡</span>
                <div className="stack-indicator__copy">
                    <span className="stack-indicator__label">{t('stack.title')}</span>
                    {renderStatus()}
                </div>
            </div>
            <div className="stack-indicator__actions">
                {status.mode === 'active' && (
                    <>
                        <button className="stack-indicator__btn" onClick={handleRestart}>
                            ↺ {t('stack.restart')}
                        </button>
                        <button className="stack-indicator__btn stack-indicator__btn--danger" onClick={handleCancel}>
                            ✕ {t('stack.cancel')}
                        </button>
                    </>
                )}
                {status.mode === 'paused' && (
                    <>
                        {status.can_resume && (
                            <button className="stack-indicator__btn" onClick={handleResume}>
                                ▶ {t('stack.resume')}
                            </button>
                        )}
                        {status.can_restart && (
                            <button className="stack-indicator__btn" onClick={handleRestart}>
                                ↺ {t('stack.restart')}
                            </button>
                        )}
                        <button className="stack-indicator__btn stack-indicator__btn--danger" onClick={handleDismiss}>
                            ✕ {t('stack.close')}
                        </button>
                    </>
                )}
                {status.mode === 'completed' && (
                    <>
                        {status.can_restart && (
                            <button className="stack-indicator__btn" onClick={handleRestart}>
                                ↺ {t('stack.restart')}
                            </button>
                        )}
                        <button className="stack-indicator__btn" onClick={handleDismiss}>
                            □ {t('stack.close')}
                        </button>
                    </>
                )}
                {status.mode === 'idle' && (
                    <button className="stack-indicator__btn" onClick={handleDismiss}>
                        □ {t('stack.close')}
                    </button>
                )}
            </div>
        </div>
    );
}
