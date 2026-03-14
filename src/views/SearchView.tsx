import { useEffect, useState, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Search, Filter, Calendar, Download, Zap } from 'lucide-react';
import { ClipCard } from '../components/clips/ClipCard';
import { useClipStore } from '../store/clipStore';
import { useI18n } from '../i18n';
import * as api from '../lib/tauri';
import './SearchView.css';

const TYPE_FILTERS = ['all', 'text', 'image', 'link', 'code', 'file'] as const;
const DATE_FILTERS = ['all', 'today', 'week', 'month'] as const;

function getDateCutoff(filter: string): number {
    const now = Date.now();
    switch (filter) {
        case 'today': return now - 24 * 60 * 60 * 1000;
        case 'week': return now - 7 * 24 * 60 * 60 * 1000;
        case 'month': return now - 30 * 24 * 60 * 60 * 1000;
        default: return 0;
    }
}

export function SearchView() {
    const { clips, fetchClips, searchClips } = useClipStore();
    const { t } = useI18n();
    const [query, setQuery] = useState('');
    const [typeFilter, setTypeFilter] = useState<string>('all');
    const [dateFilter, setDateFilter] = useState<string>('all');
    const [sourceFilter, setSourceFilter] = useState<string>('all');
    const [aiSearch, setAiSearch] = useState(false);
    const [aiResults, setAiResults] = useState<any[]>([]);

    useEffect(() => {
        if (query.trim()) {
            if (aiSearch) {
                api.aiSmartSearch(query).then(r => setAiResults(r)).catch(console.error);
            } else {
                searchClips(query);
                setAiResults([]);
            }
        } else {
            fetchClips();
            setAiResults([]);
        }
    }, [query, aiSearch, fetchClips, searchClips]);

    // Extract unique sources
    const sources = useMemo(() => {
        const set = new Set<string>();
        clips.forEach(c => { if (c.source_app) set.add(c.source_app); });
        return Array.from(set).sort();
    }, [clips]);

    const baseClips = aiSearch && aiResults.length > 0 ? aiResults : clips;

    // Apply all filters
    const filtered = useMemo(() => {
        let result = baseClips;
        if (typeFilter !== 'all') result = result.filter(c => c.content_type === typeFilter);
        if (dateFilter !== 'all') {
            const cutoff = getDateCutoff(dateFilter);
            result = result.filter(c => c.created_at >= cutoff);
        }
        if (sourceFilter !== 'all') result = result.filter(c => c.source_app === sourceFilter);
        return result;
    }, [baseClips, typeFilter, dateFilter, sourceFilter]);

    // Export handlers
    const handleExport = (format: 'json' | 'csv') => {
        let content: string;
        let mime: string;
        let ext: string;
        if (format === 'json') {
            content = JSON.stringify(filtered, null, 2);
            mime = 'application/json';
            ext = 'json';
        } else {
            const headers = 'id,content_type,content,source_app,created_at,pinned,favorited,tags\n';
            const rows = filtered.map(c =>
                `"${c.id}","${c.content_type}","${c.content.replace(/"/g, '""')}","${c.source_app || ''}",${c.created_at},${c.pinned},${c.favorited},"${c.tags.join(',')}"`
            ).join('\n');
            content = headers + rows;
            mime = 'text/csv';
            ext = 'csv';
        }
        const blob = new Blob([content], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `clipnova-export.${ext}`;
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <div className="search-view">
            {/* Search input */}
            <div className="search-view__header">
                <div className="search-view__input-wrapper">
                    <Search size={18} className="search-view__icon" />
                    <input
                        className="search-view__input"
                        type="text"
                        placeholder={t('search.placeholder')}
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        autoFocus
                    />
                </div>

                {/* Filters row */}
                <div className="search-view__filter-bar">
                    <div className="search-view__filters">
                        <Filter size={14} />
                        {TYPE_FILTERS.map(f => (
                            <button
                                key={f}
                                className={`search-view__filter ${typeFilter === f ? 'search-view__filter--active' : ''}`}
                                onClick={() => setTypeFilter(f)}
                            >
                                {f === 'all' ? t('sections.all') : t(`types.${f}`)}
                            </button>
                        ))}
                    </div>

                    <div className="search-view__filters">
                        <Calendar size={14} />
                        {DATE_FILTERS.map(f => (
                            <button
                                key={f}
                                className={`search-view__filter ${dateFilter === f ? 'search-view__filter--active' : ''}`}
                                onClick={() => setDateFilter(f)}
                            >
                                {f === 'all' ? t('sections.all') : t(`search.date.${f}`)}
                            </button>
                        ))}
                    </div>

                    {sources.length > 0 && (
                        <div className="search-view__filters">
                            <select
                                className="search-view__source-select"
                                value={sourceFilter}
                                onChange={e => setSourceFilter(e.target.value)}
                            >
                                <option value="all">{t('search.allSources')}</option>
                                {sources.map(s => (
                                    <option key={s} value={s}>{s}</option>
                                ))}
                            </select>
                        </div>
                    )}

                    <button
                        className={`search-view__ai-toggle ${aiSearch ? 'search-view__ai-toggle--active' : ''}`}
                        onClick={() => setAiSearch(!aiSearch)}
                        title="AI Smart Search"
                    >
                        <Zap size={14} />
                        AI
                    </button>

                    <button className="search-view__export" onClick={() => handleExport('json')} title="Export JSON">
                        <Download size={14} />
                        JSON
                    </button>
                    <button className="search-view__export" onClick={() => handleExport('csv')} title="Export CSV">
                        <Download size={14} />
                        CSV
                    </button>
                </div>
            </div>

            {/* Results */}
            <div className="search-view__results">
                {filtered.length === 0 ? (
                    <div className="search-view__empty">
                        <motion.span animate={{ scale: [1, 1.1, 1] }} transition={{ repeat: Infinity, duration: 2 }}>
                            🔍
                        </motion.span>
                        <p>{query.trim() ? t('search.noResults') : t('search.hint')}</p>
                    </div>
                ) : (
                    <div className="search-view__grid">
                        {filtered.map((clip, i) => (
                            <ClipCard key={clip.id} clip={clip} index={i} searchQuery={query} />
                        ))}
                    </div>
                )}
            </div>

            {/* Results count */}
            {filtered.length > 0 && (
                <div className="search-view__count">
                    {filtered.length} {t('stats.total').toLowerCase()}
                </div>
            )}
        </div>
    );
}
