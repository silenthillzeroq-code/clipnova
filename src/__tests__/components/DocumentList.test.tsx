import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DocumentList } from '../../components/compose/DocumentList';
import type { ComposeDocument } from '../../lib/types';

const composeStoreState = vi.hoisted(() => ({
  documents: [] as ComposeDocument[],
  isLoading: false,
  createDocument: vi.fn(),
  createDocumentFromTemplate: vi.fn(),
  selectDocument: vi.fn(),
  deleteDocument: vi.fn(),
}));

vi.mock('../../store/composeStore', () => ({
  useComposeStore: Object.assign(
    (selector: (state: typeof composeStoreState) => unknown) => selector(composeStoreState),
    {
      getState: () => composeStoreState,
    },
  ),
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

describe('DocumentList', () => {
  beforeEach(() => {
    composeStoreState.documents = [];
    composeStoreState.isLoading = false;
    composeStoreState.createDocument.mockReset();
    composeStoreState.createDocument.mockResolvedValue(makeDocument({ id: 'doc-blank' }));
    composeStoreState.createDocumentFromTemplate.mockReset();
    composeStoreState.createDocumentFromTemplate.mockResolvedValue(
      makeDocument({ id: 'doc-template', template: 'readme' }),
    );
    composeStoreState.selectDocument.mockReset();
    composeStoreState.deleteDocument.mockReset();
  });

  it('creates a seeded document directly from a non-blank template', async () => {
    render(<DocumentList />);

    fireEvent.click(screen.getByTitle('compose.new_document'));
    fireEvent.click(screen.getByRole('button', { name: 'compose.templates.readme' }));

    await waitFor(() => {
      expect(composeStoreState.createDocumentFromTemplate).toHaveBeenCalledTimes(1);
    });

    expect(composeStoreState.createDocumentFromTemplate).toHaveBeenCalledWith(
      'compose.templates.readme',
      'readme',
      [
        { blockType: 'heading', content: '# Project Name' },
        { blockType: 'text', content: 'Project description goes here.' },
        { blockType: 'heading', content: '## Installation' },
        { blockType: 'text', content: '```bash\nnpm install\n```' },
        { blockType: 'heading', content: '## Usage' },
        { blockType: 'text', content: 'Usage instructions here.' },
        { blockType: 'heading', content: '## License' },
        { blockType: 'text', content: 'MIT' },
      ],
    );
    expect(composeStoreState.createDocument).not.toHaveBeenCalled();

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'compose.templates.readme' })).toBeNull();
    });
  });

  it('creates a blank document without going through template seeding', async () => {
    render(<DocumentList />);

    fireEvent.click(screen.getByTitle('compose.new_document'));
    fireEvent.click(screen.getByRole('button', { name: 'compose.templates.blank' }));

    await waitFor(() => {
      expect(composeStoreState.createDocument).toHaveBeenCalledTimes(1);
    });

    expect(composeStoreState.createDocument).toHaveBeenCalledWith('compose.untitled', 'blank');
    expect(composeStoreState.createDocumentFromTemplate).not.toHaveBeenCalled();

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'compose.templates.blank' })).toBeNull();
    });
  });
});
