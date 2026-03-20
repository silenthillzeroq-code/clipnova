// Store logic tests for clipStore — pure getDisplayClips logic
import { describe, it, expect, beforeEach } from 'vitest';
import { useClipStore } from '../../store/clipStore';
import type { Clip } from '../../lib/types';

/** Minimal clip factory */
function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'c1',
    content: 'test',
    content_type: 'text',
    content_hash: 'h1',
    created_at: '2025-01-15T12:00:00Z',
    updated_at: '2025-01-15T12:00:00Z',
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
    ...overrides,
  };
}

describe('clipStore', () => {
  beforeEach(() => {
    // Reset store state before each test
    useClipStore.setState({
      clips: [],
      activeClip: null,
      isLoading: false,
      viewMode: 'matrix',
      clipCount: 0,
      sortKey: 'newest',
      filterKey: 'all',
      filterKeys: new Set(['all']),
      dateFrom: null,
      dateTo: null,
      searchSnippets: new Map(),
      searchQuery: '',
      selectedClipIds: new Set(),
    });
  });

  // ==================== getDisplayClips — Sorting ====================

  describe('getDisplayClips — sorting', () => {
    const clips = [
      makeClip({ id: 'old', created_at: '2025-01-01T00:00:00Z', content_type: 'text', source_app: 'Chrome' }),
      makeClip({ id: 'new', created_at: '2025-01-15T00:00:00Z', content_type: 'code', source_app: 'VSCode' }),
      makeClip({ id: 'mid', created_at: '2025-01-10T00:00:00Z', content_type: 'link', source_app: 'App' }),
    ];

    it('newest first (default)', () => {
      useClipStore.setState({ clips, sortKey: 'newest' });
      const result = useClipStore.getState().getDisplayClips();
      expect(result.map((c) => c.id)).toEqual(['new', 'mid', 'old']);
    });

    it('oldest first', () => {
      useClipStore.setState({ clips, sortKey: 'oldest' });
      const result = useClipStore.getState().getDisplayClips();
      expect(result.map((c) => c.id)).toEqual(['old', 'mid', 'new']);
    });

    it('sort by app name', () => {
      useClipStore.setState({ clips, sortKey: 'app' });
      const result = useClipStore.getState().getDisplayClips();
      expect(result.map((c) => c.source_app)).toEqual(['App', 'Chrome', 'VSCode']);
    });

    it('sort by content type', () => {
      useClipStore.setState({ clips, sortKey: 'type' });
      const result = useClipStore.getState().getDisplayClips();
      expect(result.map((c) => c.content_type)).toEqual(['code', 'link', 'text']);
    });
  });

  // ==================== getDisplayClips — Filtering ====================

  describe('getDisplayClips — filtering', () => {
    const clips = [
      makeClip({ id: 'text1', content_type: 'text', pinned: false, favorited: false }),
      makeClip({ id: 'code1', content_type: 'code', pinned: true, favorited: false }),
      makeClip({ id: 'link1', content_type: 'link', pinned: false, favorited: true }),
      makeClip({ id: 'img1', content_type: 'image', content: '', pinned: true, favorited: true }),
    ];

    it('filter "all" returns everything', () => {
      useClipStore.setState({ clips, filterKeys: new Set(['all']) });
      const result = useClipStore.getState().getDisplayClips();
      expect(result).toHaveLength(4);
    });

    it('filter by content type "text"', () => {
      useClipStore.setState({ clips, filterKeys: new Set(['text']) });
      const result = useClipStore.getState().getDisplayClips();
      expect(result.every((c) => c.content_type === 'text')).toBe(true);
    });

    it('filter by multiple content types', () => {
      useClipStore.setState({ clips, filterKeys: new Set(['text', 'code']) });
      const result = useClipStore.getState().getDisplayClips();
      expect(result).toHaveLength(2);
      expect(result.map((c) => c.content_type).sort()).toEqual(['code', 'text']);
    });

    it('filter by pinned', () => {
      useClipStore.setState({ clips, filterKeys: new Set(['pinned']) });
      const result = useClipStore.getState().getDisplayClips();
      expect(result.every((c) => c.pinned)).toBe(true);
      expect(result).toHaveLength(2);
    });

    it('filter by favorite', () => {
      useClipStore.setState({ clips, filterKeys: new Set(['favorite']) });
      const result = useClipStore.getState().getDisplayClips();
      expect(result.every((c) => c.favorited)).toBe(true);
      expect(result).toHaveLength(2);
    });

    it('filter pinned AND favorite → union', () => {
      useClipStore.setState({ clips, filterKeys: new Set(['pinned', 'favorite']) });
      const result = useClipStore.getState().getDisplayClips();
      expect(result.every((c) => c.pinned || c.favorited)).toBe(true);
      expect(result).toHaveLength(3); // code1 (pinned), link1 (fav), img1 (both)
    });

    it('filter type + pinned → type AND pinned', () => {
      useClipStore.setState({ clips, filterKeys: new Set(['code', 'pinned']) });
      const result = useClipStore.getState().getDisplayClips();
      // code type AND pinned: only code1
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('code1');
    });
  });

  // ==================== getDisplayClips — Date Range ====================

  describe('getDisplayClips — date range', () => {
    const clips = [
      makeClip({ id: 'jan', created_at: '2025-01-15T12:00:00Z' }),
      makeClip({ id: 'feb', created_at: '2025-02-15T12:00:00Z' }),
      makeClip({ id: 'mar', created_at: '2025-03-15T12:00:00Z' }),
    ];

    it('dateFrom filters out earlier clips', () => {
      useClipStore.setState({ clips, dateFrom: '2025-02-01' });
      const result = useClipStore.getState().getDisplayClips();
      expect(result.map((c) => c.id).sort()).toEqual(['feb', 'mar']);
    });

    it('dateTo filters out later clips', () => {
      useClipStore.setState({ clips, dateTo: '2025-02-28' });
      const result = useClipStore.getState().getDisplayClips();
      expect(result.map((c) => c.id).sort()).toEqual(['feb', 'jan']);
    });

    it('both dateFrom and dateTo narrow the range', () => {
      useClipStore.setState({ clips, dateFrom: '2025-02-01', dateTo: '2025-02-28' });
      const result = useClipStore.getState().getDisplayClips();
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('feb');
    });
  });

  // ==================== prependClip — deduplication ====================

  describe('prependClip', () => {
    it('adds new clip to front', () => {
      const existing = makeClip({ id: 'e1', content_hash: 'h1' });
      useClipStore.setState({ clips: [existing], clipCount: 1 });

      const newClip = makeClip({ id: 'n1', content_hash: 'h_new' });
      useClipStore.getState().prependClip(newClip);

      const state = useClipStore.getState();
      expect(state.clips[0].id).toBe('n1');
      expect(state.clipCount).toBe(2);
    });

    it('skips duplicate by content_hash', () => {
      const existing = makeClip({ id: 'e1', content_hash: 'same_hash' });
      useClipStore.setState({ clips: [existing], clipCount: 1 });

      const duplicate = makeClip({ id: 'dup', content_hash: 'same_hash' });
      useClipStore.getState().prependClip(duplicate);

      const state = useClipStore.getState();
      expect(state.clips).toHaveLength(1);
      expect(state.clipCount).toBe(1);
    });
  });

  // ==================== Selection ====================

  describe('selection', () => {
    it('toggleClipSelection adds and removes', () => {
      useClipStore.getState().toggleClipSelection('c1');
      expect(useClipStore.getState().selectedClipIds.has('c1')).toBe(true);

      useClipStore.getState().toggleClipSelection('c1');
      expect(useClipStore.getState().selectedClipIds.has('c1')).toBe(false);
    });

    it('clearSelection empties set', () => {
      useClipStore.getState().toggleClipSelection('c1');
      useClipStore.getState().toggleClipSelection('c2');
      useClipStore.getState().clearSelection();
      expect(useClipStore.getState().selectedClipIds.size).toBe(0);
    });
  });

  // ==================== updateClipInList ====================

  describe('updateClipInList', () => {
    it('replaces clip with matching id', () => {
      const clips = [
        makeClip({ id: 'c1', content: 'original' }),
        makeClip({ id: 'c2', content: 'other' }),
      ];
      useClipStore.setState({ clips });

      const updated = makeClip({ id: 'c1', content: 'updated!' });
      useClipStore.getState().updateClipInList(updated);

      const state = useClipStore.getState();
      expect(state.clips.find((c) => c.id === 'c1')?.content).toBe('updated!');
      expect(state.clips.find((c) => c.id === 'c2')?.content).toBe('other');
    });
  });

  // ==================== toggleFilterKey ====================

  describe('toggleFilterKey', () => {
    it('clicking "all" resets to all', () => {
      useClipStore.setState({ filterKeys: new Set(['text', 'code']) });
      useClipStore.getState().toggleFilterKey('all');
      const state = useClipStore.getState();
      expect(state.filterKeys.has('all')).toBe(true);
      expect(state.filterKeys.size).toBe(1);
    });

    it('toggling a type removes "all"', () => {
      useClipStore.setState({ filterKeys: new Set(['all']), filterKey: 'all' });
      useClipStore.getState().toggleFilterKey('text');
      const state = useClipStore.getState();
      expect(state.filterKeys.has('all')).toBe(false);
      expect(state.filterKeys.has('text')).toBe(true);
    });

    it('untoggling last filter goes back to "all"', () => {
      useClipStore.setState({ filterKeys: new Set(['text']), filterKey: 'text' });
      useClipStore.getState().toggleFilterKey('text');
      const state = useClipStore.getState();
      expect(state.filterKeys.has('all')).toBe(true);
    });
  });

  // ==================== clearSearchSnippets ====================

  describe('clearSearchSnippets', () => {
    it('clears snippets and query', () => {
      useClipStore.setState({
        searchSnippets: new Map([['c1', '<mark>test</mark>']]),
        searchQuery: 'test',
      });
      useClipStore.getState().clearSearchSnippets();
      const state = useClipStore.getState();
      expect(state.searchSnippets.size).toBe(0);
      expect(state.searchQuery).toBe('');
    });
  });
});
