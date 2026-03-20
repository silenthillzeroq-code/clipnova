import { render, screen } from '@testing-library/react';
import type { Mock } from 'vitest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BufferMatrix } from '../../components/clips/BufferMatrix';
import type { Clip } from '../../lib/types';

const clipStoreState = vi.hoisted(() => ({
  togglePin: vi.fn(),
  deleteClip: vi.fn(),
  getDisplayClips: vi.fn(() => []),
  searchSnippets: new Map<string, string>(),
  searchQuery: '',
  sortKey: 'newest',
  filterKeys: new Set(['all']),
  dateFrom: null,
  dateTo: null,
  toggleFavorite: vi.fn(),
  togglePrivacy: vi.fn(),
}));

const composeStoreState = vi.hoisted(() => ({
  activeDocument: null,
  addBlock: vi.fn(),
}));

const dragClipStoreState = vi.hoisted(() => ({
  startDrag: vi.fn(),
  wasDropped: false,
  clearDropFlag: vi.fn(),
}));

const noteStoreState = vi.hoisted(() => ({
  activeNote: null,
  editorInsertClip: null,
}));

vi.mock('../../store/clipStore', () => ({
  useClipStore: (selector: (state: typeof clipStoreState) => unknown) => selector(clipStoreState),
}));

vi.mock('../../store/composeStore', () => ({
  useComposeStore: (selector: (state: typeof composeStoreState) => unknown) => selector(composeStoreState),
}));

vi.mock('../../store/dragClipStore', () => ({
  useDragClipStore: (selector: (state: typeof dragClipStoreState) => unknown) => selector(dragClipStoreState),
}));

vi.mock('../../store/noteStore', () => ({
  useNoteStore: (selector: (state: typeof noteStoreState) => unknown) => selector(noteStoreState),
}));

vi.mock('../../components/common/AppDialogs', () => ({
  useAppDialogs: () => ({
    showAlert: vi.fn(),
  }),
}));

vi.mock('../../components/clips/CalendarView', () => ({
  CalendarView: () => null,
}));

vi.mock('../../components/clips/SelectionToolbar', () => ({
  SelectionToolbar: () => null,
}));

vi.mock('../../components/common/ContextMenu', () => ({
  ContextMenu: () => null,
}));

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'clip-1',
    content: 'Visible clip content',
    content_type: 'text',
    content_hash: 'hash-1',
    created_at: '2025-01-01T12:00:00Z',
    updated_at: '2025-01-01T12:00:00Z',
    pinned: false,
    favorited: false,
    privacy_flag: false,
    deleted: false,
    source_app: null,
    source_url: null,
    source_title: null,
    ai_category: null,
    ai_summary: null,
    code_language: null,
    file_name: null,
    file_size: null,
    favicon: null,
    og_image: null,
    og_description: null,
    page_language: null,
    via_extension: false,
    tags: [],
    source_file_name: null,
    source_file_path: null,
    source_file_kind: null,
    source_file_meta: null,
    ...overrides,
  };
}

describe('BufferMatrix', () => {
  beforeEach(() => {
    (clipStoreState.getDisplayClips as Mock).mockReset();
    (clipStoreState.getDisplayClips as Mock).mockReturnValue([]);
  });

  it('shows the empty state and a zero header count when filters hide all clips', () => {
    const inputClips = [makeClip()];
    const { container } = render(
      <BufferMatrix
        clips={inputClips}
        activeClipId={null}
        onClipClick={vi.fn()}
        viewMode="list"
        onViewModeChange={vi.fn()}
      />,
    );

    expect(screen.getByText('empty_state.no_clips')).toBeInTheDocument();
    expect(container.querySelector('.cn-buffer-header__count')?.textContent?.trim()).toBe('0');
  });
});
