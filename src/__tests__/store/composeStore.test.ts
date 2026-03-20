// Store logic tests for composeStore — pure state mutations
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { useComposeStore } from '../../store/composeStore';
import type { ComposeBlock } from '../../lib/types';

const invokeMock = vi.mocked(invoke);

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
    group_id: null,
    source_clip_id: null,
    pinned_clip_ids: null,
    created_at: '2025-01-01T00:00:00Z',
    updated_at: '2025-01-01T00:00:00Z',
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
      connections: [],
      snapshots: [],
      selectedBlockId: null,
      connectMode: false,
      connectFromId: null,
      isLoading: false,
      expandBlockId: null,
      undoStack: [],
      redoStack: [],
      viewMode: 'canvas',
      zoom: 1,
      panOffset: { x: 0, y: 0 },
      snapToGrid: false,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ==================== Zoom clamping ====================

  describe('setZoom', () => {
    it('clamps zoom to minimum 0.5', () => {
      useComposeStore.getState().setZoom(0.1);
      expect(useComposeStore.getState().zoom).toBe(0.5);
    });

    it('clamps zoom to maximum 2', () => {
      useComposeStore.getState().setZoom(5);
      expect(useComposeStore.getState().zoom).toBe(2);
    });

    it('allows valid zoom', () => {
      useComposeStore.getState().setZoom(1.5);
      expect(useComposeStore.getState().zoom).toBe(1.5);
    });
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
      useComposeStore.setState({ blocks: [makeBlock({ content: 'V1' })] });
      useComposeStore.getState().pushUndo();

      // Modify state
      useComposeStore.setState({ blocks: [makeBlock({ content: 'V2' })] });

      // Undo
      useComposeStore.getState().undo();

      expect(useComposeStore.getState().blocks[0].content).toBe('V1');
      expect(useComposeStore.getState().redoStack).toHaveLength(1);

      await flushMicrotasks();
      expect(invokeMock).toHaveBeenCalledWith('update_compose_block', {
        block: expect.objectContaining({ content: 'V1' }),
      });
    });

    it('redo restores after undo and persists it', async () => {
      useComposeStore.setState({ blocks: [makeBlock({ content: 'V1' })] });
      useComposeStore.getState().pushUndo();
      useComposeStore.setState({ blocks: [makeBlock({ content: 'V2' })] });

      useComposeStore.getState().undo();
      useComposeStore.getState().redo();

      expect(useComposeStore.getState().blocks[0].content).toBe('V2');

      await flushMicrotasks();
      expect(invokeMock).toHaveBeenCalledWith('update_compose_block', {
        block: expect.objectContaining({ content: 'V2' }),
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

  // ==================== Block Position ====================

  describe('updateBlockPosition', () => {
    it('updates x, y of specified block and persists the latest position', async () => {
      vi.useFakeTimers();
      useComposeStore.setState({
        blocks: [
          makeBlock({ id: 'b1', x: 0, y: 0 }),
          makeBlock({ id: 'b2', x: 100, y: 100 }),
        ],
      });

      useComposeStore.getState().updateBlockPosition('b1', 50, 75);

      const b1 = useComposeStore.getState().blocks.find((b) => b.id === 'b1');
      expect(b1?.x).toBe(50);
      expect(b1?.y).toBe(75);

      // b2 should be unchanged
      const b2 = useComposeStore.getState().blocks.find((b) => b.id === 'b2');
      expect(b2?.x).toBe(100);

      await vi.advanceTimersByTimeAsync(150);
      expect(invokeMock).toHaveBeenCalledWith('update_compose_block', {
        block: expect.objectContaining({ id: 'b1', x: 50, y: 75 }),
      });
    });
  });

  // ==================== Groups ====================

  describe('groupBlocks', () => {
    it('assigns group_id to specified blocks and persists them', async () => {
      useComposeStore.setState({
        blocks: [
          makeBlock({ id: 'b1' }),
          makeBlock({ id: 'b2' }),
          makeBlock({ id: 'b3' }),
        ],
      });

      useComposeStore.getState().groupBlocks(['b1', 'b2'], 'grp1');

      const state = useComposeStore.getState();
      expect(state.blocks.find((b) => b.id === 'b1')?.group_id).toBe('grp1');
      expect(state.blocks.find((b) => b.id === 'b2')?.group_id).toBe('grp1');
      expect(state.blocks.find((b) => b.id === 'b3')?.group_id).toBeNull();

      await flushMicrotasks();
      expect(invokeMock).toHaveBeenCalledTimes(2);
      expect(invokeMock).toHaveBeenCalledWith('update_compose_block', {
        block: expect.objectContaining({ id: 'b1', group_id: 'grp1' }),
      });
      expect(invokeMock).toHaveBeenCalledWith('update_compose_block', {
        block: expect.objectContaining({ id: 'b2', group_id: 'grp1' }),
      });
    });
  });

  describe('ungroupBlocks', () => {
    it('removes group_id from blocks in group and persists them', async () => {
      useComposeStore.setState({
        blocks: [
          makeBlock({ id: 'b1', group_id: 'grp1' }),
          makeBlock({ id: 'b2', group_id: 'grp1' }),
          makeBlock({ id: 'b3', group_id: 'grp2' }),
        ],
      });

      useComposeStore.getState().ungroupBlocks('grp1');

      const state = useComposeStore.getState();
      expect(state.blocks.find((b) => b.id === 'b1')?.group_id).toBeNull();
      expect(state.blocks.find((b) => b.id === 'b2')?.group_id).toBeNull();
      expect(state.blocks.find((b) => b.id === 'b3')?.group_id).toBe('grp2');

      await flushMicrotasks();
      expect(invokeMock).toHaveBeenCalledTimes(2);
      expect(invokeMock).toHaveBeenCalledWith('update_compose_block', {
        block: expect.objectContaining({ id: 'b1', group_id: null }),
      });
      expect(invokeMock).toHaveBeenCalledWith('update_compose_block', {
        block: expect.objectContaining({ id: 'b2', group_id: null }),
      });
    });
  });

  // ==================== Connect Mode ====================

  describe('toggleConnectMode', () => {
    it('toggles connect mode on/off', () => {
      useComposeStore.getState().toggleConnectMode();
      expect(useComposeStore.getState().connectMode).toBe(true);
      useComposeStore.getState().toggleConnectMode();
      expect(useComposeStore.getState().connectMode).toBe(false);
    });

    it('resets connectFromId on toggle', () => {
      useComposeStore.setState({ connectFromId: 'b1' });
      useComposeStore.getState().toggleConnectMode();
      expect(useComposeStore.getState().connectFromId).toBeNull();
    });
  });

  // ==================== Snap to Grid ====================

  describe('toggleSnapToGrid', () => {
    it('toggles snap to grid', () => {
      expect(useComposeStore.getState().snapToGrid).toBe(false);
      useComposeStore.getState().toggleSnapToGrid();
      expect(useComposeStore.getState().snapToGrid).toBe(true);
      useComposeStore.getState().toggleSnapToGrid();
      expect(useComposeStore.getState().snapToGrid).toBe(false);
    });
  });

  // ==================== Deselect Document ====================

  describe('deselectDocument', () => {
    it('clears all active state', () => {
      useComposeStore.setState({
        activeDocument: { id: 'doc1', title: 'Test', template: null, created_at: '', updated_at: '' },
        blocks: [makeBlock()],
        connections: [{ id: 'conn1', document_id: 'doc1', from_block_id: 'b1', to_block_id: 'b2', conn_type: 'flow', label: null }],
        snapshots: [],
        selectedBlockId: 'b1',
        zoom: 1.5,
        panOffset: { x: 100, y: 200 },
      });

      useComposeStore.getState().deselectDocument();

      const state = useComposeStore.getState();
      expect(state.activeDocument).toBeNull();
      expect(state.blocks).toEqual([]);
      expect(state.connections).toEqual([]);
      expect(state.selectedBlockId).toBeNull();
      expect(state.zoom).toBe(1);
      expect(state.panOffset).toEqual({ x: 0, y: 0 });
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
});
