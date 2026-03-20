import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import type { ComposeDocument, ComposeBlock, ComposeConnection, ComposeSnapshot } from '../lib/types';

interface ComposeStore {
  documents: ComposeDocument[];
  activeDocument: ComposeDocument | null;
  blocks: ComposeBlock[];
  connections: ComposeConnection[];
  snapshots: ComposeSnapshot[];
  selectedBlockId: string | null;
  connectMode: boolean;
  connectFromId: string | null;
  isLoading: boolean;
  expandBlockId: string | null;

  // Undo/Redo
  undoStack: ComposeBlock[][];
  redoStack: ComposeBlock[][];

  // Canvas state
  viewMode: 'canvas' | 'list';
  zoom: number;
  panOffset: { x: number; y: number };
  snapToGrid: boolean;

  // Document CRUD
  loadDocuments: () => Promise<void>;
  createDocument: (title: string, template?: string) => Promise<void>;
  selectDocument: (id: string) => Promise<void>;
  deselectDocument: () => void;
  deleteDocument: (id: string) => Promise<void>;
  renameDocument: (id: string, title: string) => Promise<void>;

  // Block CRUD
  addBlock: (documentId: string, blockType: string, content: string | null, x: number, y: number, sourceClipId?: string) => Promise<void>;
  updateBlock: (block: ComposeBlock) => Promise<void>;
  updateBlockPosition: (blockId: string, x: number, y: number) => void;
  deleteBlock: (blockId: string) => Promise<void>;
  selectBlock: (blockId: string | null) => void;

  // Connections
  toggleConnectMode: () => void;
  handleBlockClickForConnect: (blockId: string) => Promise<void>;
  deleteConnection: (connectionId: string) => Promise<void>;

  // Snapshots
  createSnapshot: (name: string) => Promise<void>;
  deleteSnapshot: (snapshotId: string) => Promise<void>;
  restoreSnapshot: (snapshotId: string) => Promise<void>;

  // Connection update
  updateConnection: (conn: ComposeConnection) => Promise<void>;

  // Canvas actions
  setViewMode: (mode: 'canvas' | 'list') => void;
  setZoom: (zoom: number) => void;
  setPanOffset: (offset: { x: number; y: number }) => void;
  toggleSnapToGrid: () => void;
  setExpandBlockId: (id: string | null) => void;

  // Undo/Redo
  pushUndo: () => void;
  undo: () => void;
  redo: () => void;

  // Groups
  groupBlocks: (blockIds: string[], groupId: string) => void;
  ungroupBlocks: (groupId: string) => void;

  // Merge
  mergeBlocks: (sourceId: string, targetId: string) => Promise<void>;

  // Pin clip to block
  pinClipToBlock: (blockId: string, clipId: string) => void;
}

const blockPersistTimers = new Map<string, ReturnType<typeof setTimeout>>();

function cloneBlocks(blocks: ComposeBlock[]): ComposeBlock[] {
  return blocks.map((block) => ({ ...block }));
}

async function persistComposeBlock(block: ComposeBlock): Promise<void> {
  try {
    await invoke('update_compose_block', { block });
  } catch (error) {
    console.error('[composeStore] update_compose_block failed:', error);
  }
}

async function persistComposeBlocks(blocks: ComposeBlock[]): Promise<void> {
  if (blocks.length === 0) return;
  await Promise.all(blocks.map((block) => persistComposeBlock(block)));
}

function scheduleComposeBlockPersist(
  getState: () => Pick<ComposeStore, 'blocks'>,
  blockId: string,
  delay = 120,
): void {
  const existingTimer = blockPersistTimers.get(blockId);
  if (existingTimer) {
    clearTimeout(existingTimer);
  }

  const timer = setTimeout(() => {
    blockPersistTimers.delete(blockId);
    const latestBlock = getState().blocks.find((block) => block.id === blockId);
    if (!latestBlock) return;
    void persistComposeBlock(latestBlock);
  }, delay);

  blockPersistTimers.set(blockId, timer);
}

export const useComposeStore = create<ComposeStore>((set, get) => ({
  documents: [],
  activeDocument: null,
  blocks: [],
  connections: [],
  snapshots: [],
  selectedBlockId: null,
  connectMode: false,
  connectFromId: null,
  isLoading: false,

  undoStack: [],
  redoStack: [],

  // Canvas state
  viewMode: 'canvas',
  zoom: 1,
  panOffset: { x: 0, y: 0 },
  snapToGrid: false,
  expandBlockId: null,

  loadDocuments: async () => {
    set({ isLoading: true });
    try {
      const documents = await invoke<ComposeDocument[]>('list_compose_documents', {});
      set({ documents, isLoading: false });
    } catch (error) {
      console.error('[composeStore] list_compose_documents failed:', error);
      set({ documents: [], isLoading: false });
    }
  },

  createDocument: async (title, template) => {
    try {
      const doc = await invoke<ComposeDocument>('create_compose_document', { title, template });
      set((state) => ({
        documents: [doc, ...state.documents],
        activeDocument: doc,
        blocks: [],
        connections: [],
        snapshots: [],
        selectedBlockId: null,
      }));
    } catch (error) {
      console.error('[composeStore] create_compose_document failed:', error);
    }
  },

  selectDocument: async (id) => {
    try {
      const [doc, blocks, connections, snapshots] = await Promise.all([
        invoke<ComposeDocument>('get_compose_document', { id }),
        invoke<ComposeBlock[]>('get_compose_blocks', { documentId: id }),
        invoke<ComposeConnection[]>('get_compose_connections', { documentId: id }),
        invoke<ComposeSnapshot[]>('list_compose_snapshots', { documentId: id }),
      ]);
      set({
        activeDocument: doc,
        blocks,
        connections,
        snapshots,
        selectedBlockId: null,
        connectMode: false,
        connectFromId: null,
      });
    } catch (error) {
      console.error('[composeStore] selectDocument failed:', error);
    }
  },

  deleteDocument: async (id) => {
    try {
      await invoke('delete_compose_document', { id });
      set((state) => ({
        documents: state.documents.filter((d) => d.id !== id),
        activeDocument: state.activeDocument?.id === id ? null : state.activeDocument,
        blocks: state.activeDocument?.id === id ? [] : state.blocks,
        connections: state.activeDocument?.id === id ? [] : state.connections,
        snapshots: state.activeDocument?.id === id ? [] : state.snapshots,
      }));
    } catch (error) {
      console.error('[composeStore] delete_compose_document failed:', error);
    }
  },

  addBlock: async (documentId, blockType, content, x, y, sourceClipId) => {
    try {
      const block = await invoke<ComposeBlock>('add_compose_block', {
        documentId,
        blockType,
        content,
        x,
        y,
        width: 220,
        height: 120,
        sourceClipId: sourceClipId ?? null,
      });
      set((state) => ({
        blocks: [...state.blocks, block],
        selectedBlockId: block.id,
      }));
    } catch (error) {
      console.error('[composeStore] add_compose_block failed:', error);
    }
  },

  updateBlock: async (block) => {
    set((state) => ({
      blocks: state.blocks.map((b) => (b.id === block.id ? block : b)),
    }));
    await persistComposeBlock(block);
  },

  deleteBlock: async (blockId) => {
    try {
      await invoke('delete_compose_block', { blockId });
      set((state) => ({
        blocks: state.blocks.filter((b) => b.id !== blockId),
        connections: state.connections.filter(
          (c) => c.from_block_id !== blockId && c.to_block_id !== blockId,
        ),
        selectedBlockId: state.selectedBlockId === blockId ? null : state.selectedBlockId,
      }));
    } catch (error) {
      console.error('[composeStore] delete_compose_block failed:', error);
    }
  },

  selectBlock: (blockId) => set({ selectedBlockId: blockId }),

  toggleConnectMode: () =>
    set((state) => ({
      connectMode: !state.connectMode,
      connectFromId: null,
    })),

  handleBlockClickForConnect: async (blockId) => {
    const { connectFromId, activeDocument } = get();
    if (!activeDocument) return;

    if (!connectFromId) {
      set({ connectFromId: blockId });
      return;
    }

    if (connectFromId === blockId) {
      set({ connectFromId: null });
      return;
    }

    // Create connection
    try {
      await invoke('add_compose_connection', {
        documentId: activeDocument.id,
        fromBlockId: connectFromId,
        toBlockId: blockId,
      });
      const connections = await invoke<ComposeConnection[]>('get_compose_connections', {
        documentId: activeDocument.id,
      });
      set({
        connections,
        connectFromId: null,
        connectMode: false,
      });
    } catch (error) {
      console.error('[composeStore] add_compose_connection failed:', error);
      set({ connectFromId: null });
    }
  },

  deleteConnection: async (connectionId) => {
    try {
      await invoke('delete_compose_connection', { connectionId });
      set((state) => ({
        connections: state.connections.filter((c) => c.id !== connectionId),
      }));
    } catch (error) {
      console.error('[composeStore] delete_compose_connection failed:', error);
    }
  },

  createSnapshot: async (name) => {
    const { activeDocument, blocks, connections } = get();
    if (!activeDocument) return;

    try {
      await invoke('create_compose_snapshot', {
        documentId: activeDocument.id,
        name,
        blocksJson: JSON.stringify(blocks),
        connectionsJson: JSON.stringify(connections),
      });
      const snapshots = await invoke<ComposeSnapshot[]>('list_compose_snapshots', {
        documentId: activeDocument.id,
      });
      set({ snapshots });
    } catch (error) {
      console.error('[composeStore] create_compose_snapshot failed:', error);
    }
  },

  deleteSnapshot: async (snapshotId) => {
    try {
      await invoke('delete_compose_snapshot', { snapshotId });
      set((state) => ({
        snapshots: state.snapshots.filter((s) => s.id !== snapshotId),
      }));
    } catch (error) {
      console.error('[composeStore] delete_compose_snapshot failed:', error);
    }
  },

  restoreSnapshot: async (snapshotId) => {
    const { activeDocument, snapshots } = get();
    if (!activeDocument) return;
    const snap = snapshots.find((s) => s.id === snapshotId);
    if (!snap) return;

    try {
      const parsedBlocks: ComposeBlock[] = JSON.parse(snap.blocks_json || '[]');

      // Re-fetch from backend to get the current actual state
      const freshBlocks = await invoke<ComposeBlock[]>('get_compose_blocks', { documentId: activeDocument.id });

      // Update each block position/content from snapshot
      for (const snapBlock of parsedBlocks) {
        const existing = freshBlocks.find((b) => b.id === snapBlock.id);
        if (existing) {
          await invoke('update_compose_block', { block: { ...existing, ...snapBlock } });
        }
      }

      // Re-fetch final state
      const [finalBlocks, finalConns] = await Promise.all([
        invoke<ComposeBlock[]>('get_compose_blocks', { documentId: activeDocument.id }),
        invoke<ComposeConnection[]>('get_compose_connections', { documentId: activeDocument.id }),
      ]);
      set({ blocks: finalBlocks, connections: finalConns });
    } catch (error) {
      console.error('[composeStore] restoreSnapshot failed:', error);
    }
  },

  updateConnection: async (conn) => {
    try {
      await invoke('update_compose_connection', { connection: conn });
      set((state) => ({
        connections: state.connections.map((c) => (c.id === conn.id ? conn : c)),
      }));
    } catch (error) {
      console.error('[composeStore] update_compose_connection failed:', error);
    }
  },

  deselectDocument: () =>
    set({
      activeDocument: null,
      blocks: [],
      connections: [],
      snapshots: [],
      selectedBlockId: null,
      connectMode: false,
      connectFromId: null,
      zoom: 1,
      panOffset: { x: 0, y: 0 },
    }),

  renameDocument: async (id, title) => {
    try {
      await invoke('update_compose_document', { id, title });
      set((state) => ({
        documents: state.documents.map((d) => (d.id === id ? { ...d, title } : d)),
        activeDocument:
          state.activeDocument?.id === id
            ? { ...state.activeDocument, title }
            : state.activeDocument,
      }));
    } catch (error) {
      console.error('[composeStore] rename_document failed:', error);
    }
  },

  updateBlockPosition: (blockId, x, y) =>
    set((state) => {
      const target = state.blocks.find((block) => block.id === blockId);
      if (!target) {
        return state;
      }

      const updated = { ...target, x, y };
      scheduleComposeBlockPersist(get, blockId);

      return {
        blocks: state.blocks.map((block) => (block.id === blockId ? updated : block)),
      };
    }),

  setViewMode: (mode) => set({ viewMode: mode }),
  setZoom: (zoom) => set({ zoom: Math.max(0.5, Math.min(2, zoom)) }),
  setPanOffset: (offset) => set({ panOffset: offset }),
  toggleSnapToGrid: () => set((state) => ({ snapToGrid: !state.snapToGrid })),
  setExpandBlockId: (id) => set({ expandBlockId: id }),

  // ── Undo/Redo ─────────────────────────────
  pushUndo: () => {
    const { blocks, undoStack } = get();
    const snapshot = cloneBlocks(blocks);
    set({ undoStack: [...undoStack.slice(-49), snapshot], redoStack: [] });
  },

  undo: () => {
    const { undoStack, blocks, redoStack } = get();
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    set({
      undoStack: undoStack.slice(0, -1),
      redoStack: [...redoStack, cloneBlocks(blocks)],
      blocks: cloneBlocks(prev),
    });
    void persistComposeBlocks(prev);
  },

  redo: () => {
    const { redoStack, blocks, undoStack } = get();
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    set({
      redoStack: redoStack.slice(0, -1),
      undoStack: [...undoStack, cloneBlocks(blocks)],
      blocks: cloneBlocks(next),
    });
    void persistComposeBlocks(next);
  },

  // ── Groups ────────────────────────────────
  groupBlocks: (blockIds, groupId) => {
    const updatedBlocks = get().blocks
      .filter((block) => blockIds.includes(block.id))
      .map((block) => ({ ...block, group_id: groupId }));

    if (updatedBlocks.length === 0) return;

    set((state) => ({
      blocks: state.blocks.map((block) => {
        const updated = updatedBlocks.find((candidate) => candidate.id === block.id);
        return updated ?? block;
      }),
    }));

    void persistComposeBlocks(updatedBlocks);
  },

  ungroupBlocks: (groupId) => {
    const updatedBlocks = get().blocks
      .filter((block) => block.group_id === groupId)
      .map((block) => ({ ...block, group_id: null }));

    if (updatedBlocks.length === 0) return;

    set((state) => ({
      blocks: state.blocks.map((block) => {
        const updated = updatedBlocks.find((candidate) => candidate.id === block.id);
        return updated ?? block;
      }),
    }));

    void persistComposeBlocks(updatedBlocks);
  },

  mergeBlocks: async (sourceId: string, targetId: string) => {
    const { blocks, updateBlock, deleteBlock } = get();
    const source = blocks.find((b) => b.id === sourceId);
    const target = blocks.find((b) => b.id === targetId);
    
    if (!source || !target) return;

    // Merge content
    const mergedContent = [target.content, source.content]
      .filter(Boolean)
      .join('\n\n');

    // Update target
    await updateBlock({
      ...target,
      content: mergedContent,
    });

    // Delete source
    await deleteBlock(sourceId);
  },

  pinClipToBlock: (blockId, clipId) => {
    const { blocks, pushUndo } = get();
    const block = blocks.find((b) => b.id === blockId);
    if (!block) return;

    pushUndo();

    let ids: string[] = [];
    try { ids = JSON.parse(block.pinned_clip_ids || '[]'); } catch { ids = []; }
    if (ids.includes(clipId)) return; // already pinned
    ids.push(clipId);

    const updated = { ...block, pinned_clip_ids: JSON.stringify(ids) };
    set((state) => ({
      blocks: state.blocks.map((b) => (b.id === blockId ? updated : b)),
    }));
    void persistComposeBlock(updated);
  },
}));
