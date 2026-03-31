import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';

import { SpotlightSearch } from '../../components/clips/SpotlightSearch';
import { AppDialogsProvider } from '../../components/common/AppDialogs';
import type { Clip } from '../../lib/types';

const mockUseAiReadiness = vi.hoisted(() => vi.fn());
const mockCanUseAiTask = vi.hoisted(() => vi.fn());
const mockGetAiTaskStatus = vi.hoisted(() => vi.fn());

vi.mock('../../lib/aiReadiness', () => ({
  useAiReadiness: mockUseAiReadiness,
}));

vi.mock('../../lib/aiCapabilities', () => ({
  canUseAiTask: mockCanUseAiTask,
  getAiTaskStatus: mockGetAiTaskStatus,
}));

function makeClip(id: string, content: string): Clip {
  return {
    id,
    content,
    content_type: 'text',
    content_hash: `hash-${id}`,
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
  };
}

function renderSpotlight() {
  const rendered = render(
    <AppDialogsProvider>
      <SpotlightSearch isOpen onClose={vi.fn()} />
    </AppDialogsProvider>,
  );

  fireEvent.click(screen.getByTitle('tooltips.list_view'));
  return rendered;
}

describe('SpotlightSearch', () => {
  beforeEach(() => {
    vi.mocked(invoke).mockReset();
    mockCanUseAiTask.mockReset();
    mockGetAiTaskStatus.mockReset();
    mockUseAiReadiness.mockReturnValue({
      readiness: {
        mode: 'hybrid',
        sensitivePolicy: 'ask_every_time',
      },
    });
    mockCanUseAiTask.mockReturnValue(true);
    mockGetAiTaskStatus.mockReturnValue('ready');
    vi.mocked(invoke).mockImplementation(async (command: string) => {
      if (command === 'get_clips') {
        return [];
      }
      if (command === 'search_clips_highlighted' || command === 'search_clips') {
        return [];
      }
      if (command === 'semantic_search' || command === 'ai_smart_search') {
        return [];
      }
      throw new Error(`Unhandled invoke: ${command}`);
    });
  });

  it('enriches normal spotlight search with semantic matches when available', async () => {
    vi.mocked(invoke).mockImplementation(async (command: string) => {
      if (command === 'get_clips') {
        return [];
      }
      if (command === 'search_clips_highlighted') {
        return [
          {
            ...makeClip('fts-1', 'Exact secret query hit'),
            snippet: 'Exact <mark>secret query</mark> hit',
          },
        ];
      }
      if (command === 'search_clips') {
        return [];
      }
      if (command === 'semantic_search') {
        return [
          makeClip('fts-1', 'Exact secret query hit'),
          makeClip('sem-1', 'Meaning-based result'),
        ];
      }
      if (command === 'ai_smart_search') {
        return [];
      }
      throw new Error(`Unhandled invoke: ${command}`);
    });

    renderSpotlight();

    fireEvent.change(screen.getByPlaceholderText('spotlight.placeholder'), {
      target: { value: 'secret query' },
    });

    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('search_clips_highlighted', {
        query: 'secret query',
        limit: 60,
      });
      expect(invoke).toHaveBeenCalledWith('semantic_search', {
        query: 'secret query',
        privacySensitive: true,
      });
    });

    expect(screen.getByText('Meaning-based result')).toBeInTheDocument();
    expect(screen.getByText('spotlight.reason_exact')).toBeInTheDocument();
    expect(screen.getByText('spotlight.reason_meaning')).toBeInTheDocument();
  });

  it('falls back to deterministic full-text search when semantic search is unavailable', async () => {
    mockCanUseAiTask.mockImplementation((_readiness: unknown, task: string) => task !== 'semantic_search');
    mockGetAiTaskStatus.mockImplementation((_readiness: unknown, task: string) => (
      task === 'semantic_search' ? 'provider_limit' : 'ready'
    ));
    vi.mocked(invoke).mockImplementation(async (command: string) => {
      if (command === 'get_clips') {
        return [];
      }
      if (command === 'search_clips_highlighted') {
        return [
          {
            ...makeClip('fts-1', 'Exact-only result'),
            snippet: 'Exact-only result',
          },
        ];
      }
      if (command === 'search_clips') {
        return [];
      }
      if (command === 'semantic_search' || command === 'ai_smart_search') {
        return [];
      }
      throw new Error(`Unhandled invoke: ${command}`);
    });

    renderSpotlight();

    fireEvent.change(screen.getByPlaceholderText('spotlight.placeholder'), {
      target: { value: 'secret query' },
    });

    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('search_clips_highlighted', {
        query: 'secret query',
        limit: 60,
      });
    });

    expect(invoke).not.toHaveBeenCalledWith('semantic_search', expect.anything());
    expect(screen.getByText('Exact-only result')).toBeInTheDocument();
    expect(screen.queryByText('spotlight.semantic_unavailable')).not.toBeInTheDocument();
  });

  it('shows privacy policy notice when smart search is blocked for sensitive queries', async () => {
    mockCanUseAiTask.mockImplementation((_readiness: unknown, task: string) => task !== 'smart_search');
    mockGetAiTaskStatus.mockImplementation((_readiness: unknown, task: string) => (
      task === 'smart_search' ? 'blocked_privacy' : 'ready'
    ));

    renderSpotlight();

    fireEvent.change(screen.getByPlaceholderText('spotlight.placeholder'), {
      target: { value: 'secret query' },
    });

    fireEvent.click(screen.getByTitle('spotlight.ai_search'));

    await waitFor(() => {
      expect(screen.getByText('settings.ai.local.policy_descriptions.ask_every_time')).toBeInTheDocument();
    });

    expect(invoke).not.toHaveBeenCalledWith('ai_smart_search', expect.anything());
  });

  it('labels AI search results as AI when the dedicated mode is used', async () => {
    vi.mocked(invoke).mockImplementation(async (command: string) => {
      if (command === 'get_clips') {
        return [];
      }
      if (command === 'search_clips_highlighted' || command === 'search_clips' || command === 'semantic_search') {
        return [];
      }
      if (command === 'ai_smart_search') {
        return [makeClip('ai-1', 'AI interpreted result')];
      }
      throw new Error(`Unhandled invoke: ${command}`);
    });

    renderSpotlight();

    fireEvent.change(screen.getByPlaceholderText('spotlight.placeholder'), {
      target: { value: 'find the thing I meant' },
    });

    fireEvent.click(screen.getByTitle('spotlight.ai_search'));

    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('ai_smart_search', {
        query: 'find the thing I meant',
        privacySensitive: true,
      });
    });

    expect(screen.getByText('AI interpreted result')).toBeInTheDocument();
    expect(screen.getByText('spotlight.reason_ai')).toBeInTheDocument();
  });
});
