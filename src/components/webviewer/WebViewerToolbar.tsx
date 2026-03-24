// WebViewerToolbar.tsx — Navigation bar with address input, nav buttons, and URL tracking

import { useState, useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';

interface WebViewerToolbarProps {
    url: string;
    onUrlChange: (url: string) => void;
    onClose: () => void;
}

export function WebViewerToolbar({ url, onUrlChange, onClose }: WebViewerToolbarProps) {
    const { t } = useTranslation();
    const [inputValue, setInputValue] = useState(url);
    const [isEditing, setIsEditing] = useState(false);
    const pollTimer = useRef<ReturnType<typeof setInterval> | null>(null);

    // Sync input value when url prop changes (external navigation)
    useEffect(() => {
        if (!isEditing) {
            setInputValue(url);
        }
    }, [url, isEditing]);

    // Poll the actual webview URL to track navigation events (SPA, redirects, etc.)
    useEffect(() => {
        pollTimer.current = setInterval(async () => {
            if (isEditing) return;
            try {
                const currentUrl = await invoke<string>('web_viewer_get_url');
                if (currentUrl && currentUrl !== url && currentUrl !== 'about:blank') {
                    setInputValue(currentUrl);
                    onUrlChange(currentUrl);
                }
            } catch {
                // WebView not open yet or closed
            }
        }, 2000);

        return () => {
            if (pollTimer.current) clearInterval(pollTimer.current);
        };
    }, [url, isEditing, onUrlChange]);

    const handleGo = useCallback(() => {
        let target = inputValue.trim();
        if (!target) return;

        // Auto-prefix with https:// if no protocol
        if (!/^https?:\/\//i.test(target) && !/^file:\/\//i.test(target)) {
            target = 'https://' + target;
        }

        setIsEditing(false);
        onUrlChange(target);
        invoke('web_viewer_load_url', { url: target }).catch((e) =>
            console.error('web_viewer_load_url:', e)
        );
    }, [inputValue, onUrlChange]);

    const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
            handleGo();
        }
        if (e.key === 'Escape') {
            setIsEditing(false);
            setInputValue(url);
        }
    }, [handleGo, url]);

    const handleNav = useCallback((direction: string) => {
        invoke('web_viewer_navigate', { direction }).catch((e) =>
            console.error('web_viewer_navigate:', e)
        );
    }, []);

    const handleCopy = useCallback(() => {
        invoke('web_viewer_copy_selection').catch((e) =>
            console.error('web_viewer_copy_selection:', e)
        );
    }, []);

    return (
        <div className="cn-wv-toolbar">
            <div className="cn-wv-toolbar__nav">
                <button
                    className="cn-wv-toolbar__btn"
                    onClick={() => handleNav('back')}
                    title={t('webviewer.back', 'Back')}
                >◀</button>
                <button
                    className="cn-wv-toolbar__btn"
                    onClick={() => handleNav('forward')}
                    title={t('webviewer.forward', 'Forward')}
                >▶</button>
                <button
                    className="cn-wv-toolbar__btn"
                    onClick={() => handleNav('reload')}
                    title={t('webviewer.reload', 'Reload')}
                >🔄</button>
            </div>

            <div className="cn-wv-toolbar__address">
                <input
                    type="text"
                    className="cn-wv-toolbar__input"
                    value={inputValue}
                    onChange={(e) => { setInputValue(e.target.value); setIsEditing(true); }}
                    onFocus={() => setIsEditing(true)}
                    onBlur={() => { setTimeout(() => setIsEditing(false), 200); }}
                    onKeyDown={handleKeyDown}
                    placeholder={t('webviewer.address', 'Enter URL...')}
                    spellCheck={false}
                />
                <button
                    className="cn-wv-toolbar__go"
                    onClick={handleGo}
                    title={t('webviewer.go', 'Go')}
                >→</button>
            </div>

            <button
                className="cn-wv-toolbar__btn"
                onClick={handleCopy}
                title={t('webviewer.copy', 'Copy Selection')}
            >📋</button>

            <button
                className="cn-wv-toolbar__btn cn-wv-toolbar__btn--close"
                onClick={onClose}
                title={t('webviewer.close', 'Close')}
            >✕</button>
        </div>
    );
}
