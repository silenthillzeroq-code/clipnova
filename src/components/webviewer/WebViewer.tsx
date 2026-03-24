// WebViewer.tsx — Embedded web page viewer using Tauri child WebView
// Layout: toolbar (top) → native webview area (middle) → mode bar (bottom)
// With zoom controls and per-domain mode persistence

import { useState, useCallback, useEffect, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { WebViewerToolbar } from './WebViewerToolbar';
import { WebViewerModeBar } from './WebViewerModeBar';
import type { WebViewerMode } from './WebViewerModeBar';
import { getDarkCSS, getThemedCSS, getReaderCSS } from './webViewerThemes';
import './WebViewer.css';

interface WebViewerProps {
    url: string;
    onClose: () => void;
}

const ZOOM_LEVELS = [0.5, 0.67, 0.75, 0.8, 0.9, 1.0, 1.1, 1.25, 1.5, 1.75, 2.0];
const DOMAIN_MODES_KEY = 'clipnova-webviewer-domain-modes';

function getDomain(url: string): string {
    try {
        return new URL(url).hostname.replace(/^www\./, '');
    } catch {
        return url;
    }
}

function loadDomainModes(): Record<string, WebViewerMode> {
    try {
        const raw = localStorage.getItem(DOMAIN_MODES_KEY);
        return raw ? JSON.parse(raw) : {};
    } catch {
        return {};
    }
}

function saveDomainMode(domain: string, mode: WebViewerMode) {
    try {
        const modes = loadDomainModes();
        if (mode === 'original') {
            delete modes[domain];
        } else {
            modes[domain] = mode;
        }
        localStorage.setItem(DOMAIN_MODES_KEY, JSON.stringify(modes));
    } catch { /* ignore */ }
}

function getSavedMode(url: string): WebViewerMode {
    const domain = getDomain(url);
    const modes = loadDomainModes();
    return modes[domain] || 'original';
}

export function WebViewer({ url, onClose }: WebViewerProps) {
    const [currentUrl, setCurrentUrl] = useState(url);
    const [mode, setMode] = useState<WebViewerMode>(() => getSavedMode(url));
    const [zoom, setZoom] = useState(1.0);
    const [error, setError] = useState<string | null>(null);
    const spacerRef = useRef<HTMLDivElement>(null);
    const openedRef = useRef(false);

    // Open the native child webview when the spacer div is measured
    useEffect(() => {
        const el = spacerRef.current;
        if (!el || openedRef.current) return;

        const rect = el.getBoundingClientRect();
        if (rect.width < 10 || rect.height < 10) return;

        openedRef.current = true;
        setError(null);

        invoke('open_web_viewer', {
            url: currentUrl,
            x: rect.left,
            y: rect.top,
            w: rect.width,
            h: rect.height,
        }).then(() => {
            // Apply saved mode after opening
            const saved = getSavedMode(currentUrl);
            if (saved !== 'original') {
                setMode(saved);
            }
        }).catch((e) => {
            console.error('open_web_viewer:', e);
            setError(String(e));
            openedRef.current = false;
        });
    }, [currentUrl]);

    // Keep the child webview positioned correctly when the spacer resizes
    useEffect(() => {
        const el = spacerRef.current;
        if (!el) return;

        const ro = new ResizeObserver(() => {
            if (!openedRef.current) return;
            const rect = el.getBoundingClientRect();
            invoke('resize_web_viewer', {
                x: rect.left,
                y: rect.top,
                w: rect.width,
                h: rect.height,
            }).catch(() => { });
        });

        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    // Close the child webview when the component unmounts
    useEffect(() => {
        return () => {
            if (openedRef.current) {
                invoke('close_web_viewer').catch(() => { });
                openedRef.current = false;
            }
        };
    }, []);

    // Apply CSS injection when mode changes
    useEffect(() => {
        if (!openedRef.current) return;

        if (mode === 'original') {
            invoke('clear_web_viewer_css').catch(() => { });
        } else {
            let css: string;
            switch (mode) {
                case 'dark':
                    css = getDarkCSS();
                    break;
                case 'themed':
                    css = getThemedCSS();
                    break;
                case 'reader':
                    css = getReaderCSS();
                    break;
                default:
                    return;
            }
            invoke('inject_web_viewer_css', { css }).catch((e) => {
                console.error('inject_web_viewer_css:', e);
            });
        }
    }, [mode]);

    // Apply zoom when zoom level changes
    useEffect(() => {
        if (!openedRef.current) return;
        invoke('web_viewer_set_zoom', { level: zoom }).catch(() => { });
    }, [zoom]);

    const handleUrlChange = useCallback((newUrl: string) => {
        setCurrentUrl(newUrl);
        // Load saved mode for new domain
        const saved = getSavedMode(newUrl);
        if (saved !== mode) {
            setMode(saved);
        }
    }, [mode]);

    const handleClose = useCallback(() => {
        invoke('close_web_viewer').catch(() => { });
        openedRef.current = false;
        onClose();
    }, [onClose]);

    const handleModeChange = useCallback((newMode: WebViewerMode) => {
        setMode(newMode);
        saveDomainMode(getDomain(currentUrl), newMode);
    }, [currentUrl]);

    const handleZoomIn = useCallback(() => {
        setZoom((prev) => {
            const idx = ZOOM_LEVELS.findIndex((l) => l >= prev);
            const next = ZOOM_LEVELS[Math.min(idx + 1, ZOOM_LEVELS.length - 1)];
            return next;
        });
    }, []);

    const handleZoomOut = useCallback(() => {
        setZoom((prev) => {
            const idx = ZOOM_LEVELS.findIndex((l) => l >= prev);
            const next = ZOOM_LEVELS[Math.max(idx - 1, 0)];
            return next;
        });
    }, []);

    const handleZoomReset = useCallback(() => {
        setZoom(1.0);
    }, []);

    const handlePrint = useCallback(() => {
        invoke('web_viewer_print').catch((e) => {
            console.error('web_viewer_print:', e);
        });
    }, []);

    return (
        <div className="cn-wv">
            <WebViewerToolbar
                url={currentUrl}
                onUrlChange={handleUrlChange}
                onClose={handleClose}
            />

            {/* The native Tauri webview sits on top of this spacer div */}
            <div
                ref={spacerRef}
                className="cn-wv__content"
            >
                {error && (
                    <div className="cn-wv__error">
                        <span className="cn-wv__error-title">⚠ WebView Error</span>
                        <span className="cn-wv__error-msg">{error}</span>
                        <button
                            className="cn-wv__error-btn"
                            onClick={() => {
                                try { invoke('reveal_in_explorer', { filePath: currentUrl }); } catch { /* ignore */ }
                            }}
                        >
                            Open in Browser
                        </button>
                    </div>
                )}
            </div>

            <WebViewerModeBar
                mode={mode}
                onModeChange={handleModeChange}
                zoom={zoom}
                onZoomIn={handleZoomIn}
                onZoomOut={handleZoomOut}
                onZoomReset={handleZoomReset}
                onPrint={handlePrint}
            />
        </div>
    );
}
