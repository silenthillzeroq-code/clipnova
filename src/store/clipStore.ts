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
  /** Multi-select filter keys (user can check several at once) */
  filterKeys: Set<FilterKey>;
  /** Date range filter */
  dateFrom: string | null;
  dateTo: string | null;

  /** Map of clip ID → highlighted snippet HTML from FTS5 search */
  searchSnippets: Map<string, string>;
  searchQuery: string;

  loadClips: (options?: { limit?: number; offset?: number; content_type?: string }) => Promise<void>;
  searchClips: (query: string) => Promise<void>;
  searchClipsHighlighted: (query: string) => Promise<void>;
  clearSearchSnippets: () => void;
  setActiveClip: (clip: Clip | null) => void;
  setViewMode: (mode: ViewMode) => void;
  setSortKey: (key: SortKey) => void;
  setFilterKey: (key: FilterKey) => void;
  /** Toggle a filter key in multi-select mode */
  toggleFilterKey: (key: FilterKey) => void;
  /** Set date range filter */
  setDateRange: (from: string | null, to: string | null) => void;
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

/** Backend SearchResult = Clip + snippet field */
type SearchResult = Clip & { snippet: string | null };

export const useClipStore = create<ClipStore>((set, get) => ({
  clips: [],
  activeClip: null,
  isLoading: false,
  viewMode: 'matrix',
  clipCount: 0,
  sortKey: 'newest',
  filterKey: 'all',
  filterKeys: new Set<FilterKey>(['all']),
  dateFrom: null,
  dateTo: null,
  searchSnippets: new Map<string, string>(),
  searchQuery: '',

  loadClips: async (options) => {
    set({ isLoading: true, searchSnippets: new Map(), searchQuery: '' });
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
    set({ isLoading: true, searchQuery: query });
    try {
      // Use highlighted search to populate snippets too
      const results = await invoke<SearchResult[]>('search_clips_highlighted', { query, limit: 200 });
      const clips: Clip[] = results.map(({ snippet: _s, ...clip }) => clip as Clip);
      const snippets = new Map<string, string>();
      for (const r of results) {
        if (r.snippet) snippets.set(r.id, r.snippet);
      }
      set({ clips, clipCount: clips.length, isLoading: false, searchSnippets: snippets });
    } catch (error) {
      console.error('[clipStore] search_clips failed:', error);
      // Fallback to non-highlighted search
      try {
        const clips = await invoke<Clip[]>('search_clips', { query, limit: 200 });
        set({ clips, clipCount: clips.length, isLoading: false });
      } catch {
        set({ isLoading: false });
      }
    }
  },

  searchClipsHighlighted: async (query) => {
    set({ isLoading: true, searchQuery: query });
    try {
      const results = await invoke<SearchResult[]>('search_clips_highlighted', { query, limit: 200 });
      const clips: Clip[] = results.map(({ snippet: _s, ...clip }) => clip as Clip);
      const snippets = new Map<string, string>();
      for (const r of results) {
        if (r.snippet) snippets.set(r.id, r.snippet);
      }
      set({ clips, clipCount: clips.length, isLoading: false, searchSnippets: snippets });
    } catch (error) {
      console.error('[clipStore] search_clips_highlighted failed:', error);
      set({ isLoading: false });
    }
  },

  clearSearchSnippets: () => set({ searchSnippets: new Map(), searchQuery: '' }),

  setActiveClip: (clip) => set({ activeClip: clip }),

  setViewMode: (mode) => set({ viewMode: mode }),

  setSortKey: (key) => set({ sortKey: key }),

  setFilterKey: (key) => {
    set({ filterKey: key, filterKeys: new Set([key]) });
    // Reload clips to apply content_type filter at backend level
    setTimeout(() => get().loadClips(), 0);
  },

  toggleFilterKey: (key) => {
    const current = new Set(get().filterKeys);

    if (key === 'all') {
      // Clicking ALL resets everything
      set({ filterKey: 'all', filterKeys: new Set(['all']), dateFrom: null, dateTo: null });
      setTimeout(() => get().loadClips(), 0);
      return;
    }

    // Remove 'all' when toggling specific filters
    current.delete('all');

    if (current.has(key)) {
      current.delete(key);
      // If nothing left, go back to 'all'
      if (current.size === 0) {
        set({ filterKey: 'all', filterKeys: new Set(['all']) });
        setTimeout(() => get().loadClips(), 0);
        return;
      }
    } else {
      current.add(key);
    }

    // Set primary filterKey to first content_type filter for backend query
    const contentTypes: FilterKey[] = ['text', 'code', 'link', 'image', 'file'];
    const activeContentTypes = [...current].filter((k) => contentTypes.includes(k));
    const primaryFilter: FilterKey = activeContentTypes.length === 1 ? activeContentTypes[0] : 'all';

    set({ filterKey: primaryFilter, filterKeys: current });
    setTimeout(() => get().loadClips(), 0);
  },

  setDateRange: (from, to) => {
    set({ dateFrom: from, dateTo: to });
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
    console.log('[clipStore] deleteClip called with id:', id);
    try {
      await invoke('delete_clip', { id });
      console.log('[clipStore] delete_clip invoke succeeded for:', id);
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
    const { clips, sortKey, filterKeys, dateFrom, dateTo } = get();

    // Client-side multi-filter
    let filtered = clips;
    const hasAll = filterKeys.has('all');

    if (!hasAll) {
      const contentTypes = ['text', 'code', 'link', 'image', 'file'];
      const activeContentTypes = [...filterKeys].filter((k) => contentTypes.includes(k));
      const hasPinned = filterKeys.has('pinned');
      const hasFavorite = filterKeys.has('favorite');

      filtered = clips.filter((c) => {
        // Content type match (if any content type filters are active)
        const typeMatch = activeContentTypes.length === 0 || activeContentTypes.includes(c.content_type as FilterKey);
        // Pin/favorite match
        const pinMatch = !hasPinned || c.pinned;
        const favMatch = !hasFavorite || c.favorited;

        if (activeContentTypes.length > 0 && (hasPinned || hasFavorite)) {
          // Both type and status filters: type AND status
          return typeMatch && (pinMatch || favMatch);
        }
        if (activeContentTypes.length > 0) return typeMatch;
        if (hasPinned && hasFavorite) return c.pinned || c.favorited;
        if (hasPinned) return c.pinned;
        if (hasFavorite) return c.favorited;
        return true;
      });
    }

    // Date range filter
    if (dateFrom || dateTo) {
      const fromTime = dateFrom ? new Date(dateFrom).getTime() : 0;
      const toTime = dateTo ? new Date(dateTo + 'T23:59:59').getTime() : Infinity;
      filtered = filtered.filter((c) => {
        const t = new Date(c.created_at).getTime();
        return t >= fromTime && t <= toTime;
      });
    }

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

