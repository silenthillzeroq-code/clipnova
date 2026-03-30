import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import type {
  ComposeDocument,
  ComposeBlock,
  ComposeDraftBlockSpec,
  ComposeSeededDocumentResult,
  ComposeSnapshot,
  ComposePresentationThemeId,
} from '../lib/types';
import type { AiReadiness } from '../lib/aiCapabilities';
import { getAiReadiness } from '../lib/aiCapabilities';
import { loadAiReadinessSnapshot } from '../lib/aiReadiness';
import {
  DEFAULT_COMPOSE_PRESENTATION_THEME,
  normalizeComposePresentationThemeId,
} from '../lib/composePresentationTheme';
import {
  buildComposeListRows,
  cloneComposeListRows,
  COMPOSE_LIST_COLUMN_STEP,
  COMPOSE_LIST_ROW_STEP,
  getDefaultComposeBlockWidth,
  insertComposeBlocksIntoRows,
  normalizeComposeBlocks,
  reflowComposeListRows,
  type ComposeListDropTarget,
} from '../lib/composeListLayout';

interface ComposeStore {
  documents: ComposeDocument[];
  activeDocument: ComposeDocument | null;
  blocks: ComposeBlock[];
  snapshots: ComposeSnapshot[];
  presentationThemesByDocument: Record<string, ComposePresentationThemeId>;
  activePresentationTheme: ComposePresentationThemeId;
  aiReadiness: AiReadiness;
  selectedBlockId: string | null;
  isLoading: boolean;
  expandBlockId: string | null;

  // Undo/Redo
  undoStack: ComposeBlock[][];
  redoStack: ComposeBlock[][];

  // Document CRUD
  loadDocuments: () => Promise<void>;
  loadAiAvailability: () => Promise<void>;
  createDocument: (title: string, template?: string) => Promise<ComposeDocument | null>;
  createDocumentFromTemplate: (
    title: string,
    template: string,
    specs: ComposeDraftBlockSpec[],
  ) => Promise<ComposeDocument | null>;
  selectDocument: (id: string) => Promise<void>;
  deselectDocument: () => void;
  deleteDocument: (id: string) => Promise<void>;
  renameDocument: (id: string, title: string) => Promise<void>;
  setPresentationTheme: (theme: ComposePresentationThemeId) => void;

  // Block CRUD
  insertBlocksAtTarget: (
    target: ComposeListDropTarget,
    specs: ComposeDraftBlockSpec[],
    selectedBlockId?: string | null,
  ) => Promise<ComposeBlock[]>;
  appendRowFromSpecs: (specs: ComposeDraftBlockSpec[], selectedBlockId?: string | null) => Promise<ComposeBlock[]>;
  updateBlock: (block: ComposeBlock) => Promise<void>;
  applyListLayout: (blocks: ComposeBlock[], selectedBlockId?: string | null) => Promise<void>;
  updateBlockSize: (blockId: string, width: number, height: number) => void;
  deleteBlock: (blockId: string) => Promise<void>;
  selectBlock: (blockId: string | null) => void;

  // Snapshots
  createSnapshot: (name: string) => Promise<void>;
  deleteSnapshot: (snapshotId: string) => Promise<void>;
  restoreSnapshot: (snapshotId: string) => Promise<void>;

  setExpandBlockId: (id: string | null) => void;

  // Undo/Redo
  pushUndo: () => void;
  undo: () => void;
  redo: () => void;

  // Pin clip to block
  pinClipToBlock: (blockId: string, clipId: string) => void;
}

const blockPersistTimers = new Map<string, ReturnType<typeof setTimeout>>();
let composeDocumentLoadSeq = 0;
const COMPOSE_PRESENTATION_THEME_STORAGE_KEY = 'clipnova_compose_presentation_themes_v1';
const EMPTY_AI_READINESS = getAiReadiness({
  provider: 'openai',
  api_key: '',
  model: null,
  base_url: null,
  auto_categorize: false,
  auto_summary: false,
});

function cloneBlocks(blocks: ComposeBlock[]): ComposeBlock[] {
  return blocks.map((block) => ({ ...block }));
}

function loadComposePresentationThemes(): Record<string, ComposePresentationThemeId> {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {};
  }

  try {
    const raw = window.localStorage.getItem(COMPOSE_PRESENTATION_THEME_STORAGE_KEY);
    if (!raw) {
      return {};
    }

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }

    return Object.entries(parsed).reduce<Record<string, ComposePresentationThemeId>>(
      (acc, [documentId, themeId]) => {
        if (!documentId) {
          return acc;
        }

        acc[documentId] = normalizeComposePresentationThemeId(
          typeof themeId === 'string' ? themeId : null,
        );
        return acc;
      },
      {},
    );
  } catch (error) {
    console.warn('[composeStore] failed to load presentation themes:', error);
    return {};
  }
}

function persistComposePresentationThemes(
  themesByDocument: Record<string, ComposePresentationThemeId>,
): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }

  try {
    window.localStorage.setItem(
      COMPOSE_PRESENTATION_THEME_STORAGE_KEY,
      JSON.stringify(themesByDocument),
    );
  } catch (error) {
    console.warn('[composeStore] failed to persist presentation themes:', error);
  }
}

function resolveComposePresentationThemeForDocument(
  themesByDocument: Record<string, ComposePresentationThemeId>,
  documentId: string | null | undefined,
): ComposePresentationThemeId {
  if (!documentId) {
    return DEFAULT_COMPOSE_PRESENTATION_THEME;
  }

  return normalizeComposePresentationThemeId(themesByDocument[documentId]);
}

const initialPresentationThemesByDocument = loadComposePresentationThemes();

function getChangedComposeBlocks(
  currentBlocks: ComposeBlock[],
  nextBlocks: ComposeBlock[],
): ComposeBlock[] {
  return nextBlocks.filter((block) => {
    const current = currentBlocks.find((candidate) => candidate.id === block.id);
    if (!current) {
      return true;
    }

    return (
      current.x !== block.x ||
      current.y !== block.y ||
      current.width !== block.width ||
      current.height !== block.height ||
      current.sort_order !== block.sort_order ||
      current.content !== block.content ||
      current.meta !== block.meta ||
      current.block_type !== block.block_type ||
      current.pinned_clip_ids !== block.pinned_clip_ids
    );
  });
}

async function persistComposeBlock(block: ComposeBlock): Promise<void> {
  try {
    await invoke('update_compose_block', { block });
  } catch (error) {
    console.error('[composeStore] update_compose_block failed:', error);
  }
}

function resolveComposeDocumentId(
  activeDocument: ComposeDocument | null,
  blocks: ComposeBlock[],
): string | null {
  return activeDocument?.id ?? blocks[0]?.document_id ?? null;
}

async function persistComposeLayout(
  activeDocument: ComposeDocument | null,
  blocks: ComposeBlock[],
): Promise<ComposeBlock[] | null> {
  const documentId = resolveComposeDocumentId(activeDocument, blocks);
  if (!documentId || blocks.length === 0) {
    return null;
  }

  try {
    return await invoke<ComposeBlock[]>('apply_compose_layout', {
      documentId,
      blocks,
    });
  } catch (error) {
    console.error('[composeStore] apply_compose_layout failed:', error);
    return null;
  }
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
  snapshots: [],
  presentationThemesByDocument: initialPresentationThemesByDocument,
  activePresentationTheme: DEFAULT_COMPOSE_PRESENTATION_THEME,
  aiReadiness: EMPTY_AI_READINESS,
  selectedBlockId: null,
  isLoading: false,

  undoStack: [],
  redoStack: [],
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

  loadAiAvailability: async () => {
    try {
      const snapshot = await loadAiReadinessSnapshot('full');
      set({ aiReadiness: snapshot.readiness });
    } catch (error) {
      console.error('[composeStore] loadAiAvailability failed:', error);
      set({ aiReadiness: EMPTY_AI_READINESS });
    }
  },

  createDocument: async (title, template) => {
    try {
      const doc = await invoke<ComposeDocument>('create_compose_document', { title, template });
      composeDocumentLoadSeq += 1;
      set((state) => ({
        documents: [doc, ...state.documents],
        activeDocument: doc,
        blocks: [],
        snapshots: [],
        activePresentationTheme: resolveComposePresentationThemeForDocument(
          state.presentationThemesByDocument,
          doc.id,
        ),
        selectedBlockId: null,
        expandBlockId: null,
        undoStack: [],
        redoStack: [],
        isLoading: false,
      }));
      return doc;
    } catch (error) {
      console.error('[composeStore] create_compose_document failed:', error);
      return null;
    }
  },

  createDocumentFromTemplate: async (title, template, specs) => {
    try {
      const seeded = await invoke<ComposeSeededDocumentResult>('create_seeded_compose_document', {
        title,
        template,
        specs: specs.map((spec) => ({
          blockType: spec.blockType,
          content: spec.content,
          meta: spec.meta ?? null,
          width: spec.width ?? getDefaultComposeBlockWidth(spec.blockType),
          height: spec.height ?? 120,
          sourceClipId: spec.sourceClipId ?? null,
          pinnedClipIds: spec.pinnedClipIds ?? null,
        })),
      });

      const doc = seeded.document;
      const seededBlocks = seeded.blocks;

      composeDocumentLoadSeq += 1;
      set((state) => ({
        documents: [doc, ...state.documents],
        activeDocument: doc,
        blocks: seededBlocks,
        snapshots: [],
        activePresentationTheme: resolveComposePresentationThemeForDocument(
          state.presentationThemesByDocument,
          doc.id,
        ),
        selectedBlockId: seededBlocks[0]?.id ?? null,
        expandBlockId: null,
        undoStack: [],
        redoStack: [],
        isLoading: false,
      }));
      return doc;
    } catch (error) {
      console.error('[composeStore] createDocumentFromTemplate failed:', error);
      return null;
    }
  },

  selectDocument: async (id) => {
    const requestSeq = ++composeDocumentLoadSeq;
    const knownDoc = get().documents.find((document) => document.id === id) ?? null;

    set({
      activeDocument: knownDoc,
      blocks: [],
      snapshots: [],
      activePresentationTheme: resolveComposePresentationThemeForDocument(
        get().presentationThemesByDocument,
        id,
      ),
      selectedBlockId: null,
      expandBlockId: null,
      undoStack: [],
      redoStack: [],
      isLoading: true,
    });

    try {
      const [doc, blocks, snapshots] = await Promise.all([
        invoke<ComposeDocument>('get_compose_document', { id }),
        invoke<ComposeBlock[]>('get_compose_blocks', { documentId: id }),
        invoke<ComposeSnapshot[]>('list_compose_snapshots', { documentId: id }),
      ]);

      if (requestSeq !== composeDocumentLoadSeq) {
        return;
      }

      const normalizedBlocks = normalizeComposeBlocks(blocks);
      const changedBlocks = getChangedComposeBlocks(blocks, normalizedBlocks);

      set({
        activeDocument: doc,
        blocks: normalizedBlocks,
        snapshots,
        activePresentationTheme: resolveComposePresentationThemeForDocument(
          get().presentationThemesByDocument,
          doc.id,
        ),
        selectedBlockId: null,
        expandBlockId: null,
        undoStack: [],
        redoStack: [],
        isLoading: false,
      });

      if (changedBlocks.length > 0) {
        void persistComposeLayout(doc, normalizedBlocks);
      }
    } catch (error) {
      console.error('[composeStore] selectDocument failed:', error);
      if (requestSeq !== composeDocumentLoadSeq) {
        return;
      }
      set({ isLoading: false });
    }
  },

  deleteDocument: async (id) => {
    try {
      await invoke('delete_compose_document', { id });
      composeDocumentLoadSeq += 1;
      set((state) => {
        const nextThemes = { ...state.presentationThemesByDocument };
        delete nextThemes[id];
        persistComposePresentationThemes(nextThemes);

        const isActiveDocument = state.activeDocument?.id === id;
        return {
          documents: state.documents.filter((d) => d.id !== id),
          activeDocument: isActiveDocument ? null : state.activeDocument,
          blocks: isActiveDocument ? [] : state.blocks,
          snapshots: isActiveDocument ? [] : state.snapshots,
          presentationThemesByDocument: nextThemes,
          activePresentationTheme: isActiveDocument
            ? DEFAULT_COMPOSE_PRESENTATION_THEME
            : state.activePresentationTheme,
          selectedBlockId: isActiveDocument ? null : state.selectedBlockId,
          expandBlockId: isActiveDocument ? null : state.expandBlockId,
          undoStack: isActiveDocument ? [] : state.undoStack,
          redoStack: isActiveDocument ? [] : state.redoStack,
          isLoading: isActiveDocument ? false : state.isLoading,
        };
      });
    } catch (error) {
      console.error('[composeStore] delete_compose_document failed:', error);
    }
  },

  insertBlocksAtTarget: async (target, specs, selectedBlockId) => {
    const { activeDocument, blocks } = get();
    if (!activeDocument || specs.length === 0) {
      return [];
    }

    const baseY = target.rowIndex * COMPOSE_LIST_ROW_STEP;
    const createdBlocks: ComposeBlock[] = [];

    try {
      for (let index = 0; index < specs.length; index += 1) {
        const spec = specs[index];
        const created = await invoke<ComposeBlock>('add_compose_block', {
          documentId: activeDocument.id,
          blockType: spec.blockType,
          content: spec.content,
          x: index * COMPOSE_LIST_COLUMN_STEP,
          y: baseY,
          width: spec.width ?? getDefaultComposeBlockWidth(spec.blockType),
          height: spec.height ?? 120,
          sourceClipId: spec.sourceClipId ?? null,
        });

        createdBlocks.push({
          ...created,
          meta: spec.meta ?? created.meta,
          width: spec.width ?? created.width ?? getDefaultComposeBlockWidth(spec.blockType),
          height: spec.height ?? created.height,
          pinned_clip_ids: spec.pinnedClipIds ?? created.pinned_clip_ids,
        });
      }

      const currentRows = cloneComposeListRows(buildComposeListRows(blocks));
      const nextRows = insertComposeBlocksIntoRows(currentRows, target, createdBlocks);

      await get().applyListLayout(
        reflowComposeListRows(nextRows),
        selectedBlockId ?? createdBlocks[0]?.id ?? null,
      );

      return createdBlocks;
    } catch (error) {
      console.error('[composeStore] insertBlocksAtTarget failed:', error);
      return [];
    }
  },

  appendRowFromSpecs: async (specs, selectedBlockId) => {
    const { blocks } = get();
    if (specs.length === 0) {
      return [];
    }

    return get().insertBlocksAtTarget(
      { kind: 'row', rowIndex: buildComposeListRows(blocks).length },
      specs,
      selectedBlockId,
    );
  },

  updateBlock: async (block) => {
    set((state) => ({
      blocks: state.blocks.map((b) => (b.id === block.id ? block : b)),
    }));
    await persistComposeBlock(block);
  },

  applyListLayout: async (blocks, selectedBlockId) => {
    const currentBlocks = get().blocks;
    const normalizedBlocks = normalizeComposeBlocks(blocks);
    const activeDocument = get().activeDocument;

    set((state) => ({
      blocks: normalizedBlocks,
      selectedBlockId: selectedBlockId ?? state.selectedBlockId,
    }));

    if (getChangedComposeBlocks(currentBlocks, normalizedBlocks).length === 0) {
      return;
    }

    const persistedBlocks = await persistComposeLayout(activeDocument, normalizedBlocks);
    if (!persistedBlocks) {
      return;
    }

    set((state) => ({
      blocks: persistedBlocks,
      selectedBlockId: selectedBlockId ?? state.selectedBlockId,
    }));
  },

  deleteBlock: async (blockId) => {
    try {
      await invoke('delete_compose_block', { blockId });
      set((state) => ({
        blocks: state.blocks.filter((b) => b.id !== blockId),
        selectedBlockId: state.selectedBlockId === blockId ? null : state.selectedBlockId,
      }));
    } catch (error) {
      console.error('[composeStore] delete_compose_block failed:', error);
    }
  },

  selectBlock: (blockId) => set({ selectedBlockId: blockId }),

  createSnapshot: async (name) => {
    const { activeDocument, blocks } = get();
    if (!activeDocument) return;

    try {
      await invoke('create_compose_snapshot', {
        documentId: activeDocument.id,
        name,
        blocksJson: JSON.stringify(normalizeComposeBlocks(blocks)),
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
      const normalizedSnapshotBlocks = normalizeComposeBlocks(parsedBlocks);

      get().pushUndo();

      const freshBlocks = await invoke<ComposeBlock[]>('get_compose_blocks', {
        documentId: activeDocument.id,
      });
      const freshById = new Map(freshBlocks.map((block) => [block.id, block]));
      const snapshotIds = new Set(normalizedSnapshotBlocks.map((block) => block.id));

      for (const currentBlock of freshBlocks) {
        if (!snapshotIds.has(currentBlock.id)) {
          await invoke('delete_compose_block', { blockId: currentBlock.id });
        }
      }

      const restoredBlocks: ComposeBlock[] = [];

      for (const snapshotBlock of normalizedSnapshotBlocks) {
        const existing = freshById.get(snapshotBlock.id);

        if (existing) {
          restoredBlocks.push({
            ...existing,
            ...snapshotBlock,
            document_id: activeDocument.id,
          });
          continue;
        }

        const created = await invoke<ComposeBlock>('add_compose_block', {
          documentId: activeDocument.id,
          blockType: snapshotBlock.block_type,
          content: snapshotBlock.content,
          x: snapshotBlock.x,
          y: snapshotBlock.y,
          width: snapshotBlock.width || getDefaultComposeBlockWidth(snapshotBlock.block_type),
          height: snapshotBlock.height || 120,
          sourceClipId: snapshotBlock.source_clip_id ?? null,
        });

        restoredBlocks.push({
          ...created,
          ...snapshotBlock,
          id: created.id,
          document_id: activeDocument.id,
        });
      }

      const persistedBlocks =
        (await persistComposeLayout(activeDocument, restoredBlocks)) ??
        normalizeComposeBlocks(restoredBlocks);

      set({
        blocks: persistedBlocks,
        selectedBlockId: persistedBlocks[0]?.id ?? null,
      });
    } catch (error) {
      console.error('[composeStore] restoreSnapshot failed:', error);
    }
  },

  deselectDocument: () => {
    composeDocumentLoadSeq += 1;
    set({
      activeDocument: null,
      blocks: [],
      snapshots: [],
      activePresentationTheme: DEFAULT_COMPOSE_PRESENTATION_THEME,
      selectedBlockId: null,
      expandBlockId: null,
      undoStack: [],
      redoStack: [],
      isLoading: false,
    });
  },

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

  setPresentationTheme: (theme) =>
    set((state) => {
      const nextTheme = normalizeComposePresentationThemeId(theme);
      if (!state.activeDocument) {
        return { activePresentationTheme: nextTheme };
      }

      const nextThemes = {
        ...state.presentationThemesByDocument,
        [state.activeDocument.id]: nextTheme,
      };
      persistComposePresentationThemes(nextThemes);

      return {
        presentationThemesByDocument: nextThemes,
        activePresentationTheme: nextTheme,
      };
    }),

  updateBlockSize: (blockId, width, height) =>
    set((state) => {
      const target = state.blocks.find((block) => block.id === blockId);
      if (!target) {
        return state;
      }

      const updated = { ...target, width, height };
      scheduleComposeBlockPersist(get, blockId);

      return {
        blocks: state.blocks.map((block) => (block.id === blockId ? updated : block)),
      };
    }),

  setExpandBlockId: (id) => set({ expandBlockId: id }),

  // ── Undo/Redo ─────────────────────────────
  pushUndo: () => {
    const { blocks, undoStack } = get();
    const snapshot = cloneBlocks(normalizeComposeBlocks(blocks));
    set({ undoStack: [...undoStack.slice(-49), snapshot], redoStack: [] });
  },

  undo: () => {
    const { undoStack, blocks, redoStack } = get();
    if (undoStack.length === 0) return;
    const prev = normalizeComposeBlocks(undoStack[undoStack.length - 1]);
    const currentSelectedBlockId = get().selectedBlockId;
    set({
      undoStack: undoStack.slice(0, -1),
      redoStack: [...redoStack, cloneBlocks(blocks)],
      blocks: cloneBlocks(prev),
      selectedBlockId:
        currentSelectedBlockId && prev.some((block) => block.id === currentSelectedBlockId)
          ? currentSelectedBlockId
          : prev[0]?.id ?? null,
    });
    void persistComposeLayout(get().activeDocument, prev);
  },

  redo: () => {
    const { redoStack, blocks, undoStack } = get();
    if (redoStack.length === 0) return;
    const next = normalizeComposeBlocks(redoStack[redoStack.length - 1]);
    const currentSelectedBlockId = get().selectedBlockId;
    set({
      redoStack: redoStack.slice(0, -1),
      undoStack: [...undoStack, cloneBlocks(blocks)],
      blocks: cloneBlocks(next),
      selectedBlockId:
        currentSelectedBlockId && next.some((block) => block.id === currentSelectedBlockId)
          ? currentSelectedBlockId
          : next[0]?.id ?? null,
    });
    void persistComposeLayout(get().activeDocument, next);
  },

  // ── Groups ────────────────────────────────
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
