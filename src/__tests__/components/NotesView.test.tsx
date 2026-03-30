import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NotesView } from '../../components/notes/NotesView';

const noteEditorLoads = vi.hoisted(() => ({ count: 0 }));

const noteStoreState = vi.hoisted(() => ({
  notes: [
    {
      id: 'note-1',
      title: 'Launch note',
      content: '<p>Body</p>',
      folder: null,
      tags: [],
      is_favorite: false,
      is_pinned: false,
      created_at: '2026-03-30T00:00:00Z',
      updated_at: '2026-03-30T00:00:00Z',
      word_count: 1,
      version_count: 0,
    },
  ],
  activeNote: null as null | { id: string },
  isLoading: false,
  searchQuery: '',
  setSearchQuery: vi.fn(),
  loadNotes: vi.fn().mockResolvedValue(undefined),
  createNote: vi.fn(),
  selectNote: vi.fn(),
  deselectNote: vi.fn(),
}));

vi.mock('../../store/noteStore', () => ({
  useNoteStore: (selector: (state: typeof noteStoreState) => unknown) => selector(noteStoreState),
}));

vi.mock('../../components/notes/NoteEditor', () => {
  noteEditorLoads.count += 1;
  return {
    NoteEditor: () => <div>note-editor</div>,
  };
});

describe('NotesView', () => {
  beforeEach(() => {
    noteEditorLoads.count = 0;
    noteStoreState.activeNote = null;
    noteStoreState.searchQuery = '';
    noteStoreState.loadNotes.mockClear();
    noteStoreState.createNote.mockClear();
    noteStoreState.selectNote.mockClear();
    noteStoreState.deselectNote.mockClear();
    noteStoreState.setSearchQuery.mockClear();
  });

  it('opens the notes list without eagerly loading the editor module', async () => {
    render(<NotesView />);

    await waitFor(() => {
      expect(noteStoreState.loadNotes).toHaveBeenCalledTimes(1);
    });

    expect(screen.getByText('Launch note')).toBeInTheDocument();
    expect(screen.queryByText('note-editor')).not.toBeInTheDocument();
    expect(noteEditorLoads.count).toBe(0);
  });

  it('loads the editor module only after a note is selected', async () => {
    const { rerender } = render(<NotesView />);

    noteStoreState.activeNote = { id: 'note-1' };
    rerender(<NotesView />);

    await waitFor(() => {
      expect(screen.getByText('note-editor')).toBeInTheDocument();
    });

    expect(noteEditorLoads.count).toBe(1);
  });
});
