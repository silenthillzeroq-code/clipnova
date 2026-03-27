// WebViewer.tsx — Embedded web page viewer via companion WebviewWindow
// Layout: toolbar (top) → spacer div (middle, window sits on top) → mode bar (bottom)
//
// Uses a separate frameless Tauri WebviewWindow positioned over the right panel.
// This is the STABLE Tauri 2 API — any external URL works (no X-Frame-Options issues).

import { useState, useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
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
    const { t } = useTranslation();

    const spacerRef = useRef<HTMLDivElement>(null);
    const openedRef = useRef(false);
    const busyRef = useRef(false);
    const mountedRef = useRef(true);
    const prevUrlRef = useRef(url);

    // ── Helper: measure the spacer div position ──
    const measureSpacer = useCallback((): { x: number; y: number; w: number; h: number } | null => {
        const el = spacerRef.current;
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        if (rect.width < 10 || rect.height < 10) return null;
        return {
            x: Math.round(rect.left),
            y: Math.round(rect.top),
            w: Math.round(rect.width),
            h: Math.round(rect.height),
        };
    }, []);

    // ── Open the companion window ──
    const openViewer = useCallback(async (targetUrl: string) => {
        if (busyRef.current || !mountedRef.current) return;
        busyRef.current = true;
        setError(null);

        try {
            // Wait a frame for layout to settle
            await new Promise<void>((resolve) => {
                requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
            });

            if (!mountedRef.current) { busyRef.current = false; return; }

            const rect = measureSpacer();
            if (!rect) {
                setError('Cannot measure panel position');
                busyRef.current = false;
                return;
            }

            await invoke('open_web_viewer', {
                url: targetUrl,
                x: rect.x,
                y: rect.y,
                w: rect.w,
                h: rect.h,
            });

            if (!mountedRef.current) {
                invoke('close_web_viewer').catch(() => { });
                busyRef.current = false;
                return;
            }

            openedRef.current = true;
        } catch (e) {
            console.error('[WebViewer] open failed:', e);
            if (mountedRef.current) setError(String(e));
            openedRef.current = false;
        } finally {
            busyRef.current = false;
        }
    }, [measureSpacer]);

    // ── Mount: open viewer, Unmount: close viewer ──
    useEffect(() => {
        mountedRef.current = true;
        void openViewer(url);

        return () => {
            mountedRef.current = false;
            if (openedRef.current) {
                openedRef.current = false;
                invoke('close_web_viewer').catch(() => { });
            }
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ── React to external URL changes (user clicks another link clip) ──
    useEffect(() => {
        if (url === prevUrlRef.current) return;
        prevUrlRef.current = url;
        setCurrentUrl(url);
        setError(null);

        const saved = getSavedMode(url);
        if (saved !== mode) setMode(saved);

        if (openedRef.current && !busyRef.current) {
            invoke('web_viewer_load_url', { url }).catch((e) => {
                console.error('[WebViewer] navigate failed:', e);
                // Fallback: close and reopen
                void openViewer(url);
            });
        } else if (!busyRef.current) {
            void openViewer(url);
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [url]);

    // ── Keep companion window positioned when spacer resizes ──
    useEffect(() => {
        const el = spacerRef.current;
        if (!el) return;

        const ro = new ResizeObserver(() => {
            if (!openedRef.current) return;
            const rect = measureSpacer();
            if (rect) {
                invoke('resize_web_viewer', rect).catch(() => { });
            }
        });

        ro.observe(el);
        return () => ro.disconnect();
    }, [measureSpacer]);

    // ── Also reposition on window focus / visibility changes ──
    useEffect(() => {
        const handleReposition = () => {
            if (!openedRef.current) return;
            const rect = measureSpacer();
            if (rect) {
                invoke('resize_web_viewer', rect).catch(() => { });
            }
        };

        window.addEventListener('resize', handleReposition);
        window.addEventListener('focus', handleReposition);
        document.addEventListener('scroll', handleReposition, true);

        return () => {
            window.removeEventListener('resize', handleReposition);
            window.removeEventListener('focus', handleReposition);
            document.removeEventListener('scroll', handleReposition, true);
        };
    }, [measureSpacer]);

    // ── Apply CSS injection when mode changes ──
    useEffect(() => {
        if (!openedRef.current) return;
        if (mode === 'original') {
            invoke('clear_web_viewer_css').catch(() => { });
        } else {
            let css: string;
            switch (mode) {
                case 'dark': css = getDarkCSS(); break;
                case 'themed': css = getThemedCSS(); break;
                case 'reader': css = getReaderCSS(); break;
                default: return;
            }
            invoke('inject_web_viewer_css', { css }).catch(() => { });
        }
    }, [mode]);

    // ── Apply zoom ──
    useEffect(() => {
        if (!openedRef.current) return;
        invoke('web_viewer_set_zoom', { level: zoom }).catch(() => { });
    }, [zoom]);

    // ── Toolbar: user navigated via address bar ──
    const handleUrlChange = useCallback((newUrl: string) => {
        setCurrentUrl(newUrl);
        prevUrlRef.current = newUrl;
        const saved = getSavedMode(newUrl);
        if (saved !== mode) setMode(saved);
    }, [mode]);

    const handleClose = useCallback(() => {
        if (openedRef.current) {
            openedRef.current = false;
            invoke('close_web_viewer').catch(() => { });
        }
        onClose();
    }, [onClose]);

    const handleModeChange = useCallback((newMode: WebViewerMode) => {
        setMode(newMode);
        saveDomainMode(getDomain(currentUrl), newMode);
    }, [currentUrl]);

    const handleZoomIn = useCallback(() => {
        setZoom((prev) => {
            const idx = ZOOM_LEVELS.findIndex((l) => l >= prev);
            return ZOOM_LEVELS[Math.min(idx + 1, ZOOM_LEVELS.length - 1)];
        });
    }, []);

    const handleZoomOut = useCallback(() => {
        setZoom((prev) => {
            const idx = ZOOM_LEVELS.findIndex((l) => l >= prev);
            return ZOOM_LEVELS[Math.max(idx - 1, 0)];
        });
    }, []);

    const handleZoomReset = useCallback(() => setZoom(1.0), []);

    const handlePrint = useCallback(() => {
        invoke('web_viewer_print').catch(() => { });
    }, []);

    return (
        <div className="cn-wv">
            <WebViewerToolbar
                url={currentUrl}
                onUrlChange={handleUrlChange}
                onClose={handleClose}
            />

            {/* The companion WebviewWindow sits on top of this spacer div */}
            <div ref={spacerRef} className="cn-wv__content">
                {error && (
                    <div className="cn-wv__error">
                        <span className="cn-wv__error-title">
                            ⚠ {t('webviewer.error_title', 'WebView Error')}
                        </span>
                        <span className="cn-wv__error-msg">{error}</span>
                        <button
                            className="cn-wv__error-btn"
                            onClick={() => window.open(currentUrl, '_blank')}
                        >
                            {t('webviewer.open_in_browser', 'Open in Browser')}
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
