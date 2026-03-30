import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';

import { ComposeToolbar } from '../../components/compose/ComposeToolbar';
import type { ComposeBlock, ComposeDocument, ComposePresentationThemeId } from '../../lib/types';

const composeStoreState = vi.hoisted(() => ({
  activeDocument: null as ComposeDocument | null,
  blocks: [] as ComposeBlock[],
  selectedBlockId: null as string | null,
  activePresentationTheme: 'default' as ComposePresentationThemeId,
  deselectDocument: vi.fn(),
  renameDocument: vi.fn(),
  createSnapshot: vi.fn(),
  appendRowFromSpecs: vi.fn(),
  insertBlocksAtTarget: vi.fn(),
  pushUndo: vi.fn(),
  updateBlock: vi.fn(),
}));

vi.mock('../../store/composeStore', () => ({
  useComposeStore: (selector: (state: typeof composeStoreState) => unknown) => selector(composeStoreState),
}));

vi.mock('../../components/compose/AddBlockPopup', () => ({
  AddBlockPopup: () => null,
}));

vi.mock('../../components/compose/VersionHistory', () => ({
  VersionHistory: () => null,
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

describe('ComposeToolbar', () => {
  beforeEach(() => {
    composeStoreState.activeDocument = makeDocument();
    composeStoreState.blocks = [];
    composeStoreState.selectedBlockId = null;
    composeStoreState.activePresentationTheme = 'default';
    vi.mocked(invoke).mockReset();
    composeStoreState.deselectDocument.mockReset();
    composeStoreState.renameDocument.mockReset();
    composeStoreState.renameDocument.mockResolvedValue(undefined);
    composeStoreState.createSnapshot.mockReset();
    composeStoreState.createSnapshot.mockResolvedValue(undefined);
    composeStoreState.appendRowFromSpecs.mockReset();
    composeStoreState.appendRowFromSpecs.mockResolvedValue(undefined);
    composeStoreState.insertBlocksAtTarget.mockReset();
    composeStoreState.insertBlocksAtTarget.mockResolvedValue(undefined);
    composeStoreState.pushUndo.mockReset();
    composeStoreState.updateBlock.mockReset();
    composeStoreState.updateBlock.mockResolvedValue(undefined);
  });

  it('creates a two-column row from the layout menu', async () => {
    render(<ComposeToolbar showPreview={false} onTogglePreview={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'compose.toolbar.layout' }));
    fireEvent.click(screen.getByRole('button', { name: 'compose.quick_two_columns' }));

    await waitFor(() => {
      expect(composeStoreState.appendRowFromSpecs).toHaveBeenCalledTimes(1);
    });

    expect(composeStoreState.pushUndo).toHaveBeenCalledTimes(1);
    expect(composeStoreState.appendRowFromSpecs).toHaveBeenCalledWith([
      expect.objectContaining({
        blockType: 'text',
        content: '',
        width: 480,
      }),
      expect.objectContaining({
        blockType: 'text',
        content: '',
        width: 480,
      }),
    ]);
  });

  it('disables table of contents generation when there are no headings', () => {
    render(<ComposeToolbar showPreview={false} onTogglePreview={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'compose.toolbar.layout' }));

    expect(screen.getByRole('button', { name: 'tooltips.generate_toc' })).toBeDisabled();
  });

  it('creates a snapshot from the document menu', async () => {
    composeStoreState.blocks = [makeBlock({ id: 'heading-1', block_type: 'heading', content: 'Title' })];

    render(<ComposeToolbar showPreview={false} onTogglePreview={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'compose.toolbar.document' }));
    fireEvent.click(screen.getByRole('button', { name: 'compose.snapshot' }));

    await waitFor(() => {
      expect(composeStoreState.createSnapshot).toHaveBeenCalledTimes(1);
    });
  });

  it('shows presentation document badge and presentation workspace summary', () => {
    composeStoreState.activeDocument = makeDocument({ template: 'presentation' });
    composeStoreState.blocks = [
      makeBlock({ id: 'slide-1-title', block_type: 'heading', x: 0, y: 0 }),
      makeBlock({ id: 'slide-1-body', block_type: 'text', x: 1000, y: 0, sort_order: 1 }),
      makeBlock({ id: 'slide-2-body', block_type: 'text', x: 0, y: 1000, sort_order: 2 }),
    ];

    render(<ComposeToolbar showPreview={false} onTogglePreview={vi.fn()} />);

    expect(screen.getByText('compose.templates.presentation')).toBeInTheDocument();
    expect(screen.getByText('compose.workspace_summary_presentation')).toBeInTheDocument();
  });

  it('opens presenter notes tools for presentation documents', () => {
    composeStoreState.activeDocument = makeDocument({ template: 'presentation' });
    composeStoreState.blocks = [
      makeBlock({
        id: 'slide-1-title',
        block_type: 'heading',
        content: 'Launch',
        x: 0,
        y: 0,
        meta: JSON.stringify({ presentationNotes: 'Talk about rollout.' }),
      }),
    ];
    composeStoreState.selectedBlockId = 'slide-1-title';

    render(<ComposeToolbar showPreview={false} onTogglePreview={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'compose.toolbar.document' }));
    fireEvent.click(screen.getByRole('button', { name: 'compose.presenter_notes' }));

    expect(screen.getAllByText('compose.presenter_notes').length).toBeGreaterThan(1);
    expect(screen.getByDisplayValue('Talk about rollout.')).toBeInTheDocument();
  });

  it('shows print and pdf handout export for presentation documents', () => {
    composeStoreState.activeDocument = makeDocument({ template: 'presentation' });
    composeStoreState.blocks = [
      makeBlock({ id: 'slide-1-title', block_type: 'heading', content: 'Launch', x: 0, y: 0 }),
    ];

    render(<ComposeToolbar showPreview={false} onTogglePreview={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'actions.export' }));

    expect(screen.getByRole('button', { name: 'compose.export_print_pdf' })).toBeInTheDocument();
  });
});
