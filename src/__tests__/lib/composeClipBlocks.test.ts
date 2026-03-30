import { describe, expect, it } from 'vitest';

import {
  clipToComposeDraftSpec,
  createComposeClipSlotSpec,
  isComposeClipSlot,
  materializeClipIntoComposeBlock,
} from '../../lib/composeClipBlocks';
import type { Clip, ComposeBlock } from '../../lib/types';

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'clip-1',
    content: 'hello world',
    content_type: 'text',
    content_hash: 'hash-1',
    created_at: '2026-03-30T10:00:00Z',
    updated_at: '2026-03-30T10:00:00Z',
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

function makeBlock(overrides: Partial<ComposeBlock> = {}): ComposeBlock {
  return {
    id: 'block-1',
    document_id: 'doc-1',
    block_type: 'text',
    content: '',
    meta: JSON.stringify({ clipSlot: true }),
    x: 0,
    y: 0,
    width: 320,
    height: 120,
    sort_order: 0,
    source_clip_id: null,
    pinned_clip_ids: null,
    created_at: '2026-03-30T10:00:00Z',
    updated_at: '2026-03-30T10:00:00Z',
    ...overrides,
  };
}

describe('composeClipBlocks', () => {
  it('creates a universal clip slot spec', () => {
    expect(createComposeClipSlotSpec()).toEqual({
      blockType: 'text',
      content: '',
      meta: JSON.stringify({ clipSlot: true }),
      width: 320,
    });
  });

  it('detects clip slots only for empty unlinked text blocks', () => {
    expect(isComposeClipSlot(makeBlock())).toBe(true);
    expect(isComposeClipSlot(makeBlock({ content: 'manual text' }))).toBe(false);
    expect(isComposeClipSlot(makeBlock({ source_clip_id: 'clip-1' }))).toBe(false);
    expect(isComposeClipSlot(makeBlock({ block_type: 'image' }))).toBe(false);
  });

  it('maps clips to safe compose draft specs', () => {
    expect(clipToComposeDraftSpec(makeClip({ content_type: 'files', content: 'C:\\Temp\\a.txt' }))).toEqual({
      blockType: 'text',
      content: 'C:\\Temp\\a.txt',
      meta: null,
      sourceClipId: 'clip-1',
      width: 320,
    });

    expect(clipToComposeDraftSpec(makeClip({ content_type: 'image', content: '' }))).toEqual({
      blockType: 'image',
      content: null,
      meta: null,
      sourceClipId: 'clip-1',
      width: 360,
    });
  });

  it('materializes a dropped clip into a slot and removes slot metadata', () => {
    const nextBlock = materializeClipIntoComposeBlock(
      makeBlock(),
      makeClip({
        id: 'clip-code',
        content_type: 'code',
        content: 'const x = 1;',
        code_language: 'typescript',
      }),
    );

    expect(nextBlock.block_type).toBe('code');
    expect(nextBlock.content).toBe('const x = 1;');
    expect(nextBlock.source_clip_id).toBe('clip-code');
    expect(nextBlock.meta).toBe(JSON.stringify({ language: 'typescript' }));
    expect(nextBlock.width).toBe(460);
  });
});
