import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { invoke } from '@tauri-apps/api/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BufferHeader } from '../../components/clips/BufferHeader';
import type { SourceFileContext } from '../../lib/sourceContext';

vi.mock('../../components/common/AppDialogs', () => ({
  useAppDialogs: () => ({
    showAlert: vi.fn(),
  }),
}));

const sourceFileContext: SourceFileContext = {
  key: 'path:C:\\missing\\main.rs',
  fileName: 'main.rs',
  filePath: 'C:\\missing\\main.rs',
  kind: 'local',
  meta: {
    confidence: 'high',
    method: 'title_parse',
  },
};

describe('BufferHeader', () => {
  beforeEach(() => {
    vi.mocked(invoke).mockReset();
    vi.mocked(invoke).mockImplementation(async (command: string) => {
      if (command === 'probe_source_file_actions') {
        return {
          has_path: true,
          exists: false,
          can_copy_path: true,
          can_reveal_in_explorer: false,
          can_open_file: false,
        };
      }
      if (command === 'copy_source_file_path') {
        return undefined;
      }
      throw new Error(`Unhandled invoke: ${command}`);
    });
  });

  it('shows honest file-scope actions for a missing source file', async () => {
    const clearScope = vi.fn();

    render(
      <BufferHeader
        clipCount={8}
        viewMode="matrix"
        onViewModeChange={vi.fn()}
        onCalendarToggle={vi.fn()}
        isCalendarOpen={false}
        sourceFileContext={sourceFileContext}
        onClearSourceFileContext={clearScope}
      />,
    );

    fireEvent.click(screen.getByText('main.rs').closest('button')!);

    await waitFor(() => {
      expect(screen.getByText('actions.copy_path')).toBeInTheDocument();
    });

    expect(screen.queryByText('actions.reveal')).not.toBeInTheDocument();
    expect(screen.queryByText('actions.open')).not.toBeInTheDocument();
    expect(screen.getByText('labels.not_found')).toBeInTheDocument();

    fireEvent.click(screen.getByText('actions.copy_path'));

    await waitFor(() => {
      expect(vi.mocked(invoke)).toHaveBeenCalledWith('copy_source_file_path', {
        filePath: 'C:\\missing\\main.rs',
      });
    });

    fireEvent.click(screen.getByText('main.rs').closest('button')!);
    await waitFor(() => {
      expect(screen.getByText('actions.clear')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('actions.clear'));
    expect(clearScope).toHaveBeenCalledTimes(1);
  });
});
