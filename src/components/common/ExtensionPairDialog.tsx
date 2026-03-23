import { useEffect, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';

import './ExtensionPairDialog.css';

interface PairRequest {
    request_id: string;
    browser: string;
}

export function ExtensionPairDialog() {
    const [request, setRequest] = useState<PairRequest | null>(null);

    useEffect(() => {
        const unlisten = listen<PairRequest>('extension:pair-request', (event) => {
            setRequest(event.payload);
        });
        return () => { unlisten.then((fn) => fn()); };
    }, []);

    const handleApprove = useCallback(async () => {
        if (!request) return;
        try {
            await invoke('approve_extension_pair', { requestId: request.request_id });
        } catch (e) {
            console.error('[Clipnova] Failed to approve pairing:', e);
        }
        setRequest(null);
    }, [request]);

    const handleDeny = useCallback(async () => {
        if (!request) return;
        try {
            await invoke('deny_extension_pair', { requestId: request.request_id });
        } catch (e) {
            console.error('[Clipnova] Failed to deny pairing:', e);
        }
        setRequest(null);
    }, [request]);

    useEffect(() => {
        if (!request) return;
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') handleDeny();
            if (e.key === 'Enter') handleApprove();
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [request, handleApprove, handleDeny]);

    if (!request) return null;

    return createPortal(
        <div className="cn-pair-dialog">
            <div className="cn-pair-dialog__backdrop" onClick={handleDeny} />
            <div className="cn-pair-dialog__panel">
                <div className="cn-pair-dialog__icon">🔗</div>
                <div className="cn-pair-dialog__title">Extension Pairing Request</div>
                <div className="cn-pair-dialog__message">
                    <strong>{request.browser}</strong> extension wants to connect to Clipnova.
                </div>
                <div className="cn-pair-dialog__hint">
                    This will allow the browser extension to sync clipboard metadata, page URLs,
                    and screenshots with Clipnova.
                </div>
                <div className="cn-pair-dialog__actions">
                    <button className="cn-pair-dialog__btn" onClick={handleDeny}>
                        Deny
                    </button>
                    <button className="cn-pair-dialog__btn cn-pair-dialog__btn--primary" onClick={handleApprove}>
                        Allow
                    </button>
                </div>
            </div>
        </div>,
        document.body,
    );
}
