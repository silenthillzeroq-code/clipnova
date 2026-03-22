import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PreviewPanel } from '../../components/compose/PreviewPanel';
import type { ComposeBlock } from '../../lib/types';

const composeStoreState = vi.hoisted(() => ({
  blocks: [] as ComposeBlock[],
  selectedBlockId: null as string | null,
  selectBlock: vi.fn(),
  updateBlock: vi.fn(),
}));

vi.mock('../../store/composeStore', () => ({
  useComposeStore: (selector: (state: typeof composeStoreState) => unknown) => selector(composeStoreState),
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

vi.mock('../../components/compose/CodeHighlight', () => ({
  CodeHighlight: ({ code }: { code: string }) => <pre>{code}</pre>,
}));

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

describe('PreviewPanel', () => {
  beforeEach(() => {
    composeStoreState.blocks = [];
    composeStoreState.selectedBlockId = null;
    composeStoreState.selectBlock.mockReset();
    composeStoreState.updateBlock.mockReset();
  });

  it('numbers footnotes by live builder order instead of stored legacy refs', () => {
    composeStoreState.blocks = [
      makeBlock({
        id: 'intro',
        content: 'Intro text',
        x: 0,
        y: 0,
        sort_order: 5,
      }),
      makeBlock({
        id: 'footnote-b',
        content: 'Later note',
        x: 1000,
        y: 0,
        sort_order: 1,
        meta: JSON.stringify({ footnote: true, footnoteRef: '[99]' }),
      }),
      makeBlock({
        id: 'footnote-a',
        content: 'Earlier note',
        x: 0,
        y: 1000,
        sort_order: 0,
        meta: JSON.stringify({ footnote: true, footnoteRef: '[42]' }),
      }),
    ];

    render(<PreviewPanel />);

    const footnotesSection = screen.getByText('compose.footnotes').closest('.cn-preview-panel__footnotes');
    expect(footnotesSection).not.toBeNull();
    expect(screen.getAllByText(/\[1\]|\[2\]/)).toHaveLength(2);
    expect(screen.queryByText('[99]')).not.toBeInTheDocument();
    expect(screen.queryByText('[42]')).not.toBeInTheDocument();
    expect(within(footnotesSection as HTMLElement).getByText('Later note')).toBeInTheDocument();
    expect(within(footnotesSection as HTMLElement).getByText('Earlier note')).toBeInTheDocument();
  });

  it('selects the related block when a footnote item is clicked', () => {
    composeStoreState.blocks = [
      makeBlock({
        id: 'footnote-a',
        content: 'Linked note',
        meta: JSON.stringify({ footnote: true }),
      }),
    ];

    render(<PreviewPanel />);

    const footnotesSection = screen.getByText('compose.footnotes').closest('.cn-preview-panel__footnotes');
    fireEvent.click(within(footnotesSection as HTMLElement).getByText('Linked note'));

    expect(composeStoreState.selectBlock).toHaveBeenCalledWith('footnote-a');
  });
});
