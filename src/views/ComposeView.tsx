import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
// react-resizable-panels removed — using custom resize handles
import {
    ChevronLeft, ChevronRight, Plus, Search, FileText, Code, Minus, AlertTriangle,
    Trash2, GripVertical, Download, Type, Link2, Image,
    ChevronDown, Copy, Printer, FileCode, Pin, PanelLeftClose, PanelRightClose,
    ZoomIn, ZoomOut, Maximize2, Grid3x3, ArrowDownUp, Map, Table2,
    Sigma, BarChart3, LayoutGrid,
} from 'lucide-react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { useI18n } from '../i18n';
import { useComposeStore } from '../store/composeStore';
import { useClipStore } from '../store/clipStore';
import { BlockToolbar } from '../components/compose/BlockToolbar';
import { ScriptTools } from '../components/compose/ScriptTools';
import { ConnectionCreator } from '../components/compose/ComposeConnections';
import { AiActionsPanel } from '../components/compose/AiActionsPanel';
import { TemplatesSnapshots } from '../components/compose/TemplatesSnapshots';
import { resolveImageSrc } from '../lib/tauri';
import type { ComposeBlock } from '../lib/tauri';
import type { Clip } from '../lib/types';
import './ComposeView.css';

// Resolve file:// clip IDs to real images for Compose blocks
function ComposeImage({ content }: { content: string }) {
    const [src, setSrc] = useState(content);
    useEffect(() => {
        if (content.startsWith('file://')) {
            const clipId = content.replace('file://', '');
            resolveImageSrc({ id: clipId, content }, false).then(s => { if (s) setSrc(s); });
        } else {
            setSrc(content);
        }
    }, [content]);
    if (!src || src.startsWith('file://')) return <div style={{ padding: 12, color: 'var(--text-muted)', fontSize: 11 }}>Loading image...</div>;
    return <img src={src} alt="image" style={{ maxWidth: '100%', maxHeight: 300, objectFit: 'contain', display: 'block', margin: '4px auto', borderRadius: 4 }} />;
}

// ── Block type icons ──
const BLOCK_ICONS: Record<string, React.ReactNode> = {
    text: <Type size={12} />,
    code: <Code size={12} />,
    link: <Link2 size={12} />,
    image: <Image size={12} />,
    separator: <Minus size={12} />,
    callout: <AlertTriangle size={12} />,
    table: <Table2 size={12} />,
    equation: <Sigma size={12} />,
    chart: <BarChart3 size={12} />,
    section: <LayoutGrid size={12} />,
};

const BLOCK_TYPE_LABEL: Record<string, string> = {
    text: 'compose.blockText',
    code: 'compose.blockCode',
    link: 'compose.blockLink',
    image: 'compose.blockImage',
    separator: 'compose.blockSeparator',
    callout: 'compose.blockCallout',
    table: 'compose.blockTable',
    equation: 'compose.blockEquation',
    chart: 'compose.blockChart',
    section: 'compose.blockSection',
};

const SECTION_COLORS = [
    'rgba(100,100,255,0.08)', 'rgba(255,100,100,0.08)', 'rgba(100,200,100,0.08)',
    'rgba(255,200,50,0.08)', 'rgba(200,100,255,0.08)', 'rgba(100,200,200,0.08)',
];
const SECTION_BORDERS = [
    'rgba(100,100,255,0.3)', 'rgba(255,100,100,0.3)', 'rgba(100,200,100,0.3)',
    'rgba(255,200,50,0.3)', 'rgba(200,100,255,0.3)', 'rgba(100,200,200,0.3)',
];

// ── Document List (no active doc) ──
function ComposeDocList() {
    const { t } = useI18n();
    const { documents, fetchDocuments, createDocument, openDocument, deleteDocument } = useComposeStore();

    useEffect(() => { fetchDocuments(); }, [fetchDocuments]);

    const handleNew = async () => {
        const doc = await createDocument(t('compose.untitled'));
        openDocument(doc.id);
    };

    return (
        <div className="compose-doclist">
            <div className="compose-doclist__header">
                <span className="compose-doclist__title">{t('compose.title')}</span>
                <button className="compose-doclist__new" onClick={handleNew}>
                    <Plus size={14} /> {t('compose.new')}
                </button>
            </div>
            {documents.length === 0 ? (
                <div className="compose-doclist__empty">
                    <FileText size={32} />
                    <p>{t('compose.empty')}</p>
                    <span>{t('compose.emptyHint')}</span>
                </div>
            ) : (
                <div className="compose-doclist__list">
                    {documents.map(doc => (
                        <div key={doc.id} className="compose-doclist__item" onClick={() => openDocument(doc.id)}>
                            <FileText size={14} />
                            <span className="compose-doclist__item-title">{doc.title || t('compose.untitled')}</span>
                            <span className="compose-doclist__item-date">
                                {new Date(doc.updated_at).toLocaleDateString()}
                            </span>
                            <button
                                className="compose-doclist__item-del"
                                onClick={(e) => { e.stopPropagation(); deleteDocument(doc.id); }}
                                title={t('compose.delete')}
                            >
                                <Trash2 size={11} />
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

// ── Clips Panel (left) with advanced filters ──
type DateRange = 'all' | 'today' | '7d' | '30d' | '90d';
type ContentTypeFilter = 'all' | 'text' | 'code' | 'link' | 'image' | 'file';

function ClipsPanel({ onAddClips, onPinClip, onToggleCollapse, isCollapsed }: {
    onAddClips: (clips: Clip[]) => void;
    onPinClip: (clip: Clip) => void;
    onToggleCollapse?: () => void;
    isCollapsed?: boolean;
}) {
    const { t } = useI18n();
    const { clips, fetchClips, searchClips } = useClipStore();
    const [search, setSearch] = useState('');
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [filter, setFilter] = useState<'all' | 'today' | 'favorites'>('all');
    const [showAdvanced, setShowAdvanced] = useState(false);
    const [dateRange, setDateRange] = useState<DateRange>('all');
    const [typeFilter, setTypeFilter] = useState<ContentTypeFilter>('all');
    const [sourceAppFilter, setSourceAppFilter] = useState('');
    const [tagFilter, setTagFilter] = useState('');

    useEffect(() => { fetchClips(); }, [fetchClips]);

    useEffect(() => {
        if (search.length >= 2) searchClips(search);
        else fetchClips();
    }, [search, searchClips, fetchClips]);

    // Collect unique source apps and tags for dropdowns
    const sourceApps = useMemo(() => {
        const apps = new Set<string>();
        clips.forEach(c => { if (c.source_app) apps.add(c.source_app); });
        return Array.from(apps).sort();
    }, [clips]);

    const allTags = useMemo(() => {
        const tags = new Set<string>();
        clips.forEach(c => { if (c.tags) c.tags.forEach(tag => tags.add(tag)); });
        return Array.from(tags).sort();
    }, [clips]);

    const filteredClips = useMemo(() => {
        let list = clips;

        // Basic filter
        if (filter === 'today') {
            const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
            list = list.filter(c => c.created_at >= todayStart.getTime());
        } else if (filter === 'favorites') {
            list = list.filter(c => c.favorited);
        }

        // Advanced: date range
        if (dateRange !== 'all') {
            const now = Date.now();
            const ms: Record<string, number> = { today: 86400000, '7d': 7 * 86400000, '30d': 30 * 86400000, '90d': 90 * 86400000 };
            const cutoff = now - (ms[dateRange] || 0);
            list = list.filter(c => c.created_at >= cutoff);
        }

        // Advanced: content type
        if (typeFilter !== 'all') {
            list = list.filter(c => c.content_type === typeFilter);
        }

        // Advanced: source app
        if (sourceAppFilter) {
            list = list.filter(c => c.source_app === sourceAppFilter);
        }

        // Advanced: tag
        if (tagFilter) {
            list = list.filter(c => c.tags && c.tags.includes(tagFilter));
        }

        return list;
    }, [clips, filter, dateRange, typeFilter, sourceAppFilter, tagFilter]);

    const toggle = (id: string) => {
        setSelected(prev => {
            const s = new Set(prev);
            if (s.has(id)) s.delete(id); else s.add(id);
            return s;
        });
    };

    const handleAddSelected = () => {
        const sel = filteredClips.filter(c => selected.has(c.id));
        if (sel.length > 0) {
            onAddClips(sel);
            setSelected(new Set());
        }
    };

    const handleDragStart = (e: React.DragEvent, clip: Clip) => {
        e.dataTransfer.setData('application/json', JSON.stringify(clip));
        e.dataTransfer.effectAllowed = 'copy';
    };

    // Quick presets
    const applyPreset = (preset: string) => {
        if (preset === 'chrome') {
            setSourceAppFilter('Google Chrome');
            setShowAdvanced(true);
        } else if (preset === 'edge') {
            setSourceAppFilter('Microsoft Edge');
            setShowAdvanced(true);
        } else if (preset === 'code') {
            setTypeFilter('code');
            setShowAdvanced(true);
        } else if (preset === 'links') {
            setTypeFilter('link');
            setShowAdvanced(true);
        } else if (preset === 'images') {
            setTypeFilter('image');
            setShowAdvanced(true);
        } else if (preset.startsWith('tag:')) {
            setTagFilter(preset.slice(4));
            setShowAdvanced(true);
        } else if (preset.startsWith('app:')) {
            setSourceAppFilter(preset.slice(4));
            setShowAdvanced(true);
        }
    };

    const clearAdvanced = () => {
        setDateRange('all');
        setTypeFilter('all');
        setSourceAppFilter('');
        setTagFilter('');
    };

    const hasAdvancedFilters = dateRange !== 'all' || typeFilter !== 'all' || sourceAppFilter !== '' || tagFilter !== '';

    return (
        <div className="compose-clips">
            <div className="compose-clips__header">
                {onToggleCollapse && (
                    <button className="compose-panel__toggle" onClick={onToggleCollapse} title={isCollapsed ? 'Expand' : 'Collapse'}>
                        {isCollapsed ? <ChevronRight size={12} /> : <PanelLeftClose size={12} />}
                    </button>
                )}
                {!isCollapsed && <span>{t('compose.clips')}</span>}
                {!isCollapsed && (
                    <button
                        className={`compose-clips__adv-toggle${showAdvanced ? ' active' : ''}`}
                        onClick={() => setShowAdvanced(!showAdvanced)}
                        title={t('compose.advancedFilters')}
                    >
                        <ChevronDown size={10} />
                    </button>
                )}
            </div>
            <div className="compose-clips__search">
                <Search size={12} />
                <input
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder={t('compose.search')}
                />
            </div>
            <div className="compose-clips__filters">
                {(['all', 'today', 'favorites'] as const).map(f => (
                    <button
                        key={f}
                        className={filter === f ? 'active' : ''}
                        onClick={() => setFilter(f)}
                    >
                        {t(`compose.filter${f.charAt(0).toUpperCase() + f.slice(1)}`)}
                    </button>
                ))}
            </div>

            {/* Advanced filters panel */}
            {showAdvanced && (
                <div className="compose-clips__advanced">
                    <div className="compose-clips__adv-row">
                        <span>{t('compose.filterDate')}</span>
                        <select value={dateRange} onChange={e => setDateRange(e.target.value as DateRange)}>
                            <option value="all">{t('compose.filterAll')}</option>
                            <option value="today">{t('compose.filterToday')}</option>
                            <option value="7d">7 days</option>
                            <option value="30d">30 days</option>
                            <option value="90d">90 days</option>
                        </select>
                    </div>
                    <div className="compose-clips__adv-row">
                        <span>{t('compose.filterType')}</span>
                        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value as ContentTypeFilter)}>
                            <option value="all">{t('compose.filterAll')}</option>
                            <option value="text">Text</option>
                            <option value="code">Code</option>
                            <option value="link">Link</option>
                            <option value="image">Image</option>
                            <option value="file">File</option>
                        </select>
                    </div>
                    {sourceApps.length > 0 && (
                        <div className="compose-clips__adv-row">
                            <span>{t('compose.filterSource')}</span>
                            <select value={sourceAppFilter} onChange={e => setSourceAppFilter(e.target.value)}>
                                <option value="">{t('compose.filterAll')}</option>
                                {sourceApps.map(app => (
                                    <option key={app} value={app}>{app}</option>
                                ))}
                            </select>
                        </div>
                    )}
                    {allTags.length > 0 && (
                        <div className="compose-clips__adv-row">
                            <span>{t('compose.filterTag')}</span>
                            <select value={tagFilter} onChange={e => setTagFilter(e.target.value)}>
                                <option value="">{t('compose.filterAll')}</option>
                                {allTags.map(tag => (
                                    <option key={tag} value={tag}>{tag}</option>
                                ))}
                            </select>
                        </div>
                    )}
                    <div className="compose-clips__adv-presets">
                        <span>{t('compose.presets')}</span>
                        {sourceApps.includes('Google Chrome') && <button onClick={() => applyPreset('chrome')}>Chrome</button>}
                        {sourceApps.includes('Microsoft Edge') && <button onClick={() => applyPreset('edge')}>Edge</button>}
                        <button onClick={() => applyPreset('code')}>Code</button>
                        <button onClick={() => applyPreset('links')}>Links</button>
                        <button onClick={() => applyPreset('images')}>Images</button>
                    </div>
                    {allTags.length > 0 && (
                        <div className="compose-clips__adv-presets">
                            <span>{t('compose.filterTag')}</span>
                            {allTags.slice(0, 6).map(tag => (
                                <button key={tag} onClick={() => applyPreset(`tag:${tag}`)} className={tagFilter === tag ? 'active' : ''}>{tag}</button>
                            ))}
                        </div>
                    )}
                    {sourceApps.length > 2 && (
                        <div className="compose-clips__adv-presets">
                            <span>{t('compose.filterSource')}</span>
                            {sourceApps.slice(0, 5).map(app => (
                                <button key={app} onClick={() => applyPreset(`app:${app}`)} className={sourceAppFilter === app ? 'active' : ''}>{app.replace(/\.exe$/i, '')}</button>
                            ))}
                        </div>
                    )}
                    {hasAdvancedFilters && (
                        <button className="compose-clips__adv-clear" onClick={clearAdvanced}>
                            {t('compose.clearFilters')}
                        </button>
                    )}
                </div>
            )}

            {hasAdvancedFilters && !showAdvanced && (
                <div className="compose-clips__adv-badge" onClick={() => setShowAdvanced(true)}>
                    Filters active ({filteredClips.length})
                </div>
            )}

            {selected.size > 0 && (
                <button className="compose-clips__add-sel" onClick={handleAddSelected}>
                    <Plus size={12} /> {t('compose.addSelected')} ({selected.size})
                </button>
            )}
            <div className="compose-clips__list">
                {filteredClips.map(clip => (
                    <div
                        key={clip.id}
                        className={`compose-clips__item ${selected.has(clip.id) ? 'compose-clips__item--selected' : ''}`}
                        draggable
                        onDragStart={(e) => handleDragStart(e, clip)}
                        onClick={() => toggle(clip.id)}
                    >
                        <input
                            type="checkbox"
                            checked={selected.has(clip.id)}
                            onChange={() => toggle(clip.id)}
                            onClick={e => e.stopPropagation()}
                        />
                        <span className="compose-clips__item-type">{clip.content_type}</span>
                        <span className="compose-clips__item-text">
                            {clip.content.slice(0, 80)}{clip.content.length > 80 ? '…' : ''}
                        </span>
                        <button
                            className="compose-clips__item-pin"
                            onClick={(e) => { e.stopPropagation(); onPinClip(clip); }}
                            title={t('compose.pinClip')}
                        >
                            <Pin size={9} />
                        </button>
                    </div>
                ))}
            </div>
        </div>
    );
}

// ── Equation Block (KaTeX) ──
function EquationBlockRenderer({ content }: { content: string }) {
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!ref.current) return;
        try {
            katex.render(content || 'E = mc^2', ref.current, {
                displayMode: true,
                throwOnError: false,
                trust: true,
            });
        } catch {
            if (ref.current) ref.current.textContent = content || 'E = mc^2';
        }
    }, [content]);
    return <div className="compose-equation-block" ref={ref} />;
}

// ── Chart Block (lightweight SVG) ──
function ChartBlockRenderer({ content, meta }: { content: string; meta: Record<string, any> }) {
    const chartType = meta.chartType || 'bar';

    const parseData = (raw: string): { labels: string[]; values: number[] } => {
        const lines = raw.split('\n').filter(l => l.trim());
        const labels: string[] = [];
        const values: number[] = [];
        for (const line of lines) {
            const parts = line.split(/[,\t|]/).map(s => s.trim());
            if (parts.length >= 2) {
                labels.push(parts[0]);
                const num = parseFloat(parts[1]);
                if (!isNaN(num)) values.push(num);
                else values.push(0);
            }
        }
        return { labels, values };
    };

    const { labels, values } = parseData(content);
    const maxVal = Math.max(...values, 1);
    const COLORS = ['#4488ff', '#ff4444', '#44cc44', '#ffcc00', '#aa44ff', '#ff8800', '#44cccc', '#ff44aa'];

    if (labels.length === 0) {
        return <div className="compose-chart-block__empty">Enter data as: Label, Value (one per line)</div>;
    }

    if (chartType === 'pie') {
        const total = values.reduce((a, b) => a + b, 0) || 1;
        let cumAngle = 0;
        const slices = values.map((v, i) => {
            const angle = (v / total) * 360;
            const startAngle = cumAngle;
            cumAngle += angle;
            const startRad = (startAngle - 90) * Math.PI / 180;
            const endRad = (startAngle + angle - 90) * Math.PI / 180;
            const largeArc = angle > 180 ? 1 : 0;
            const x1 = 80 + 70 * Math.cos(startRad);
            const y1 = 80 + 70 * Math.sin(startRad);
            const x2 = 80 + 70 * Math.cos(endRad);
            const y2 = 80 + 70 * Math.sin(endRad);
            return (
                <path
                    key={i}
                    d={`M80,80 L${x1},${y1} A70,70 0 ${largeArc},1 ${x2},${y2} Z`}
                    fill={COLORS[i % COLORS.length]}
                    opacity={0.85}
                >
                    <title>{labels[i]}: {v} ({(v / total * 100).toFixed(1)}%)</title>
                </path>
            );
        });
        return (
            <div className="compose-chart-block">
                <svg viewBox="0 0 260 160" className="compose-chart-block__svg">
                    {slices}
                    {labels.map((l, i) => (
                        <g key={`legend-${i}`}>
                            <rect x={170} y={10 + i * 16} width={8} height={8} fill={COLORS[i % COLORS.length]} rx={1} />
                            <text x={182} y={18 + i * 16} fontSize={8} fill="currentColor">{l}</text>
                        </g>
                    ))}
                </svg>
            </div>
        );
    }

    if (chartType === 'line') {
        const w = 240;
        const h = 120;
        const padL = 30;
        const padB = 20;
        const plotW = w - padL - 10;
        const plotH = h - padB - 10;
        const points = values.map((v, i) => {
            const x = padL + (i / Math.max(values.length - 1, 1)) * plotW;
            const y = 10 + plotH - (v / maxVal) * plotH;
            return `${x},${y}`;
        });
        return (
            <div className="compose-chart-block">
                <svg viewBox={`0 0 ${w} ${h}`} className="compose-chart-block__svg">
                    <polyline points={points.join(' ')} fill="none" stroke="#4488ff" strokeWidth={2} />
                    {values.map((v, i) => {
                        const x = padL + (i / Math.max(values.length - 1, 1)) * plotW;
                        const y = 10 + plotH - (v / maxVal) * plotH;
                        return (
                            <g key={i}>
                                <circle cx={x} cy={y} r={3} fill="#4488ff" />
                                <text x={x} y={h - 4} fontSize={7} textAnchor="middle" fill="currentColor">{labels[i]}</text>
                            </g>
                        );
                    })}
                    {[0, 0.5, 1].map(f => (
                        <text key={f} x={padL - 4} y={10 + plotH - f * plotH + 3} fontSize={7} textAnchor="end" fill="var(--text-muted)">
                            {Math.round(maxVal * f)}
                        </text>
                    ))}
                </svg>
            </div>
        );
    }

    // Default: bar chart
    const barW = Math.min(28, 200 / labels.length);
    const gap = 4;
    const svgW = labels.length * (barW + gap) + 40;
    return (
        <div className="compose-chart-block">
            <svg viewBox={`0 0 ${svgW} 130`} className="compose-chart-block__svg">
                {values.map((v, i) => {
                    const barH = (v / maxVal) * 90;
                    const x = 30 + i * (barW + gap);
                    return (
                        <g key={i}>
                            <rect x={x} y={100 - barH} width={barW} height={barH} fill={COLORS[i % COLORS.length]} rx={2} opacity={0.85}>
                                <title>{labels[i]}: {v}</title>
                            </rect>
                            <text x={x + barW / 2} y={112} fontSize={7} textAnchor="middle" fill="currentColor">{labels[i]}</text>
                            <text x={x + barW / 2} y={97 - barH} fontSize={7} textAnchor="middle" fill="var(--text-muted)">{v}</text>
                        </g>
                    );
                })}
                {[0, 0.5, 1].map(f => (
                    <text key={f} x={26} y={103 - f * 90} fontSize={7} textAnchor="end" fill="var(--text-muted)">
                        {Math.round(maxVal * f)}
                    </text>
                ))}
            </svg>
        </div>
    );
}

// ── Interactive Table Editor ──
function TableBlockEditor({ content, onChange }: { content: string; onChange: (val: string) => void }) {
    const parseTable = (md: string): string[][] => {
        const lines = md.split('\n').filter(l => l.trim().startsWith('|'));
        if (lines.length < 2) return [['', ''], ['', '']];
        return lines
            .filter((_, i) => i !== 1) // skip separator row
            .map(line => line.split('|').slice(1, -1).map(c => c.trim()));
    };

    const toMarkdown = (rows: string[][]): string => {
        if (rows.length === 0) return '| | |\n|---|---|\n| | |';
        const header = '| ' + rows[0].join(' | ') + ' |';
        const sep = '| ' + rows[0].map(() => '---').join(' | ') + ' |';
        const body = rows.slice(1).map(r => '| ' + r.join(' | ') + ' |').join('\n');
        return [header, sep, body].join('\n');
    };

    const rows = parseTable(content);
    const cols = rows[0]?.length || 2;

    const updateCell = (r: number, c: number, val: string) => {
        const updated = rows.map(row => [...row]);
        while (updated[r].length < cols) updated[r].push('');
        updated[r][c] = val;
        onChange(toMarkdown(updated));
    };

    const addRow = () => {
        const updated = [...rows, new Array(cols).fill('')];
        onChange(toMarkdown(updated));
    };

    const addCol = () => {
        const updated = rows.map(r => [...r, '']);
        onChange(toMarkdown(updated));
    };

    const removeRow = (idx: number) => {
        if (rows.length <= 2) return;
        onChange(toMarkdown(rows.filter((_, i) => i !== idx)));
    };

    const removeCol = (idx: number) => {
        if (cols <= 1) return;
        onChange(toMarkdown(rows.map(r => r.filter((_, i) => i !== idx))));
    };

    return (
        <div className="compose-table-editor">
            <table className="compose-table-editor__table">
                <thead>
                    <tr>
                        {rows[0]?.map((cell, c) => (
                            <th key={c}>
                                <input
                                    value={cell}
                                    onChange={e => updateCell(0, c, e.target.value)}
                                    placeholder="Header"
                                />
                                {cols > 1 && <button className="compose-table-editor__rm-col" onClick={() => removeCol(c)} title="Remove column">×</button>}
                            </th>
                        ))}
                        <th className="compose-table-editor__add-cell">
                            <button onClick={addCol} title="Add column">+</button>
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {rows.slice(1).map((row, r) => (
                        <tr key={r + 1}>
                            {row.map((cell, c) => (
                                <td key={c}>
                                    <input
                                        value={cell}
                                        onChange={e => updateCell(r + 1, c, e.target.value)}
                                        placeholder="..."
                                    />
                                </td>
                            ))}
                            <td className="compose-table-editor__row-actions">
                                {rows.length > 2 && <button onClick={() => removeRow(r + 1)} title="Remove row">×</button>}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <button className="compose-table-editor__add-row" onClick={addRow}>+ Row</button>
        </div>
    );
}

// ── Canvas Block with Toolbar ──
function CanvasBlock({
    block, onUpdate, onDelete, onDragBlock, onPinClip, pinnedClips,
    isFocused, isDimmed, onFocus, onDoubleClick, onSplit, onMerge,
}: {
    block: ComposeBlock;
    onUpdate: (b: ComposeBlock) => void;
    onDelete: (id: string) => void;
    onDragBlock: (id: string, dy: number) => void;
    onPinClip: () => void;
    pinnedClips: string[];
    isFocused?: boolean;
    isDimmed?: boolean;
    onFocus?: () => void;
    onDoubleClick?: () => void;
    onSplit?: () => void;
    onMerge?: () => void;
}) {
    const { t } = useI18n();
    const [editing, setEditing] = useState(false);
    const [showToolbar, setShowToolbar] = useState(false);
    const dragYRef = useRef(0);

    const handleBlur = () => { setEditing(false); };
    const handleChange = (val: string) => { onUpdate({ ...block, content: val }); };

    const handleGripDrag = (e: React.DragEvent) => {
        dragYRef.current = e.clientY;
        e.dataTransfer.setData('text/block-id', block.id);
        e.dataTransfer.effectAllowed = 'move';
    };

    const handleGripDragEnd = (e: React.DragEvent) => {
        onDragBlock(block.id, e.clientY - dragYRef.current);
    };

    const meta = (() => { try { return JSON.parse(block.meta); } catch { return {}; } })();
    const isSep = block.block_type === 'separator';

    const contentStyle: React.CSSProperties = {};
    if (meta.textColor) contentStyle.color = meta.textColor;
    if (meta.bgColor) contentStyle.backgroundColor = meta.bgColor;
    if (meta.fontFamily === 'serif') contentStyle.fontFamily = 'Georgia, serif';
    if (meta.fontFamily === 'mono') contentStyle.fontFamily = "'JetBrains Mono', 'Fira Code', monospace";
    if (meta.lineHeight) contentStyle.lineHeight = meta.lineHeight;

    const focusClass = isFocused ? ' compose-block--focused' : isDimmed ? ' compose-block--dimmed' : '';

    return (
        <div
            className={`compose-block compose-block--${block.block_type}${focusClass}`}
            data-block-id={block.id}
            onMouseEnter={() => setShowToolbar(true)}
            onMouseLeave={() => { if (!editing) setShowToolbar(false); }}
            onClick={onFocus}
            onDoubleClick={onDoubleClick}
        >
            <div className="compose-block__header">
                <span className="compose-block__grip" draggable onDragStart={handleGripDrag} onDragEnd={handleGripDragEnd}>
                    <GripVertical size={12} />
                </span>
                <span className="compose-block__type-icon">{BLOCK_ICONS[block.block_type] || <Type size={12} />}</span>
                <span className="compose-block__type-label">{t(BLOCK_TYPE_LABEL[block.block_type] || 'compose.blockText')}</span>
                {pinnedClips.length > 0 && (
                    <span className="compose-block__pin-badge" title={`${pinnedClips.length} footnote(s)`}>
                        [{pinnedClips.length}]
                    </span>
                )}
                {block.block_type === 'chart' && (
                    <span className="compose-block__chart-type">
                        {(['bar', 'line', 'pie'] as const).map(ct => (
                            <button key={ct} className={meta.chartType === ct || (!meta.chartType && ct === 'bar') ? 'active' : ''}
                                onClick={(e) => { e.stopPropagation(); const m = { ...meta, chartType: ct }; onUpdate({ ...block, meta: JSON.stringify(m) }); }}>
                                {ct}
                            </button>
                        ))}
                    </span>
                )}
                {onSplit && !isSep && <button className="compose-block__action" onClick={(e) => { e.stopPropagation(); onSplit(); }} title="Split">✂</button>}
                {onMerge && !isSep && <button className="compose-block__action" onClick={(e) => { e.stopPropagation(); onMerge(); }} title="Merge ↓">⊕</button>}
                <button className="compose-block__del" onClick={() => onDelete(block.id)}><Trash2 size={10} /></button>
            </div>
            {isSep ? (
                <hr className="compose-block__sep" />
            ) : editing ? (
                <textarea
                    className="compose-block__editor"
                    value={block.content}
                    onChange={e => handleChange(e.target.value)}
                    onBlur={handleBlur}
                    autoFocus
                    style={contentStyle}
                />
            ) : (
                <div className="compose-block__content" onClick={() => { if (!['table', 'equation', 'chart'].includes(block.block_type)) setEditing(true); }} style={contentStyle}>
                    {block.block_type === 'equation' ? (
                        <EquationBlockRenderer content={block.content} />
                    ) : block.block_type === 'chart' ? (
                        <ChartBlockRenderer content={block.content} meta={meta} />
                    ) : block.block_type === 'table' ? (
                        <TableBlockEditor content={block.content} onChange={handleChange} />
                    ) : block.block_type === 'image' ? (
                        <ComposeImage content={block.content} />
                    ) : block.block_type === 'code' && meta.lineNumbers ? (
                        <pre className={meta.wrap ? 'wrap' : ''}>
                            {block.content.split('\n').map((line, i) => (
                                <div key={i} className="compose-block__code-line">
                                    <span className="compose-block__line-num">{i + 1}</span>
                                    {line}
                                </div>
                            ))}
                        </pre>
                    ) : (
                        block.content || <span className="compose-block__placeholder">Click to edit…</span>
                    )}
                </div>
            )}
            {showToolbar && !isSep && (
                <BlockToolbar block={block} onUpdate={onUpdate} onPinClip={onPinClip} />
            )}
        </div>
    );
}

// ── Canvas (center) — always free-form XY canvas ──
function ComposeCanvas() {
    const { t } = useI18n();
    const {
        blocks, connections, addBlock, updateBlock, deleteBlock,
        addConnection, deleteConnection, updateConnection,
    } = useComposeStore();
    const [pinTargetBlockId, setPinTargetBlockId] = useState<string | null>(null);
    const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
    const [blockSearch, setBlockSearch] = useState('');
    const [showBlockSearch, setShowBlockSearch] = useState(false);

    // Clear focusedBlockId if the block was deleted
    useEffect(() => {
        if (focusedBlockId && !blocks.some(b => b.id === focusedBlockId)) {
            setFocusedBlockId(null);
        }
    }, [blocks, focusedBlockId]);
    const [zoom, setZoom] = useState(1);
    const [showMinimap, setShowMinimap] = useState(false);
    const [snapToGrid, setSnapToGrid] = useState(false);
    const [draggingBlock, setDraggingBlock] = useState<{ blockId: string; startX: number; startY: number; origX: number; origY: number } | null>(null);
    const draggingRef = useRef<{ blockId: string; startX: number; startY: number; origX: number; origY: number } | null>(null);
    const canvasRef = useRef<HTMLDivElement>(null);
    const wrapperRef = useRef<HTMLDivElement>(null);
    const [isDragOver, setIsDragOver] = useState(false);

    // Calculate next block position (grid layout for new blocks)
    const getNextBlockPos = useCallback(() => {
        if (blocks.length === 0) return { x: 40, y: 40 };
        const occupied = blocks.map(b => {
            const m = (() => { try { return JSON.parse(b.meta); } catch { return {}; } })();
            return { x: m.x || 0, y: m.y || 0 };
        });
        const maxY = Math.max(...occupied.map(p => p.y));
        const atMaxY = occupied.filter(p => p.y === maxY);
        const maxX = Math.max(...atMaxY.map(p => p.x));
        // Place next to the right, or wrap to next row
        if (maxX + 340 < 1600) return { x: maxX + 320, y: maxY };
        return { x: 40, y: maxY + 220 };
    }, [blocks]);

    const handleDrop = useCallback(async (e: React.DragEvent) => {
        e.preventDefault();
        // Calculate drop position relative to canvas
        const wrapper = wrapperRef.current;
        let dropX = 40, dropY = 40;
        if (wrapper) {
            const rect = wrapper.getBoundingClientRect();
            dropX = (e.clientX - rect.left + wrapper.scrollLeft) / zoom;
            dropY = (e.clientY - rect.top + wrapper.scrollTop) / zoom;
            if (snapToGrid) {
                dropX = Math.round(dropX / 24) * 24;
                dropY = Math.round(dropY / 24) * 24;
            }
        }

        // 1. Internal clip drop (from ClipsPanel)
        const json = e.dataTransfer.getData('application/json');
        if (json) {
            try {
                const clip: Clip = JSON.parse(json);
                const blockType = clip.content_type === 'code' ? 'code'
                    : clip.content_type === 'link' ? 'link'
                    : clip.content_type === 'image' ? 'image'
                    : 'text';
                await addBlock({
                    blockType,
                    content: clip.content,
                    sortOrder: blocks.length,
                    sourceClipId: clip.id,
                    meta: JSON.stringify({
                        ...(clip.code_language ? { language: clip.code_language } : {}),
                        x: dropX, y: dropY,
                    }),
                });
                return;
            } catch { /* ignore */ }
        }

        // 2. Native file drop from OS explorer
        const files = e.dataTransfer.files;
        if (files && files.length > 0) {
            for (let i = 0; i < files.length; i++) {
                const file = files[i];
                const ext = file.name.split('.').pop()?.toLowerCase() || '';
                const codeExts = ['js', 'ts', 'tsx', 'jsx', 'py', 'rs', 'go', 'java', 'c', 'cpp', 'h', 'css', 'html', 'json', 'yaml', 'yml', 'toml', 'xml', 'sql', 'sh', 'bat', 'ps1', 'rb', 'php', 'swift', 'kt'];
                const imgExts = ['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp', 'svg', 'ico'];
                const posX = dropX + i * 20;
                const posY = dropY + i * 20;

                if (imgExts.includes(ext)) {
                    const reader = new FileReader();
                    reader.onload = async () => {
                        await addBlock({
                            blockType: 'image',
                            content: reader.result as string,
                            sortOrder: blocks.length + i,
                            meta: JSON.stringify({ fileName: file.name, fileSize: file.size, x: posX, y: posY }),
                        });
                    };
                    reader.readAsDataURL(file);
                } else if (codeExts.includes(ext) || file.type.startsWith('text/')) {
                    const text = await file.text();
                    const isCode = codeExts.includes(ext);
                    await addBlock({
                        blockType: isCode ? 'code' : 'text',
                        content: text,
                        sortOrder: blocks.length + i,
                        meta: JSON.stringify({ ...(isCode ? { language: ext } : {}), fileName: file.name, x: posX, y: posY }),
                    });
                } else {
                    await addBlock({
                        blockType: 'text',
                        content: `📎 **${file.name}** (${(file.size / 1024).toFixed(1)} KB)\n\nType: ${file.type || 'unknown'}`,
                        sortOrder: blocks.length + i,
                        meta: JSON.stringify({ fileName: file.name, fileSize: file.size, x: posX, y: posY }),
                    });
                }
            }
        }
    }, [addBlock, blocks.length, zoom, snapToGrid]);

    const handleDragOver = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
        setIsDragOver(true);
    };

    const handleDragLeave = (e: React.DragEvent) => {
        // Only clear if leaving the canvas entirely
        if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node)) {
            setIsDragOver(false);
        }
    };

    const handleAddBlock = (type: string) => {
        const pos = getNextBlockPos();
        addBlock({ blockType: type, sortOrder: blocks.length, meta: JSON.stringify({ x: pos.x, y: pos.y }) });
    };

    const handleDragBlock = useCallback((_blockId: string, _dy: number) => {
        // Not used in free canvas — blocks dragged via mouse
    }, []);

    const handlePinClipToBlock = useCallback((blockId: string) => {
        setPinTargetBlockId(blockId);
    }, []);

    // Keyboard navigation
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if (!canvasRef.current?.contains(document.activeElement) && document.activeElement !== canvasRef.current) return;
            const sorted = blocks.slice().sort((a, b) => a.sort_order - b.sort_order);
            const curIdx = sorted.findIndex(b => b.id === focusedBlockId);

            if (e.key === 'Tab' && !e.shiftKey) {
                e.preventDefault();
                const next = curIdx < sorted.length - 1 ? curIdx + 1 : 0;
                setFocusedBlockId(sorted[next]?.id || null);
            } else if (e.key === 'Tab' && e.shiftKey) {
                e.preventDefault();
                const prev = curIdx > 0 ? curIdx - 1 : sorted.length - 1;
                setFocusedBlockId(sorted[prev]?.id || null);
            } else if (e.ctrlKey && e.key === 'f') {
                e.preventDefault();
                setShowBlockSearch(s => !s);
            } else if (e.key === 'Escape') {
                setFocusedBlockId(null);
                setShowBlockSearch(false);
            }
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [blocks, focusedBlockId]);

    // Split block
    const handleSplitBlock = useCallback((blockId: string) => {
        const block = blocks.find(b => b.id === blockId);
        if (!block || block.block_type === 'separator') return;
        const parts = block.content.split('\n\n').filter(Boolean);
        if (parts.length < 2) return;
        const meta = (() => { try { return JSON.parse(block.meta); } catch { return {}; } })();
        updateBlock({ ...block, content: parts[0] });
        parts.slice(1).forEach((part, i) => {
            addBlock({
                blockType: block.block_type, content: part, sortOrder: block.sort_order + i + 1,
                meta: JSON.stringify({ ...meta, x: (meta.x || 0) + (i + 1) * 30, y: (meta.y || 0) + (i + 1) * 30 }),
            });
        });
    }, [blocks, updateBlock, addBlock]);

    // Merge with next block
    const handleMergeBlock = useCallback((blockId: string) => {
        const sorted = blocks.slice().sort((a, b) => a.sort_order - b.sort_order);
        const idx = sorted.findIndex(b => b.id === blockId);
        if (idx < 0 || idx >= sorted.length - 1) return;
        const a = sorted[idx], b = sorted[idx + 1];
        if (a.block_type === 'separator' || b.block_type === 'separator') return;
        updateBlock({ ...a, content: a.content + '\n\n' + b.content });
        deleteBlock(b.id);
    }, [blocks, updateBlock, deleteBlock]);

    // Auto-TOC
    const handleAutoToc = useCallback(() => {
        const sorted = blocks.slice().sort((a, b) => a.sort_order - b.sort_order);
        const headings: string[] = [];
        sorted.forEach((b) => {
            if (b.block_type !== 'text') return;
            b.content.split('\n').forEach(line => {
                const match = line.match(/^(#{1,6})\s+(.+)/);
                if (match) {
                    const level = match[1].length;
                    const text = match[2].trim();
                    const anchor = text.toLowerCase().replace(/[^a-z0-9]+/g, '-');
                    headings.push(`${'  '.repeat(level - 1)}- [${text}](#${anchor})`);
                }
            });
        });
        if (headings.length > 0) {
            addBlock({ blockType: 'text', content: '## Table of Contents\n\n' + headings.join('\n'), sortOrder: -1, meta: JSON.stringify({ x: 40, y: 40 }) });
        }
    }, [blocks, addBlock]);

    // Zoom via Ctrl+wheel
    useEffect(() => {
        const el = canvasRef.current;
        if (!el) return;
        const handler = (e: WheelEvent) => {
            if (!e.ctrlKey) return;
            e.preventDefault();
            setZoom(z => Math.min(2, Math.max(0.5, z + (e.deltaY < 0 ? 0.1 : -0.1))));
        };
        el.addEventListener('wheel', handler, { passive: false });
        return () => el.removeEventListener('wheel', handler);
    }, []);

    const handleFitToScreen = () => setZoom(1);

    // Block drag on canvas — uses direct DOM manipulation for smooth 60fps drag,
    // only commits final position to store on mouseup
    const handleBlockMouseDown = useCallback((blockId: string, e: React.MouseEvent) => {
        if ((e.target as HTMLElement).closest('textarea, input, .compose-block__content, .compose-block__del, .compose-block__action, .compose-block__chart-type button, select')) return;
        e.preventDefault();
        e.stopPropagation();
        const block = blocks.find(b => b.id === blockId);
        if (!block) return;
        const meta = (() => { try { return JSON.parse(block.meta); } catch { return {}; } })();
        const dragInfo = {
            blockId,
            startX: e.clientX,
            startY: e.clientY,
            origX: meta.x || 0,
            origY: meta.y || 0,
        };
        draggingRef.current = dragInfo;
        setDraggingBlock(dragInfo);
        setFocusedBlockId(blockId);
    }, [blocks]);

    useEffect(() => {
        if (!draggingBlock) return;
        const handleMouseMove = (e: MouseEvent) => {
            const drag = draggingRef.current;
            if (!drag) return;
            const dx = (e.clientX - drag.startX) / zoom;
            const dy = (e.clientY - drag.startY) / zoom;
            let newX = drag.origX + dx;
            let newY = drag.origY + dy;
            if (snapToGrid) {
                newX = Math.round(newX / 24) * 24;
                newY = Math.round(newY / 24) * 24;
            }
            newX = Math.max(0, newX);
            newY = Math.max(0, newY);
            // Direct DOM manipulation for smooth drag (no re-render)
            const el = document.querySelector(`[data-block-id="${drag.blockId}"]`)?.parentElement as HTMLElement;
            if (el) {
                el.style.left = `${newX}px`;
                el.style.top = `${newY}px`;
            }
        };
        const handleMouseUp = (e: MouseEvent) => {
            const drag = draggingRef.current;
            if (!drag) { setDraggingBlock(null); return; }
            const dx = (e.clientX - drag.startX) / zoom;
            const dy = (e.clientY - drag.startY) / zoom;
            let newX = drag.origX + dx;
            let newY = drag.origY + dy;
            if (snapToGrid) {
                newX = Math.round(newX / 24) * 24;
                newY = Math.round(newY / 24) * 24;
            }
            newX = Math.max(0, newX);
            newY = Math.max(0, newY);
            // Commit final position to store
            const block = blocks.find(b => b.id === drag.blockId);
            if (block) {
                const meta = (() => { try { return JSON.parse(block.meta); } catch { return {}; } })();
                const prevX = meta.x || 0;
                const prevY = meta.y || 0;
                updateBlock({ ...block, meta: JSON.stringify({ ...meta, x: newX, y: newY }) });
                // If dragging a section, move its children too
                if (block.block_type === 'section') {
                    const movedDx = newX - prevX;
                    const movedDy = newY - prevY;
                    if (movedDx !== 0 || movedDy !== 0) {
                        blocks.filter(b => b.group_id === block.id).forEach(child => {
                            const cm = (() => { try { return JSON.parse(child.meta); } catch { return {}; } })();
                            updateBlock({ ...child, meta: JSON.stringify({ ...cm, x: (cm.x || 0) + movedDx, y: (cm.y || 0) + movedDy }) });
                        });
                    }
                }
            }
            draggingRef.current = null;
            setDraggingBlock(null);
        };
        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('mouseup', handleMouseUp);
        return () => {
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('mouseup', handleMouseUp);
        };
    }, [draggingBlock, blocks, updateBlock, zoom, snapToGrid]);

    // Auto-layout: grid from topological sort
    const handleAutoLayout = useCallback(() => {
        const sorted = blocks.slice().sort((a, b) => a.sort_order - b.sort_order);
        if (sorted.length === 0) return;
        const adj: Record<string, string[]> = {};
        const inDeg: Record<string, number> = {};
        sorted.forEach(b => { adj[b.id] = []; inDeg[b.id] = 0; });
        connections.forEach(c => {
            if (adj[c.from_block_id] && inDeg[c.to_block_id] !== undefined) {
                adj[c.from_block_id].push(c.to_block_id);
                inDeg[c.to_block_id]++;
            }
        });
        const queue = Object.keys(inDeg).filter(id => inDeg[id] === 0);
        const order: string[] = [];
        while (queue.length > 0) {
            const id = queue.shift()!;
            order.push(id);
            for (const next of (adj[id] || [])) {
                inDeg[next]--;
                if (inDeg[next] === 0) queue.push(next);
            }
        }
        sorted.forEach(b => { if (!order.includes(b.id)) order.push(b.id); });
        // Assign grid positions
        const cols = Math.max(1, Math.ceil(Math.sqrt(order.length)));
        order.forEach((id, idx) => {
            const block = blocks.find(b => b.id === id);
            if (!block) return;
            const col = idx % cols;
            const row = Math.floor(idx / cols);
            const meta = (() => { try { return JSON.parse(block.meta); } catch { return {}; } })();
            updateBlock({ ...block, sort_order: idx, meta: JSON.stringify({ ...meta, x: 40 + col * 340, y: 40 + row * 240 }) });
        });
    }, [blocks, connections, updateBlock]);

    // Collapsible bottom panels
    const [openBottomPanel, setOpenBottomPanel] = useState<'tools' | 'ai' | 'connections' | 'templates' | null>(null);
    const toggleBottomPanel = (panel: typeof openBottomPanel) => setOpenBottomPanel(prev => prev === panel ? null : panel);

    const sorted = blocks.slice().sort((a, b) => a.sort_order - b.sort_order);
    const filteredSorted = blockSearch
        ? sorted.filter(b => b.content.toLowerCase().includes(blockSearch.toLowerCase()))
        : sorted;

    // Connection SVG: draw bezier curves between block centers
    const connectionLines = useMemo(() => {
        const CONN_COLORS: Record<string, string> = { flow: 'var(--accent)', related: '#61dafb', contains: '#44cc44', contradicts: '#ff4444' };
        return connections.map(conn => {
            const fromB = blocks.find(b => b.id === conn.from_block_id);
            const toB = blocks.find(b => b.id === conn.to_block_id);
            if (!fromB || !toB) return null;
            const fm = (() => { try { return JSON.parse(fromB.meta); } catch { return {}; } })();
            const tm = (() => { try { return JSON.parse(toB.meta); } catch { return {}; } })();
            const fw = fm.w || 300;
            const fh = 100;
            const tw = tm.w || 300;
            const th = 100;
            const fx = (fm.x || 0) + fw / 2;
            const fy = (fm.y || 0) + fh / 2;
            const tx = (tm.x || 0) + tw / 2;
            const ty = (tm.y || 0) + th / 2;
            const dx = tx - fx;
            const dy = ty - fy;
            const cpx = Math.abs(dx) * 0.4;
            const cpy = Math.abs(dy) * 0.4;
            const d = `M ${fx} ${fy} C ${fx + cpx} ${fy + cpy}, ${tx - cpx} ${ty - cpy}, ${tx} ${ty}`;
            const color = CONN_COLORS[conn.conn_type] || 'var(--accent)';
            const midX = (fx + tx) / 2;
            const midY = (fy + ty) / 2;
            return (
                <g key={conn.id}>
                    <path d={d} stroke={color} strokeWidth={2} fill="none" opacity={0.7}
                        markerEnd={`url(#arrow-${conn.conn_type || 'flow'})`} />
                    {conn.label && (
                        <text x={midX} y={midY - 6} fill={color} fontSize={11}
                            fontFamily="Space Grotesk, monospace" fontWeight="700" textAnchor="middle">
                            {conn.label}
                        </text>
                    )}
                </g>
            );
        });
    }, [connections, blocks]);

    return (
        <div className={`compose-canvas${isDragOver ? ' compose-canvas--drag-over' : ''}`} onDrop={(e) => { handleDrop(e); setIsDragOver(false); }} onDragOver={handleDragOver} onDragLeave={handleDragLeave} ref={canvasRef} tabIndex={0}>
            <div className="compose-canvas__toolbar">
                <span>{t('compose.canvas')}</span>
                <div className="compose-canvas__add-btns">
                    <button onClick={() => handleAddBlock('text')} title={t('compose.addText')}><Type size={14} /></button>
                    <button onClick={() => handleAddBlock('code')} title={t('compose.addCode')}><Code size={14} /></button>
                    <button onClick={() => handleAddBlock('separator')} title={t('compose.addSeparator')}><Minus size={14} /></button>
                    <button onClick={() => handleAddBlock('callout')} title={t('compose.addCallout')}><AlertTriangle size={14} /></button>
                    <button onClick={() => { const p = getNextBlockPos(); addBlock({ blockType: 'table', content: '| Header 1 | Header 2 | Header 3 |\n|---|---|---|\n| Cell | Cell | Cell |', sortOrder: blocks.length, meta: JSON.stringify({ x: p.x, y: p.y }) }); }} title={t('compose.addTable')}><Table2 size={14} /></button>
                    <button onClick={() => { const p = getNextBlockPos(); addBlock({ blockType: 'equation', content: 'E = mc^2', sortOrder: blocks.length, meta: JSON.stringify({ x: p.x, y: p.y }) }); }} title={t('compose.addEquation')}><Sigma size={14} /></button>
                    <button onClick={() => { const p = getNextBlockPos(); addBlock({ blockType: 'chart', content: 'Category A, 40\nCategory B, 65\nCategory C, 30\nCategory D, 55', sortOrder: blocks.length, meta: JSON.stringify({ chartType: 'bar', x: p.x, y: p.y }) }); }} title={t('compose.addChart')}><BarChart3 size={14} /></button>
                    <button onClick={() => { const p = getNextBlockPos(); addBlock({ blockType: 'section', content: 'Section', sortOrder: blocks.length, meta: JSON.stringify({ x: p.x, y: p.y, w: 700, h: 400, sectionColor: 0 }) }); }} title="Add Section"><LayoutGrid size={14} /></button>
                    <span className="compose-canvas__toolbar-sep" />
                    <button onClick={handleAutoToc} title="Auto-TOC"><FileText size={14} /></button>
                    <button onClick={() => setShowBlockSearch(s => !s)} title="Search blocks (Ctrl+F)"><Search size={14} /></button>
                    <span className="compose-canvas__toolbar-sep" />
                    <button onClick={() => setZoom(z => Math.min(2, z + 0.1))} title="Zoom in"><ZoomIn size={14} /></button>
                    <button onClick={() => setZoom(z => Math.max(0.5, z - 0.1))} title="Zoom out"><ZoomOut size={14} /></button>
                    <button onClick={handleFitToScreen} title="Fit to screen (100%)"><Maximize2 size={14} /></button>
                    {zoom !== 1 && <span className="compose-canvas__zoom-label">{Math.round(zoom * 100)}%</span>}
                    <span className="compose-canvas__toolbar-sep" />
                    <button onClick={() => setSnapToGrid(g => !g)} className={snapToGrid ? 'active' : ''} title="Snap to grid"><Grid3x3 size={14} /></button>
                    <button onClick={handleAutoLayout} title="Auto-layout by connections"><ArrowDownUp size={14} /></button>
                    <button onClick={() => setShowMinimap(m => !m)} className={showMinimap ? 'active' : ''} title="Minimap"><Map size={14} /></button>
                </div>
            </div>

            {showBlockSearch && (
                <div className="compose-canvas__search">
                    <Search size={13} />
                    <input
                        value={blockSearch}
                        onChange={e => setBlockSearch(e.target.value)}
                        placeholder="Search blocks..."
                        autoFocus
                    />
                    {blockSearch && <span className="compose-canvas__search-count">{filteredSorted.length}/{sorted.length}</span>}
                </div>
            )}

            {pinTargetBlockId && (
                <div className="compose-canvas__pin-hint">
                    Select a clip from the left panel to pin as footnote.
                    <button onClick={() => setPinTargetBlockId(null)}>Cancel</button>
                </div>
            )}

            <div
                className={`compose-canvas__blocks-wrapper${snapToGrid ? ' compose-canvas__blocks-wrapper--grid' : ''}`}
                ref={wrapperRef}
                onDragOver={handleDragOver}
                onDrop={(e) => { handleDrop(e); setIsDragOver(false); }}
            >
                <div
                    className="compose-canvas__blocks"
                    style={{ transform: `scale(${zoom})`, transformOrigin: 'top left' }}
                >
                    {/* SVG connections layer */}
                    <svg className="compose-canvas__connections-svg" style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 0 }}>
                        <defs>
                            <marker id="arrow-flow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                                <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--accent)" />
                            </marker>
                            <marker id="arrow-related" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                                <path d="M 0 0 L 10 5 L 0 10 z" fill="#61dafb" />
                            </marker>
                            <marker id="arrow-contains" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                                <path d="M 0 0 L 10 5 L 0 10 z" fill="#44cc44" />
                            </marker>
                            <marker id="arrow-contradicts" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                                <path d="M 0 0 L 10 5 L 0 10 z" fill="#ff4444" />
                            </marker>
                        </defs>
                        {connectionLines}
                    </svg>

                    {filteredSorted.length === 0 ? (
                        <div className="compose-canvas__empty">
                            <Plus size={28} />
                            <p>{t('compose.noBlocks')}</p>
                        </div>
                    ) : (
                        <>
                            {/* Section background rectangles (rendered first, behind blocks) */}
                            {filteredSorted.filter(b => b.block_type === 'section').map((section, sIdx) => {
                                const sm = (() => { try { return JSON.parse(section.meta); } catch { return {}; } })();
                                const colorIdx = (sm.sectionColor ?? sIdx) % SECTION_COLORS.length;
                                const childCount = blocks.filter(b => b.group_id === section.id).length;
                                const isFocused = focusedBlockId === section.id;
                                return (
                                    <div
                                        key={`section-bg-${section.id}`}
                                        className={`compose-section${isFocused ? ' compose-section--focused' : ''}`}
                                        style={{
                                            position: 'absolute',
                                            left: sm.x || 0,
                                            top: sm.y || 0,
                                            width: sm.w || 700,
                                            height: sm.h || 400,
                                            background: SECTION_COLORS[colorIdx],
                                            border: `2px dashed ${SECTION_BORDERS[colorIdx]}`,
                                            borderRadius: 12,
                                            zIndex: 0,
                                        }}
                                        onMouseDown={(e) => handleBlockMouseDown(section.id, e)}
                                    >
                                        <div className="compose-section__header">
                                            <LayoutGrid size={12} />
                                            <input
                                                className="compose-section__title"
                                                value={section.content}
                                                onChange={(e) => updateBlock({ ...section, content: e.target.value })}
                                                onClick={(e) => e.stopPropagation()}
                                                onMouseDown={(e) => e.stopPropagation()}
                                            />
                                            <span className="compose-section__count">{childCount} blocks</span>
                                            <button
                                                className="compose-section__color"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    const nextColor = ((sm.sectionColor ?? sIdx) + 1) % SECTION_COLORS.length;
                                                    updateBlock({ ...section, meta: JSON.stringify({ ...sm, sectionColor: nextColor }) });
                                                }}
                                                title="Change color"
                                                onMouseDown={(e) => e.stopPropagation()}
                                            >●</button>
                                            <button
                                                className="compose-section__del"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    // Ungroup children first
                                                    blocks.filter(b => b.group_id === section.id).forEach(b => {
                                                        updateBlock({ ...b, group_id: null });
                                                    });
                                                    deleteBlock(section.id);
                                                }}
                                                title="Delete section"
                                                onMouseDown={(e) => e.stopPropagation()}
                                            ><Trash2 size={10} /></button>
                                        </div>
                                    </div>
                                );
                            })}

                            {/* Regular blocks */}
                            {filteredSorted.filter(b => b.block_type !== 'section').map(block => {
                                const pinned: string[] = (() => { try { return JSON.parse(block.pinned_clip_ids); } catch { return []; } })();
                                const isFocused = focusedBlockId === block.id;
                                const isDimmed = focusedBlockId !== null && focusedBlockId !== block.id;
                                const blockMeta = (() => { try { return JSON.parse(block.meta); } catch { return {}; } })();
                                const sections = blocks.filter(b => b.block_type === 'section');
                                return (
                                    <div
                                        key={block.id}
                                        style={{
                                            position: 'absolute',
                                            left: blockMeta.x || 0,
                                            top: blockMeta.y || 0,
                                            width: blockMeta.w || 320,
                                            zIndex: isFocused ? 10 : 1,
                                        }}
                                        onMouseDown={(e) => handleBlockMouseDown(block.id, e)}
                                    >
                                        <CanvasBlock
                                            block={block}
                                            onUpdate={updateBlock}
                                            onDelete={deleteBlock}
                                            onDragBlock={handleDragBlock}
                                            onPinClip={() => handlePinClipToBlock(block.id)}
                                            pinnedClips={pinned}
                                            isFocused={isFocused}
                                            isDimmed={isDimmed}
                                            onFocus={() => setFocusedBlockId(block.id)}
                                            onDoubleClick={() => setFocusedBlockId(focusedBlockId === block.id ? null : block.id)}
                                            onSplit={() => handleSplitBlock(block.id)}
                                            onMerge={() => handleMergeBlock(block.id)}
                                        />
                                        {/* Section assignment dropdown */}
                                        {sections.length > 0 && (
                                            <select
                                                className="compose-block__group-select"
                                                value={block.group_id || ''}
                                                onChange={(e) => updateBlock({ ...block, group_id: e.target.value || null })}
                                                onClick={(e) => e.stopPropagation()}
                                                onMouseDown={(e) => e.stopPropagation()}
                                                title="Assign to section"
                                            >
                                                <option value="">{block.group_id ? '✕ Ungroup' : '— Section'}</option>
                                                {sections.map(s => (
                                                    <option key={s.id} value={s.id}>{s.content || 'Section'}</option>
                                                ))}
                                            </select>
                                        )}
                                    </div>
                                );
                            })}
                        </>
                    )}
                </div>

                {showMinimap && sorted.length > 0 && (
                    <div className="compose-canvas__minimap">
                        <div className="compose-canvas__minimap-title">MINIMAP</div>
                        <div className="compose-canvas__minimap-blocks">
                            {sorted.map((block) => (
                                <div
                                    key={block.id}
                                    className={`compose-canvas__minimap-block compose-canvas__minimap-block--${block.block_type}${focusedBlockId === block.id ? ' active' : ''}`}
                                    onClick={() => {
                                        setFocusedBlockId(block.id);
                                        const el = document.querySelector(`[data-block-id="${block.id}"]`);
                                        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                    }}
                                    title={block.content.slice(0, 40) || block.block_type}
                                />
                            ))}
                        </div>
                    </div>
                )}
            </div>

            {/* ── Collapsible Bottom Toolbar ── */}
            <div className="compose-canvas__bottom">
                <div className="compose-canvas__bottom-tabs">
                    <button className={openBottomPanel === 'tools' ? 'active' : ''} onClick={() => toggleBottomPanel('tools')}>
                        {t('compose.scriptTools')} {openBottomPanel === 'tools' ? '▾' : '▸'}
                    </button>
                    <button className={openBottomPanel === 'ai' ? 'active' : ''} onClick={() => toggleBottomPanel('ai')}>
                        {t('compose.ai.title')} {openBottomPanel === 'ai' ? '▾' : '▸'}
                    </button>
                    <button className={openBottomPanel === 'connections' ? 'active' : ''} onClick={() => toggleBottomPanel('connections')}>
                        {t('compose.connections')} ({connections.length}) {openBottomPanel === 'connections' ? '▾' : '▸'}
                    </button>
                    <button className={openBottomPanel === 'templates' ? 'active' : ''} onClick={() => toggleBottomPanel('templates')}>
                        {t('compose.tplSnap.title')} {openBottomPanel === 'templates' ? '▾' : '▸'}
                    </button>
                </div>
                {openBottomPanel === 'tools' && (
                    <div className="compose-canvas__bottom-content">
                        <ScriptTools
                            blocks={blocks}
                            onUpdateBlock={updateBlock}
                            onAddBlock={(opts) => addBlock(opts)}
                        />
                    </div>
                )}
                {openBottomPanel === 'ai' && (
                    <div className="compose-canvas__bottom-content">
                        <AiActionsPanel
                            content={sorted.map(b => b.content).join('\n\n')}
                            onResult={(result) => {
                                sorted.forEach(b => deleteBlock(b.id));
                                addBlock({ blockType: 'text', content: result, sortOrder: 0, meta: JSON.stringify({ x: 40, y: 40 }) });
                            }}
                            blocksJson={JSON.stringify(sorted.map(b => ({ id: b.id, content: b.content.slice(0, 300), type: b.block_type })))}
                            onSuggestConnections={(suggestions) => {
                                suggestions.forEach(s => {
                                    addConnection(s.from, s.to, s.type, s.label);
                                });
                            }}
                        />
                    </div>
                )}
                {openBottomPanel === 'connections' && (
                    <div className="compose-canvas__bottom-content">
                        <ConnectionCreator
                            blocks={blocks}
                            connections={connections}
                            onAdd={(from, to, type, label) => addConnection(from, to, type, label)}
                            onDelete={deleteConnection}
                            onUpdate={updateConnection}
                        />
                    </div>
                )}
                {openBottomPanel === 'templates' && (
                    <div className="compose-canvas__bottom-content">
                        <TemplatesSnapshots />
                    </div>
                )}
            </div>
        </div>
    );
}

// ── Footnote Tooltips (replaces [^N] in DOM with hover popups) ──
function FootnoteTooltips({ previewRef, footnotes }: {
    previewRef: React.RefObject<HTMLDivElement | null>;
    footnotes: { blockIndex: number; clipId: string; content: string }[];
}) {
    useEffect(() => {
        const el = previewRef.current;
        if (!el || footnotes.length === 0) return;

        // Find all text nodes containing [^N] and wrap with tooltip spans
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const replacements: { node: Text; matches: RegExpMatchArray[] }[] = [];
        let node: Text | null;
        while ((node = walker.nextNode() as Text | null)) {
            const matches = [...node.textContent!.matchAll(/\[\^(\d+)\]/g)];
            if (matches.length > 0) replacements.push({ node, matches });
        }

        const cleanups: (() => void)[] = [];
        replacements.forEach(({ node, matches }) => {
            const parent = node.parentNode;
            if (!parent) return;
            const frag = document.createDocumentFragment();
            let lastIdx = 0;
            matches.forEach(m => {
                const idx = m.index!;
                if (idx > lastIdx) frag.appendChild(document.createTextNode(node.textContent!.slice(lastIdx, idx)));
                const fnNum = parseInt(m[1]);
                const fn = footnotes[fnNum - 1];
                const span = document.createElement('span');
                span.className = 'compose-footnote-tooltip';
                span.textContent = `[${fnNum}]`;
                span.title = fn ? fn.content : '';
                span.setAttribute('data-tooltip', fn ? fn.content : '');
                frag.appendChild(span);
                lastIdx = idx + m[0].length;
            });
            if (lastIdx < node.textContent!.length) frag.appendChild(document.createTextNode(node.textContent!.slice(lastIdx)));
            parent.replaceChild(frag, node);
            cleanups.push(() => {}); // cleanup handled by React re-render
        });
    }, [previewRef, footnotes]);

    return null;
}

// ── Preview (right) with full export + settings ──
function ComposePreview({ onToggleCollapse, isCollapsed }: { onToggleCollapse?: () => void; isCollapsed?: boolean } = {}) {
    const { t } = useI18n();
    const { blocks, activeDocument } = useComposeStore();
    const { clips } = useClipStore();
    const [exportOpen, setExportOpen] = useState(false);
    const [previewTheme, setPreviewTheme] = useState<'dark' | 'light' | 'sepia'>('dark');
    const [previewWidth, setPreviewWidth] = useState<'narrow' | 'wide' | 'full' | 'a4'>('wide');
    const [fontScale, setFontScale] = useState<'S' | 'M' | 'L'>('M');
    const [showSettings, setShowSettings] = useState(false);
    const [footnoteMode, setFootnoteMode] = useState<'footnote' | 'tooltip'>('footnote');
    const previewRef = useRef<HTMLDivElement>(null);
    const exportRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const close = (e: MouseEvent) => {
            if (exportRef.current && !exportRef.current.contains(e.target as Node)) setExportOpen(false);
        };
        document.addEventListener('mousedown', close);
        return () => document.removeEventListener('mousedown', close);
    }, []);

    // Collect footnotes from all blocks (with source tracking)
    const footnotes = useMemo(() => {
        const notes: { blockIndex: number; clipId: string; content: string }[] = [];
        const sorted = blocks.slice().sort((a, b) => a.sort_order - b.sort_order);
        sorted.forEach((block, idx) => {
            const pinned: string[] = (() => { try { return JSON.parse(block.pinned_clip_ids); } catch { return []; } })();
            pinned.forEach(clipId => {
                const clip = clips.find(c => c.id === clipId);
                let content = clip ? clip.content.slice(0, 200) : `[clip: ${clipId.slice(0, 8)}…]`;
                // Source tracking: append source_url as citation if available
                if (clip?.source_url) {
                    content += ` — [source](${clip.source_url})`;
                } else if (clip?.source_app) {
                    content += ` — via ${clip.source_app}`;
                }
                notes.push({ blockIndex: idx + 1, clipId, content });
            });
        });
        return notes;
    }, [blocks, clips]);

    const markdown = useMemo(() => {
        if (blocks.length === 0) return '';
        const sorted = blocks.slice().sort((a, b) => a.sort_order - b.sort_order);
        let fnCounter = 0;
        const lines = sorted.map((b, _idx) => {
            const pinned: string[] = (() => { try { return JSON.parse(b.pinned_clip_ids); } catch { return []; } })();
            const fnMarkers = pinned.map(() => { fnCounter++; return `[^${fnCounter}]`; }).join('');

            if (b.block_type === 'separator') return '\n---\n';
            if (b.block_type === 'code') {
                const meta = (() => { try { return JSON.parse(b.meta); } catch { return {}; } })();
                return `\n\`\`\`${meta.language || ''}\n${b.content}\n\`\`\`${fnMarkers}\n`;
            }
            if (b.block_type === 'callout') return `\n> **Note:** ${b.content}${fnMarkers}\n`;
            if (b.block_type === 'link') return `\n[${b.content}](${b.content})${fnMarkers}\n`;
            if (b.block_type === 'image') return `\n![image](${b.content})${fnMarkers}\n`;
            return `\n${b.content}${fnMarkers}\n`;
        });

        // Append footnote definitions (only in footnote mode)
        if (footnotes.length > 0 && footnoteMode === 'footnote') {
            lines.push('\n---\n');
            footnotes.forEach((fn, i) => {
                lines.push(`[^${i + 1}]: ${fn.content}\n`);
            });
        }

        return lines.join('');
    }, [blocks, footnotes, footnoteMode]);

    const wordCount = markdown.split(/\s+/).filter(Boolean).length;
    const readTime = Math.max(1, Math.ceil(wordCount / 200));
    const title = activeDocument?.title || 'document';

    const exportFile = (content: string, filename: string, mime: string) => {
        const blob = new Blob([content], { type: `${mime};charset=utf-8` });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
        URL.revokeObjectURL(url);
    };

    const handleExportMd = () => exportFile(`# ${title}\n${markdown}`, `${title}.md`, 'text/markdown');

    const handleExportHtml = () => {
        const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>${title}</title>
<style>body{font-family:system-ui,sans-serif;max-width:800px;margin:40px auto;padding:0 20px;line-height:1.6;color:#222}
pre{background:#f4f4f4;padding:16px;overflow-x:auto;border-radius:4px}code{font-family:'Fira Code',monospace;font-size:14px}
blockquote{border-left:4px solid #61dafb;margin:0;padding:8px 16px;background:#f8f9fa}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #ddd;padding:8px;text-align:left}
hr{border:none;border-top:2px solid #eee;margin:24px 0}</style></head>
<body><h1>${title}</h1>${previewRef.current?.innerHTML || ''}</body></html>`;
        exportFile(html, `${title}.html`, 'text/html');
    };

    const handleExportPdf = () => {
        const printWindow = window.open('', '_blank');
        if (!printWindow) return;
        printWindow.document.write(`<!DOCTYPE html><html><head><title>${title}</title>
<style>body{font-family:system-ui,sans-serif;max-width:800px;margin:40px auto;padding:0 20px;line-height:1.6;color:#222}
pre{background:#f4f4f4;padding:16px;overflow-x:auto}code{font-family:monospace;font-size:14px}
blockquote{border-left:4px solid #61dafb;margin:0;padding:8px 16px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #ddd;padding:8px}
@media print{body{margin:0;padding:20px}}</style></head>
<body><h1>${title}</h1>${previewRef.current?.innerHTML || ''}</body></html>`);
        printWindow.document.close();
        printWindow.focus();
        setTimeout(() => { printWindow.print(); printWindow.close(); }, 300);
    };

    const handleExportTxt = () => {
        const plain = blocks.slice().sort((a, b) => a.sort_order - b.sort_order)
            .map(b => b.block_type === 'separator' ? '\n---\n' : b.content)
            .join('\n\n');
        exportFile(plain, `${title}.txt`, 'text/plain');
    };

    const handleCopyRichText = async () => {
        if (!previewRef.current) return;
        const html = previewRef.current.innerHTML;
        try {
            await navigator.clipboard.write([
                new ClipboardItem({
                    'text/html': new Blob([html], { type: 'text/html' }),
                    'text/plain': new Blob([markdown], { type: 'text/plain' }),
                }),
            ]);
        } catch {
            await navigator.clipboard.writeText(markdown);
        }
    };

    const scaleMap = { S: 0.85, M: 1, L: 1.2 };
    const widthMap = { narrow: '520px', wide: '100%', full: '100%', a4: '210mm' };
    const themeClass = `compose-preview--${previewTheme}`;
    const isA4 = previewWidth === ('a4' as typeof previewWidth);

    return (
        <div className={`compose-preview ${themeClass}`}>
            <div className="compose-preview__header">
                {onToggleCollapse && (
                    <button className="compose-panel__toggle" onClick={onToggleCollapse} title={isCollapsed ? 'Expand' : 'Collapse'}>
                        {isCollapsed ? <ChevronLeft size={12} /> : <PanelRightClose size={12} />}
                    </button>
                )}
                {!isCollapsed && <span>{t('compose.preview')}</span>}
                {!isCollapsed && (
                    <div className="compose-preview__stats">
                        <span>{wordCount} {t('compose.words')}</span>
                        <span>~{readTime} {t('compose.readTime')}</span>
                        {footnotes.length > 0 && <span>{footnotes.length} {t('compose.footnotes')}</span>}
                    </div>
                )}

                {!isCollapsed && (
                    <button
                        className="compose-preview__settings-btn"
                        onClick={() => setShowSettings(!showSettings)}
                        title="Settings"
                    >
                        <ChevronDown size={10} />
                    </button>
                )}

                <div className="compose-preview__export-wrap" ref={exportRef}>
                    <button className="compose-preview__export" onClick={() => setExportOpen(!exportOpen)} title={t('compose.export')}>
                        <Download size={12} />
                    </button>
                    {exportOpen && (
                        <div className="compose-preview__export-menu">
                            <button onClick={handleExportMd}><FileText size={10} /> {t('compose.exportMd')}</button>
                            <button onClick={handleExportHtml}><FileCode size={10} /> {t('compose.exportHtml')}</button>
                            <button onClick={handleExportPdf}><Printer size={10} /> {t('compose.exportPdf')}</button>
                            <button onClick={handleExportTxt}><FileText size={10} /> {t('compose.exportTxt')}</button>
                            <hr />
                            <button onClick={handleCopyRichText}><Copy size={10} /> {t('compose.copyRichText')}</button>
                        </div>
                    )}
                </div>
            </div>

            {showSettings && (
                <div className="compose-preview__settings-bar">
                    <div className="compose-preview__setting">
                        <span>{t('compose.previewTheme')}</span>
                        {(['dark', 'light', 'sepia'] as const).map(th => (
                            <button key={th} className={previewTheme === th ? 'active' : ''} onClick={() => setPreviewTheme(th)}>{th}</button>
                        ))}
                    </div>
                    <div className="compose-preview__setting">
                        <span>{t('compose.previewWidth')}</span>
                        {(['narrow', 'wide', 'full', 'a4'] as const).map(w => (
                            <button key={w} className={previewWidth === w ? 'active' : ''} onClick={() => setPreviewWidth(w)}>{w === 'a4' ? 'A4' : w}</button>
                        ))}
                    </div>
                    <div className="compose-preview__setting">
                        <span>{t('compose.previewScale')}</span>
                        {(['S', 'M', 'L'] as const).map(s => (
                            <button key={s} className={fontScale === s ? 'active' : ''} onClick={() => setFontScale(s)}>{s}</button>
                        ))}
                    </div>
                    {footnotes.length > 0 && (
                        <div className="compose-preview__setting">
                            <span>{t('compose.footnoteMode')}</span>
                            <button className={footnoteMode === 'footnote' ? 'active' : ''} onClick={() => setFootnoteMode('footnote')}>Footnote</button>
                            <button className={footnoteMode === 'tooltip' ? 'active' : ''} onClick={() => setFootnoteMode('tooltip')}>Tooltip</button>
                        </div>
                    )}
                </div>
            )}

            <div
                className={`compose-preview__body markdown-body${footnoteMode === 'tooltip' ? ' compose-preview__body--tooltips' : ''}${isA4 ? ' compose-preview__body--a4' : ''}`}
                ref={previewRef}
                style={{
                    maxWidth: widthMap[previewWidth],
                    fontSize: `${scaleMap[fontScale]}em`,
                }}
            >
                {markdown ? (
                    <>
                        <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>
                            {markdown}
                        </ReactMarkdown>
                        {footnoteMode === 'tooltip' && footnotes.length > 0 && (
                            <FootnoteTooltips previewRef={previewRef} footnotes={footnotes} />
                        )}
                    </>
                ) : (
                    <div className="compose-preview__empty">{t('compose.previewEmpty')}</div>
                )}
            </div>
        </div>
    );
}

// ── Main ComposeView ──
export function ComposeView() {
    const { t } = useI18n();
    const { activeDocument, closeDocument, updateDocumentTitle, addBlock, blocks, updateBlock } = useComposeStore();
    const [pinTargetBlockId, setPinTargetBlockId] = useState<string | null>(null);
    const [clipsCollapsed, setClipsCollapsed] = useState(false);
    const [previewCollapsed, setPreviewCollapsed] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    // Panel widths as percentages (left clips, right preview; center = remainder)
    const [leftWidth, setLeftWidth] = useState(20);
    const [rightWidth, setRightWidth] = useState(25);
    const handleLeftResize = useCallback((e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        const startX = e.clientX;
        const startLeft = leftWidth;
        const totalW = containerRef.current?.offsetWidth || 1;
        const onMove = (ev: MouseEvent) => {
            const deltaPct = ((ev.clientX - startX) / totalW) * 100;
            const newLeft = Math.max(4, Math.min(45, startLeft + deltaPct));
            setLeftWidth(newLeft);
            setClipsCollapsed(newLeft <= 5);
        };
        const onUp = () => {
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
        };
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
    }, [leftWidth]);

    const handleRightResize = useCallback((e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        const startX = e.clientX;
        const startRight = rightWidth;
        const totalW = containerRef.current?.offsetWidth || 1;
        const onMove = (ev: MouseEvent) => {
            const deltaPct = ((ev.clientX - startX) / totalW) * 100;
            const newRight = Math.max(4, Math.min(45, startRight - deltaPct));
            setRightWidth(newRight);
            setPreviewCollapsed(newRight <= 5);
        };
        const onUp = () => {
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
        };
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
    }, [rightWidth]);

    const toggleClipsPanel = useCallback(() => {
        if (clipsCollapsed) {
            setLeftWidth(20);
            setClipsCollapsed(false);
        } else {
            setLeftWidth(4);
            setClipsCollapsed(true);
        }
    }, [clipsCollapsed]);

    const togglePreviewPanel = useCallback(() => {
        if (previewCollapsed) {
            setRightWidth(25);
            setPreviewCollapsed(false);
        } else {
            setRightWidth(4);
            setPreviewCollapsed(true);
        }
    }, [previewCollapsed]);

    const handleAddClips = useCallback(async (clips: Clip[]) => {
        let nextX = 40, nextY = 40;
        // Find where to place based on existing blocks
        if (blocks.length > 0) {
            const positions = blocks.map(b => {
                const m = (() => { try { return JSON.parse(b.meta); } catch { return {}; } })();
                return { x: m.x || 0, y: m.y || 0 };
            });
            const maxY = Math.max(...positions.map(p => p.y));
            nextX = 40;
            nextY = maxY + 220;
        }
        for (let i = 0; i < clips.length; i++) {
            const clip = clips[i];
            const blockType = clip.content_type === 'code' ? 'code'
                : clip.content_type === 'link' ? 'link'
                : clip.content_type === 'image' ? 'image'
                : 'text';
            const posX = nextX + (i % 4) * 340;
            const posY = nextY + Math.floor(i / 4) * 220;
            await addBlock({
                blockType,
                content: clip.content,
                sourceClipId: clip.id,
                meta: JSON.stringify({
                    ...(clip.code_language ? { language: clip.code_language } : {}),
                    x: posX, y: posY,
                }),
            });
        }
    }, [addBlock, blocks]);

    const handlePinClip = useCallback((clip: Clip) => {
        // If a block is targeted for pinning, attach clip as footnote
        if (pinTargetBlockId) {
            const block = blocks.find(b => b.id === pinTargetBlockId);
            if (block) {
                const pinned: string[] = (() => { try { return JSON.parse(block.pinned_clip_ids); } catch { return []; } })();
                if (!pinned.includes(clip.id)) {
                    updateBlock({ ...block, pinned_clip_ids: JSON.stringify([...pinned, clip.id]) });
                }
            }
            setPinTargetBlockId(null);
        }
    }, [pinTargetBlockId, blocks, updateBlock]);

    if (!activeDocument) return <ComposeDocList />;

    const centerWidth = 100 - leftWidth - rightWidth;

    return (
        <div className="compose-editor">
            <div className="compose-editor__topbar">
                <button className="compose-editor__back" onClick={closeDocument} title={t('compose.back')}>
                    <ChevronLeft size={16} />
                </button>
                <input
                    className="compose-editor__title"
                    value={activeDocument.title}
                    onChange={e => updateDocumentTitle(activeDocument.id, e.target.value)}
                    placeholder={t('compose.untitled')}
                />
                <span className="compose-editor__brand">COMPOSE</span>
            </div>
            <div className="compose-editor__panels" ref={containerRef}>
                {/* Left Panel — Clips */}
                <div className="compose-panel compose-panel--left" style={{ width: `${leftWidth}%` }}>
                    <ClipsPanel
                        onAddClips={handleAddClips}
                        onPinClip={handlePinClip}
                        onToggleCollapse={toggleClipsPanel}
                        isCollapsed={clipsCollapsed}
                    />
                </div>
                {/* Left Resize Handle */}
                <div className="compose-resize-handle" onMouseDown={handleLeftResize}>
                    <div className="compose-resize-handle__grip" />
                </div>
                {/* Center Panel — Canvas */}
                <div className="compose-panel compose-panel--center" style={{ width: `${centerWidth}%` }}>
                    <ComposeCanvas />
                </div>
                {/* Right Resize Handle */}
                <div className="compose-resize-handle" onMouseDown={handleRightResize}>
                    <div className="compose-resize-handle__grip" />
                </div>
                {/* Right Panel — Preview */}
                <div className="compose-panel compose-panel--right" style={{ width: `${rightWidth}%` }}>
                    <ComposePreview
                        onToggleCollapse={togglePreviewPanel}
                        isCollapsed={previewCollapsed}
                    />
                </div>
            </div>
        </div>
    );
}
