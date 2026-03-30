// NotesView.tsx — Single-panel Notes: Grid ↔ Editor with Error Boundary
import { useEffect, useMemo, useCallback, useState, Component, lazy, Suspense } from 'react';
import type { ReactNode, ErrorInfo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  IconPlus, IconSearch, IconStar, IconPin, IconNotes as IconFileText,
  IconClock, IconChevronRight, IconWarning,
} from '../common/BrutalIcons';
import { useNoteStore } from '../../store/noteStore';
import './NotesView.css';

const LazyNoteEditor = lazy(async () => {
  const module = await import('./NoteEditor');
  return { default: module.NoteEditor };
});

/* ── Error Boundary ── */
interface EBProps {
  children: ReactNode;
  onReset: () => void;
  title: string;
  actionLabel: string;
  unknownError: string;
}
interface EBState { hasError: boolean; error: string; }

class EditorErrorBoundary extends Component<EBProps, EBState> {
  constructor(props: EBProps) {
    super(props);
    this.state = { hasError: false, error: '' };
  }

  static getDerivedStateFromError(error: Error): EBState {
    return { hasError: true, error: error.message || '' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[NoteEditor] Crash caught by ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="cn-notes-view" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '12px', padding: '40px' }}>
          <IconWarning size={48} strokeWidth={1} style={{ color: 'var(--accent-1)' }} />
          <span style={{ fontFamily: 'var(--font-condensed)', fontWeight: 900, fontSize: '16px', textTransform: 'uppercase', color: 'var(--text-main)' }}>
            {this.props.title}
          </span>
          <span style={{ fontFamily: 'var(--font-data)', fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center', maxWidth: '300px' }}>
            {this.state.error || this.props.unknownError}
          </span>
          <button
            onClick={() => { this.setState({ hasError: false, error: '' }); this.props.onReset(); }}
            style={{
              padding: '8px 20px',
              background: 'var(--accent-1)',
              color: 'var(--accent-1-text)',
              border: '2px solid var(--accent-1-text)',
              cursor: 'pointer',
              fontFamily: 'var(--font-ui)',
              fontWeight: 700,
              fontSize: '12px',
              textTransform: 'uppercase',
            }}
          >
            {this.props.actionLabel}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

/* ── NotesView ── */
export function NotesView() {
  const { t } = useTranslation();
  const notes = useNoteStore((s) => s.notes);
  const activeNote = useNoteStore((s) => s.activeNote);
  const isLoading = useNoteStore((s) => s.isLoading);
  const searchQuery = useNoteStore((s) => s.searchQuery);
  const setSearchQuery = useNoteStore((s) => s.setSearchQuery);
  const loadNotes = useNoteStore((s) => s.loadNotes);
  const createNote = useNoteStore((s) => s.createNote);
  const selectNote = useNoteStore((s) => s.selectNote);
  const deselectNote = useNoteStore((s) => s.deselectNote);

  const [showSearch, setShowSearch] = useState(false);

  useEffect(() => { loadNotes(); }, [loadNotes]);

  const filteredNotes = useMemo(() => {
    let result = (notes || []).filter((n): n is NonNullable<typeof n> => n != null && n.id != null);
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter((n) =>
        (n.title || '').toLowerCase().includes(q) || (n.content || '').toLowerCase().includes(q)
      );
    }
    result.sort((a, b) => {
      if (a.is_pinned && !b.is_pinned) return -1;
      if (!a.is_pinned && b.is_pinned) return 1;
      const dateA = a.updated_at ? new Date(a.updated_at).getTime() : 0;
      const dateB = b.updated_at ? new Date(b.updated_at).getTime() : 0;
      return dateB - dateA;
    });
    return result;
  }, [notes, searchQuery]);

  const safeCount = (notes || []).filter((n) => n != null && n.id != null).length;

  const handleCreate = useCallback(() => {
    createNote(t('notes.untitled', 'UNTITLED'));
  }, [createNote, t]);

  const formatDate = (dateStr: string): string => {
    try {
      if (!dateStr) return '';
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      const dd = String(d.getDate()).padStart(2, '0');
      const mo = String(d.getMonth() + 1).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      return `${dd}.${mo} ${hh}:${mm}`;
    } catch { return dateStr || ''; }
  };

  const getPreview = (content: string): string => {
    try {
      const plain = (content || '').replace(/<[^>]+>/g, '').trim();
      return plain.length > 120 ? plain.slice(0, 120) + '…' : plain || t('notes.empty_note', 'Empty note');
    } catch { return t('notes.empty_note', 'Empty note'); }
  };

  /* Editor mode — wrapped in ErrorBoundary */
  if (activeNote) {
    return (
      <EditorErrorBoundary
        onReset={deselectNote}
        title={t('notes.editor_error', 'EDITOR ERROR')}
        actionLabel={t('notes.back_to_notes', 'BACK TO NOTES')}
        unknownError={t('notes.unknown_error', 'Unknown error')}
      >
        <Suspense fallback={<div className="cn-notes-view__editor-loading">{t('status.loading', 'LOADING...')}</div>}>
          <LazyNoteEditor />
        </Suspense>
      </EditorErrorBoundary>
    );
  }

  /* Grid mode */
  return (
    <div className="cn-notes-view">
      <div className="cn-notes-view__header">
        <span className="cn-notes-view__title">{t('labels.notes')}</span>
        <span className="cn-notes-view__count">■ {safeCount}</span>
        <div className="cn-notes-view__header-actions">
          <button
            className="cn-notes-view__icon-btn"
            onClick={() => setShowSearch(!showSearch)}
            title={t('tooltips.search')}
          >
            <IconSearch size={14} />
          </button>
          <button className="cn-notes-view__new-btn" onClick={handleCreate} title={t('tooltips.new_note')}>
            <IconPlus size={14} />
            <span>{t('actions.new_note')}</span>
          </button>
        </div>
      </div>

      {showSearch && (
        <div className="cn-notes-view__search-bar">
          <IconSearch size={13} />
          <input
            className="cn-notes-view__search-input"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`${t('actions.search')}...`}
            autoFocus
          />
        </div>
      )}

      <div className="cn-notes-view__grid">
        {isLoading ? (
          <div className="cn-notes-view__loading">{t('status.loading', 'LOADING...')}</div>
        ) : filteredNotes.length === 0 ? (
          <div className="cn-notes-view__empty">
            <IconFileText size={48} strokeWidth={1} />
            <span className="cn-notes-view__empty-title">
              {safeCount === 0 ? t('notes.no_notes', 'NO NOTES YET') : t('notes.no_matches', 'NO MATCHES')}
            </span>
            <span className="cn-notes-view__empty-hint">
              {safeCount === 0 ? t('notes.create_first', 'CREATE YOUR FIRST NOTE') : t('notes.try_different_search', 'TRY DIFFERENT SEARCH')}
            </span>
            {safeCount === 0 && (
              <button className="cn-notes-view__create-big-btn" onClick={handleCreate}>
                <IconPlus size={20} />
                <span>{t("actions.create_note", "CREATE NOTE")}</span>
              </button>
            )}
          </div>
        ) : (
          filteredNotes.map((note) => (
            <div
              key={note.id}
              className="cn-notes-view__card"
              onClick={() => selectNote(note.id)}
            >
              <div className="cn-notes-view__card-header">
                <span className="cn-notes-view__card-title">{note.title || t('notes.untitled', 'UNTITLED')}</span>
                <IconChevronRight size={14} className="cn-notes-view__card-arrow" />
              </div>
              <div className="cn-notes-view__card-preview">{getPreview(note.content || '')}</div>
              <div className="cn-notes-view__card-footer">
                <div className="cn-notes-view__card-date">
                  <IconClock size={11} />
                  <span>{formatDate(note.updated_at || '')}</span>
                </div>
                <div className="cn-notes-view__card-meta">
                  {(note.word_count || 0) > 0 && (
                    <span className="cn-notes-view__card-words">
                      {t('notes.word_count_compact', { count: note.word_count, defaultValue: `${note.word_count}w` })}
                    </span>
                  )}
                  {note.is_favorite && <IconStar size={11} />}
                  {note.is_pinned && <IconPin size={11} />}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
