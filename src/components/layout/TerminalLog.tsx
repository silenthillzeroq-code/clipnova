import { useState, useEffect, useRef } from 'react';
import { useI18n } from '../../i18n';
import { listen } from '@tauri-apps/api/event';

interface TerminalLogProps {
    isOpen: boolean;
    onClose: () => void;
}

interface LogEntry {
    timestamp: number;
    level: 'info' | 'warn' | 'error' | 'clip';
    message: string;
}

const MAX_LOGS = 200;

function addLog(setter: React.Dispatch<React.SetStateAction<LogEntry[]>>, level: LogEntry['level'], message: string) {
    setter(prev => [...prev.slice(-(MAX_LOGS - 1)), { timestamp: Date.now(), level, message }]);
}

export function TerminalLog({ isOpen, onClose }: TerminalLogProps) {
    const { t } = useI18n();
    const [logs, setLogs] = useState<LogEntry[]>([
        { timestamp: Date.now(), level: 'info', message: 'Clipnova terminal initialized' },
    ]);
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const unlisteners: Promise<() => void>[] = [];
        unlisteners.push(listen('clip:new', (ev: any) => {
            const ct = ev.payload?.content_type || 'text';
            const src = ev.payload?.source_app || '';
            addLog(setLogs, 'clip', `New ${ct} clip${src ? ` from ${src}` : ''}`);
        }));
        unlisteners.push(listen('clip:url-attached', () => {
            addLog(setLogs, 'info', 'URL attached to clip (extension)');
        }));
        unlisteners.push(listen('clip:saved-from-extension', () => {
            addLog(setLogs, 'info', 'Clip saved from browser extension');
        }));
        return () => { unlisteners.forEach(u => u.then(fn => fn())); };
    }, []);

    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [logs]);

    if (!isOpen) return null;

    return (
        <div className="terminal-log">
            <div className="terminal-log__header">
                <span className="terminal-log__title">{t('statusbar.sys')}</span>
                <div style={{ display: 'flex', gap: '6px' }}>
                    <button className="terminal-log__close" onClick={() => setLogs([])} title="Clear" style={{ opacity: 0.6 }}>⌫</button>
                    <button className="terminal-log__close" onClick={onClose}>✕</button>
                </div>
            </div>
            <div className="terminal-log__body" ref={scrollRef}>
                {logs.length === 0 && <div className="terminal-log__empty">No logs</div>}
                {logs.map((log, i) => (
                    <div key={i} className={`terminal-log__entry terminal-log__entry--${log.level}`}>
                        <span className="terminal-log__time">{new Date(log.timestamp).toLocaleTimeString()}</span>
                        <span className="terminal-log__level">[{log.level.toUpperCase()}]</span>
                        <span className="terminal-log__msg">{log.message}</span>
                    </div>
                ))}
            </div>
        </div>
    );
}
