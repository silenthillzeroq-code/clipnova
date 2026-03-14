import { create } from 'zustand';
import * as api from '../lib/tauri';
import type { Note, NoteVersion } from '../lib/tauri';

interface NotesState {
    notes: Note[];
    activeNote: Note | null;
    versions: NoteVersion[];
    notesOpen: boolean;
    loading: boolean;
    pendingInsertClip: import('../lib/types').Clip | null;

    // Actions
    setNotesOpen: (open: boolean) => void;
    toggleNotesOpen: () => void;
    setPendingInsertClip: (clip: import('../lib/types').Clip | null) => void;
    loadNotes: (folder?: string) => Promise<void>;
    openNote: (id: string) => Promise<void>;
    createNote: (title: string, folder?: string) => Promise<Note>;
    saveNote: (id: string, title: string, content: string, tags?: string[]) => Promise<void>;
    deleteNote: (id: string) => Promise<void>;
    toggleFavorite: (id: string) => Promise<void>;
    togglePinned: (id: string) => Promise<void>;
    closeNote: () => void;

    // Versioning
    saveVersion: (noteId: string, title: string, content: string, isAuto?: boolean) => Promise<void>;
    loadVersions: (noteId: string) => Promise<void>;
    restoreVersion: (noteId: string, versionId: string) => Promise<void>;
}

export const useNotesStore = create<NotesState>((set) => ({
    notes: [],
    activeNote: null,
    versions: [],
    notesOpen: false,
    loading: false,
    pendingInsertClip: null,

    setNotesOpen: (open) => set({ notesOpen: open }),
    toggleNotesOpen: () => set((s) => ({ notesOpen: !s.notesOpen })),
    setPendingInsertClip: (clip) => set({ pendingInsertClip: clip }),

    loadNotes: async (folder) => {
        set({ loading: true });
        try {
            const notes = await api.listNotes(folder);
            set({ notes, loading: false });
        } catch (e) {
            console.error('Failed to load notes:', e);
            set({ loading: false });
        }
    },

    openNote: async (id) => {
        try {
            const note = await api.getNote(id);
            set({ activeNote: note });
        } catch (e) {
            console.error('Failed to open note:', e);
        }
    },

    createNote: async (title, folder) => {
        const note = await api.createNote(title, folder);
        set((s) => ({ notes: [note, ...s.notes], activeNote: note }));
        return note;
    },

    saveNote: async (id, title, content, tags) => {
        await api.updateNote(id, title, content, tags);
        set((s) => ({
            activeNote: s.activeNote?.id === id
                ? { ...s.activeNote, title, content, tags: tags ?? s.activeNote.tags, word_count: content.split(/\s+/).filter(Boolean).length, updated_at: Date.now() }
                : s.activeNote,
            notes: s.notes.map((n) =>
                n.id === id
                    ? { ...n, title, word_count: content.split(/\s+/).filter(Boolean).length, updated_at: Date.now() }
                    : n
            ),
        }));
    },

    deleteNote: async (id) => {
        await api.deleteNote(id);
        set((s) => ({
            notes: s.notes.filter((n) => n.id !== id),
            activeNote: s.activeNote?.id === id ? null : s.activeNote,
            versions: s.activeNote?.id === id ? [] : s.versions,
        }));
    },

    toggleFavorite: async (id) => {
        const val = await api.toggleNoteFavorite(id);
        set((s) => ({
            notes: s.notes.map((n) => (n.id === id ? { ...n, is_favorite: val } : n)),
            activeNote: s.activeNote?.id === id ? { ...s.activeNote, is_favorite: val } : s.activeNote,
        }));
    },

    togglePinned: async (id) => {
        const val = await api.toggleNotePinned(id);
        set((s) => ({
            notes: s.notes.map((n) => (n.id === id ? { ...n, is_pinned: val } : n)),
            activeNote: s.activeNote?.id === id ? { ...s.activeNote, is_pinned: val } : s.activeNote,
        }));
    },

    closeNote: () => set({ activeNote: null, versions: [] }),

    saveVersion: async (noteId, title, content, isAuto) => {
        await api.saveNoteVersion(noteId, title, content, isAuto);
    },

    loadVersions: async (noteId) => {
        try {
            const versions = await api.listNoteVersions(noteId);
            set({ versions });
        } catch (e) {
            console.error('Failed to load versions:', e);
        }
    },

    restoreVersion: async (noteId, versionId) => {
        const note = await api.restoreNoteVersion(noteId, versionId);
        set((s) => ({
            activeNote: note,
            notes: s.notes.map((n) => (n.id === noteId ? { ...n, title: note.title, updated_at: note.updated_at } : n)),
        }));
    },
}));
