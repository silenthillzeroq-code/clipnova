import { useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { IconPlus, IconSearch, IconStar, IconPin } from '../common/BrutalIcons';
import { useNoteStore } from '../../store/noteStore';
import './NoteList.css';

export function NoteList() {
  const { t } = useTranslation();

  const notes = useNoteStore((s) => s.notes);
  const activeNote = useNoteStore((s) => s.activeNote);
  const searchQuery = useNoteStore((s) => s.searchQuery);
  const setSearchQuery = useNoteStore((s) => s.setSearchQuery);
  const createNote = useNoteStore((s) => s.createNote);
  const selectNote = useNoteStore((s) => s.selectNote);

  const filteredNotes = useMemo(() => {
    let result = [...notes];

    // Filter by search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter((n) => n.title.toLowerCase().includes(q));
    }

    // Sort: pinned first, then by updated_at desc
    result.sort((a, b) => {
      if (a.is_pinned && !b.is_pinned) return -1;
      if (!a.is_pinned && b.is_pinned) return 1;
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });

    return result;
  }, [notes, searchQuery]);

  const handleCreateNote = useCallback(() => {
    createNote(t('notes.untitled'));
  }, [createNote, t]);

  const handleSelectNote = useCallback(
    (id: string) => {
      selectNote(id);
    },
    [selectNote],
  );

  const formatDate = (dateStr: string): string => {
    try {
      const d = new Date(dateStr);
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const mo = String(d.getMonth() + 1).padStart(2, '0');
      return `${dd}.${mo} ${hh}:${mm}`;
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="cn-note-list">
      {/* ── Header ──────────────────────────── */}
      <div className="cn-note-list__header">
        <span className="cn-note-list__title">{t('notes.title')}</span>
        <button
          className="cn-note-list__new-btn"
          onClick={handleCreateNote}
          title={t('notes.new_note')}
        >
          <IconPlus size={14} />
          <span>{t('actions.new')}</span>
        </button>
      </div>

      {/* ── Search ──────────────────────────── */}
      <div className="cn-note-list__search">
        <input
          className="cn-note-list__search-input"
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={t('notes.search_placeholder')}
        />
      </div>

      {/* ── Section label ───────────────────── */}
      <div className="cn-note-list__section-label">
        {t('notes.all_notes')}
      </div>

      {/* ── Notes list ──────────────────────── */}
      <div className="cn-note-list__items">
        {filteredNotes.length === 0 ? (
          <div className="cn-note-list__empty">
            <IconSearch size={24} />
            <span>{t('notes.no_notes')}</span>
          </div>
        ) : (
          filteredNotes.map((note) => (
            <div
              key={note.id}
              className={`cn-note-item${activeNote?.id === note.id ? ' cn-note-item--active' : ''}`}
              onClick={() => handleSelectNote(note.id)}
            >
              <div className="cn-note-item-visual">
                <div className="cn-note-item__top-row">
                  <span className="cn-note-item__title">
                    {note.title || t('notes.untitled')}
                  </span>
                  <div className="cn-note-item__indicators">
                    {note.is_favorite && (
                      <IconStar size={12} className="cn-note-item__indicator-icon" />
                    )}
                    {note.is_pinned && (
                      <IconPin size={12} className="cn-note-item__indicator-icon" />
                    )}
                  </div>
                </div>
                <div className="cn-note-item__bottom-row">
                  <span className="cn-note-item__date">
                    {formatDate(note.updated_at)}
                  </span>
                  <span className="cn-note-item__word-count">
                    {note.word_count} {t('notes.words')}
                  </span>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
