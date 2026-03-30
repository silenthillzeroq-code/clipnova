import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { invoke } from '@tauri-apps/api/core';
import type { Mock } from 'vitest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BufferMatrix } from '../../components/clips/BufferMatrix';
import type { Clip } from '../../lib/types';

const clipStoreState = vi.hoisted(() => ({
  togglePin: vi.fn(),
  deleteClip: vi.fn(),
  setActiveClip: vi.fn(),
  getDisplayClips: vi.fn(() => []),
  loadClipsBySourceFile: vi.fn().mockResolvedValue(undefined),
  clearSourceFileContext: vi.fn().mockResolvedValue(undefined),
  searchSnippets: new Map<string, string>(),
  searchQuery: '',
  sourceFileContext: null,
  sortKey: 'newest',
  filterKeys: new Set(['all']),
  dateFrom: null,
  dateTo: null,
  toggleFavorite: vi.fn(),
  togglePrivacy: vi.fn(),
  updateTags: vi.fn(),
  selectedClipIds: new Set<string>(),
  setSelectedClipIds: vi.fn((ids: Iterable<string>) => {
    clipStoreState.selectedClipIds = new Set(ids);
  }),
  clearSelection: vi.fn(() => {
    clipStoreState.selectedClipIds = new Set<string>();
  }),
}));

const appDialogsState = vi.hoisted(() => ({
  showAlert: vi.fn(),
  showConfirm: vi.fn(),
  showPrompt: vi.fn(),
}));

const composeStoreState = vi.hoisted(() => ({
  activeDocument: null as null | { id: string },
  appendRowFromSpecs: vi.fn().mockResolvedValue([]),
}));

const dragClipStoreState = vi.hoisted(() => ({
  startDrag: vi.fn(),
  cancelDrag: vi.fn(),
  wasDropped: false,
  clearDropFlag: vi.fn(),
}));

const noteStoreState = vi.hoisted(() => ({
  activeNote: null as null | { id: string },
  editorInsertClip: vi.fn().mockResolvedValue(undefined),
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
    showAlert: appDialogsState.showAlert,
    showConfirm: appDialogsState.showConfirm,
    showPrompt: appDialogsState.showPrompt,
  }),
}));

vi.mock('../../components/clips/CalendarView', () => ({
  CalendarView: () => null,
}));

vi.mock('../../components/clips/SelectionToolbar', () => ({
  SelectionToolbar: () => null,
}));

vi.mock('../../components/common/ContextMenu', () => ({
  ContextMenu: ({
    items,
    onSelect,
  }: {
    items: Array<{ id?: string; label?: string; text?: string; type?: string; disabled?: boolean }>;
    onSelect: (id: string) => void;
  }) => (
    <div data-testid="ctx-menu">
      {items.map((entry, index) => {
        if (entry.type === 'separator') {
          return <div key={`sep-${index}`} data-testid="ctx-separator" />;
        }
        if (entry.type === 'label') {
          return <div key={`label-${index}`}>{entry.text}</div>;
        }
        return (
          <button key={entry.id} onClick={() => entry.id && onSelect(entry.id)} disabled={entry.disabled}>
            {entry.label}
          </button>
        );
      })}
    </div>
  ),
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
    source_project_name: null,
    source_project_path: null,
    ...overrides,
  };
}

describe('BufferMatrix', () => {
  beforeEach(() => {
    (clipStoreState.getDisplayClips as Mock).mockReset();
    (clipStoreState.getDisplayClips as Mock).mockReturnValue([]);
    clipStoreState.loadClipsBySourceFile.mockClear();
    clipStoreState.setActiveClip.mockClear();
    clipStoreState.clearSourceFileContext.mockClear();
    clipStoreState.updateTags.mockClear();
    clipStoreState.sourceFileContext = null;
    clipStoreState.sortKey = 'newest';
    clipStoreState.filterKeys = new Set(['all']);
    clipStoreState.dateFrom = null;
    clipStoreState.dateTo = null;
    clipStoreState.selectedClipIds = new Set<string>();
    clipStoreState.setSelectedClipIds.mockClear();
    clipStoreState.clearSelection.mockClear();
    appDialogsState.showAlert.mockReset();
    appDialogsState.showConfirm.mockReset();
    appDialogsState.showPrompt.mockReset();
    appDialogsState.showPrompt.mockResolvedValue(null);
    dragClipStoreState.startDrag.mockClear();
    dragClipStoreState.cancelDrag.mockClear();
    noteStoreState.activeNote = null;
    noteStoreState.editorInsertClip.mockClear();
    vi.mocked(invoke).mockReset();
    vi.mocked(invoke).mockImplementation(async (command: string) => {
      if (command === 'load_ai_config') {
        return {
          provider: 'openai',
          api_key: '',
          model: null,
          base_url: null,
          auto_categorize: false,
          auto_summary: false,
        };
      }
      if (command === 'get_local_ai_status') {
        return null;
      }
      if (command === 'probe_source_file_actions') {
        return {
          has_path: true,
          exists: false,
          can_copy_path: true,
          can_reveal_in_explorer: false,
          can_open_file: false,
        };
      }
      throw new Error(`Unhandled invoke: ${command}`);
    });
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

  it('opens the clip on plain click in compose mode instead of toggling hidden selection', () => {
    const clip = makeClip();
    (clipStoreState.getDisplayClips as Mock).mockReturnValue([clip]);
    composeStoreState.activeDocument = { id: 'doc-1' };
    const onClipClick = vi.fn();
    const { container } = render(
      <BufferMatrix
        clips={[clip]}
        activeClipId={null}
        onClipClick={onClipClick}
        viewMode="matrix"
        onViewModeChange={vi.fn()}
        isComposeActive
      />,
    );

    const card = container.querySelector('.cn-clip-wrapper');
    expect(card).not.toBeNull();
    fireEvent.click(card!);

    expect(onClipClick).toHaveBeenCalledWith(clip);
    expect(clipStoreState.setSelectedClipIds).not.toHaveBeenCalled();
  });

  it('shows only honest source-file context actions in the clip context menu', async () => {
    const sourceClip = makeClip({
      id: 'clip-source',
      content: 'fn main() {}',
      content_type: 'code',
      source_file_name: 'main.rs',
      source_file_path: 'C:\\missing\\main.rs',
      source_file_kind: 'local',
      source_file_meta: JSON.stringify({ confidence: 'high', method: 'title_parse' }),
    });
    (clipStoreState.getDisplayClips as Mock).mockReturnValue([sourceClip]);

    const { container } = render(
      <BufferMatrix
        clips={[sourceClip]}
        activeClipId={null}
        onClipClick={vi.fn()}
        viewMode="matrix"
        onViewModeChange={vi.fn()}
      />,
    );

    const card = container.querySelector('.cn-clip-wrapper');
    expect(card).not.toBeNull();
    fireEvent.contextMenu(card!);

    await waitFor(() => {
      expect(screen.getByText('actions.show_all_from_file')).toBeInTheDocument();
    });

    expect(screen.getByText('actions.copy_path')).toBeInTheDocument();
    expect(screen.queryByText('actions.reveal')).not.toBeInTheDocument();
    expect(screen.queryByText('actions.open')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'actions.ai_process' })).toBeDisabled();

    await waitFor(() => {
      expect(screen.getByText(/not found|labels\.not_found/i)).toBeInTheDocument();
    });
  });

  it('shows honest file actions in BY FILE group headers and can scope to that file', async () => {
    const firstClip = makeClip({
      id: 'clip-source-1',
      content: 'fn main() {}',
      content_type: 'code',
      source_file_name: 'main.rs',
      source_file_path: 'C:\\missing\\main.rs',
      source_file_kind: 'local',
      source_file_meta: JSON.stringify({ confidence: 'high', method: 'title_parse' }),
    });
    const secondClip = makeClip({
      id: 'clip-source-2',
      content: 'panic!(\"boom\")',
      content_type: 'code',
      source_file_name: 'main.rs',
      source_file_path: 'C:\\missing\\main.rs',
      source_file_kind: 'local',
      source_file_meta: JSON.stringify({ confidence: 'high', method: 'title_parse' }),
    });

    clipStoreState.sortKey = 'source_file';
    (clipStoreState.getDisplayClips as Mock).mockReturnValue([firstClip, secondClip]);

    const { container } = render(
      <BufferMatrix
        clips={[firstClip, secondClip]}
        activeClipId={null}
        onClipClick={vi.fn()}
        viewMode="list"
        onViewModeChange={vi.fn()}
      />,
    );

    const trigger = container.querySelector('.cn-buffer__group-actions-trigger');
    expect(trigger).not.toBeNull();
    fireEvent.click(trigger!);

    await waitFor(() => {
      expect(screen.getByText('actions.show_all_from_file')).toBeInTheDocument();
    });

    expect(screen.getByText('actions.copy_path')).toBeInTheDocument();
    expect(screen.queryByText('actions.reveal')).not.toBeInTheDocument();
    expect(screen.queryByText('actions.open')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText(/not found|labels\.not_found/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('actions.show_all_from_file'));

    await waitFor(() => {
      expect(clipStoreState.loadClipsBySourceFile).toHaveBeenCalledWith({
        key: 'path:C:\\missing\\main.rs',
        fileName: 'main.rs',
        filePath: 'C:\\missing\\main.rs',
        kind: 'local',
        meta: {
          confidence: 'high',
          method: 'title_parse',
        },
      });
    });
  });

  it('supports global arrow navigation and opens the focused clip on Enter', async () => {
    const firstClip = makeClip({ id: 'clip-1', content: 'First clip' });
    const secondClip = makeClip({ id: 'clip-2', content: 'Second clip' });
    (clipStoreState.getDisplayClips as Mock).mockReturnValue([firstClip, secondClip]);
    const onClipClick = vi.fn();

    const { container } = render(
      <BufferMatrix
        clips={[firstClip, secondClip]}
        activeClipId={null}
        onClipClick={onClipClick}
        viewMode="matrix"
        onViewModeChange={vi.fn()}
      />,
    );

    fireEvent.keyDown(window, { key: 'ArrowDown' });

    await waitFor(() => {
      expect(container.querySelector('.cn-clip-wrapper--focused')).not.toBeNull();
    });

    fireEvent.keyDown(window, { key: 'Enter' });

    expect(onClipClick).toHaveBeenCalledWith(firstClip);
  });

  it('edits clip tags from the context menu', async () => {
    const taggedClip = makeClip({ id: 'clip-tags', tags: ['old'] });
    (clipStoreState.getDisplayClips as Mock).mockReturnValue([taggedClip]);
    appDialogsState.showPrompt.mockResolvedValue('alpha, beta');

    const { container } = render(
      <BufferMatrix
        clips={[taggedClip]}
        activeClipId={null}
        onClipClick={vi.fn()}
        viewMode="matrix"
        onViewModeChange={vi.fn()}
      />,
    );

    const card = container.querySelector('.cn-clip-wrapper');
    expect(card).not.toBeNull();
    fireEvent.contextMenu(card!);

    await waitFor(() => {
      expect(screen.getByText('actions.tags')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('actions.tags'));

    await waitFor(() => {
      expect(clipStoreState.updateTags).toHaveBeenCalledWith('clip-tags', ['alpha', 'beta']);
    });
  });

  it('in notes mode inserts on simple click without starting drag', async () => {
    const noteClip = makeClip({ id: 'clip-note', content: 'Insert me once' });
    (clipStoreState.getDisplayClips as Mock).mockReturnValue([noteClip]);
    noteStoreState.activeNote = { id: 'note-1' };

    const { container } = render(
      <BufferMatrix
        clips={[noteClip]}
        activeClipId={null}
        onClipClick={vi.fn()}
        viewMode="matrix"
        onViewModeChange={vi.fn()}
        isNotesActive
      />,
    );

    const card = container.querySelector('.cn-clip-wrapper');
    expect(card).not.toBeNull();

    fireEvent.mouseDown(card!, { button: 0, clientX: 20, clientY: 20 });
    fireEvent.click(card!, { button: 0 });

    await waitFor(() => {
      expect(noteStoreState.editorInsertClip).toHaveBeenCalledWith(noteClip);
    });

    expect(dragClipStoreState.startDrag).not.toHaveBeenCalled();
    expect(dragClipStoreState.cancelDrag).toHaveBeenCalledTimes(1);
  });

  it('starts drag in notes mode only after explicit selection and pointer move', async () => {
    const noteClip = makeClip({ id: 'clip-drag', content: 'Drag me intentionally' });
    (clipStoreState.getDisplayClips as Mock).mockReturnValue([noteClip]);
    noteStoreState.activeNote = { id: 'note-1' };

    const { container } = render(
      <BufferMatrix
        clips={[noteClip]}
        activeClipId={null}
        onClipClick={vi.fn()}
        viewMode="matrix"
        onViewModeChange={vi.fn()}
        isNotesActive
      />,
    );

    const card = container.querySelector('.cn-clip-wrapper');
    expect(card).not.toBeNull();

    fireEvent.click(card!, { ctrlKey: true });
    fireEvent.mouseDown(card!, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.mouseMove(window, { clientX: 24, clientY: 24 });

    await waitFor(() => {
      expect(dragClipStoreState.startDrag).toHaveBeenCalledTimes(1);
    });

    expect(noteStoreState.editorInsertClip).not.toHaveBeenCalled();
  });
});
