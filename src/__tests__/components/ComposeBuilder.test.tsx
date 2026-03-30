import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ComposeBuilder } from '../../components/compose/ComposeBuilder';
import type { ComposeBlock, ComposeDocument } from '../../lib/types';

const composeStoreState = vi.hoisted(() => ({
  activeDocument: null as ComposeDocument | null,
  blocks: [] as ComposeBlock[],
  selectedBlockId: null as string | null,
  insertBlocksAtTarget: vi.fn(),
  applyListLayout: vi.fn(),
  deleteBlock: vi.fn(),
  selectBlock: vi.fn(),
  setExpandBlockId: vi.fn(),
  pushUndo: vi.fn(),
  undo: vi.fn(),
  redo: vi.fn(),
}));

const dragClipStoreState = vi.hoisted(() => ({
  isDragging: false,
  endDrag: vi.fn(() => []),
  cancelDrag: vi.fn(),
}));

vi.mock('../../store/composeStore', () => ({
  useComposeStore: Object.assign(
    (selector: (state: typeof composeStoreState) => unknown) => selector(composeStoreState),
    {
      getState: () => composeStoreState,
    },
  ),
}));

vi.mock('../../store/dragClipStore', () => ({
  useDragClipStore: Object.assign(
    (selector: (state: typeof dragClipStoreState) => unknown) => selector(dragClipStoreState),
    {
      getState: () => dragClipStoreState,
    },
  ),
}));

vi.mock('../../components/compose/ComposeBlock', () => ({
  ComposeBlock: ({ block }: { block: ComposeBlock }) => (
    <div data-testid={`compose-block-${block.id}`} id={`compose-block-${block.id}`}>
      {block.block_type}:{block.id}
    </div>
  ),
}));

vi.mock('../../components/compose/BlockSearch', () => ({
  BlockSearch: () => null,
}));

function makeDocument(overrides: Partial<ComposeDocument> = {}): ComposeDocument {
  return {
    id: 'doc-1',
    title: 'Document',
    template: null,
    created_at: '2026-03-21T12:00:00Z',
    updated_at: '2026-03-21T12:00:00Z',
    ...overrides,
  };
}

function makeBlock(overrides: Partial<ComposeBlock> = {}): ComposeBlock {
  return {
    id: 'block-1',
    document_id: 'doc-1',
    block_type: 'text',
    content: 'Block content',
    meta: null,
    x: 0,
    y: 0,
    width: 320,
    height: 120,
    sort_order: 0,
    source_clip_id: null,
    pinned_clip_ids: null,
    created_at: '2026-03-21T12:00:00Z',
    updated_at: '2026-03-21T12:00:00Z',
    ...overrides,
  };
}

describe('ComposeBuilder', () => {
  beforeEach(() => {
    composeStoreState.activeDocument = makeDocument();
    composeStoreState.blocks = [];
    composeStoreState.selectedBlockId = null;
    composeStoreState.insertBlocksAtTarget.mockReset();
    composeStoreState.insertBlocksAtTarget.mockResolvedValue([]);
    composeStoreState.applyListLayout.mockReset();
    composeStoreState.applyListLayout.mockResolvedValue(undefined);
    composeStoreState.deleteBlock.mockReset();
    composeStoreState.selectBlock.mockReset();
    composeStoreState.setExpandBlockId.mockReset();
    composeStoreState.pushUndo.mockReset();
    composeStoreState.undo.mockReset();
    composeStoreState.redo.mockReset();

    dragClipStoreState.isDragging = false;
    dragClipStoreState.endDrag.mockReset();
    dragClipStoreState.endDrag.mockReturnValue([]);
    dragClipStoreState.cancelDrag.mockReset();
  });

  it('selects the lead block when a row label is clicked', () => {
    composeStoreState.blocks = [
      makeBlock({ id: 'row-1-a', x: 0, y: 0 }),
      makeBlock({ id: 'row-1-b', x: 1000, y: 0, sort_order: 1 }),
      makeBlock({ id: 'row-2-a', x: 0, y: 1000, sort_order: 2 }),
    ];

    render(<ComposeBuilder />);

    const rowLabels = screen.getAllByRole('button', { name: 'compose.row_label' });
    fireEvent.click(rowLabels[1]);

    expect(composeStoreState.selectBlock).toHaveBeenCalledWith('row-2-a');
  });

  it('creates a new two-column row below the current row', async () => {
    composeStoreState.blocks = [makeBlock({ id: 'lead', x: 0, y: 0 })];
    composeStoreState.insertBlocksAtTarget.mockResolvedValueOnce([
      makeBlock({
        id: 'new-1',
        x: 0,
        y: 1000,
        sort_order: 1,
      }),
      makeBlock({
        id: 'new-2',
        x: 1000,
        y: 1000,
        sort_order: 2,
      }),
    ]);

    render(<ComposeBuilder />);

    fireEvent.click(screen.getByRole('button', { name: 'compose.toolbar.layout' }));
    fireEvent.click(screen.getByRole('button', { name: 'compose.quick_two_columns' }));

    await waitFor(() => {
      expect(composeStoreState.insertBlocksAtTarget).toHaveBeenCalledTimes(1);
    });

    expect(composeStoreState.pushUndo).toHaveBeenCalledTimes(1);
    expect(composeStoreState.insertBlocksAtTarget).toHaveBeenCalledWith(
      { kind: 'row', rowIndex: 1 },
      expect.arrayContaining([
        expect.objectContaining({
          blockType: 'text',
          content: '',
          sourceClipId: null,
          width: 480,
          pinnedClipIds: null,
        }),
        expect.objectContaining({
          blockType: 'text',
          content: '',
          sourceClipId: null,
          width: 480,
          pinnedClipIds: null,
        }),
      ]),
      undefined,
    );
    expect(composeStoreState.applyListLayout).not.toHaveBeenCalled();
  });

  it('adds a text block to the end of the selected row through insert target flow', async () => {
    composeStoreState.blocks = [
      makeBlock({ id: 'left', x: 0, y: 0 }),
      makeBlock({ id: 'right', x: 1000, y: 0, sort_order: 1 }),
    ];

    render(<ComposeBuilder />);

    fireEvent.click(screen.getByRole('button', { name: 'compose.toolbar.insert' }));
    fireEvent.click(screen.getByRole('button', { name: 'compose.block_types.text' }));

    await waitFor(() => {
      expect(composeStoreState.insertBlocksAtTarget).toHaveBeenCalledTimes(1);
    });

    expect(composeStoreState.pushUndo).toHaveBeenCalledTimes(1);
    expect(composeStoreState.insertBlocksAtTarget).toHaveBeenCalledWith(
      { kind: 'cell', rowIndex: 0, columnIndex: 2 },
      [
        expect.objectContaining({
          blockType: 'text',
          content: '',
          sourceClipId: null,
          width: 320,
          pinnedClipIds: null,
        }),
      ],
      undefined,
    );
  });

  it('adds a media block to the end of the selected row through insert target flow', async () => {
    composeStoreState.blocks = [
      makeBlock({ id: 'left', x: 0, y: 0 }),
      makeBlock({ id: 'right', x: 1000, y: 0, sort_order: 1 }),
    ];

    render(<ComposeBuilder />);

    fireEvent.click(screen.getByRole('button', { name: 'compose.toolbar.insert' }));
    fireEvent.click(screen.getByRole('button', { name: 'compose.block_types.media' }));

    await waitFor(() => {
      expect(composeStoreState.insertBlocksAtTarget).toHaveBeenCalledTimes(1);
    });

    expect(composeStoreState.pushUndo).toHaveBeenCalledTimes(1);
    expect(composeStoreState.insertBlocksAtTarget).toHaveBeenCalledWith(
      { kind: 'cell', rowIndex: 0, columnIndex: 2 },
      [
        expect.objectContaining({
          blockType: 'media',
          content: '',
          meta: null,
          width: 440,
        }),
      ],
      undefined,
    );
  });

  it('adds a universal clip slot to the end of the selected row', async () => {
    composeStoreState.blocks = [
      makeBlock({ id: 'left', x: 0, y: 0 }),
      makeBlock({ id: 'right', x: 1000, y: 0, sort_order: 1 }),
    ];

    render(<ComposeBuilder />);

    fireEvent.click(screen.getByRole('button', { name: 'compose.toolbar.insert' }));
    fireEvent.click(screen.getByRole('button', { name: 'labels.clip' }));

    await waitFor(() => {
      expect(composeStoreState.insertBlocksAtTarget).toHaveBeenCalledTimes(1);
    });

    expect(composeStoreState.insertBlocksAtTarget).toHaveBeenCalledWith(
      { kind: 'cell', rowIndex: 0, columnIndex: 2 },
      [
        expect.objectContaining({
          blockType: 'text',
          content: '',
          meta: JSON.stringify({ clipSlot: true }),
          sourceClipId: null,
          width: 320,
          pinnedClipIds: null,
        }),
      ],
      undefined,
    );
  });

  it('duplicates the selected row through row insertion flow', async () => {
    composeStoreState.blocks = [
      makeBlock({ id: 'row-1-a', x: 0, y: 0, content: 'Alpha' }),
      makeBlock({ id: 'row-1-b', x: 1000, y: 0, sort_order: 1, content: 'Beta' }),
      makeBlock({ id: 'row-2-a', x: 0, y: 1000, sort_order: 2, content: 'Gamma' }),
    ];

    render(<ComposeBuilder />);

    fireEvent.click(screen.getAllByRole('button', { name: 'compose.toolbar.row' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'compose.row_actions.duplicate_row' }));

    await waitFor(() => {
      expect(composeStoreState.insertBlocksAtTarget).toHaveBeenCalledTimes(1);
    });

    expect(composeStoreState.pushUndo).toHaveBeenCalledTimes(1);
    expect(composeStoreState.insertBlocksAtTarget).toHaveBeenCalledWith(
      { kind: 'row', rowIndex: 1 },
      [
        expect.objectContaining({
          blockType: 'text',
          content: 'Alpha',
          meta: null,
          sourceClipId: null,
          width: 320,
          height: 120,
          pinnedClipIds: null,
        }),
        expect.objectContaining({
          blockType: 'text',
          content: 'Beta',
          meta: null,
          sourceClipId: null,
          width: 320,
          height: 120,
          pinnedClipIds: null,
        }),
      ],
      undefined,
    );
  });

  it('inserts a divider row below the selected row', async () => {
    composeStoreState.blocks = [makeBlock({ id: 'lead', x: 0, y: 0 })];

    render(<ComposeBuilder />);

    fireEvent.click(screen.getByRole('button', { name: 'compose.toolbar.row' }));
    fireEvent.click(screen.getByRole('button', { name: 'compose.row_actions.insert_divider' }));

    await waitFor(() => {
      expect(composeStoreState.insertBlocksAtTarget).toHaveBeenCalledTimes(1);
    });

    expect(composeStoreState.pushUndo).toHaveBeenCalledTimes(1);
    expect(composeStoreState.insertBlocksAtTarget).toHaveBeenCalledWith(
      { kind: 'row', rowIndex: 1 },
      [
        expect.objectContaining({
          blockType: 'separator',
          content: null,
          sourceClipId: null,
          width: 860,
          pinnedClipIds: null,
        }),
      ],
      undefined,
    );
  });

  it('moves the selected block with Alt+Arrow keys', async () => {
    composeStoreState.blocks = [
      makeBlock({ id: 'left', x: 0, y: 0 }),
      makeBlock({ id: 'right', x: 1000, y: 0, sort_order: 1 }),
      makeBlock({ id: 'bottom', x: 0, y: 1000, sort_order: 2 }),
    ];
    composeStoreState.selectedBlockId = 'left';

    render(<ComposeBuilder />);

    fireEvent.keyDown(window, { key: 'ArrowRight', altKey: true });

    await waitFor(() => {
      expect(composeStoreState.applyListLayout).toHaveBeenCalledTimes(1);
    });

    const [nextBlocks, selectedId] = composeStoreState.applyListLayout.mock.calls[0];
    expect(composeStoreState.pushUndo).toHaveBeenCalledTimes(1);
    expect(nextBlocks.map((block: ComposeBlock) => block.id)).toEqual(['right', 'left', 'bottom']);
    expect(nextBlocks.map((block: ComposeBlock) => `${block.id}:${block.x}:${block.y}`)).toEqual([
      'right:0:0',
      'left:1000:0',
      'bottom:0:1000',
    ]);
    expect(selectedId).toBe('left');
  });

  it('moves the selected row with Alt+Shift+Arrow keys', async () => {
    composeStoreState.blocks = [
      makeBlock({ id: 'top-row', x: 0, y: 0 }),
      makeBlock({ id: 'bottom-row', x: 0, y: 1000, sort_order: 1 }),
    ];
    composeStoreState.selectedBlockId = 'top-row';

    render(<ComposeBuilder />);

    fireEvent.keyDown(window, { key: 'ArrowDown', altKey: true, shiftKey: true });

    await waitFor(() => {
      expect(composeStoreState.applyListLayout).toHaveBeenCalledTimes(1);
    });

    const [nextBlocks, selectedId] = composeStoreState.applyListLayout.mock.calls[0];
    expect(composeStoreState.pushUndo).toHaveBeenCalledTimes(1);
    expect(nextBlocks.map((block: ComposeBlock) => `${block.id}:${block.y}`)).toEqual([
      'bottom-row:0',
      'top-row:1000',
    ]);
    expect(selectedId).toBe('top-row');
  });

  it('offers slide quick-start actions for empty presentation documents', async () => {
    composeStoreState.activeDocument = makeDocument({ template: 'presentation' });
    composeStoreState.blocks = [];

    render(<ComposeBuilder />);

    fireEvent.click(screen.getByRole('button', { name: 'compose.slide_templates.title_body' }));

    await waitFor(() => {
      expect(composeStoreState.insertBlocksAtTarget).toHaveBeenCalledTimes(1);
    });

    expect(composeStoreState.pushUndo).toHaveBeenCalledTimes(1);
    expect(composeStoreState.insertBlocksAtTarget).toHaveBeenCalledWith(
      { kind: 'row', rowIndex: 0 },
      [
        expect.objectContaining({
          blockType: 'heading',
          content: '# compose.slide_template_content.title',
          sourceClipId: null,
          width: 340,
          pinnedClipIds: null,
        }),
        expect.objectContaining({
          blockType: 'text',
          content: '- compose.slide_template_content.key_points\n- \n- ',
          sourceClipId: null,
          width: 600,
          pinnedClipIds: null,
        }),
      ],
      undefined,
    );
  });
});
