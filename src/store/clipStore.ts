import { create } from 'zustand';
import { listen, emit } from '@tauri-apps/api/event';
import type { Clip, ClipStats } from '../lib/types';
import * as api from '../lib/tauri';

interface ClipState {
    clips: Clip[];
    stats: ClipStats | null;
    loading: boolean;
    searchQuery: string;
    contentTypeFilter: string | null;
    selectedClipId: string | null;
    pendingEditImage: boolean;
    selectedIds: Set<string>;

    // Actions
    setSelectedClipId: (id: string | null) => void;
    setPendingEditImage: (flag: boolean) => void;
    toggleSelected: (id: string) => void;
    clearSelection: () => void;
    deleteSelected: () => Promise<void>;
    fetchClips: () => Promise<void>;
    fetchStats: () => Promise<void>;
    searchClips: (query: string) => Promise<void>;
    setContentTypeFilter: (type: string | null) => void;
    deleteClip: (id: string) => Promise<void>;
    togglePin: (id: string) => Promise<void>;
    toggleFavorite: (id: string) => Promise<void>;
    togglePrivacy: (id: string) => Promise<void>;
    updateTags: (id: string, tags: string[]) => Promise<void>;
    updateClipContent: (id: string, content: string) => Promise<void>;
    clearHistory: () => Promise<void>;
    addClip: (clip: Clip) => void;
}

export const useClipStore = create<ClipState>((set, get) => ({
    clips: [],
    stats: null,
    loading: false,
    searchQuery: '',
    contentTypeFilter: null,
    selectedClipId: null,
    pendingEditImage: false,
    selectedIds: new Set<string>(),

    setSelectedClipId: (id) => set({ selectedClipId: id }),
    setPendingEditImage: (flag) => set({ pendingEditImage: flag }),

    toggleSelected: (id) => set((state) => {
        const next = new Set(state.selectedIds);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return { selectedIds: next };
    }),

    clearSelection: () => set({ selectedIds: new Set() }),

    deleteSelected: async () => {
        const ids = Array.from(get().selectedIds);
        for (const id of ids) {
            try { await api.deleteClip(id); } catch { }
        }
        set((state) => ({
            clips: state.clips.filter(c => !state.selectedIds.has(c.id)),
            selectedIds: new Set(),
        }));
    },

    fetchClips: async () => {
        set({ loading: true });
        try {
            const clips = await api.getClips({
                limit: 200,
                content_type: get().contentTypeFilter || undefined,
            });
            set({ clips, loading: false });
        } catch (e) {
            console.error('[Clipnova] Failed to fetch clips:', e);
            set({ loading: false });
        }
    },

    fetchStats: async () => {
        try {
            const stats = await api.getStats();
            set({ stats });
        } catch (e) {
            console.error('[Clipnova] Failed to fetch stats:', e);
        }
    },

    searchClips: async (query) => {
        set({ searchQuery: query, loading: true });
        try {
            if (!query.trim()) {
                await get().fetchClips();
                return;
            }
            const clips = await api.searchClips(query);
            set({ clips, loading: false });
        } catch (e) {
            console.error('[Clipnova] Search failed:', e);
            set({ loading: false });
        }
    },

    setContentTypeFilter: (type) => {
        set({ contentTypeFilter: type });
        get().fetchClips();
    },

    deleteClip: async (id) => {
        try {
            await api.deleteClip(id);
            set(s => ({ clips: s.clips.filter(c => c.id !== id) }));
            emit('clip:deleted', { id }).catch(() => { });
        } catch (e) {
            console.error('[Clipnova] Delete failed:', e);
        }
    },

    togglePin: async (id) => {
        try {
            const updated = await api.togglePin(id);
            set(s => ({ clips: s.clips.map(c => c.id === id ? updated : c) }));
        } catch (e) {
            console.error('[Clipnova] Toggle pin failed:', e);
        }
    },

    toggleFavorite: async (id) => {
        try {
            const updated = await api.toggleFavorite(id);
            set(s => ({ clips: s.clips.map(c => c.id === id ? updated : c) }));
        } catch (e) {
            console.error('[Clipnova] Toggle favorite failed:', e);
        }
    },

    togglePrivacy: async (id) => {
        try {
            const updated = await api.togglePrivacy(id);
            set(s => ({ clips: s.clips.map(c => c.id === id ? updated : c) }));
        } catch (e) {
            console.error('[Clipnova] Toggle privacy failed:', e);
        }
    },

    updateTags: async (id, tags) => {
        try {
            const updated = await api.updateTags(id, tags);
            set(s => ({ clips: s.clips.map(c => c.id === id ? updated : c) }));
        } catch (e) {
            console.error('[Clipnova] Update tags failed:', e);
        }
    },

    updateClipContent: async (id, content) => {
        try {
            const updated = await api.updateClipContent(id, content);
            set(s => ({ clips: s.clips.map(c => c.id === id ? updated : c) }));
        } catch (e) {
            console.error('[Clipnova] Update content failed:', e);
        }
    },

    clearHistory: async () => {
        try {
            await api.clearHistory();
            set({ clips: [] });
        } catch (e) {
            console.error('[Clipnova] Clear history failed:', e);
        }
    },

    addClip: (clip) => {
        set(s => ({
            clips: [clip, ...s.clips.filter(c => c.id !== clip.id)],
        }));
        // Trigger toast notification
        if ((window as any).__clipnova_toast) {
            (window as any).__clipnova_toast(clip);
        }
    },
}));

// Listen for new clips from the Rust backend
let listenerSetUp = false;
export function setupClipListener() {
    if (listenerSetUp) return;
    listenerSetUp = true;

    listen<Clip>('clip:new', (event) => {
        useClipStore.getState().addClip(event.payload);
    });

    // When a URL is attached to a clip by the extension bridge, update it in the store
    listen<{ clip_id: string; url: string; title?: string }>('clip:url-attached', (event) => {
        const { clip_id, url, title } = event.payload;
        useClipStore.setState((state) => ({
            clips: state.clips.map(c =>
                c.id === clip_id
                    ? { ...c, source_url: url, source_title: title || c.source_title }
                    : c
            ),
        }));
    });
}
