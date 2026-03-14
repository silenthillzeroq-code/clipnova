import { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Trash2, Star, Copy, Edit3, X, Check, FileText, Search } from 'lucide-react';
import { useI18n } from '../i18n';
import * as api from '../lib/tauri';
import './SnippetsView.css';

interface Snippet {
    id: string;
    title: string;
    content: string;
    category: string;
    is_favorite: boolean;
    usage_count: number;
    created_at: number;
    updated_at: number;
}

const CATEGORIES = ['General', 'Email', 'Code', 'Response', 'Template', 'Personal'];

function extractVariables(content: string): string[] {
    const matches = content.match(/\{\{(\w+)\}\}/g);
    if (!matches) return [];
    return [...new Set(matches.map(m => m.replace(/[{}]/g, '')))];
}

function renderContent(content: string, vars: Record<string, string>): string {
    let result = content;
    Object.entries(vars).forEach(([key, val]) => {
        result = result.split(`{{${key}}}`).join(val || `{{${key}}}`);
    });
    return result;
}

export function SnippetsView() {
    const { t } = useI18n();
    const [snippets, setSnippets] = useState<Snippet[]>([]);
    const [filter, setFilter] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('');
    const [editing, setEditing] = useState<Snippet | null>(null);
    const [creating, setCreating] = useState(false);

    // Editor state
    const [editTitle, setEditTitle] = useState('');
    const [editContent, setEditContent] = useState('');
    const [editCategory, setEditCategory] = useState('General');

    // Category dropdown state
    const [catDropOpen, setCatDropOpen] = useState(false);
    const catDropRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const handler = (e: MouseEvent) => {
            if (catDropRef.current && !catDropRef.current.contains(e.target as Node)) setCatDropOpen(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, []);

    // Variable fill state
    const [fillingSnippet, setFillingSnippet] = useState<Snippet | null>(null);
    const [varValues, setVarValues] = useState<Record<string, string>>({});

    const loadSnippets = useCallback(async () => {
        try {
            const data = await api.listSnippets();
            setSnippets(data as Snippet[]);
        } catch (e) { console.error(e); }
    }, []);

    useEffect(() => { loadSnippets(); }, [loadSnippets]);

    const handleCreate = async () => {
        if (!editTitle.trim() || !editContent.trim()) return;
        await api.createSnippet(editTitle.trim(), editContent.trim(), editCategory);
        setCreating(false);
        setEditTitle(''); setEditContent(''); setEditCategory('General');
        loadSnippets();
    };

    const handleUpdate = async () => {
        if (!editing || !editTitle.trim() || !editContent.trim()) return;
        await api.updateSnippet(editing.id, editTitle.trim(), editContent.trim(), editCategory, editing.is_favorite);
        setEditing(null);
        setEditTitle(''); setEditContent(''); setEditCategory('General');
        loadSnippets();
    };

    const handleDelete = async (id: string) => {
        await api.deleteSnippet(id);
        loadSnippets();
    };

    const handleToggleFavorite = async (s: Snippet) => {
        await api.updateSnippet(s.id, s.title, s.content, s.category, !s.is_favorite);
        loadSnippets();
    };

    const handleUse = (s: Snippet) => {
        const vars = extractVariables(s.content);
        if (vars.length > 0) {
            setFillingSnippet(s);
            const initial: Record<string, string> = {};
            vars.forEach(v => { initial[v] = ''; });
            setVarValues(initial);
        } else {
            // No variables — copy directly
            api.useSnippet(s.id, s.content);
            loadSnippets();
        }
    };

    const handleFillAndCopy = async () => {
        if (!fillingSnippet) return;
        const rendered = renderContent(fillingSnippet.content, varValues);
        await api.useSnippet(fillingSnippet.id, rendered);
        setFillingSnippet(null);
        setVarValues({});
        loadSnippets();
    };

    const startEdit = (s: Snippet) => {
        setEditing(s);
        setEditTitle(s.title);
        setEditContent(s.content);
        setEditCategory(s.category || 'General');
        setCreating(false);
    };

    const startCreate = () => {
        setCreating(true);
        setEditing(null);
        setEditTitle('');
        setEditContent('');
        setEditCategory('General');
    };

    const filtered = snippets.filter(s => {
        const matchesSearch = !filter || s.title.toLowerCase().includes(filter.toLowerCase()) || s.content.toLowerCase().includes(filter.toLowerCase());
        const matchesCat = !categoryFilter || s.category === categoryFilter;
        return matchesSearch && matchesCat;
    });

    const usedCategories = [...new Set(snippets.map(s => s.category).filter(Boolean))];

    return (
        <div className="snippets-view">
            {/* Header */}
            <div className="snippets-view__header">
                <div className="snippets-view__header-left">
                    <FileText size={20} />
                    <h2>{t('snippets.title')}</h2>
                    <span className="snippets-view__count">{snippets.length}</span>
                </div>
                <button className="snippets-view__create-btn" onClick={startCreate}>
                    <Plus size={16} /> {t('snippets.create')}
                </button>
            </div>

            {/* Filters */}
            <div className="snippets-view__filters">
                <div className="snippets-view__search">
                    <Search size={14} />
                    <input
                        type="text"
                        placeholder={t('snippets.search')}
                        value={filter}
                        onChange={e => setFilter(e.target.value)}
                    />
                </div>
                <div className="snippets-view__categories">
                    <button
                        className={`snippets-view__cat-btn ${!categoryFilter ? 'snippets-view__cat-btn--active' : ''}`}
                        onClick={() => setCategoryFilter('')}
                    >{t('snippets.allCategories')}</button>
                    {usedCategories.map(cat => (
                        <button
                            key={cat}
                            className={`snippets-view__cat-btn ${categoryFilter === cat ? 'snippets-view__cat-btn--active' : ''}`}
                            onClick={() => setCategoryFilter(cat)}
                        >{t(`snippets.cat.${cat}`) || cat}</button>
                    ))}
                </div>
            </div>

            <div className="snippets-view__body">
                {/* Snippet list */}
                <div className="snippets-view__list">
                    <AnimatePresence>
                        {filtered.map((s, i) => (
                            <motion.div
                                key={s.id}
                                className={`snippet-card ${editing?.id === s.id ? 'snippet-card--editing' : ''}`}
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, scale: 0.95 }}
                                transition={{ delay: i * 0.02 }}
                            >
                                <div className="snippet-card__header">
                                    <h4 className="snippet-card__title">{s.title}</h4>
                                    <div className="snippet-card__actions">
                                        <button onClick={() => handleToggleFavorite(s)} className={`snippet-card__action ${s.is_favorite ? 'snippet-card__action--fav' : ''}`}>
                                            <Star size={14} fill={s.is_favorite ? 'currentColor' : 'none'} />
                                        </button>
                                        <button onClick={() => handleUse(s)} className="snippet-card__action snippet-card__action--copy" title={t('snippets.copyToClipboard')}>
                                            <Copy size={14} />
                                        </button>
                                        <button onClick={() => startEdit(s)} className="snippet-card__action">
                                            <Edit3 size={14} />
                                        </button>
                                        <button onClick={() => handleDelete(s.id)} className="snippet-card__action snippet-card__action--delete">
                                            <Trash2 size={14} />
                                        </button>
                                    </div>
                                </div>
                                <pre className="snippet-card__content">{s.content}</pre>
                                <div className="snippet-card__footer">
                                    {s.category && <span className="snippet-card__category">{s.category}</span>}
                                    <span className="snippet-card__usage">{t('snippets.usageCount', { count: String(s.usage_count) })}</span>
                                    {extractVariables(s.content).length > 0 && (
                                        <span className="snippet-card__vars">
                                            {extractVariables(s.content).map(v => (
                                                <code key={v}>{`{{${v}}}`}</code>
                                            ))}
                                        </span>
                                    )}
                                </div>
                            </motion.div>
                        ))}
                    </AnimatePresence>
                    {filtered.length === 0 && (
                        <div className="snippets-view__empty">
                            <FileText size={40} opacity={0.3} />
                            <p>{t('snippets.empty')}</p>
                        </div>
                    )}
                </div>

                {/* Editor panel */}
                <AnimatePresence>
                    {(creating || editing) && (
                        <motion.div
                            className="snippet-editor"
                            initial={{ opacity: 0, x: 20 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: 20 }}
                        >
                            <div className="snippet-editor__header">
                                <h3>{creating ? t('snippets.create') : t('snippets.edit')}</h3>
                                <button onClick={() => { setCreating(false); setEditing(null); }}>
                                    <X size={16} />
                                </button>
                            </div>
                            <input
                                className="snippet-editor__title"
                                placeholder={t('snippets.titlePlaceholder')}
                                value={editTitle}
                                onChange={e => setEditTitle(e.target.value)}
                                autoFocus
                            />
                            <div className="snippet-editor__cat-dropdown" ref={catDropRef}>
                                <button
                                    type="button"
                                    className="snippet-editor__cat-trigger"
                                    onClick={() => setCatDropOpen(p => !p)}
                                >
                                    <span>{t(`snippets.cat.${editCategory}`) || editCategory}</span>
                                    <span style={{ fontSize: '10px', opacity: 0.6 }}>{catDropOpen ? '▲' : '▼'}</span>
                                </button>
                                <AnimatePresence>
                                    {catDropOpen && (
                                        <motion.ul
                                            className="snippet-editor__cat-list"
                                            initial={{ opacity: 0, y: -4 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            exit={{ opacity: 0, y: -4 }}
                                            transition={{ duration: 0.12 }}
                                        >
                                            {CATEGORIES.map(c => (
                                                <li
                                                    key={c}
                                                    className={`snippet-editor__cat-item ${editCategory === c ? 'snippet-editor__cat-item--active' : ''}`}
                                                    onClick={() => { setEditCategory(c); setCatDropOpen(false); }}
                                                >{t(`snippets.cat.${c}`) || c}</li>
                                            ))}
                                        </motion.ul>
                                    )}
                                </AnimatePresence>
                            </div>
                            <textarea
                                className="snippet-editor__content"
                                placeholder={t('snippets.contentPlaceholder')}
                                value={editContent}
                                onChange={e => setEditContent(e.target.value)}
                                rows={10}
                            />
                            <p className="snippet-editor__hint">
                                {t('snippets.hint')}
                            </p>
                            <button
                                className="snippet-editor__save"
                                onClick={creating ? handleCreate : handleUpdate}
                                disabled={!editTitle.trim() || !editContent.trim()}
                            >
                                <Check size={14} /> {creating ? t('snippets.create') : t('snippets.save')}
                            </button>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>

            {/* Variable fill modal */}
            <AnimatePresence>
                {fillingSnippet && (
                    <motion.div
                        className="snippet-fill__overlay"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={() => setFillingSnippet(null)}
                    >
                        <motion.div
                            className="snippet-fill"
                            initial={{ opacity: 0, scale: 0.9, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.9 }}
                            onClick={e => e.stopPropagation()}
                        >
                            <div className="snippet-fill__header">
                                <h3>{fillingSnippet.title}</h3>
                                <button onClick={() => setFillingSnippet(null)}><X size={16} /></button>
                            </div>
                            <div className="snippet-fill__vars">
                                {Object.keys(varValues).map(key => (
                                    <div key={key} className="snippet-fill__var">
                                        <label>{key}</label>
                                        <input
                                            type="text"
                                            value={varValues[key]}
                                            onChange={e => setVarValues(prev => ({ ...prev, [key]: e.target.value }))}
                                            placeholder={t('snippets.enterVar', { name: key })}
                                        />
                                    </div>
                                ))}
                            </div>
                            <pre className="snippet-fill__preview">
                                {renderContent(fillingSnippet.content, varValues)}
                            </pre>
                            <button className="snippet-fill__copy" onClick={handleFillAndCopy}>
                                <Copy size={14} /> {t('snippets.copyToClipboard')}
                            </button>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
