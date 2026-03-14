import { useState, useEffect } from 'react';
import { useClipStore } from '../../store/clipStore';
import { useThemeStore } from '../../store/themeStore';
import { useI18n } from '../../i18n';
import { listen } from '@tauri-apps/api/event';
import './StatusBar.css';

function generateNodeId(): string {
    const hex = Math.floor(Math.random() * 0xFFFF).toString(16).toUpperCase().padStart(4, '0');
    return `C8-${hex}`;
}

interface StatusBarProps {
    onTerminalToggle?: () => void;
}

export function StatusBar({ onTerminalToggle }: StatusBarProps) {
    const { t } = useI18n();
    const clips = useClipStore((s) => s.clips);
    const { currentTheme } = useThemeStore();
    const [nodeId] = useState(() => generateNodeId());
    const [syncStatus, setSyncStatus] = useState<'ok' | 'catching'>('ok');
    const [caughtId, setCaughtId] = useState<string | null>(null);

    // Flash "CLIP_CAUGHT: TX-XXXX" on new clip
    useEffect(() => {
        let unlisten: (() => void) | null = null;
        listen<any>('clip:new', (event) => {
            const id = event.payload?.id?.slice(0, 8) || 'XXXX';
            setCaughtId(`TX-${id.toUpperCase()}`);
            setSyncStatus('catching');
            setTimeout(() => {
                setSyncStatus('ok');
                setCaughtId(null);
            }, 2000);
        }).then((fn) => { unlisten = fn; });
        return () => { unlisten?.(); };
    }, []);

    const memSize = Math.round(clips.length * 1.2 + 12);

    return (
        <footer className="statusbar" role="contentinfo" aria-label="Status bar">
            <div className="statusbar__left">
                <button className="statusbar__term-btn" onClick={onTerminalToggle}>
                    {t('statusbar.sys')}
                </button>
                <span className="statusbar__sep">│</span>
                <span className={`statusbar__sync ${syncStatus === 'catching' ? 'statusbar__sync--catching' : ''}`}>
                    <span className={`statusbar__dot ${syncStatus === 'catching' ? 'statusbar__dot--catching' : ''}`} />
                    {syncStatus === 'catching' && caughtId
                        ? <span className="statusbar__caught">{t('statusbar.clipCaught')}: {caughtId}</span>
                        : <span>{t('statusbar.sync')} {t('statusbar.syncOk')}</span>
                    }
                </span>
                <span className="statusbar__sep">│</span>
                <span className="statusbar__info">{t('statusbar.node')} {nodeId}</span>
            </div>
            <div className="statusbar__right">
                <span className="statusbar__info">{t('statusbar.mem')} {memSize}MB</span>
                <span className="statusbar__sep">│</span>
                <span className="statusbar__theme-label">{t('statusbar.theme')}</span>
                <span className="statusbar__theme-swatches">
                    {currentTheme.previewColors.map((color, i) => (
                        <span
                            key={i}
                            className="statusbar__swatch"
                            style={{ background: color }}
                        />
                    ))}
                </span>
            </div>
        </footer>
    );
}
