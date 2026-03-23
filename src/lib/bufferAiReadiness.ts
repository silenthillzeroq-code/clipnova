import type { Clip } from './types';

interface BufferAiReadinessParams {
  selectionWorkflowKind: 'note' | 'compose' | null;
  hasContextMenu: boolean;
  activeClipId: string | null;
  clips: Pick<Clip, 'id' | 'content_type'>[];
}

export function shouldLoadBufferAiReadiness({
  selectionWorkflowKind,
  hasContextMenu,
  activeClipId: _activeClipId,
  clips: _clips,
}: BufferAiReadinessParams): boolean {
  if (selectionWorkflowKind !== null || hasContextMenu) {
    return true;
  }
  return false;
}
