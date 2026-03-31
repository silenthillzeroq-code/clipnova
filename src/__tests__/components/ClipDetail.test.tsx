import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';

import { ClipDetail } from '../../components/clips/ClipDetail';
import type { Clip } from '../../lib/types';

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const clipStoreState = vi.hoisted(() => ({
  togglePin: vi.fn(),
  toggleFavorite: vi.fn(),
  deleteClip: vi.fn(),
  updateClipInList: vi.fn(),
  setActiveClip: vi.fn(),
  loadClips: vi.fn().mockResolvedValue(undefined),
  loadClipsBySourceFile: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../store/clipStore', () => ({
  useClipStore: (selector: (state: typeof clipStoreState) => unknown) => selector(clipStoreState),
}));

vi.mock('../../components/common/AppDialogs', () => ({
  useAppDialogs: () => ({
    showAlert: vi.fn(),
    showConfirm: vi.fn().mockResolvedValue(true),
  }),
}));

vi.mock('../../components/clips/ImageEditor', () => ({
  ImageEditor: () => null,
}));

vi.mock('../../components/clips/CodeEditor', () => ({
  CodeEditor: () => null,
}));

vi.mock('../../components/clips/TextEditor', () => ({
  TextEditor: () => <div>text-editor</div>,
}));

vi.mock('../../lib/clipImage', () => ({
  resolveClipImageSource: vi.fn().mockResolvedValue({
    src: null,
    hasEdited: false,
    isEdited: false,
  }),
}));

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'clip-1',
    content: 'Primary clip',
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
    ocr_text: null,
    ocr_status: 'none',
    ocr_updated_at: null,
    ocr_error: null,
    ...overrides,
  };
}

function makeLocalAiConfig() {
  return {
    mode: 'cloud_only',
    sensitive_policy: 'allow_cloud',
    profile_mode: 'auto',
    selected_profile: null,
    selected_generation_model_id: null,
    selected_embedding_model_id: null,
    keep_embedding_warm: false,
    keep_generation_warm: false,
    enable_vision_lane: false,
    safe_mode: false,
    crash_count_24h: 0,
    context_size: null,
    gpu_layers: null,
    flash_attention: null,
    cache_type_k: null,
    cache_type_v: null,
  };
}

describe('ClipDetail', () => {
  beforeEach(() => {
    vi.mocked(invoke).mockReset();
    clipStoreState.setActiveClip.mockReset();
    clipStoreState.loadClips.mockClear();
    clipStoreState.loadClipsBySourceFile.mockClear();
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
      if (command === 'load_local_ai_config') {
        return makeLocalAiConfig();
      }
      if (command === 'get_local_ai_status') {
        return null;
      }
      if (command === 'get_transforms') {
        return [
          { id: 'summarize', name: 'Summarize', description: 'Summarize this clip', requires_ai: true },
        ];
      }
      if (command === 'find_related_clips') {
        return [makeClip({ id: 'related-1', content: 'Related clip content' })];
      }
      throw new Error(`Unhandled invoke: ${command}`);
    });
  });

  it('selects the related clip in focus instead of copying it', async () => {
    render(<ClipDetail clip={makeClip()} />);

    fireEvent.click(screen.getByTitle('tooltips.related'));

    await waitFor(() => {
      expect(screen.getByText('Related clip content')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Related clip content'));

    expect(clipStoreState.setActiveClip).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'related-1', content: 'Related clip content' }),
    );
  });

  it('shows AI setup state and AI transforms in the AI panel', async () => {
    render(<ClipDetail clip={makeClip()} />);

    fireEvent.click(screen.getByTitle('tooltips.ai'));

    await waitFor(() => {
      expect(screen.getByText('settings.ai.status_needs_setup')).toBeInTheDocument();
    });

    expect(screen.getByText('detail.ai_needs_setup')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('detail.ai_transforms')).toBeInTheDocument();
    });
    const summarizeButtons = screen.getAllByRole('button', { name: /Summarize/i });
    expect(summarizeButtons.some((button) => button.hasAttribute('disabled'))).toBe(true);
  });

  it('shows only honest source file actions when the file is missing', async () => {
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
      if (command === 'load_local_ai_config') {
        return makeLocalAiConfig();
      }
      if (command === 'get_local_ai_status') {
        return null;
      }
      if (command === 'get_transforms') {
        return [];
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

    render(<ClipDetail clip={makeClip({
      source_file_name: 'main.rs',
      source_file_path: 'C:\\missing\\main.rs',
      source_file_kind: 'local',
      source_file_meta: JSON.stringify({ confidence: 'high', method: 'title_parse' }),
    })}
    />);

    fireEvent.click(screen.getByTitle('tooltips.source_info'));

    await waitFor(() => {
      expect(screen.getByText('labels.not_found')).toBeInTheDocument();
    });

    expect(screen.getByRole('button', { name: 'actions.show_all_from_file' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'actions.copy_path' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'actions.reveal' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'actions.open' })).not.toBeInTheDocument();
  });

  it('guards AI transform buttons from duplicate clicks while an action is running', async () => {
    const transformRequest = deferred<string>();

    vi.mocked(invoke).mockImplementation(async (command: string) => {
      if (command === 'load_ai_config') {
        return {
          provider: 'openai',
          api_key: 'key',
          model: 'gpt-4.1-mini',
          base_url: null,
          auto_categorize: false,
          auto_summary: false,
        };
      }
      if (command === 'load_local_ai_config') {
        return makeLocalAiConfig();
      }
      if (command === 'get_local_ai_status') {
        return null;
      }
      if (command === 'get_transforms') {
        return [
          { id: 'summarize', name: 'Summarize', description: 'Summarize this clip', requires_ai: true },
        ];
      }
      if (command === 'apply_transform') {
        return transformRequest.promise;
      }
      throw new Error(`Unhandled invoke: ${command}`);
    });

    render(<ClipDetail clip={makeClip()} />);

    fireEvent.click(screen.getByTitle('tooltips.ai'));

    const summarizeButton = await screen.findByRole('button', { name: /Summarize/i });

    fireEvent.click(summarizeButton);
    fireEvent.click(summarizeButton);

    await waitFor(() => {
      expect(summarizeButton).toBeDisabled();
    });

    const applyTransformCalls = vi.mocked(invoke).mock.calls.filter(([command]) => command === 'apply_transform');
    expect(applyTransformCalls).toHaveLength(1);

    transformRequest.resolve('Summarized content');

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('detail.ai_action_completed');
    });
  });

  it('shows stored OCR status for image clips and can open the OCR panel', async () => {
    render(<ClipDetail clip={makeClip({
      content: 'file://clip-1',
      content_type: 'image',
      ocr_text: 'Detected OCR text',
      ocr_status: 'ready',
    })}
    />);

    const showTextButton = screen.getByRole('button', { name: /detail\.ocr_show_text|show text/i });
    fireEvent.click(showTextButton);

    await waitFor(() => {
      expect(screen.getByDisplayValue('Detected OCR text')).toBeInTheDocument();
    });
  });
});
