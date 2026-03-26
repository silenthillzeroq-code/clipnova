import { describe, expect, it } from 'vitest';
import type { Clip } from '../../lib/types';
import { buildSourceFileGroups, getSourceSortValue, parseSourceSearchQuery } from '../../lib/sourceSearch';

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'clip-1',
    content: 'test',
    content_type: 'text',
    content_hash: 'hash-1',
    created_at: '2026-03-20T10:00:00Z',
    updated_at: '2026-03-20T10:00:00Z',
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

describe('sourceSearch', () => {
  it('parses quoted file: queries and keeps the remaining text term', () => {
    expect(parseSourceSearchQuery('file:"C:\\project a\\main.rs" panic handler')).toEqual({
      sourceTerm: 'C:\\project a\\main.rs',
      textTerm: 'panic handler',
      isSourceSearch: true,
    });
  });

  it('parses simple file: queries without extra content terms', () => {
    expect(parseSourceSearchQuery('file:main.rs')).toEqual({
      sourceTerm: 'main.rs',
      textTerm: '',
      isSourceSearch: true,
    });
  });

  it('keeps ordinary searches untouched', () => {
    expect(parseSourceSearchQuery('panic handler')).toEqual({
      sourceTerm: null,
      textTerm: 'panic handler',
      isSourceSearch: false,
    });
  });

  it('sorts clips without strong source context after real source-file groups', () => {
    const strong = makeClip({
      source_file_name: 'main.rs',
      source_file_path: 'C:\\project\\main.rs',
      source_file_kind: 'local',
      source_file_meta: '{"confidence":"high","method":"title_parse"}',
    });
    const weak = makeClip({
      id: 'clip-2',
      source_file_name: 'maybe.rs',
      source_file_path: null,
      source_file_kind: 'local',
      source_file_meta: '{"confidence":"low","method":"title_parse"}',
    });

    expect(getSourceSortValue(strong) < getSourceSortValue(weak)).toBe(true);
  });

  it('builds stable file groups and moves low-confidence clips into the fallback bucket', () => {
    const groups = buildSourceFileGroups([
      makeClip({
        id: 'a',
        source_file_name: 'main.rs',
        source_file_path: 'C:\\project\\main.rs',
        source_file_kind: 'local',
        source_file_meta: '{"confidence":"high","method":"title_parse"}',
      }),
      makeClip({
        id: 'b',
        source_file_name: 'main.rs',
        source_file_path: 'C:\\project\\main.rs',
        source_file_kind: 'local',
        source_file_meta: '{"confidence":"medium","method":"title_parse"}',
      }),
      makeClip({
        id: 'c',
        source_file_name: 'draft.rs',
        source_file_path: null,
        source_file_kind: 'unsaved',
        source_file_meta: '{"confidence":"medium","method":"title_parse"}',
      }),
    ], 'NO SOURCE FILE');

    expect(groups).toHaveLength(2);
    expect(groups[0].label).toBe('main.rs');
    expect(groups[0].clips.map((clip) => clip.id)).toEqual(['a', 'b']);
    expect(groups[1].isFallback).toBe(true);
    expect(groups[1].clips.map((clip) => clip.id)).toEqual(['c']);
  });
});
