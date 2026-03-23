import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { useNoteStore } from '../../store/noteStore';
import type { Note, NoteVersion } from '../../lib/types';

function makeNote(overrides: Partial<Note> = {}): Note {
  return {
    id: 'note-1',
    title: 'Untitled',
    content: '<p>Preview</p>',
    folder: null,
    tags: [],
    privacy_flag: false,
    source_clip_ids: [],
    is_favorite: false,
    is_pinned: false,
    word_count: 1,
    created_at: '2026-03-20T10:00:00Z',
    updated_at: '2026-03-20T10:00:00Z',
    ...overrides,
  };
}

function makeVersion(overrides: Partial<NoteVersion> = {}): NoteVersion {
  return {
    id: 'version-1',
    note_id: 'note-1',
    title: 'Untitled',
    content: '<p>Preview</p>',
    privacy_flag: false,
    source_clip_ids: [],
    is_auto: false,
    created_at: '2026-03-20T10:00:00Z',
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('noteStore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useNoteStore.setState({
      notes: [],
      activeNote: null,
      versions: [],
      isLoading: false,
      searchQuery: '',
      folderFilter: null,
      editorInsertClip: null,
    });
  });

  it('opens the cached note immediately while full note and versions load in background', async () => {
    const cachedNote = makeNote({ id: 'note-1', content: '<p>Preview content</p>' });
    const fullNote = makeNote({ id: 'note-1', content: '<p>Full content</p>', word_count: 2 });
    const versions = [makeVersion({ id: 'version-1', note_id: 'note-1' })];
    const noteRequest = deferred<Note>();
    const versionsRequest = deferred<NoteVersion[]>();

    useNoteStore.setState({ notes: [cachedNote] });

    vi.mocked(invoke).mockImplementation((command: string) => {
      if (command === 'get_note') return noteRequest.promise as Promise<Note>;
      if (command === 'list_note_versions') return versionsRequest.promise as Promise<NoteVersion[]>;
      return Promise.reject(new Error(`Unexpected command: ${command}`));
    });

    const selectionPromise = useNoteStore.getState().selectNote('note-1');

    expect(useNoteStore.getState().activeNote).toEqual(cachedNote);
    expect(useNoteStore.getState().versions).toEqual([]);

    noteRequest.resolve(fullNote);
    versionsRequest.resolve(versions);
    await selectionPromise;

    expect(useNoteStore.getState().activeNote).toEqual(fullNote);
    expect(useNoteStore.getState().versions).toEqual(versions);
    expect(useNoteStore.getState().notes[0]).toEqual(fullNote);
  });

  it('ignores stale async responses when the user switches to another note first', async () => {
    const firstCached = makeNote({ id: 'note-a', title: 'A', content: '<p>A preview</p>' });
    const secondCached = makeNote({ id: 'note-b', title: 'B', content: '<p>B preview</p>' });
    const firstNoteRequest = deferred<Note>();
    const firstVersionsRequest = deferred<NoteVersion[]>();
    const secondNoteRequest = deferred<Note>();
    const secondVersionsRequest = deferred<NoteVersion[]>();

    useNoteStore.setState({ notes: [firstCached, secondCached] });

    vi.mocked(invoke).mockImplementation((command: string, args?: unknown) => {
      const params = (args && typeof args === 'object' && !Array.isArray(args))
        ? args as Record<string, unknown>
        : undefined;
      const id = params?.id ?? params?.noteId;
      if (command === 'get_note' && id === 'note-a') return firstNoteRequest.promise as Promise<Note>;
      if (command === 'list_note_versions' && id === 'note-a') return firstVersionsRequest.promise as Promise<NoteVersion[]>;
      if (command === 'get_note' && id === 'note-b') return secondNoteRequest.promise as Promise<Note>;
      if (command === 'list_note_versions' && id === 'note-b') return secondVersionsRequest.promise as Promise<NoteVersion[]>;
      return Promise.reject(new Error(`Unexpected command: ${command} (${String(id)})`));
    });

    const firstSelection = useNoteStore.getState().selectNote('note-a');
    expect(useNoteStore.getState().activeNote?.id).toBe('note-a');

    const secondSelection = useNoteStore.getState().selectNote('note-b');
    expect(useNoteStore.getState().activeNote?.id).toBe('note-b');

    secondNoteRequest.resolve(makeNote({ id: 'note-b', title: 'B full', content: '<p>B full</p>' }));
    secondVersionsRequest.resolve([makeVersion({ id: 'version-b', note_id: 'note-b' })]);
    await secondSelection;

    firstNoteRequest.resolve(makeNote({ id: 'note-a', title: 'A full', content: '<p>A full</p>' }));
    firstVersionsRequest.resolve([makeVersion({ id: 'version-a', note_id: 'note-a' })]);
    await firstSelection;

    expect(useNoteStore.getState().activeNote?.id).toBe('note-b');
    expect(useNoteStore.getState().activeNote?.title).toBe('B full');
    expect(useNoteStore.getState().versions.map((version) => version.id)).toEqual(['version-b']);
  });

  it('restores a saved version and syncs active note, list entry, and version list', async () => {
    const cachedNote = makeNote({ id: 'note-1', title: 'Current', content: '<p>Current</p>' });
    const restoredNote = makeNote({ id: 'note-1', title: 'Restored', content: '<p>Restored</p>' });
    const versions = [
      makeVersion({ id: 'version-2', note_id: 'note-1', title: 'Restored', content: '<p>Restored</p>' }),
      makeVersion({ id: 'version-1', note_id: 'note-1', title: 'Current', content: '<p>Current</p>' }),
    ];

    useNoteStore.setState({
      notes: [cachedNote],
      activeNote: cachedNote,
      versions: [makeVersion({ id: 'version-1', note_id: 'note-1' })],
    });

    vi.mocked(invoke).mockImplementation((command: string) => {
      if (command === 'restore_note_version') return Promise.resolve(restoredNote) as Promise<Note>;
      if (command === 'list_note_versions') return Promise.resolve(versions) as Promise<NoteVersion[]>;
      return Promise.reject(new Error(`Unexpected command: ${command}`));
    });

    await useNoteStore.getState().restoreVersion('note-1', 'version-2');

    expect(useNoteStore.getState().activeNote).toEqual(restoredNote);
    expect(useNoteStore.getState().versions).toEqual(versions);
    expect(useNoteStore.getState().notes[0]).toEqual(restoredNote);
  });
});
