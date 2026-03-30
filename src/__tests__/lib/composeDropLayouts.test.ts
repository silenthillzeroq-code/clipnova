import { describe, expect, it } from 'vitest';

import { buildComposeDropInsertionPlan } from '../../lib/composeDropLayouts';
import type { Clip } from '../../lib/types';

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'clip-1',
    content: 'Clip content',
    content_type: 'text',
    content_hash: 'hash-1',
    source_app: 'Clipnova',
    source_title: 'Source title',
    source_url: null,
    ai_category: null,
    ai_summary: null,
    created_at: '2026-03-30T06:00:00Z',
    updated_at: '2026-03-30T06:00:00Z',
    pinned: false,
    favorited: false,
    privacy_flag: false,
    deleted: false,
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

describe('buildComposeDropInsertionPlan', () => {
  it('pairs adjacent image and note clips into a media block for documents', () => {
    const plan = buildComposeDropInsertionPlan(
      { kind: 'row', rowIndex: 0 },
      [
        makeClip({
          id: 'img-1',
          content_type: 'image',
          content: 'data:image/png;base64,aaa',
          source_title: 'Launch mockup',
        }),
        makeClip({
          id: 'text-1',
          content_type: 'text',
          content: 'Speaker notes',
        }),
      ],
      false,
    );

    expect(plan).toHaveLength(1);
    expect(plan[0]?.specs).toHaveLength(1);
    expect(plan[0]?.specs[0]).toMatchObject({
      blockType: 'media',
      content: 'Speaker notes',
      sourceClipId: 'img-1',
      width: 440,
    });
    expect(plan[0]?.specs[0]?.meta).toContain('Launch mockup');
  });

  it('splits larger visual document drops into multiple rows', () => {
    const plan = buildComposeDropInsertionPlan(
      { kind: 'row', rowIndex: 2 },
      [
        makeClip({ id: 'img-1', content_type: 'image', content: 'data:image/png;base64,1' }),
        makeClip({ id: 'img-2', content_type: 'image', content: 'data:image/png;base64,2' }),
        makeClip({ id: 'img-3', content_type: 'image', content: 'data:image/png;base64,3' }),
        makeClip({ id: 'img-4', content_type: 'image', content: 'data:image/png;base64,4' }),
      ],
      false,
    );

    expect(plan).toHaveLength(2);
    expect(plan[0]).toMatchObject({ target: { kind: 'row', rowIndex: 2 } });
    expect(plan[1]).toMatchObject({ target: { kind: 'row', rowIndex: 3 } });
    expect(plan[0]?.specs).toHaveLength(2);
    expect(plan[1]?.specs).toHaveLength(2);
    expect(plan[0]?.specs.every((spec) => spec.blockType === 'image')).toBe(true);
    expect(plan[1]?.specs.every((spec) => spec.blockType === 'image')).toBe(true);
  });

  it('creates compare-style presentation rows for adjacent visual clips', () => {
    const plan = buildComposeDropInsertionPlan(
      { kind: 'row', rowIndex: 0 },
      [
        makeClip({ id: 'img-1', content_type: 'image', content: 'data:image/png;base64,1' }),
        makeClip({ id: 'img-2', content_type: 'image', content: 'data:image/png;base64,2' }),
      ],
      true,
    );

    expect(plan).toHaveLength(1);
    expect(plan[0]?.specs).toHaveLength(2);
    expect(plan[0]?.specs[0]?.width).toBe(480);
    expect(plan[0]?.specs[1]?.width).toBe(480);
  });

  it('inserts follow-up presentation rows below the active cell target', () => {
    const plan = buildComposeDropInsertionPlan(
      { kind: 'cell', rowIndex: 1, columnIndex: 1 },
      [
        makeClip({
          id: 'img-1',
          content_type: 'image',
          content: 'data:image/png;base64,aaa',
          source_title: 'Slide A',
        }),
        makeClip({
          id: 'text-1',
          content_type: 'text',
          content: 'Narration',
        }),
        makeClip({
          id: 'img-2',
          content_type: 'image',
          content: 'data:image/png;base64,bbb',
          source_title: 'Slide B',
        }),
      ],
      true,
    );

    expect(plan).toHaveLength(2);
    expect(plan[0]).toMatchObject({
      target: { kind: 'cell', rowIndex: 1, columnIndex: 1 },
      specs: [expect.objectContaining({ blockType: 'media', sourceClipId: 'img-1' })],
    });
    expect(plan[1]).toMatchObject({
      target: { kind: 'row', rowIndex: 2 },
      specs: [expect.objectContaining({ blockType: 'image', sourceClipId: 'img-2' })],
    });
  });
});
