import { describe, expect, it } from 'vitest';

import { shouldLoadBufferAiReadiness } from '../../lib/bufferAiReadiness';

describe('shouldLoadBufferAiReadiness', () => {
  const clips = [
    { id: 'text-1', content_type: 'text' as const },
    { id: 'img-1', content_type: 'image' as const },
  ];

  it('stays disabled on home screen when only passive image clips are present', () => {
    expect(shouldLoadBufferAiReadiness({
      selectionWorkflowKind: null,
      hasContextMenu: false,
      activeClipId: null,
      clips,
    })).toBe(false);
  });

  it('enables readiness when context menu is open', () => {
    expect(shouldLoadBufferAiReadiness({
      selectionWorkflowKind: null,
      hasContextMenu: true,
      activeClipId: null,
      clips,
    })).toBe(true);
  });

  it('enables readiness when selection workflow is open', () => {
    expect(shouldLoadBufferAiReadiness({
      selectionWorkflowKind: 'compose',
      hasContextMenu: false,
      activeClipId: null,
      clips,
    })).toBe(true);
  });

  it('keeps passive clip focus from forcing full ai readiness', () => {
    expect(shouldLoadBufferAiReadiness({
      selectionWorkflowKind: null,
      hasContextMenu: false,
      activeClipId: 'text-1',
      clips,
    })).toBe(false);

    expect(shouldLoadBufferAiReadiness({
      selectionWorkflowKind: null,
      hasContextMenu: false,
      activeClipId: 'img-1',
      clips,
    })).toBe(false);
  });
});
