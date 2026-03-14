import { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Star, Pin, Trash2, Clock, FileText, Search, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { useNotesStore } from '../store/notesStore';
import { NoteEditor } from '../components/notes/NoteEditor';
import { NoteVersionHistory } from '../components/notes/NoteVersionHistory';
import './NotesView.css';

const TEMPLATES = [
    { id: 'blank', icon: '📄', titleKey: 'notes.templateBlank', content: '' },
    { id: 'meeting', icon: '🤝', titleKey: 'notes.templateMeeting', content: '# Meeting Notes\n\n**Date:** {{date}}\n**Attendees:**\n\n## Agenda\n\n1. \n\n## Notes\n\n\n## Action Items\n\n- [ ] \n' },
    { id: 'todo', icon: '✅', titleKey: 'notes.templateTodo', content: '# TODO\n\n## High Priority\n\n- [ ] \n\n## Medium Priority\n\n- [ ] \n\n## Low Priority\n\n- [ ] \n\n## Done\n\n- [x] \n' },
    { id: 'daily', icon: '📅', titleKey: 'notes.templateDaily', content: '# Daily Log — {{date}}\n\n## What I did\n\n- \n\n## What I learned\n\n- \n\n## Tomorrow\n\n- \n' },
    { id: 'code', icon: '💻', titleKey: 'notes.templateCode', content: '# Code Snippets\n\n## Description\n\n\n## Code\n\n```\n\n```\n\n## Notes\n\n' },
];

export function NotesView() {
    const { t } = useI18n();
    const {
        notes, activeNote,
        loadNotes, openNote, createNote, deleteNote,
        toggleFavorite, closeNote,
    } = useNotesStore();

    const [searchQuery, setSearchQuery] = useState('');
    const [showTemplates, setShowTemplates] = useState(false);
    const [showHistory, setShowHistory] = useState(false);
    const searchRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        loadNotes();
    }, [loadNotes]);

    const handleCreate = useCallback(async (templateContent: string) => {
        const date = new Date().toLocaleDateString();
        const content = templateContent.replace(/\{\{date\}\}/g, date);
        const note = await createNote(t('notes.untitled'));
        if (content) {
            const { saveNote } = useNotesStore.getState();
            await saveNote(note.id, note.title, content);
            await openNote(note.id);
        }
        setShowTemplates(false);
    }, [createNote, openNote, t]);

    const handleDelete = useCallback(async (id: string) => {
        await deleteNote(id);
    }, [deleteNote]);

    const filteredNotes = searchQuery
        ? notes.filter(n =>
            n.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
            n.content.toLowerCase().includes(searchQuery.toLowerCase()) ||
            n.tags.some(tag => tag.toLowerCase().includes(searchQuery.toLowerCase()))
        )
        : notes;

    const recentNotes = [...notes].sort((a, b) => b.updated_at - a.updated_at).slice(0, 3);
    const favoriteNotes = notes.filter(n => n.is_favorite);

    const formatTimeAgo = (ts: number) => {
        const diff = Date.now() - ts;
        const mins = Math.floor(diff / 60000);
        if (mins < 1) return t('notes.justNow');
        if (mins < 60) return `${mins}m`;
        const hours = Math.floor(mins / 60);
        if (hours < 24) return `${hours}h`;
        const days = Math.floor(hours / 24);
        return `${days}d`;
    };

    // ─── Editor Mode ───
    if (activeNote) {
        return (
            <div className="notes-editor-wrap">
                <NoteEditor
                    onBack={closeNote}
                    onShowHistory={() => setShowHistory(true)}
                />
                <AnimatePresence>
                    {showHistory && (
                        <NoteVersionHistory
                            noteId={activeNote.id}
                            onClose={() => setShowHistory(false)}
                        />
                    )}
                </AnimatePresence>
            </div>
        );
    }

    // ─── Welcome / Dashboard ───
    return (
        <div className="notes-view">
            {/* Header */}
            <div className="notes-view__header">
                <div className="notes-view__title-row">
                    <svg className="notes-view__logo" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
                        <polyline points="14 2 14 8 20 8" />
                        <line x1="16" y1="13" x2="8" y2="13" />
                        <line x1="16" y1="17" x2="8" y2="17" />
                    </svg>
                    <h1>{t('notes.title')}</h1>
                    <span className="notes-view__count">{notes.length}</span>
                </div>
                <div className="notes-view__search">
                    <Search size={14} />
                    <input
                        ref={searchRef}
                        type="text"
                        placeholder={t('notes.search')}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                    {searchQuery && (
                        <button onClick={() => setSearchQuery('')} className="notes-view__search-clear">
                            <X size={12} />
                        </button>
                    )}
                </div>
            </div>

            {/* Quick Actions */}
            {!searchQuery && (
                <div className="notes-view__actions">
                    <button className="notes-action-card notes-action-card--new" onClick={() => setShowTemplates(true)}>
                        <Plus size={20} />
                        <span>{t('notes.newNote')}</span>
                    </button>
                    {recentNotes[0] && (
                        <button className="notes-action-card notes-action-card--recent" onClick={() => openNote(recentNotes[0].id)}>
                            <Clock size={16} />
                            <span className="notes-action-card__title">{recentNotes[0].title}</span>
                            <span className="notes-action-card__time">{formatTimeAgo(recentNotes[0].updated_at)}</span>
                        </button>
                    )}
                </div>
            )}

            {/* Template Picker */}
            <AnimatePresence>
                {showTemplates && (
                    <motion.div
                        className="notes-templates"
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                    >
                        <div className="notes-templates__header">
                            <span>{t('notes.chooseTemplate')}</span>
                            <button onClick={() => setShowTemplates(false)}><X size={14} /></button>
                        </div>
                        <div className="notes-templates__grid">
                            {TEMPLATES.map(tmpl => (
                                <button
                                    key={tmpl.id}
                                    className="notes-template-card"
                                    onClick={() => handleCreate(tmpl.content)}
                                >
                                    <span className="notes-template-card__icon">{tmpl.icon}</span>
                                    <span className="notes-template-card__name">{t(tmpl.titleKey)}</span>
                                </button>
                            ))}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Favorites */}
            {!searchQuery && favoriteNotes.length > 0 && (
                <div className="notes-section">
                    <h2 className="notes-section__title">
                        <Star size={12} />
                        {t('notes.favorites')}
                    </h2>
                    <div className="notes-list">
                        {favoriteNotes.map(note => (
                            <NoteListItem
                                key={note.id}
                                note={note}
                                onOpen={openNote}
                                onDelete={handleDelete}
                                onToggleFav={toggleFavorite}
                                formatTimeAgo={formatTimeAgo}
                                t={t}
                            />
                        ))}
                    </div>
                </div>
            )}

            {/* All Notes */}
            <div className="notes-section notes-section--main">
                <h2 className="notes-section__title">
                    <FileText size={12} />
                    {searchQuery ? t('notes.searchResults') : t('notes.allNotes')}
                    <span className="notes-section__count">{filteredNotes.length}</span>
                </h2>
                {filteredNotes.length === 0 ? (
                    <div className="notes-empty">
                        <FileText size={32} strokeWidth={1} />
                        <p>{searchQuery ? t('notes.noResults') : t('notes.emptyState')}</p>
                    </div>
                ) : (
                    <div className="notes-list">
                        {filteredNotes.map(note => (
                            <NoteListItem
                                key={note.id}
                                note={note}
                                onOpen={openNote}
                                onDelete={handleDelete}
                                onToggleFav={toggleFavorite}
                                formatTimeAgo={formatTimeAgo}
                                t={t}
                            />
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

// ─── Note List Item ───

interface NoteListItemProps {
    note: { id: string; title: string; content: string; word_count: number; is_favorite: boolean; is_pinned: boolean; updated_at: number; tags: string[] };
    onOpen: (id: string) => void;
    onDelete: (id: string) => void;
    onToggleFav: (id: string) => void;
    formatTimeAgo: (ts: number) => string;
    t: (key: string) => string;
}

function NoteListItem({ note, onOpen, onDelete, onToggleFav, formatTimeAgo, t }: NoteListItemProps) {
    const preview = note.content.replace(/[#*`\-\[\]>]/g, '').trim().slice(0, 120);

    return (
        <motion.div
            className="note-item"
            layout
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            onClick={() => onOpen(note.id)}
        >
            <div className="note-item__body">
                <div className="note-item__title-row">
                    {note.is_pinned && <Pin size={10} className="note-item__pin" />}
                    <span className="note-item__title">{note.title}</span>
                </div>
                {preview && <p className="note-item__preview">{preview}</p>}
                <div className="note-item__meta">
                    <span>{formatTimeAgo(note.updated_at)}</span>
                    {note.word_count > 0 && <span>{note.word_count} {t('notes.words')}</span>}
                    {note.tags.map(tag => (
                        <span key={tag} className="note-item__tag">{tag}</span>
                    ))}
                </div>
            </div>
            <div className="note-item__actions" onClick={(e) => e.stopPropagation()}>
                <button
                    className={`note-item__action ${note.is_favorite ? 'note-item__action--active' : ''}`}
                    onClick={() => onToggleFav(note.id)}
                    title={t('notes.favorite')}
                >
                    <Star size={12} />
                </button>
                <button
                    className="note-item__action note-item__action--danger"
                    onClick={() => onDelete(note.id)}
                    title={t('notes.delete')}
                >
                    <Trash2 size={12} />
                </button>
            </div>
        </motion.div>
    );
}
