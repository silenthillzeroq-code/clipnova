// WebViewerToolbar.tsx — Navigation bar with address input and nav buttons

import { useState, useCallback, useEffect } from 'react';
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

    // Sync input value when url prop changes (external navigation)
    useEffect(() => {
        if (!isEditing) {
            setInputValue(url);
        }
    }, [url, isEditing]);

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
            console.error('[WebViewer] load_url:', e)
        );
    }, [inputValue, onUrlChange]);

    const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
        if (e.key === 'Enter') handleGo();
        if (e.key === 'Escape') {
            setIsEditing(false);
            setInputValue(url);
        }
    }, [handleGo, url]);

    const handleNav = useCallback((direction: string) => {
        invoke('web_viewer_navigate', { direction }).catch((e) =>
            console.error('[WebViewer] navigate:', e)
        );
    }, []);

    const handleCopy = useCallback(() => {
        invoke('web_viewer_copy_selection').catch(() => { });
    }, []);

    const handleOpenExternal = useCallback(() => {
        window.open(url, '_blank');
    }, [url]);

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
                onClick={handleOpenExternal}
                title={t('webviewer.open_in_browser', 'Open in Browser')}
            >🌐</button>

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
