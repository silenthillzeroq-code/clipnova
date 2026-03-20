import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import type { Note, NoteVersion } from '../lib/types';

let latestSelectNoteRequest = 0;

interface NoteStore {
  notes: Note[];
  activeNote: Note | null;
  versions: NoteVersion[];
  isLoading: boolean;
  searchQuery: string;
  folderFilter: string | null;

  /** Callback registered by NoteEditor — inserts a clip into the active TipTap editor */
  editorInsertClip: ((clip: { id: string; content: string; content_type: string }) => Promise<void>) | null;

  loadNotes: (folder?: string) => Promise<void>;
  createNote: (title: string, folder?: string) => Promise<void>;
  selectNote: (id: string) => Promise<void>;
  updateNote: (id: string, title: string, content: string, tags?: string[]) => Promise<void>;
  deleteNote: (id: string) => Promise<void>;
  toggleFavorite: (id: string) => Promise<void>;
  togglePinned: (id: string) => Promise<void>;
  saveVersion: (noteId: string, title: string, content: string, isAuto: boolean) => Promise<void>;
  restoreVersion: (noteId: string, versionId: string) => Promise<void>;
  setSearchQuery: (q: string) => void;
  setFolderFilter: (folder: string | null) => void;
  deselectNote: () => void;
  registerEditorInsert: (fn: (clip: { id: string; content: string; content_type: string }) => Promise<void>) => void;
  unregisterEditorInsert: () => void;
}

/** Remove any null/undefined entries from notes array */
function cleanNotes(notes: Note[]): Note[] {
  return (notes || []).filter((n): n is Note => n != null && n.id != null);
}

function upsertNote(notes: Note[], updated: Note): Note[] {
  const existing = cleanNotes(notes);
  const hasMatch = existing.some((note) => note.id === updated.id);
  if (!hasMatch) {
    return [updated, ...existing];
  }
  return existing.map((note) => (note.id === updated.id ? updated : note));
}

export const useNoteStore = create<NoteStore>((set, get) => ({
  notes: [],
  activeNote: null,
  versions: [],
  isLoading: false,
  searchQuery: '',
  folderFilter: null,
  editorInsertClip: null,

  loadNotes: async (folder) => {
    set({ isLoading: true });
    try {
      const raw = await invoke<Note[]>('list_notes', { folder: folder ?? null });
      set({ notes: cleanNotes(raw), isLoading: false });
    } catch (error) {
      console.error('[noteStore] list_notes failed:', error);
      set({ notes: [], isLoading: false });
    }
  },

  createNote: async (title, folder) => {
    try {
      const note = await invoke<Note>('create_note', { title, folder: folder ?? null });
      if (!note || !note.id) return;
      set((state) => ({
        notes: [note, ...cleanNotes(state.notes)],
        activeNote: note,
        versions: [],
      }));
    } catch (error) {
      console.error('[noteStore] create_note failed:', error);
    }
  },

  selectNote: async (id) => {
    const requestId = ++latestSelectNoteRequest;
    const cachedNote = cleanNotes(get().notes).find((note) => note.id === id) ?? null;

    set((state) => ({
      activeNote: cachedNote,
      versions: state.activeNote?.id === id ? state.versions : [],
    }));

    const notePromise = invoke<Note>('get_note', { id })
      .then((note) => {
        if (!note || requestId !== latestSelectNoteRequest) return;
        set((state) => ({
          activeNote: note,
          notes: upsertNote(state.notes, note),
        }));
      })
      .catch((error) => {
        console.error('[noteStore] get_note failed:', error);
      });

    const versionsPromise = invoke<NoteVersion[]>('list_note_versions', { noteId: id })
      .then((versions) => {
        if (requestId !== latestSelectNoteRequest) return;
        set({ versions: versions || [] });
      })
      .catch((error) => {
        console.error('[noteStore] list_note_versions failed:', error);
        if (requestId === latestSelectNoteRequest) {
          set({ versions: [] });
        }
      });

    await Promise.allSettled([notePromise, versionsPromise]);
  },

  updateNote: async (id, title, content, tags) => {
    try {
      const updated = await invoke<Note>('update_note', { id, title, content, tags: tags ?? null });
      if (!updated) return;
      set((state) => ({
        activeNote: state.activeNote?.id === id ? updated : state.activeNote,
        notes: cleanNotes(state.notes).map((n) => (n.id === id ? updated : n)),
      }));
    } catch (error) {
      console.error('[noteStore] update_note failed:', error);
    }
  },

  deleteNote: async (id) => {
    try {
      await invoke('delete_note', { id });
      set((state) => ({
        notes: cleanNotes(state.notes).filter((n) => n.id !== id),
        activeNote: state.activeNote?.id === id ? null : state.activeNote,
        versions: state.activeNote?.id === id ? [] : state.versions,
      }));
    } catch (error) {
      console.error('[noteStore] delete_note failed:', error);
    }
  },

  toggleFavorite: async (id) => {
    try {
      const updated = await invoke<Note>('toggle_note_favorite', { id });
      if (!updated) return;
      set((state) => ({
        activeNote: state.activeNote?.id === id ? updated : state.activeNote,
        notes: cleanNotes(state.notes).map((n) => (n.id === id ? updated : n)),
      }));
    } catch (error) {
      console.error('[noteStore] toggle_note_favorite failed:', error);
    }
  },

  togglePinned: async (id) => {
    try {
      const updated = await invoke<Note>('toggle_note_pinned', { id });
      if (!updated) return;
      set((state) => ({
        activeNote: state.activeNote?.id === id ? updated : state.activeNote,
        notes: cleanNotes(state.notes).map((n) => (n.id === id ? updated : n)),
      }));
    } catch (error) {
      console.error('[noteStore] toggle_note_pinned failed:', error);
    }
  },

  saveVersion: async (noteId, title, content, isAuto) => {
    try {
      await invoke('save_note_version', {
        noteId,
        title,
        content,
        isAuto,
        maxVersions: 50,
      });
      const versions = await invoke<NoteVersion[]>('list_note_versions', { noteId });
      set({ versions: versions || [] });
    } catch (error) {
      console.error('[noteStore] save_note_version failed:', error);
    }
  },

  restoreVersion: async (noteId, versionId) => {
    try {
      const restored = await invoke<Note>('restore_note_version', { noteId, versionId });
      if (!restored) return;
      const versions = await invoke<NoteVersion[]>('list_note_versions', { noteId });
      set((state) => ({
        activeNote: restored,
        versions: versions || [],
        notes: cleanNotes(state.notes).map((n) => (n.id === noteId ? restored : n)),
      }));
    } catch (error) {
      console.error('[noteStore] restore_note_version failed:', error);
    }
  },

  setSearchQuery: (q) => set({ searchQuery: q }),

  setFolderFilter: (folder) => set({ folderFilter: folder }),

  deselectNote: () => set({ activeNote: null, versions: [] }),

  registerEditorInsert: (fn) => set({ editorInsertClip: fn }),
  unregisterEditorInsert: () => set({ editorInsertClip: null }),
}));
