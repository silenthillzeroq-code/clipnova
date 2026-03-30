// Store logic tests for composeStore — pure state mutations
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { useComposeStore } from '../../store/composeStore';
import { getAiReadiness } from '../../lib/aiCapabilities';
import type {
  ComposeBlock,
  ComposeDocument,
  ComposePresentationThemeId,
  ComposeSnapshot,
} from '../../lib/types';

const invokeMock = vi.mocked(invoke);
const EMPTY_AI_READINESS = getAiReadiness({
  provider: 'openai',
  api_key: '',
  model: null,
  base_url: null,
  auto_categorize: false,
  auto_summary: false,
});

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

function makeBlock(overrides: Partial<ComposeBlock> = {}): ComposeBlock {
  return {
    id: 'b1',
    document_id: 'doc1',
    block_type: 'text',
    content: 'Hello',
    meta: null,
    x: 0,
    y: 0,
    width: 220,
    height: 120,
    sort_order: 0,
    source_clip_id: null,
    pinned_clip_ids: null,
    created_at: '2025-01-01T00:00:00Z',
    updated_at: '2025-01-01T00:00:00Z',
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeDocument(overrides: Partial<ComposeDocument> = {}): ComposeDocument {
  return {
    id: 'doc1',
    title: 'Doc One',
    template: null,
    created_at: '2025-01-01T00:00:00Z',
    updated_at: '2025-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeSnapshot(overrides: Partial<ComposeSnapshot> = {}): ComposeSnapshot {
  return {
    id: 'snap1',
    document_id: 'doc1',
    name: 'Snapshot',
    blocks_json: '[]',
    created_at: '2025-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('composeStore', () => {
  beforeEach(() => {
    invokeMock.mockReset();
    invokeMock.mockResolvedValue(undefined);
    useComposeStore.setState({
      documents: [],
      activeDocument: null,
      blocks: [],
      snapshots: [],
      presentationThemesByDocument: {},
      activePresentationTheme: 'default' as ComposePresentationThemeId,
      aiReadiness: EMPTY_AI_READINESS,
      selectedBlockId: null,
      isLoading: false,
      expandBlockId: null,
      undoStack: [],
      redoStack: [],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ==================== Undo/Redo ====================

  describe('undo/redo', () => {
    it('pushUndo captures current blocks snapshot', () => {
      const blocks = [makeBlock({ id: 'b1', content: 'V1' })];
      useComposeStore.setState({ blocks });
      useComposeStore.getState().pushUndo();

      expect(useComposeStore.getState().undoStack).toHaveLength(1);
      expect(useComposeStore.getState().undoStack[0][0].content).toBe('V1');
    });

    it('undo restores previous state and persists it', async () => {
      // Set up initial state and push to undo
      useComposeStore.setState({
        activeDocument: makeDocument({ id: 'doc1' }),
        blocks: [makeBlock({ content: 'V1' })],
      });
      useComposeStore.getState().pushUndo();

      // Modify state
      useComposeStore.setState({ blocks: [makeBlock({ content: 'V2' })] });

      // Undo
      useComposeStore.getState().undo();

      expect(useComposeStore.getState().blocks[0].content).toBe('V1');
      expect(useComposeStore.getState().redoStack).toHaveLength(1);

      await flushMicrotasks();
      expect(invokeMock).toHaveBeenCalledWith('apply_compose_layout', {
        documentId: 'doc1',
        blocks: [expect.objectContaining({ content: 'V1' })],
      });
    });

    it('redo restores after undo and persists it', async () => {
      useComposeStore.setState({
        activeDocument: makeDocument({ id: 'doc1' }),
        blocks: [makeBlock({ content: 'V1' })],
      });
      useComposeStore.getState().pushUndo();
      useComposeStore.setState({ blocks: [makeBlock({ content: 'V2' })] });

      useComposeStore.getState().undo();
      useComposeStore.getState().redo();

      expect(useComposeStore.getState().blocks[0].content).toBe('V2');

      await flushMicrotasks();
      expect(invokeMock).toHaveBeenCalledWith('apply_compose_layout', {
        documentId: 'doc1',
        blocks: [expect.objectContaining({ content: 'V2' })],
      });
    });

    it('undo on empty stack does nothing', () => {
      useComposeStore.setState({ blocks: [makeBlock({ content: 'Current' })] });
      useComposeStore.getState().undo();
      expect(useComposeStore.getState().blocks[0].content).toBe('Current');
    });

    it('redo on empty stack does nothing', () => {
      useComposeStore.setState({ blocks: [makeBlock({ content: 'Current' })] });
      useComposeStore.getState().redo();
      expect(useComposeStore.getState().blocks[0].content).toBe('Current');
    });

    it('pushUndo clears redo stack', () => {
      useComposeStore.setState({
        blocks: [makeBlock()],
        redoStack: [[makeBlock({ content: 'old redo' })]],
      });
      useComposeStore.getState().pushUndo();
      expect(useComposeStore.getState().redoStack).toHaveLength(0);
    });

    it('undo stack is limited to 50 entries', () => {
      // Push 55 undo entries
      for (let i = 0; i < 55; i++) {
        useComposeStore.setState({ blocks: [makeBlock({ content: `V${i}` })] });
        useComposeStore.getState().pushUndo();
      }
      expect(useComposeStore.getState().undoStack.length).toBeLessThanOrEqual(50);
    });
  });

  describe('updateBlockSize', () => {
    it('updates width and height of specified block and persists the latest size', async () => {
      vi.useFakeTimers();
      useComposeStore.setState({
        blocks: [makeBlock({ id: 'b1', width: 220, height: 120 })],
      });

      useComposeStore.getState().updateBlockSize('b1', 360, 180);

      const block = useComposeStore.getState().blocks.find((candidate) => candidate.id === 'b1');
      expect(block?.width).toBe(360);
      expect(block?.height).toBe(180);

      await vi.advanceTimersByTimeAsync(150);
      expect(invokeMock).toHaveBeenCalledWith('update_compose_block', {
        block: expect.objectContaining({ id: 'b1', width: 360, height: 180 }),
      });
    });
  });

  describe('applyListLayout', () => {
    it('replaces blocks order/layout through batch layout persistence', async () => {
      useComposeStore.setState({
        activeDocument: makeDocument({ id: 'doc1' }),
        blocks: [
          makeBlock({ id: 'b1', x: 0, y: 0, sort_order: 0 }),
          makeBlock({ id: 'b2', x: 1000, y: 0, sort_order: 1 }),
        ],
      });

      const nextBlocks = [
        makeBlock({ id: 'b2', x: 0, y: 0, sort_order: 0 }),
        makeBlock({ id: 'b1', x: 1000, y: 0, sort_order: 1 }),
      ];

      await useComposeStore.getState().applyListLayout(nextBlocks, 'b2');

      expect(useComposeStore.getState().blocks.map((block) => block.id)).toEqual(['b2', 'b1']);
      expect(useComposeStore.getState().selectedBlockId).toBe('b2');
      expect(invokeMock).toHaveBeenCalledWith('apply_compose_layout', {
        documentId: 'doc1',
        blocks: [
          expect.objectContaining({ id: 'b2', x: 0, y: 0, sort_order: 0 }),
          expect.objectContaining({ id: 'b1', x: 1000, y: 0, sort_order: 1 }),
        ],
      });
    });
  });

  describe('insertBlocksAtTarget', () => {
    it('creates blocks at the requested row target and reflows them into list order', async () => {
      let createdIndex = 0;

      invokeMock.mockImplementation((command: string, args?: unknown) => {
        if (command === 'add_compose_block') {
          createdIndex += 1;
          const payload = args as Record<string, unknown>;
          return Promise.resolve(
            makeBlock({
              id: `new-${createdIndex}`,
              document_id: 'doc1',
              block_type: String(payload.blockType ?? 'text'),
              content: String(payload.content ?? ''),
              x: Number(payload.x ?? 0),
              y: Number(payload.y ?? 0),
              width: Number(payload.width ?? 320),
              height: Number(payload.height ?? 120),
              sort_order: 99,
            }),
          );
        }

        return Promise.resolve(undefined);
      });

      useComposeStore.setState({
        activeDocument: makeDocument({ id: 'doc1' }),
        blocks: [
          makeBlock({ id: 'b1', document_id: 'doc1', x: 0, y: 0, sort_order: 0 }),
          makeBlock({ id: 'b2', document_id: 'doc1', x: 1000, y: 0, sort_order: 1 }),
        ],
      });

      const created = await useComposeStore.getState().insertBlocksAtTarget(
        { kind: 'row', rowIndex: 1 },
        [{ blockType: 'text', content: 'Inserted row' }],
      );

      expect(created).toHaveLength(1);
      expect(created[0].id).toBe('new-1');

      const inserted = useComposeStore.getState().blocks.find((block) => block.id === 'new-1');
      expect(inserted).toMatchObject({
        y: 1000,
        x: 0,
        sort_order: 2,
        content: 'Inserted row',
      });

      expect(invokeMock).toHaveBeenCalledWith('add_compose_block', expect.objectContaining({
        documentId: 'doc1',
        blockType: 'text',
        content: 'Inserted row',
      }));
    });
  });

  describe('restoreSnapshot', () => {
    it('restores a normalized list layout through batch layout persistence', async () => {
      const currentKeep = makeBlock({
        id: 'keep-1',
        content: 'Current keep',
        x: 5000,
        y: 5000,
        sort_order: 7,
      });
      const currentExtra = makeBlock({
        id: 'extra-1',
        content: 'Extra block',
        x: 0,
        y: 1000,
        sort_order: 1,
      });
      const snapshotBlocks = [
        makeBlock({
          id: 'keep-1',
          content: 'Restored keep',
          x: 3000,
          y: 7000,
          width: 420,
          sort_order: 9,
        }),
        makeBlock({
          id: 'missing-1',
          block_type: 'heading',
          content: 'Restored heading',
          x: 0,
          y: 0,
          width: 860,
          sort_order: 4,
        }),
      ];
      const restoredBlocks = [
        makeBlock({
          id: 'recreated-1',
          block_type: 'heading',
          content: 'Restored heading',
          x: 0,
          y: 0,
          width: 860,
          sort_order: 0,
        }),
        makeBlock({
          id: 'keep-1',
          content: 'Restored keep',
          x: 0,
          y: 1000,
          width: 420,
          sort_order: 1,
        }),
      ];

      invokeMock.mockImplementation((command: string, args?: unknown) => {
        if (command === 'get_compose_blocks') {
          return Promise.resolve([currentKeep, currentExtra]);
        }

        if (command === 'add_compose_block') {
          const payload = args as Record<string, unknown>;
          return Promise.resolve(
            makeBlock({
              id: 'recreated-1',
              block_type: String(payload.blockType ?? 'text'),
              content: String(payload.content ?? ''),
              x: Number(payload.x ?? 0),
              y: Number(payload.y ?? 0),
              width: Number(payload.width ?? 320),
              height: Number(payload.height ?? 120),
              sort_order: 0,
            }),
          );
        }

        if (command === 'apply_compose_layout') {
          return Promise.resolve(restoredBlocks);
        }

        return Promise.resolve(undefined);
      });

      useComposeStore.setState({
        activeDocument: makeDocument({ id: 'doc1' }),
        blocks: [currentKeep, currentExtra],
        snapshots: [
          makeSnapshot({
            id: 'snap-restore',
            document_id: 'doc1',
            blocks_json: JSON.stringify(snapshotBlocks),
          }),
        ],
      });

      await useComposeStore.getState().restoreSnapshot('snap-restore');

      expect(useComposeStore.getState().undoStack).toHaveLength(1);
      expect(invokeMock).toHaveBeenCalledWith('delete_compose_block', {
        blockId: 'extra-1',
      });
      expect(invokeMock).toHaveBeenCalledWith('add_compose_block', expect.objectContaining({
        documentId: 'doc1',
        blockType: 'heading',
        content: 'Restored heading',
        x: 0,
        y: 0,
      }));
      expect(invokeMock).toHaveBeenCalledWith('apply_compose_layout', {
        documentId: 'doc1',
        blocks: [
          expect.objectContaining({
            id: 'recreated-1',
            content: 'Restored heading',
            x: 0,
            y: 0,
            sort_order: 0,
            width: 860,
          }),
          expect.objectContaining({
            id: 'keep-1',
            content: 'Restored keep',
            x: 0,
            y: 1000,
            sort_order: 1,
            width: 420,
          }),
        ],
      });
      expect(useComposeStore.getState().blocks.map((block) => block.id)).toEqual([
        'recreated-1',
        'keep-1',
      ]);
      expect(useComposeStore.getState().selectedBlockId).toBe('recreated-1');
    });
  });

  // ==================== Deselect Document ====================

  describe('deselectDocument', () => {
    it('clears all active state', () => {
      useComposeStore.setState({
        activeDocument: { id: 'doc1', title: 'Test', template: null, created_at: '', updated_at: '' },
        blocks: [makeBlock()],
        snapshots: [],
        selectedBlockId: 'b1',
      });

      useComposeStore.getState().deselectDocument();

      const state = useComposeStore.getState();
      expect(state.activeDocument).toBeNull();
      expect(state.blocks).toEqual([]);
      expect(state.selectedBlockId).toBeNull();
    });
  });

  describe('presentation themes', () => {
    it('stores the active presentation theme per document', () => {
      useComposeStore.setState({
        activeDocument: makeDocument({ id: 'doc-theme' }),
        activePresentationTheme: 'default',
        presentationThemesByDocument: {},
      });

      useComposeStore.getState().setPresentationTheme('dark');

      expect(useComposeStore.getState().activePresentationTheme).toBe('dark');
      expect(useComposeStore.getState().presentationThemesByDocument).toMatchObject({
        'doc-theme': 'dark',
      });
    });
  });

  // ==================== pinClipToBlock ====================

  describe('pinClipToBlock', () => {
    it('adds clip id to block pinned_clip_ids', () => {
      useComposeStore.setState({
        blocks: [makeBlock({ id: 'b1', pinned_clip_ids: null })],
      });

      useComposeStore.getState().pinClipToBlock('b1', 'clip1');

      const block = useComposeStore.getState().blocks.find((b) => b.id === 'b1');
      const ids = JSON.parse(block?.pinned_clip_ids || '[]');
      expect(ids).toContain('clip1');
    });

    it('does not duplicate clip id', () => {
      useComposeStore.setState({
        blocks: [makeBlock({ id: 'b1', pinned_clip_ids: '["clip1"]' })],
      });

      useComposeStore.getState().pinClipToBlock('b1', 'clip1');

      const block = useComposeStore.getState().blocks.find((b) => b.id === 'b1');
      const ids = JSON.parse(block?.pinned_clip_ids || '[]');
      expect(ids).toEqual(['clip1']);
    });

    it('does nothing for non-existent block', () => {
      useComposeStore.setState({ blocks: [makeBlock({ id: 'b1' })] });
      useComposeStore.getState().pinClipToBlock('nonexistent', 'clip1');
      expect(useComposeStore.getState().blocks).toHaveLength(1);
    });
  });

  // ==================== Document Loading ====================

  describe('createDocument', () => {
    it('returns the created document and activates it immediately', async () => {
      const created = makeDocument({ id: 'doc-new', title: 'New Doc' });
      invokeMock.mockResolvedValue(created);

      const result = await useComposeStore.getState().createDocument('New Doc', 'blank');

      expect(result).toEqual(created);
      expect(useComposeStore.getState().activeDocument).toEqual(created);
      expect(useComposeStore.getState().documents[0]).toEqual(created);
    });
  });

  describe('createDocumentFromTemplate', () => {
    it('creates a document with seeded template blocks and opens it fully populated', async () => {
      const created = makeDocument({ id: 'doc-template', title: 'Template Doc', template: 'readme' });
      const seededBlocks = [
        makeBlock({
          id: 'seed-1',
          document_id: 'doc-template',
          block_type: 'heading',
          content: '# Heading',
          width: 860,
        }),
        makeBlock({
          id: 'seed-2',
          document_id: 'doc-template',
          y: 1000,
          sort_order: 1,
          content: 'Body',
        }),
      ];

      invokeMock.mockImplementation((command: string) => {
        if (command === 'create_seeded_compose_document') {
          return Promise.resolve({
            document: created,
            blocks: seededBlocks,
          });
        }
        return Promise.resolve(undefined);
      });

      const result = await useComposeStore.getState().createDocumentFromTemplate(
        'Template Doc',
        'readme',
        [
          { blockType: 'heading', content: '# Heading', width: 860 },
          { blockType: 'text', content: 'Body' },
        ],
      );

      expect(result).toEqual(created);
      expect(invokeMock).toHaveBeenCalledWith('create_seeded_compose_document', {
        title: 'Template Doc',
        template: 'readme',
        specs: [
          expect.objectContaining({ blockType: 'heading', content: '# Heading', width: 860 }),
          expect.objectContaining({ blockType: 'text', content: 'Body', width: 320 }),
        ],
      });
      expect(useComposeStore.getState().activeDocument).toEqual(created);
      expect(useComposeStore.getState().blocks).toEqual(seededBlocks);
      expect(useComposeStore.getState().selectedBlockId).toBe('seed-1');
    });
  });

  describe('selectDocument', () => {
    it('opens a known document immediately while full data loads in background', async () => {
      const listedDoc = makeDocument({ id: 'doc1', title: 'Known Doc' });
      const fullDoc = makeDocument({ id: 'doc1', title: 'Known Doc Full' });
      const blockRequest = deferred<ComposeBlock[]>();
      const snapshotRequest = deferred<ComposeSnapshot[]>();

      useComposeStore.setState({ documents: [listedDoc] });

      invokeMock.mockImplementation((command: string) => {
        if (command === 'get_compose_document') return Promise.resolve(fullDoc);
        if (command === 'get_compose_blocks') return blockRequest.promise;
        if (command === 'list_compose_snapshots') return snapshotRequest.promise;
        return Promise.resolve(undefined);
      });

      const promise = useComposeStore.getState().selectDocument('doc1');

      expect(useComposeStore.getState().activeDocument).toEqual(listedDoc);
      expect(useComposeStore.getState().isLoading).toBe(true);

      blockRequest.resolve([makeBlock({ id: 'b-doc1', document_id: 'doc1' })]);
      snapshotRequest.resolve([makeSnapshot({ document_id: 'doc1' })]);
      await promise;

      expect(useComposeStore.getState().activeDocument).toEqual(fullDoc);
      expect(useComposeStore.getState().blocks).toHaveLength(1);
      expect(useComposeStore.getState().snapshots).toHaveLength(1);
      expect(useComposeStore.getState().isLoading).toBe(false);
    });

    it('normalizes legacy spatial blocks into list rows when a document opens', async () => {
      const doc = makeDocument({ id: 'doc-legacy', title: 'Legacy Doc' });
      const legacyBlocks = [
        makeBlock({ id: 'b-2', document_id: 'doc-legacy', x: 4200, y: 9000, sort_order: 9, content: 'Second' }),
        makeBlock({ id: 'b-1', document_id: 'doc-legacy', x: 200, y: 1500, sort_order: 3, content: 'First' }),
      ];

      invokeMock.mockImplementation((command: string) => {
        if (command === 'get_compose_document') return Promise.resolve(doc);
        if (command === 'get_compose_blocks') return Promise.resolve(legacyBlocks);
        if (command === 'list_compose_snapshots') return Promise.resolve([]);
        return Promise.resolve(undefined);
      });

      await useComposeStore.getState().selectDocument('doc-legacy');

      expect(useComposeStore.getState().blocks).toEqual([
        expect.objectContaining({ id: 'b-1', x: 0, y: 0, sort_order: 0 }),
        expect.objectContaining({ id: 'b-2', x: 0, y: 1000, sort_order: 1 }),
      ]);
      expect(invokeMock).toHaveBeenCalledWith('apply_compose_layout', {
        documentId: 'doc-legacy',
        blocks: [
          expect.objectContaining({ id: 'b-1', x: 0, y: 0, sort_order: 0 }),
          expect.objectContaining({ id: 'b-2', x: 0, y: 1000, sort_order: 1 }),
        ],
      });
    });

    it('ignores stale responses when user switches documents quickly', async () => {
      const doc1 = makeDocument({ id: 'doc1', title: 'Doc One' });
      const doc2 = makeDocument({ id: 'doc2', title: 'Doc Two' });
      const doc1Blocks = deferred<ComposeBlock[]>();
      const doc1Snapshots = deferred<ComposeSnapshot[]>();

      useComposeStore.setState({ documents: [doc1, doc2] });

      invokeMock.mockImplementation((command: string, args?: unknown) => {
        const payload = (args && typeof args === 'object' && !Array.isArray(args))
          ? args as Record<string, unknown>
          : undefined;

        if (command === 'get_compose_document' && payload?.id === 'doc1') return Promise.resolve(doc1);
        if (command === 'get_compose_document' && payload?.id === 'doc2') return Promise.resolve(doc2);
        if (command === 'get_compose_blocks' && payload?.documentId === 'doc1') return doc1Blocks.promise;
        if (command === 'get_compose_blocks' && payload?.documentId === 'doc2') return Promise.resolve([makeBlock({ id: 'b-doc2', document_id: 'doc2' })]);
        if (command === 'list_compose_snapshots' && payload?.documentId === 'doc1') return doc1Snapshots.promise;
        if (command === 'list_compose_snapshots' && payload?.documentId === 'doc2') return Promise.resolve([]);
        return Promise.resolve(undefined);
      });

      const first = useComposeStore.getState().selectDocument('doc1');
      const second = useComposeStore.getState().selectDocument('doc2');

      await second;
      expect(useComposeStore.getState().activeDocument?.id).toBe('doc2');
      expect(useComposeStore.getState().blocks[0]?.id).toBe('b-doc2');

      doc1Blocks.resolve([makeBlock({ id: 'b-doc1', document_id: 'doc1' })]);
      doc1Snapshots.resolve([]);
      await first;

      expect(useComposeStore.getState().activeDocument?.id).toBe('doc2');
      expect(useComposeStore.getState().blocks[0]?.id).toBe('b-doc2');
      expect(useComposeStore.getState().isLoading).toBe(false);
    });

    it('does not reopen a document after user exits while load is still in flight', async () => {
      const doc1 = makeDocument({ id: 'doc1', title: 'Doc One' });
      const doc1Blocks = deferred<ComposeBlock[]>();
      const doc1Snapshots = deferred<ComposeSnapshot[]>();

      useComposeStore.setState({ documents: [doc1] });

      invokeMock.mockImplementation((command: string, args?: unknown) => {
        const payload = (args && typeof args === 'object' && !Array.isArray(args))
          ? args as Record<string, unknown>
          : undefined;

        if (command === 'get_compose_document' && payload?.id === 'doc1') return Promise.resolve(doc1);
        if (command === 'get_compose_blocks' && payload?.documentId === 'doc1') return doc1Blocks.promise;
        if (command === 'list_compose_snapshots' && payload?.documentId === 'doc1') return doc1Snapshots.promise;
        return Promise.resolve(undefined);
      });

      const pending = useComposeStore.getState().selectDocument('doc1');
      useComposeStore.getState().deselectDocument();

      doc1Blocks.resolve([makeBlock({ id: 'b-doc1', document_id: 'doc1' })]);
      doc1Snapshots.resolve([]);
      await pending;

      expect(useComposeStore.getState().activeDocument).toBeNull();
      expect(useComposeStore.getState().blocks).toEqual([]);
      expect(useComposeStore.getState().isLoading).toBe(false);
    });
  });
});
