import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';

import { SpotlightSearch } from '../../components/clips/SpotlightSearch';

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
      if (command === 'semantic_search' || command === 'ai_smart_search') {
        return [];
      }
      throw new Error(`Unhandled invoke: ${command}`);
    });
  });

  it('passes privacySensitive for semantic spotlight search', async () => {
    render(<SpotlightSearch isOpen onClose={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText('spotlight.placeholder'), {
      target: { value: 'secret query' },
    });

    fireEvent.click(screen.getByTitle('spotlight.mode_semantic'));

    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('semantic_search', {
        query: 'secret query',
        privacySensitive: true,
      });
    });
  });

  it('shows privacy policy notice when smart search is blocked for sensitive queries', async () => {
    mockCanUseAiTask.mockImplementation((_readiness: unknown, task: string) => task !== 'smart_search');
    mockGetAiTaskStatus.mockImplementation((_readiness: unknown, task: string) => (
      task === 'smart_search' ? 'blocked_privacy' : 'ready'
    ));

    render(<SpotlightSearch isOpen onClose={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText('spotlight.placeholder'), {
      target: { value: 'secret query' },
    });

    fireEvent.click(screen.getByTitle('spotlight.ai_search'));

    await waitFor(() => {
      expect(screen.getByText('settings.ai.local.policy_descriptions.ask_every_time')).toBeInTheDocument();
    });

    expect(invoke).not.toHaveBeenCalledWith('ai_smart_search', expect.anything());
  });
});
