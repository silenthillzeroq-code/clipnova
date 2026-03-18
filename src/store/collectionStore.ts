import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import type { CollectionInfo, Clip } from '../lib/types';

interface CollectionStore {
  collections: CollectionInfo[];
  activeCollection: CollectionInfo | null;
  collectionClips: Clip[];
  isLoading: boolean;

  loadCollections: () => Promise<void>;
  createCollection: (name: string, icon?: string) => Promise<void>;
  deleteCollection: (id: string) => Promise<void>;
  renameCollection: (id: string, name: string) => Promise<void>;
  updateIcon: (id: string, icon: string) => Promise<void>;
  selectCollection: (collection: CollectionInfo) => Promise<void>;
  deselectCollection: () => void;
  addClip: (collectionId: string, clipId: string) => Promise<void>;
  removeClip: (collectionId: string, clipId: string) => Promise<void>;
  addClips: (collectionId: string, clipIds: string[]) => Promise<void>;
}

export const useCollectionStore = create<CollectionStore>((set, get) => ({
  collections: [],
  activeCollection: null,
  collectionClips: [],
  isLoading: false,

  loadCollections: async () => {
    set({ isLoading: true });
    try {
      const collections = await invoke<CollectionInfo[]>('list_collections', {});
      set({ collections: collections || [], isLoading: false });
    } catch (error) {
      console.error('[collectionStore] list_collections failed:', error);
      set({ collections: [], isLoading: false });
    }
  },

  createCollection: async (name, icon) => {
    try {
      await invoke('create_collection', { name, icon: icon ?? null });
      // Reload to get full CollectionInfo with id
      await get().loadCollections();
    } catch (error) {
      console.error('[collectionStore] create_collection failed:', error);
    }
  },

  deleteCollection: async (id) => {
    try {
      await invoke('delete_collection', { id });
      set((state) => ({
        collections: state.collections.filter((c) => c.id !== id),
        activeCollection: state.activeCollection?.id === id ? null : state.activeCollection,
        collectionClips: state.activeCollection?.id === id ? [] : state.collectionClips,
      }));
    } catch (error) {
      console.error('[collectionStore] delete_collection failed:', error);
    }
  },

  renameCollection: async (id, name) => {
    try {
      await invoke('rename_collection', { id, name });
      set((state) => ({
        collections: state.collections.map((c) => (c.id === id ? { ...c, name } : c)),
        activeCollection: state.activeCollection?.id === id
          ? { ...state.activeCollection, name }
          : state.activeCollection,
      }));
    } catch (error) {
      console.error('[collectionStore] rename_collection failed:', error);
    }
  },

  updateIcon: async (id, icon) => {
    try {
      await invoke('update_collection_icon', { id, icon });
      set((state) => ({
        collections: state.collections.map((c) => (c.id === id ? { ...c, icon } : c)),
        activeCollection: state.activeCollection?.id === id
          ? { ...state.activeCollection, icon }
          : state.activeCollection,
      }));
    } catch (error) {
      console.error('[collectionStore] update_collection_icon failed:', error);
    }
  },

  selectCollection: async (collection) => {
    try {
      const clips = await invoke<Clip[]>('get_collection_clips', { collectionId: collection.id });
      set({
        activeCollection: collection,
        collectionClips: clips || [],
      });
    } catch (error) {
      console.error('[collectionStore] get_collection_clips failed:', error);
      set({ activeCollection: collection, collectionClips: [] });
    }
  },

  deselectCollection: () => set({ activeCollection: null, collectionClips: [] }),

  addClip: async (collectionId, clipId) => {
    try {
      await invoke('add_clip_to_collection', { collectionId, clipId });
      // Reload clips if this is the active collection
      const { activeCollection } = get();
      if (activeCollection?.id === collectionId) {
        const clips = await invoke<Clip[]>('get_collection_clips', { collectionId });
        set({ collectionClips: clips || [] });
      }
      // Update clip count
      await get().loadCollections();
    } catch (error) {
      console.error('[collectionStore] add_clip_to_collection failed:', error);
    }
  },

  removeClip: async (collectionId, clipId) => {
    try {
      await invoke('remove_clip_from_collection', { collectionId, clipId });
      set((state) => ({
        collectionClips: state.collectionClips.filter((c) => c.id !== clipId),
      }));
      // Update clip count
      await get().loadCollections();
    } catch (error) {
      console.error('[collectionStore] remove_clip_from_collection failed:', error);
    }
  },

  addClips: async (collectionId, clipIds) => {
    try {
      for (const clipId of clipIds) {
        await invoke('add_clip_to_collection', { collectionId, clipId });
      }
      // Reload
      const { activeCollection } = get();
      if (activeCollection?.id === collectionId) {
        const clips = await invoke<Clip[]>('get_collection_clips', { collectionId });
        set({ collectionClips: clips || [] });
      }
      await get().loadCollections();
    } catch (error) {
      console.error('[collectionStore] addClips failed:', error);
    }
  },
}));
