import { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import { Trash2, X, Grid, List, SlidersHorizontal } from 'lucide-react';
import { List as VirtualList, type RowComponentProps, type ListImperativeAPI } from 'react-window';

import { useClipStore } from '../store/clipStore';
import { useI18n } from '../i18n';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { useConfirm } from '../components/ui/useConfirm';
import { ClipContextMenu, useContextMenu } from '../components/clips/ClipContextMenu';
import { ClipImage } from '../components/clips/ClipImage';
import type { Clip } from '../lib/types';
import './MissionControl.css';

interface VirtualRowProps {
    clips: Clip[];
    selectedClipId: string | null;
    activeIndex: number;
    onRowClick: (clip: Clip, index: number) => void;
    onContextMenu: (clip: Clip, e: React.MouseEvent) => void;
}

function VirtualRow({ index, style, clips, selectedClipId, activeIndex, onRowClick, onContextMenu }: RowComponentProps<VirtualRowProps>) {
    const clip = clips[index];
    if (!clip) return null;
    const isSelected = selectedClipId === clip.id;
    const isActive = index === activeIndex && selectedClipId !== null;
    return (
        <div
            style={style}
            onClick={() => onRowClick(clip, index)}
            onContextMenu={(e) => onContextMenu(clip, e)}
            data-index={index}
            className={`
                group flex items-center px-5 py-2.5 border-b-[2px] border-x-[2px] first:border-t-[2px] cursor-pointer relative transition-all duration-200
                ${isSelected || isActive
                  ? 'bg-[var(--text)] text-[var(--bg)] border-[var(--text)] z-10 border-l-[4px] border-l-[var(--accent)]'
                  : 'bg-[var(--bg)] text-[var(--text)] border-[var(--text)] hover:bg-[var(--text)] hover:text-[var(--bg)] hover:border-[var(--text)] hover:-translate-y-[3px] hover:shadow-[4px_4px_0px_var(--accent)] hover:z-10'
                }
            `}
        >
            <div className="w-24 pr-4 flex shrink-0">
                <span className={`
                    font-mono text-[12px] font-bold px-2 py-0.5 border-[2px] tracking-wider
                    ${isSelected || isActive
                      ? 'border-[var(--bg)] bg-[var(--bg)] text-[var(--text)]'
                      : 'border-[var(--text)] bg-[var(--surface)] text-[var(--text)] group-hover:border-[var(--bg)] group-hover:bg-[var(--bg)] group-hover:text-[var(--text)]'
                    }
                `}>
                    {getTypeBadge(clip.content_type)}
                </span>
            </div>
            <div className={`flex-1 flex items-center gap-3 truncate pr-4 ${isSelected || isActive ? 'text-[var(--bg)]' : 'text-[var(--text)] group-hover:text-[var(--bg)]'}`}>
                {clip.pinned && <span className={`text-[14px] ${isSelected || isActive ? 'text-[var(--bg)]' : 'text-[var(--accent)] group-hover:text-[var(--bg)]'}`}>◆</span>}
                {clip.content_type === 'image' && (
                    <div className={`w-10 h-10 border-[2px] flex items-center justify-center overflow-hidden shrink-0 ${isSelected || isActive ? 'border-[var(--bg)]' : 'border-[var(--text)] group-hover:border-[var(--bg)]'}`}>
                        <ClipImage clip={clip} thumb={true} alt="thumb" className="w-full h-full object-cover grayscale" />
                    </div>
                )}
                {clip.content_type !== 'image' && (
                    <span className="text-[14px] font-mono leading-relaxed truncate">
                        {getPreviewText(clip)}
                    </span>
                )}
            </div>
            <div className={`w-16 text-right font-mono text-[13px] font-bold shrink-0 ${isSelected || isActive ? 'opacity-90 text-[var(--bg)]' : 'text-[var(--text)] opacity-80 group-hover:text-[var(--bg)] group-hover:opacity-100'}`}>
                {formatTime(clip.created_at)}
            </div>
        </div>
    );
}

type FilterTab = 'all' | 'pinned' | 'images';
type ViewMode = 'table' | 'grid';
type TypeFilter = '' | 'text' | 'image' | 'link' | 'code' | 'file';
type DateFilter = 'all' | 'today' | 'week' | 'month';

function getTypeBadge(type: string): string {
    const map: Record<string, string> = {
        text: 'ARTICLE', image: 'VISUAL', link: 'LINK',
        code: 'SYNTAX', color: 'METRIC', file: 'FILE', email: 'MAIL',
    };
    return map[type] || type.toUpperCase();
}

function formatTime(ts: number): string {
    const d = new Date(ts);
    const hh = d.getHours().toString().padStart(2, '0');
    const mm = d.getMinutes().toString().padStart(2, '0');
    return `${hh}:${mm}`;
}

function getPreviewText(clip: Clip): string {
    if (clip.content_type === 'image') return '[image data]';
    const text = clip.content.replace(/\n/g, ' ').trim();
    return text.length > 120 ? text.slice(0, 120) + '…' : text;
}

interface MissionControlProps {
    onClipSelect?: (clip: Clip | null) => void;
}

export function MissionControl({ onClipSelect }: MissionControlProps) {
    const { clips, loading, selectedIds, clearSelection, deleteSelected } = useClipStore();
    const { t } = useI18n();
    const [confirmState, showConfirm] = useConfirm();
    const ctx = useContextMenu();
    const [filter, setFilter] = useState<FilterTab>('all');
    const [viewMode, setViewMode] = useState<ViewMode>(() => {
        return (localStorage.getItem('clipnova-view-mode') as ViewMode) || 'table';
    });
    const [activeIndex, setActiveIndex] = useState(0);
    const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [typeFilter, setTypeFilter] = useState<TypeFilter>('');
    const [dateFilter, setDateFilter] = useState<DateFilter>('all');
    const listRef = useRef<HTMLDivElement>(null);
    const virtualListRef = useRef<ListImperativeAPI>(null);

    // Persist view mode
    useEffect(() => {
        localStorage.setItem('clipnova-view-mode', viewMode);
    }, [viewMode]);

    const filteredClips = useMemo(() => {
        let result = clips;
        // Tab filter
        switch (filter) {
            case 'pinned': result = result.filter(c => c.pinned || c.favorited); break;
            case 'images': result = result.filter(c => c.content_type === 'image'); break;
        }
        // Type filter
        if (typeFilter) {
            result = result.filter(c => c.content_type === typeFilter);
        }
        // Date filter
        if (dateFilter !== 'all') {
            const now = Date.now();
            const cutoff = dateFilter === 'today' ? now - 86400000
                : dateFilter === 'week' ? now - 604800000
                : now - 2592000000;
            result = result.filter(c => c.created_at >= cutoff);
        }
        return result;
    }, [clips, filter, typeFilter, dateFilter]);

    // Keyboard navigation
    const handleKeyDown = useCallback((e: KeyboardEvent) => {
        if (filteredClips.length === 0) return;

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActiveIndex(prev => {
                const next = Math.min(prev + 1, filteredClips.length - 1);
                const clip = filteredClips[next];
                if (clip) { setSelectedClipId(clip.id); onClipSelect?.(clip); }
                return next;
            });
        }
        if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActiveIndex(prev => {
                const next = Math.max(prev - 1, 0);
                const clip = filteredClips[next];
                if (clip) { setSelectedClipId(clip.id); onClipSelect?.(clip); }
                return next;
            });
        }
        if (e.key === 'Enter') {
            const clip = filteredClips[activeIndex];
            if (clip) { setSelectedClipId(clip.id); onClipSelect?.(clip); }
        }
        if (e.ctrlKey && e.key === 'c') {
            const clip = filteredClips[activeIndex];
            if (clip && clip.content_type !== 'image') {
                navigator.clipboard.writeText(clip.content).catch(() => {});
            }
        }
    }, [filteredClips, activeIndex, onClipSelect]);

    useEffect(() => {
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [handleKeyDown]);

    // Auto-scroll active row into view
    useEffect(() => {
        if (viewMode === 'table' && virtualListRef.current) {
            virtualListRef.current.scrollToRow({ index: activeIndex, align: 'smart' });
        } else {
            const el = listRef.current?.querySelector(`[data-index="${activeIndex}"]`);
            el?.scrollIntoView({ block: 'nearest' });
        }
    }, [activeIndex, viewMode]);

    const handleRowClick = (clip: Clip, index: number) => {
        setActiveIndex(index);
        setSelectedClipId(clip.id);
        onClipSelect?.(clip);
    };

    const filterTabs: { id: FilterTab; labelKey: string }[] = [
        { id: 'all', labelKey: 'mc.filter.all' },
        { id: 'pinned', labelKey: 'mc.filter.pinned' },
        { id: 'images', labelKey: 'mc.filter.images' },
    ];

    if (loading && clips.length === 0) {
        return (
            <div className="mc">
                <div className="mc__loading">
                    <div className="mc__spinner" />
                    <span className="mc__loading-text">{t('mc.loading')}</span>
                </div>
            </div>
        );
    }

    if (clips.length === 0) {
        return (
            <div className="mc">
                <div className="mc__empty">
                    <span className="mc__empty-icon">⊏</span>
                    <span className="mc__empty-title">{t('mc.noClips')}</span>
                    <span className="mc__empty-hint">{t('empty.startCopying')}</span>
                </div>
            </div>
        );
    }

    return (
        <div className="mc">
            {/* Filter bar + View mode toggle */}
            <div className="mc__filterbar">
                <div className="mc__filters">
                    {filterTabs.map(tab => (
                        <button
                            key={tab.id}
                            className={`mc__filter-tab ${filter === tab.id ? 'mc__filter-tab--active' : ''}`}
                            onClick={() => { setFilter(tab.id); setActiveIndex(0); }}
                        >
                            {t(tab.labelKey)}
                        </button>
                    ))}
                </div>
                <div className="mc__viewmode">
                    <button
                        className={`mc__viewmode-btn mc__viewmode-btn--filter ${filtersOpen ? 'mc__viewmode-btn--active' : ''}`}
                        onClick={() => setFiltersOpen(p => !p)}
                        aria-label={t('mc.filters') || 'Filters'}
                        title={t('mc.filters') || 'Filters'}
                    >
                        <SlidersHorizontal size={14} />
                    </button>
                    <button
                        className={`mc__viewmode-btn ${viewMode === 'grid' ? 'mc__viewmode-btn--active' : ''}`}
                        onClick={() => setViewMode('grid')}
                        aria-label={t('mc.viewGrid')}
                        title={t('mc.viewGrid')}
                    >
                        <Grid size={14} />
                    </button>
                    <button
                        className={`mc__viewmode-btn ${viewMode === 'table' ? 'mc__viewmode-btn--active' : ''}`}
                        onClick={() => setViewMode('table')}
                        aria-label={t('mc.viewTable')}
                        title={t('mc.viewTable')}
                    >
                        <List size={14} />
                    </button>
                </div>
            </div>

            {/* Sliding filter panel */}
            {filtersOpen && (
                <div className="mc__filter-panel">
                    <div className="mc__fp-group">
                        <span className="mc__fp-label">{t('mc.fp.type') || 'ТИП'}</span>
                        <div className="mc__fp-chips">
                            {(['', 'text', 'image', 'link', 'code', 'file'] as TypeFilter[]).map(tf => (
                                <button
                                    key={tf}
                                    className={`mc__fp-chip ${typeFilter === tf ? 'mc__fp-chip--active' : ''}`}
                                    onClick={() => setTypeFilter(tf)}
                                >
                                    {tf === '' ? (t('mc.filter.all') || 'Все') : t(`mc.fp.${tf}`) || tf.toUpperCase()}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="mc__fp-group">
                        <span className="mc__fp-label">{t('mc.fp.date') || 'ДАТА'}</span>
                        <div className="mc__fp-chips">
                            {(['all', 'today', 'week', 'month'] as DateFilter[]).map(df => (
                                <button
                                    key={df}
                                    className={`mc__fp-chip ${dateFilter === df ? 'mc__fp-chip--active' : ''}`}
                                    onClick={() => setDateFilter(df)}
                                >
                                    {t(`mc.fp.${df}`) || df}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* Bulk action bar */}
            {selectedIds.size > 0 && (
                <div className="mc__bulk-bar">
                    <span className="mc__bulk-count">{selectedIds.size} {t('confirm.items')}</span>
                    <button className="mc__bulk-btn mc__bulk-btn--danger" onClick={() => {
                        showConfirm({
                            title: t('confirm.deleteTitle') || 'Delete?',
                            message: `Delete ${selectedIds.size} items?`,
                            variant: 'danger',
                            confirmLabel: t('actions.delete') || 'Delete'
                        }, deleteSelected);
                    }}>
                        <Trash2 size={12} /> {t('actions.delete')}
                    </button>
                    <button className="mc__bulk-btn" onClick={clearSelection}>
                        <X size={12} /> {t('actions.clear')}
                    </button>
                </div>
            )}

            {/* Table header (table mode only) */}
            {viewMode === 'table' && (
            <div className="mc__table-header">
                    <span className="mc__th mc__th--type">ID</span>
                    <span className="mc__th mc__th--preview">{t('mc.header.preview') || 'PREVIEW'}</span>
                    <span className="mc__th mc__th--time">{t('mc.header.time') || 'TIME'}</span>
                </div>
            )}

            {/* Content */}
            {viewMode === 'table' ? (
                <div className="mc__content mc__content--table" ref={listRef} style={{ flex: 1, minHeight: 0 }}>
                    <VirtualList
                        listRef={virtualListRef}
                        rowComponent={VirtualRow}
                        rowCount={filteredClips.length}
                        rowHeight={48}
                        overscanCount={8}
                        rowProps={{
                            clips: filteredClips,
                            selectedClipId,
                            activeIndex,
                            onRowClick: handleRowClick,
                            onContextMenu: (clip: Clip, e: React.MouseEvent) => ctx.show(clip, e),
                        }}
                        style={{ height: '100%' }}
                    />
                </div>
            ) : (
                <div className="mc__content mc__content--grid" ref={listRef} role="list" aria-label="Clipboard history">
                    {filteredClips.map((clip, i) => (
                        <div
                            key={clip.id}
                            className={`mc__card ${selectedClipId === clip.id ? 'mc__card--selected' : ''}`}
                            onClick={() => handleRowClick(clip, i)}
                            onContextMenu={(e) => ctx.show(clip, e)}
                            data-index={i}
                        >
                            <div className="mc__card-badge">
                                <span className="type-badge">{getTypeBadge(clip.content_type)}</span>
                            </div>
                            <div className="mc__card-content">
                                {clip.content_type === 'image' ? (
                                    <div className="mc__card-image">
                                        <ClipImage clip={clip} thumb={true} alt="" />
                                    </div>
                                ) : (
                                    <p className="mc__card-text">{getPreviewText(clip)}</p>
                                )}
                            </div>
                            <div className="mc__card-footer">
                                <span className="mc__card-time mono">{formatTime(clip.created_at)}</span>
                                {clip.pinned && <span className="mc__card-pin">◆</span>}
                            </div>
                        </div>
                    ))}
                </div>
            )}
            <ConfirmModal {...confirmState} />
            <ClipContextMenu
                clip={ctx.clip}
                x={ctx.x}
                y={ctx.y}
                visible={ctx.visible}
                onClose={ctx.hide}
            />
        </div>
    );
}
