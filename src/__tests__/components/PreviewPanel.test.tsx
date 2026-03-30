import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';

import { PreviewPanel } from '../../components/compose/PreviewPanel';
import type { ComposeBlock, ComposePresentationThemeId } from '../../lib/types';

const composeStoreState = vi.hoisted(() => ({
  activeDocument: null as { id: string; template: string | null } | null,
  blocks: [] as ComposeBlock[],
  selectedBlockId: null as string | null,
  activePresentationTheme: 'default' as ComposePresentationThemeId,
  selectBlock: vi.fn(),
  updateBlock: vi.fn(),
  setPresentationTheme: vi.fn(),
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
    composeStoreState.activeDocument = null;
    composeStoreState.blocks = [];
    composeStoreState.selectedBlockId = null;
    composeStoreState.activePresentationTheme = 'default';
    composeStoreState.selectBlock.mockReset();
    composeStoreState.updateBlock.mockReset();
    composeStoreState.setPresentationTheme.mockReset();
    vi.mocked(invoke).mockReset();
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

  it('loads image previews from source clip ids when image block content is empty', async () => {
    vi.mocked(invoke).mockResolvedValueOnce('data:image/png;base64,preview');
    composeStoreState.blocks = [
      makeBlock({
        id: 'img-1',
        block_type: 'image',
        content: null,
        source_clip_id: 'clip-123',
      }),
    ];

    const { container } = render(<PreviewPanel />);

    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('get_image_thumbnail', { id: 'clip-123' });
    });

    const image = await waitFor(() => {
      const element = container.querySelector('.cn-preview-block__image');
      expect(element).not.toBeNull();
      return element as HTMLImageElement;
    });
    expect(image).toHaveAttribute('src', 'data:image/png;base64,preview');
  });

  it('renders media blocks with inline image, caption, and note', async () => {
    composeStoreState.blocks = [
      makeBlock({
        id: 'media-1',
        block_type: 'media',
        content: '<p>Speaker notes</p>',
        meta: JSON.stringify({
          caption: 'Launch overview',
          imageContent: 'data:image/png;base64,preview-media',
        }),
      }),
    ];

    const { container } = render(<PreviewPanel />);

    const image = await waitFor(() => {
      const element = container.querySelector('.cn-preview-block__image');
      expect(element).not.toBeNull();
      return element as HTMLImageElement;
    });

    expect(image).toHaveAttribute('src', 'data:image/png;base64,preview-media');
    expect(screen.getByText('Launch overview')).toBeInTheDocument();
    expect(screen.getByText('Speaker notes')).toBeInTheDocument();
  });

  it('groups presentation preview by row instead of turning every block into a separate slide', () => {
    composeStoreState.activeDocument = { id: 'doc-1', template: 'presentation' };
    composeStoreState.blocks = [
      makeBlock({ id: 'slide-1-title', block_type: 'heading', content: 'Title', x: 0, y: 0, width: 320 }),
      makeBlock({ id: 'slide-1-body', block_type: 'text', content: 'Body', x: 1000, y: 0, width: 640, sort_order: 1 }),
      makeBlock({ id: 'slide-2-body', block_type: 'text', content: 'Second slide', x: 0, y: 1000, width: 640, sort_order: 2 }),
    ];

    const { container } = render(<PreviewPanel />);

    const slides = container.querySelectorAll('.cn-preview-panel__slide');
    expect(slides).toHaveLength(2);
    expect(slides[0]?.querySelectorAll('.cn-preview-panel__slide-cell')).toHaveLength(2);
    expect(slides[1]?.querySelectorAll('.cn-preview-panel__slide-cell')).toHaveLength(1);
    expect(container.querySelector('.cn-preview-panel__presentation')).not.toBeNull();
  });

  it('keeps mixed presentation slides width-aware and footnote-free', () => {
    composeStoreState.activeDocument = { id: 'doc-1', template: 'presentation' };
    composeStoreState.blocks = [
      makeBlock({
        id: 'slide-1-image',
        block_type: 'image',
        content: 'data:image/png;base64,preview-image',
        x: 0,
        y: 0,
        width: 640,
      }),
      makeBlock({
        id: 'slide-1-body',
        block_type: 'text',
        content: 'Body text with a reference [^1]',
        x: 1000,
        y: 0,
        width: 320,
        sort_order: 1,
      }),
      makeBlock({
        id: 'slide-1-code',
        block_type: 'code',
        content: 'const answer = 42;',
        x: 2000,
        y: 0,
        width: 320,
        sort_order: 2,
      }),
      makeBlock({
        id: 'slide-1-footnote',
        block_type: 'text',
        content: 'This footnote should not render in a slide',
        meta: JSON.stringify({ footnote: true }),
        x: 3000,
        y: 0,
        width: 220,
        sort_order: 3,
      }),
    ];

    const { container } = render(<PreviewPanel />);

    const slide = container.querySelector('.cn-preview-panel__slide');
    expect(slide).not.toBeNull();
    expect(slide).toHaveClass('cn-preview-panel__slide--mixed');
    expect(within(slide as HTMLElement).getByText('Body text with a reference')).toBeInTheDocument();
    expect(within(slide as HTMLElement).queryByText('[^1]')).not.toBeInTheDocument();
    expect(within(slide as HTMLElement).queryByText('This footnote should not render in a slide')).not.toBeInTheDocument();

    const cells = (slide as HTMLElement).querySelectorAll('.cn-preview-panel__slide-cell');
    expect(cells).toHaveLength(3);
    expect(cells[0]).toHaveClass('cn-preview-panel__slide-cell--visual');
    expect(cells[1]).toHaveClass('cn-preview-panel__slide-cell--text');
    expect(cells[2]).toHaveClass('cn-preview-panel__slide-cell--code');
    expect(cells[0]).toHaveAttribute('style', expect.stringContaining('50.00%'));
  });

  it('uses shared presentation theme selection instead of local preview-only state', () => {
    composeStoreState.activeDocument = { id: 'doc-1', template: 'presentation' };
    composeStoreState.blocks = [makeBlock({ id: 'slide-1', block_type: 'text', content: 'Body' })];

    render(<PreviewPanel />);

    fireEvent.click(screen.getByRole('button', { name: 'tooltips.visual_settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'compose.themes.dark' }));

    expect(composeStoreState.setPresentationTheme).toHaveBeenCalledWith('dark');
  });
});
