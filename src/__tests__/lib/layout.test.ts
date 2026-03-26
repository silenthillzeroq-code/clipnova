// Unit tests for src/lib/layout.ts
import { describe, it, expect } from 'vitest';
import {
  getCardSpan,
  getEstimatedHeight,
  groupByTimeWindow,
  layoutClips,
  masonryColumns,
} from '../../lib/layout';
import type { Clip } from '../../lib/types';

/** Minimal clip factory */
function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'c1',
    content: 'test',
    content_type: 'text',
    content_hash: 'h1',
    created_at: '2025-01-01T00:00:00Z',
    updated_at: '2025-01-01T00:00:00Z',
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

// ==================== getCardSpan ====================

describe('getCardSpan', () => {
  // ── Text clips ──
  it('short text (<= 30 chars) → narrow (colSpan=2)', () => {
    const clip = makeClip({ content: 'hi', content_type: 'text' });
    const span = getCardSpan(clip);
    expect(span.colSpan).toBe(2);
    expect(span.classes).toContain('cn-clip-wrapper--narrow');
  });

  it('medium text (31-200 chars) → half (colSpan=3)', () => {
    const clip = makeClip({
      content: 'a'.repeat(50),
      content_type: 'text',
    });
    const span = getCardSpan(clip);
    expect(span.colSpan).toBe(3);
    expect(span.classes).toContain('cn-clip-wrapper--half');
  });

  it('long text (>200 chars) → wide (colSpan=6)', () => {
    const clip = makeClip({
      content: 'x'.repeat(250),
      content_type: 'text',
    });
    const span = getCardSpan(clip);
    expect(span.colSpan).toBe(6);
    expect(span.classes).toContain('cn-clip-wrapper--wide');
  });

  it('long text (>80 chars) adds long-text class', () => {
    const clip = makeClip({
      content: 'a'.repeat(100),
      content_type: 'text',
    });
    const span = getCardSpan(clip);
    expect(span.classes).toContain('cn-clip-wrapper--long-text');
  });

  it('short text does NOT add long-text class', () => {
    const clip = makeClip({ content: 'short', content_type: 'text' });
    const span = getCardSpan(clip);
    expect(span.classes).not.toContain('cn-clip-wrapper--long-text');
  });

  // ── Image clips ──
  it('wide image (aspect > 1.5) → colSpan=6', () => {
    const clip = makeClip({
      content_type: 'image',
      content: '',
      image_width: 1920,
      image_height: 400,
    });
    const span = getCardSpan(clip);
    expect(span.colSpan).toBe(6);
    expect(span.classes).toContain('cn-clip-wrapper--wide');
  });

  it('tall image (aspect < 0.7) → rowSpan=2', () => {
    const clip = makeClip({
      content_type: 'image',
      content: '',
      image_width: 300,
      image_height: 800,
    });
    const span = getCardSpan(clip);
    expect(span.colSpan).toBe(3);
    expect(span.rowSpan).toBe(2);
    expect(span.classes).toContain('cn-clip-wrapper--tall');
  });

  it('square image (aspect ~1) → half', () => {
    const clip = makeClip({
      content_type: 'image',
      content: '',
      image_width: 400,
      image_height: 400,
    });
    const span = getCardSpan(clip);
    expect(span.colSpan).toBe(3);
    expect(span.classes).toContain('cn-clip-wrapper--half');
  });

  it('image with no dimensions → defaults to square (w=1, h=1)', () => {
    const clip = makeClip({ content_type: 'image', content: '' });
    const span = getCardSpan(clip);
    // aspect = 1/1 = 1, which is not <0.7 and not >1.5, so → half
    expect(span.colSpan).toBe(3);
    expect(span.classes).toContain('cn-clip-wrapper--half');
  });

  // ── Other types ──
  it('code → half', () => {
    const span = getCardSpan(makeClip({ content_type: 'code' }));
    expect(span.colSpan).toBe(3);
    expect(span.classes).toContain('cn-clip-wrapper--half');
  });

  it('link → narrow', () => {
    const span = getCardSpan(makeClip({ content_type: 'link' }));
    expect(span.colSpan).toBe(2);
    expect(span.classes).toContain('cn-clip-wrapper--narrow');
  });

  it('file → half (default)', () => {
    const span = getCardSpan(makeClip({ content_type: 'file' }));
    expect(span.colSpan).toBe(3);
    expect(span.classes).toContain('cn-clip-wrapper--half');
  });
});

// ==================== getEstimatedHeight ====================

describe('getEstimatedHeight', () => {
  it('image → 200', () => {
    expect(getEstimatedHeight(makeClip({ content_type: 'image', content: '' }))).toBe(200);
  });

  it('code → 160', () => {
    expect(getEstimatedHeight(makeClip({ content_type: 'code' }))).toBe(160);
  });

  it('long text (>200 chars) → 140', () => {
    expect(getEstimatedHeight(makeClip({ content: 'a'.repeat(201) }))).toBe(140);
  });

  it('medium text (31-200 chars) → 100', () => {
    expect(getEstimatedHeight(makeClip({ content: 'a'.repeat(50) }))).toBe(100);
  });

  it('short text (<=30 chars) → 72', () => {
    expect(getEstimatedHeight(makeClip({ content: 'hi' }))).toBe(72);
  });
});

// ==================== groupByTimeWindow ====================

describe('groupByTimeWindow', () => {
  const FIVE_MIN = 5 * 60 * 1000;

  it('returns empty array for empty input', () => {
    expect(groupByTimeWindow([], FIVE_MIN)).toEqual([]);
  });

  it('single clip → single group', () => {
    const clips = [makeClip()];
    const groups = groupByTimeWindow(clips, FIVE_MIN);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toHaveLength(1);
  });

  it('clips within window → same group', () => {
    const clips = [
      makeClip({ id: '1', created_at: '2025-01-01T00:00:00Z' }),
      makeClip({ id: '2', created_at: '2025-01-01T00:02:00Z' }),
      makeClip({ id: '3', created_at: '2025-01-01T00:04:00Z' }),
    ];
    const groups = groupByTimeWindow(clips, FIVE_MIN);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toHaveLength(3);
  });

  it('clips outside window → separate groups', () => {
    const clips = [
      makeClip({ id: '1', created_at: '2025-01-01T00:00:00Z' }),
      makeClip({ id: '2', created_at: '2025-01-01T00:10:00Z' }),
    ];
    const groups = groupByTimeWindow(clips, FIVE_MIN);
    expect(groups).toHaveLength(2);
  });

  it('3 clips: first two in window, third outside → 2 groups', () => {
    const clips = [
      makeClip({ id: '1', created_at: '2025-01-01T00:00:00Z' }),
      makeClip({ id: '2', created_at: '2025-01-01T00:03:00Z' }),
      makeClip({ id: '3', created_at: '2025-01-01T01:00:00Z' }),
    ];
    const groups = groupByTimeWindow(clips, FIVE_MIN);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toHaveLength(2);
    expect(groups[1]).toHaveLength(1);
  });
});

// ==================== layoutClips ====================

describe('layoutClips', () => {
  it('returns empty array for empty input', () => {
    expect(layoutClips([])).toEqual([]);
  });

  it('images come before non-images within same time group', () => {
    const clips = [
      makeClip({ id: 'text1', content_type: 'text', created_at: '2025-01-01T00:00:00Z' }),
      makeClip({ id: 'img1', content_type: 'image', content: '', created_at: '2025-01-01T00:01:00Z' }),
      makeClip({ id: 'text2', content_type: 'text', created_at: '2025-01-01T00:02:00Z' }),
    ];
    const result = layoutClips(clips);
    expect(result[0].id).toBe('img1');
    // text1 and text2 should follow
    expect(result.slice(1).map((c) => c.id)).toEqual(['text1', 'text2']);
  });
});

// ==================== masonryColumns ====================

describe('masonryColumns', () => {
  it('returns two empty arrays for empty input', () => {
    const [left, right] = masonryColumns([]);
    expect(left).toEqual([]);
    expect(right).toEqual([]);
  });

  it('single clip goes to left column', () => {
    const clips = [makeClip()];
    const [left, right] = masonryColumns(clips);
    expect(left).toHaveLength(1);
    expect(right).toHaveLength(0);
  });

  it('distributes clips to balance heights', () => {
    const clips = [
      makeClip({ id: '1', content: 'a'.repeat(201) }), // 140px
      makeClip({ id: '2', content: 'short' }),           // 72px
      makeClip({ id: '3', content: 'b'.repeat(50) }),    // 100px
    ];
    const [left, right] = masonryColumns(clips);
    // clip1 (140) → left (140)
    // clip2 (72)  → right (72) because right < left
    // clip3 (100) → right (172) because right (72) < left (140)
    expect(left.map((c) => c.id)).toEqual(['1']);
    expect(right.map((c) => c.id)).toEqual(['2', '3']);
  });

  it('all clips participate — total count is preserved', () => {
    const clips = Array.from({ length: 20 }, (_, i) =>
      makeClip({ id: `c${i}`, content: `text ${i}` }),
    );
    const [left, right] = masonryColumns(clips);
    expect(left.length + right.length).toBe(20);
  });
});
