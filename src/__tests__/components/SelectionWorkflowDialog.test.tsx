import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { SelectionWorkflowDialog } from '../../components/clips/SelectionWorkflowDialog';

describe('SelectionWorkflowDialog', () => {
  it('disables AI workflows when AI is unavailable', () => {
    render(
      <SelectionWorkflowDialog
        kind="note"
        count={3}
        aiVisible={true}
        aiEnabled={false}
        aiLoading={false}
        busyMode={null}
        onClose={vi.fn()}
        onSelect={vi.fn()}
      />,
    );

    expect(screen.getByText('selection.workflow.note_title')).toBeInTheDocument();
    expect(screen.getByText('selection.workflow.selection_count')).toBeInTheDocument();

    const summaryButton = screen.getByText('selection.workflow.note_summary_title').closest('button');
    const structureButton = screen.getByText('selection.workflow.note_structure_title').closest('button');
    expect(summaryButton).toBeDisabled();
    expect(structureButton).toBeDisabled();
  });

  it('calls onSelect for enabled compose workflows', () => {
    const onSelect = vi.fn();

    render(
      <SelectionWorkflowDialog
        kind="compose"
        count={2}
        aiVisible={true}
        aiEnabled={true}
        aiLoading={false}
        busyMode={null}
        onClose={vi.fn()}
        onSelect={onSelect}
      />,
    );

    fireEvent.click(screen.getByText('selection.workflow.compose_summary_title'));

    expect(onSelect).toHaveBeenCalledWith('summary');
  });
});
