import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import type { Clip, ClipStats, ViewMode } from '../lib/types';

export type SortKey = 'newest' | 'oldest' | 'app' | 'type';
export type FilterKey = 'all' | 'text' | 'code' | 'link' | 'image' | 'file' | 'pinned' | 'favorite';

interface ClipStore {
  clips: Clip[];
  activeClip: Clip | null;
  isLoading: boolean;
  viewMode: ViewMode;
  clipCount: number;
  sortKey: SortKey;
  filterKey: FilterKey;

  loadClips: (options?: { limit?: number; offset?: number; content_type?: string }) => Promise<void>;
  searchClips: (query: string) => Promise<void>;
  setActiveClip: (clip: Clip | null) => void;
  setViewMode: (mode: ViewMode) => void;
  setSortKey: (key: SortKey) => void;
  setFilterKey: (key: FilterKey) => void;
  togglePin: (id: string) => Promise<void>;
  toggleFavorite: (id: string) => Promise<void>;
  togglePrivacy: (id: string) => Promise<void>;
  deleteClip: (id: string) => Promise<void>;
  updateTags: (id: string, tags: string[]) => Promise<void>;
  loadStats: () => Promise<ClipStats | null>;
  prependClip: (clip: Clip) => void;
  updateClipInList: (clip: Clip) => void;
  /** Get clips with current sort + filter applied */
  getDisplayClips: () => Clip[];
  /** Multi-select for clip insertion into Notes */
  selectedClipIds: Set<string>;
  toggleClipSelection: (id: string) => void;
  clearSelection: () => void;
}

export const useClipStore = create<ClipStore>((set, get) => ({
  clips: [],
  activeClip: null,
  isLoading: false,
  viewMode: 'matrix',
  clipCount: 0,
  sortKey: 'newest',
  filterKey: 'all',

  loadClips: async (options) => {
    set({ isLoading: true });
    try {
      // For content_type filters, pass to backend
      const filterKey = get().filterKey;
      const contentType = options?.content_type
        ?? (['text', 'code', 'link', 'image', 'file'].includes(filterKey) ? filterKey : null);

      const clips = await invoke<Clip[]>('get_clips', {
        limit: options?.limit ?? 200,
        offset: options?.offset ?? 0,
        contentType,
      });
      set({ clips, clipCount: clips.length, isLoading: false });
    } catch (error) {
      console.error('[clipStore] get_clips failed:', error);
      set({ clips: [], isLoading: false });
    }
  },

  searchClips: async (query) => {
    set({ isLoading: true });
    try {
      const clips = await invoke<Clip[]>('search_clips', { query, limit: 200 });
      set({ clips, clipCount: clips.length, isLoading: false });
    } catch (error) {
      console.error('[clipStore] search_clips failed:', error);
      set({ isLoading: false });
    }
  },

  setActiveClip: (clip) => set({ activeClip: clip }),

  setViewMode: (mode) => set({ viewMode: mode }),

  setSortKey: (key) => set({ sortKey: key }),

  setFilterKey: (key) => {
    set({ filterKey: key });
    // Reload clips to apply content_type filter at backend level
    setTimeout(() => get().loadClips(), 0);
  },

  togglePin: async (id) => {
    try {
      const updated = await invoke<Clip>('toggle_pin', { id });
      get().updateClipInList(updated);
      if (get().activeClip?.id === id) set({ activeClip: updated });
    } catch (error) {
      console.error('[clipStore] toggle_pin failed:', error);
    }
  },

  toggleFavorite: async (id) => {
    try {
      const updated = await invoke<Clip>('toggle_favorite', { id });
      get().updateClipInList(updated);
      if (get().activeClip?.id === id) set({ activeClip: updated });
    } catch (error) {
      console.error('[clipStore] toggle_favorite failed:', error);
    }
  },

  togglePrivacy: async (id) => {
    try {
      const updated = await invoke<Clip>('toggle_privacy', { id });
      get().updateClipInList(updated);
      if (get().activeClip?.id === id) set({ activeClip: updated });
    } catch (error) {
      console.error('[clipStore] toggle_privacy failed:', error);
    }
  },

  deleteClip: async (id) => {
    try {
      await invoke('delete_clip', { id });
      set((state) => ({
        clips: state.clips.filter((c) => c.id !== id),
        clipCount: state.clipCount - 1,
        activeClip: state.activeClip?.id === id ? null : state.activeClip,
      }));
    } catch (error) {
      console.error('[clipStore] delete_clip failed:', error);
    }
  },

  updateTags: async (id, tags) => {
    try {
      const updated = await invoke<Clip>('update_tags', { id, tags });
      get().updateClipInList(updated);
      if (get().activeClip?.id === id) set({ activeClip: updated });
    } catch (error) {
      console.error('[clipStore] update_tags failed:', error);
    }
  },

  loadStats: async () => {
    try {
      return await invoke<ClipStats>('get_stats', {});
    } catch (error) {
      console.error('[clipStore] get_stats failed:', error);
      return null;
    }
  },

  prependClip: (clip) => {
    set((state) => {
      if (state.clips.some((c) => c.content_hash === clip.content_hash)) {
        return state;
      }
      return {
        clips: [clip, ...state.clips],
        clipCount: state.clipCount + 1,
      };
    });
  },

  updateClipInList: (clip) => {
    set((state) => ({
      clips: state.clips.map((c) => (c.id === clip.id ? clip : c)),
    }));
  },

  getDisplayClips: () => {
    const { clips, sortKey, filterKey } = get();

    // Client-side filter for pinned/favorite
    let filtered = clips;
    if (filterKey === 'pinned') filtered = clips.filter((c) => c.pinned);
    if (filterKey === 'favorite') filtered = clips.filter((c) => c.favorited);

    // Sort
    const sorted = [...filtered];
    switch (sortKey) {
      case 'newest':
        sorted.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
        break;
      case 'oldest':
        sorted.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
        break;
      case 'app':
        sorted.sort((a, b) => (a.source_app ?? '').localeCompare(b.source_app ?? ''));
        break;
      case 'type':
        sorted.sort((a, b) => a.content_type.localeCompare(b.content_type));
        break;
    }

    return sorted;
  },

  selectedClipIds: new Set<string>(),
  toggleClipSelection: (id) => set((state) => {
    const next = new Set(state.selectedClipIds);
    if (next.has(id)) next.delete(id); else next.add(id);
    return { selectedClipIds: next };
  }),
  clearSelection: () => set({ selectedClipIds: new Set<string>() }),
}));

