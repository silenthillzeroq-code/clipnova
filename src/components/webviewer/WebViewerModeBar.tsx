// WebViewerModeBar.tsx — Display mode toggles + zoom controls

import { useTranslation } from 'react-i18next';

export type WebViewerMode = 'original' | 'dark' | 'themed' | 'reader';

interface WebViewerModeBarProps {
    mode: WebViewerMode;
    onModeChange: (mode: WebViewerMode) => void;
    sourceLabel?: string;
    zoom?: number;
    onZoomIn?: () => void;
    onZoomOut?: () => void;
    onZoomReset?: () => void;
    onPrint?: () => void;
}

const MODES: { id: WebViewerMode; glyph: string; labelKey: string; fallback: string }[] = [
    { id: 'original', glyph: '📄', labelKey: 'webviewer.original', fallback: 'Original' },
    { id: 'dark', glyph: '🌙', labelKey: 'webviewer.dark', fallback: 'Dark' },
    { id: 'themed', glyph: '🎨', labelKey: 'webviewer.themed', fallback: 'Themed' },
    { id: 'reader', glyph: '📖', labelKey: 'webviewer.reader', fallback: 'Reader' },
];

export function WebViewerModeBar({
    mode,
    onModeChange,
    sourceLabel,
    zoom = 1.0,
    onZoomIn,
    onZoomOut,
    onZoomReset,
    onPrint,
}: WebViewerModeBarProps) {
    const { t } = useTranslation();
    const zoomPct = Math.round(zoom * 100);

    return (
        <div className="cn-wv-modebar">
            <div className="cn-wv-modebar__modes">
                {MODES.map((m) => (
                    <button
                        key={m.id}
                        className={`cn-wv-modebar__btn${mode === m.id ? ' cn-wv-modebar__btn--active' : ''}`}
                        onClick={() => onModeChange(m.id)}
                        title={t(m.labelKey, m.fallback)}
                    >
                        <span className="cn-wv-modebar__glyph">{m.glyph}</span>
                        <span className="cn-wv-modebar__label">{t(m.labelKey, m.fallback)}</span>
                    </button>
                ))}
            </div>

            <div className="cn-wv-modebar__controls">
                {onZoomOut && (
                    <button
                        className="cn-wv-modebar__ctrl-btn"
                        onClick={onZoomOut}
                        title={t('webviewer.zoom_out', 'Zoom Out')}
                    >−</button>
                )}
                {onZoomReset && (
                    <button
                        className="cn-wv-modebar__ctrl-btn cn-wv-modebar__ctrl-btn--zoom-label"
                        onClick={onZoomReset}
                        title={t('webviewer.zoom_reset', 'Reset Zoom')}
                    >{zoomPct}%</button>
                )}
                {onZoomIn && (
                    <button
                        className="cn-wv-modebar__ctrl-btn"
                        onClick={onZoomIn}
                        title={t('webviewer.zoom_in', 'Zoom In')}
                    >+</button>
                )}
                {onPrint && (
                    <button
                        className="cn-wv-modebar__ctrl-btn"
                        onClick={onPrint}
                        title={t('webviewer.print', 'Print')}
                    >🖨</button>
                )}
            </div>

            {sourceLabel && (
                <span className="cn-wv-modebar__source">{sourceLabel}</span>
            )}
        </div>
    );
}
