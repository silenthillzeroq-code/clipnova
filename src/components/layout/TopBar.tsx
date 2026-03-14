import { useState, useEffect, useRef } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Minus, Square, X, Search, Settings, ChevronDown, Trash2 } from 'lucide-react';
import { ClipnovaLogo } from '../icons/ClipnovaLogo';
import { useI18n } from '../../i18n';
import { useClipStore } from '../../store/clipStore';
import { useNotesStore } from '../../store/notesStore';
import { clearHistory } from '../../lib/tauri';
import '../icons/icons.css';
import './TopBar.css';

const appWindow = getCurrentWindow();

export type NavTab = 'data-buffer' | 'toolkit' | 'metrics-ai';
export type MoreItem = 'timeline' | 'calendar' | 'collections' | 'snippets';

interface TopBarProps {
    currentView: string;
    onViewChange: (view: string) => void;
    onSettingsClick: () => void;
    onComposeClick?: () => void;
    activeTab: NavTab;
    onTabChange: (tab: NavTab) => void;
    activeMore: MoreItem | null;
    onMoreChange: (item: MoreItem) => void;
}

const navTabs: { id: NavTab; labelKey: string; icon: string }[] = [
    { id: 'data-buffer', labelKey: 'topbar.dataBuffer', icon: '◉' },
    { id: 'toolkit', labelKey: 'topbar.toolkitTransform', icon: '⚙' },
    { id: 'metrics-ai', labelKey: 'topbar.metricsAi', icon: '⊿' },
];

const moreItems: { id: MoreItem; labelKey: string; icon: string }[] = [
    { id: 'timeline', labelKey: 'sidebar.timeline', icon: '⏱' },
    { id: 'calendar', labelKey: 'calendar.title', icon: '▦' },
    { id: 'collections', labelKey: 'sidebar.collections', icon: '▤' },
    { id: 'snippets', labelKey: 'sidebar.snippets', icon: '▧' },
];

type AutoDeleteInterval = 'off' | '1d' | '7d' | '30d' | '90d' | '365d';
const AUTO_DELETE_KEY = 'clipnova-auto-delete';
const INTERVAL_DAYS: Record<AutoDeleteInterval, number | null> = {
    'off': null, '1d': 1, '7d': 7, '30d': 30, '90d': 90, '365d': 365
};

function useAutoDeleteLabel() {
    const { t } = useI18n();
    return (interval: AutoDeleteInterval): string => {
        switch (interval) {
            case '1d': return t('autoDelete.1d');
            case '7d': return t('autoDelete.7d');
            case '30d': return t('autoDelete.30d');
            case '90d': return t('autoDelete.90d');
            case '365d': return t('autoDelete.365d');
            default: return t('autoDelete.off');
        }
    };
}

export function TopBar({ onViewChange, onSettingsClick, onComposeClick, activeTab, onTabChange, activeMore, onMoreChange, currentView }: TopBarProps) {
    const { t } = useI18n();
    const getAutoDeleteLabel = useAutoDeleteLabel();
    const { notesOpen, toggleNotesOpen } = useNotesStore();
    const [searchQuery, setSearchQuery] = useState('');
    const [moreOpen, setMoreOpen] = useState(false);
    const [deleteHistOpen, setDeleteHistOpen] = useState(false);
    const [autoDelete, setAutoDelete] = useState<AutoDeleteInterval>(() => {
        return (localStorage.getItem(AUTO_DELETE_KEY) as AutoDeleteInterval) || 'off';
    });
    const moreRef = useRef<HTMLDivElement>(null);
    const deleteRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        appWindow.isMaximized().then((maximized) => {
            if (maximized) document.body.classList.add('maximized');
        });
    }, []);

    // Close dropdowns on outside click
    useEffect(() => {
        if (!moreOpen && !deleteHistOpen) return;
        const handler = (e: MouseEvent) => {
            if (moreOpen && moreRef.current && !moreRef.current.contains(e.target as Node)) {
                setMoreOpen(false);
            }
            if (deleteHistOpen && deleteRef.current && !deleteRef.current.contains(e.target as Node)) {
                setDeleteHistOpen(false);
            }
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [moreOpen, deleteHistOpen]);

    // Auto-delete on interval change
    useEffect(() => {
        localStorage.setItem(AUTO_DELETE_KEY, autoDelete);
    }, [autoDelete]);

    const handleMinimize = () => appWindow.minimize();
    const handleMaximize = async () => {
        const maximized = await appWindow.isMaximized();
        if (maximized) {
            await appWindow.unmaximize();
            document.body.classList.remove('maximized');
        } else {
            await appWindow.maximize();
            document.body.classList.add('maximized');
        }
    };
    const handleClose = () => appWindow.close();

    const handleSearchKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Escape') {
            setSearchQuery('');
            (e.target as HTMLElement).blur();
        }
        if (e.key === 'Enter' && searchQuery.trim()) {
            useClipStore.getState().searchClips(searchQuery);
            onViewChange('search');
        }
    };

    const handleMoreClick = (item: MoreItem) => {
        onMoreChange(item);
        setMoreOpen(false);
    };

    const handleDeleteHistory = (period: 'today' | 'week' | 'month' | 'all') => {
        const now = Date.now();
        let before: number | undefined;
        switch (period) {
            case 'today': before = now - 24 * 60 * 60 * 1000; break;
            case 'week': before = now - 7 * 24 * 60 * 60 * 1000; break;
            case 'month': before = now - 30 * 24 * 60 * 60 * 1000; break;
            case 'all': before = undefined; break;
        }
        clearHistory(before).then(() => {
            useClipStore.getState().fetchClips();
        }).catch(() => {});
        setDeleteHistOpen(false);
    };

    const handleAutoDeleteChange = async (interval: AutoDeleteInterval) => {
        setAutoDelete(interval);
        const days = INTERVAL_DAYS[interval];
        if (days) {
            try {
                const { invoke } = await import('@tauri-apps/api/core');
                await invoke('cleanup_old_clips', { days });
                useClipStore.getState().fetchClips();
            } catch { /* ignore */ }
        }
    };

    return (
        <>
        <header className="h-14 flex shrink-0 border-b-[2px] border-[var(--text)] bg-[var(--surface)] relative z-50" data-tauri-drag-region role="banner" aria-label="Clipnova">
            {/* L O G O (Inverted) */}
            <div className="shrink-0 flex items-center px-4 border-r-[2px] border-[var(--text)] bg-[var(--text)] text-[var(--bg)]" data-tauri-drag-region>
                <h1 className="text-xl font-black uppercase tracking-widest flex items-center gap-2 pointer-events-none">
                    <ClipnovaLogo size={20} />
                    Clipnova
                    <span className="font-mono text-[10px] font-bold tracking-widest border-[2px] border-[var(--bg)] px-1.5 py-0.5 ml-1">v0.2</span>
                </h1>
            </div>

            {/* S E A R C H */}
            <div className="w-12 shrink-0 border-r-[2px] border-[var(--text)] relative group bg-[var(--accent)] flex items-center justify-center cursor-pointer">
                <Search size={16} strokeWidth={3} className="text-[var(--accent-text)]" />
                <input
                    type="text"
                    className="absolute inset-0 w-full h-full bg-transparent border-none outline-none font-mono text-[12px] font-extrabold uppercase text-[var(--accent-text)] opacity-0 focus:opacity-100 pl-10 pr-2 cursor-pointer focus:cursor-text focus:bg-[var(--accent)] focus:w-[280px] focus:z-50 focus:shadow-[4px_4px_0px_var(--text)] transition-all"
                    placeholder={t('topbar.searchPlaceholder') || 'SEARCH...'}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={handleSearchKeyDown}
                />
            </div>

            {/* N A V (Tabs) */}
            <nav className="flex flex-1 min-w-0 font-mono text-[12px] font-bold tracking-wide uppercase" style={{ overflowX: 'clip', overflowY: 'visible' }} data-tauri-drag-region>
                {navTabs.map((tab) => {
                    const isActive = activeTab === tab.id && !activeMore;
                    return (
                        <button
                            key={tab.id}
                            className={`flex whitespace-nowrap items-center gap-2 px-6 h-full border-r-[2px] border-[var(--text)] transition-all duration-150 outline-none
                                ${isActive 
                                    ? 'bg-[var(--text)] text-[var(--bg)]' 
                                    : 'text-[var(--text)] bg-[var(--surface)] hover:bg-[var(--text)] hover:text-[var(--bg)]'
                                }
                            `}
                            onClick={() => onTabChange(tab.id)}
                        >
                            <span className="opacity-80">{tab.icon}</span>
                            {t(tab.labelKey)}
                        </button>
                    );
                })}

                {/* MORE Dropdown */}
                <div className="relative h-full shrink-0 flex items-center border-r-[2px] border-[var(--text)]" ref={moreRef}>
                    <button
                        className={`flex whitespace-nowrap items-center gap-2 px-6 h-full transition-all duration-150 outline-none
                            ${activeMore || moreOpen
                                ? 'bg-[var(--text)] text-[var(--bg)]' 
                                : 'text-[var(--text)] bg-[var(--surface)] hover:bg-[var(--text)] hover:text-[var(--bg)]'
                            }
                        `}
                        onClick={() => setMoreOpen(!moreOpen)}
                    >
                        {activeMore
                            ? t(moreItems.find(m => m.id === activeMore)?.labelKey || '')
                            : t('topbar.more')
                        }
                        <ChevronDown size={14} className={`transition-transform duration-200 ${moreOpen ? 'rotate-180' : ''}`} />
                    </button>

                    {moreOpen && (
                        <div className="absolute top-[calc(100%+2px)] right-0 w-[220px] bg-[var(--surface)] border-[2px] border-[var(--text)] shadow-[4px_4px_0px_var(--accent)] z-50 flex flex-col">
                            {moreItems.map((item) => {
                                const isItemActive = activeMore === item.id;
                                return (
                                    <button
                                        key={item.id}
                                        className={`flex items-center gap-3 px-5 py-3 text-left font-mono text-[13px] font-bold tracking-widest uppercase border-b-[2px] border-[var(--text)] last:border-b-0
                                            ${isItemActive 
                                                ? 'bg-[var(--text)] text-[var(--bg)]' 
                                                : 'text-[var(--text)] hover:bg-[var(--text)] hover:text-[var(--bg)]'
                                            }
                                        `}
                                        onClick={() => handleMoreClick(item.id)}
                                    >
                                        <span className="opacity-80">{item.icon}</span>
                                        {t(item.labelKey)}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>
            </nav>


            {/* A C T I O N S  &  W I N D O W */}
            <div className="flex items-stretch shrink-0 border-l-[2px] border-[var(--text)]">
                {/* Compose */}
                <button
                    className={`w-14 flex items-center justify-center border-r-[2px] border-[var(--text)] transition-colors outline-none ${
                        currentView === 'compose'
                            ? 'bg-[var(--accent)] text-[var(--bg)]'
                            : 'text-[var(--text)] hover:bg-[var(--text)] hover:text-[var(--bg)]'
                    }`}
                    onClick={onComposeClick}
                    title={t('sidebar.compose')}
                    aria-label={t('sidebar.compose')}
                >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="3" width="18" height="18" rx="2" />
                        <line x1="7" y1="8" x2="17" y2="8" />
                        <line x1="7" y1="12" x2="13" y2="12" />
                        <line x1="7" y1="16" x2="15" y2="16" />
                    </svg>
                </button>
                {/* Notes */}
                <button
                    className={`w-14 flex items-center justify-center border-r-[2px] border-[var(--text)] transition-colors outline-none ${
                        notesOpen
                            ? 'bg-[var(--accent)] text-[var(--bg)]'
                            : 'text-[var(--text)] hover:bg-[var(--text)] hover:text-[var(--bg)]'
                    }`}
                    onClick={toggleNotesOpen}
                    title={t('notes.title')}
                    aria-label={t('notes.title')}
                >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
                        <polyline points="14 2 14 8 20 8" />
                        <line x1="16" y1="13" x2="8" y2="13" />
                        <line x1="16" y1="17" x2="8" y2="17" />
                        <line x1="10" y1="9" x2="8" y2="9" />
                    </svg>
                </button>
                {/* Settings */}
                <button
                    className="w-14 flex items-center justify-center border-r-[2px] border-[var(--text)] text-[var(--text)] hover:bg-[var(--text)] hover:text-[var(--bg)] transition-colors outline-none"
                    onClick={onSettingsClick}
                    title={t('sidebar.settings')}
                    aria-label={t('sidebar.settings')}
                >
                    <Settings size={16} strokeWidth={2.5} />
                </button>

                {/* DELETE HISTORY */}
                <div className="relative shrink-0" ref={deleteRef}>
                    <button
                        className={`flex items-center gap-2 px-4 h-full border-r-[2px] border-[var(--text)] font-mono text-[11px] font-black tracking-widest uppercase transition-colors outline-none
                            ${deleteHistOpen
                                ? 'bg-[var(--danger)] text-[var(--bg)]'
                                : 'text-[var(--danger)] hover:bg-[var(--danger)] hover:text-[var(--bg)]'
                            }
                        `}
                        onClick={() => setDeleteHistOpen(!deleteHistOpen)}
                        title={t('actions.deleteHistory')}
                    >
                        <Trash2 size={14} strokeWidth={3} />
                    </button>

                    {deleteHistOpen && (
                        <div className="absolute top-[calc(100%+2px)] right-0 w-[240px] bg-[var(--surface)] border-[2px] border-[var(--text)] shadow-[4px_4px_0px_var(--accent)] z-[100] flex flex-col">
                            <div className="px-4 py-2 font-mono text-[11px] font-bold tracking-widest uppercase text-[var(--text)] border-b-[2px] border-[var(--text)]">
                                {t('actions.deleteHistory')}
                            </div>
                            {[
                                { key: 'today' as const, label: t('deleteHistory.olderDay') },
                                { key: 'week' as const, label: t('deleteHistory.olderWeek') },
                                { key: 'month' as const, label: t('deleteHistory.olderMonth') },
                                { key: 'all' as const, label: t('deleteHistory.clearAll') },
                            ].map((opt) => (
                                <button
                                    key={opt.key}
                                    className="flex items-center px-4 py-2.5 text-left font-mono text-[11px] font-bold tracking-wider uppercase text-[var(--text)] hover:bg-[var(--danger)] hover:text-[var(--bg)] border-b-[2px] border-[var(--text)] last:border-b-0 transition-colors"
                                    onClick={() => handleDeleteHistory(opt.key)}
                                >
                                    {opt.label}
                                </button>
                            ))}
                            <div className="px-4 py-2 font-mono text-[10px] font-bold tracking-widest uppercase text-[var(--text-muted)] border-t-[2px] border-[var(--text)] bg-[var(--bg)]">
                                {t('deleteHistory.autoDelete') || 'АВТОУДАЛЕНИЕ'}
                            </div>
                            {(['off', '1d', '7d', '30d', '90d', '365d'] as AutoDeleteInterval[]).map((interval) => (
                                <button
                                    key={interval}
                                    className={`flex items-center justify-between px-4 py-2.5 text-left font-mono text-[11px] font-bold tracking-wider uppercase border-b-[2px] border-[var(--text)] last:border-b-0 transition-colors
                                        ${autoDelete === interval
                                            ? 'bg-[var(--text)] text-[var(--bg)]'
                                            : 'text-[var(--text)] hover:bg-[var(--text)] hover:text-[var(--bg)]'
                                        }
                                    `}
                                    onClick={() => handleAutoDeleteChange(interval)}
                                >
                                    {getAutoDeleteLabel(interval)}
                                    {autoDelete === interval && <span>◆</span>}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {/* Window Controls */}
                <div className="flex">
                    <button className="w-12 flex items-center justify-center text-[var(--text)] hover:bg-[var(--text)] transition-colors outline-none" onClick={handleMinimize} title={t('window.minimize')} aria-label={t('window.minimize')}>
                        <Minus size={16} strokeWidth={2.5} />
                    </button>
                    <button className="w-12 flex items-center justify-center text-[var(--text)] hover:bg-[var(--text)] transition-colors outline-none" onClick={handleMaximize} title={t('window.maximize')} aria-label={t('window.maximize')}>
                        <Square size={13} strokeWidth={3} />
                    </button>
                    <button className="w-14 flex items-center justify-center text-[var(--text)] hover:bg-[var(--danger)] hover:text-[var(--bg)] transition-colors outline-none" onClick={handleClose} title={t('window.close')} aria-label={t('window.close')}>
                        <X size={18} strokeWidth={2.5} />
                    </button>
                </div>
            </div>
        </header>
        </>
    );
}
