import { useState, useEffect, useRef } from 'react';
import { useI18n } from '../../i18n';
import { invoke } from '@tauri-apps/api/core';

interface TerminalLogProps {
    isOpen: boolean;
    onClose: () => void;
}

interface LogEntry {
    timestamp: number;
    level: string;
    message: string;
}

export function TerminalLog({ isOpen, onClose }: TerminalLogProps) {
    const { t } = useI18n();
    const [logs, setLogs] = useState<LogEntry[]>([]);
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!isOpen) return;
        invoke<LogEntry[]>('get_system_logs').then(setLogs).catch(() => {});
        const interval = setInterval(() => {
            invoke<LogEntry[]>('get_system_logs').then(setLogs).catch(() => {});
        }, 3000);
        return () => clearInterval(interval);
    }, [isOpen]);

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
                <button className="terminal-log__close" onClick={onClose}>✕</button>
            </div>
            <div className="terminal-log__body" ref={scrollRef}>
                {logs.length === 0 && <div className="terminal-log__empty">No logs</div>}
                {logs.map((log, i) => (
                    <div key={i} className={`terminal-log__entry terminal-log__entry--${log.level}`}>
                        <span className="terminal-log__time">{new Date(log.timestamp).toLocaleTimeString()}</span>
                        <span className="terminal-log__level">[{log.level}]</span>
                        <span className="terminal-log__msg">{log.message}</span>
                    </div>
                ))}
            </div>
        </div>
    );
}
