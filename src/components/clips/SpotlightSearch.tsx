// SpotlightSearch.tsx — Full-screen Spotlight search overlay (Ctrl+F)
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { IconSearch, IconClose, IconCopy, IconPin, IconStar, IconDelete, IconNotes, IconCollection, IconCompose, IconBrain, IconLayoutGrid, IconList } from '../common/BrutalIcons';
import type { Clip, ViewMode } from '../../lib/types';
import { useAiReadiness } from '../../lib/aiReadiness';
import { canUseAiTask, getAiTaskStatus } from '../../lib/aiCapabilities';
import { localAiModeDescriptionKey, localAiPolicyDescriptionKey } from '../../lib/localAi';
import { ClipCard } from './ClipCard';
import { masonryColumns } from '../../lib/layout';
import './SpotlightSearch.css';

type ContentFilter = 'all' | 'text' | 'code' | 'link' | 'image' | 'file';
type SearchMode = 'search' | 'ai';
type SearchReason = 'exact' | 'meaning' | 'ai';
type SearchResult = Clip & { snippet: string | null };
type SpotlightClip = Clip & { searchReason: SearchReason | null };
type SpotlightViewMode = Extract<ViewMode, 'matrix' | 'list'>;

interface SpotlightSearchProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectClip?: (clip: Clip) => void;
  onCreateNote?: (clipIds: string[]) => void;
  onAddToCollection?: (clipIds: string[]) => void;
}

const FILTERS: ContentFilter[] = ['all', 'text', 'code', 'link', 'image', 'file'];

function parseSpotlightQuery(rawQuery: string): { actualQuery: string; sourceFilter: string | null } {
  const srcMatch = rawQuery.match(/^(?:@|src:)(\S+)\s*(.*)/i);
  if (!srcMatch) {
    return { actualQuery: rawQuery, sourceFilter: null };
  }

  return {
    sourceFilter: srcMatch[1].toLowerCase(),
    actualQuery: srcMatch[2] || '',
  };
}

function getSpotlightMatrixColumnCount(viewportWidth: number): number {
  if (viewportWidth <= 760) {
    return 1;
  }
  if (viewportWidth <= 1100) {
    return 2;
  }
  return 3;
}

function mergeUniqueClips<T extends Clip>(primary: T[], secondary: T[]): T[] {
  if (secondary.length === 0) {
    return primary;
  }

  const merged = [...primary];
  const seen = new Set(primary.map((clip) => clip.id));
  for (const clip of secondary) {
    if (seen.has(clip.id)) {
      continue;
    }
    seen.add(clip.id);
    merged.push(clip);
  }
  return merged;
}

function withSearchReason(clips: Clip[], reason: SearchReason): SpotlightClip[] {
  return clips.map((clip) => ({ ...clip, searchReason: reason }));
}

export function SpotlightSearch({
  isOpen,
  onClose,
  onSelectClip,
  onCreateNote,
  onAddToCollection,
}: SpotlightSearchProps) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SpotlightClip[]>([]);
  const [snippets, setSnippets] = useState<Map<string, string>>(new Map());
  const [isSearching, setIsSearching] = useState(false);
  const [activeFilter, setActiveFilter] = useState<ContentFilter>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [focusedIdx, setFocusedIdx] = useState(-1);
  const [thumbCache, setThumbCache] = useState<Map<string, string>>(new Map());
  const [searchMode, setSearchMode] = useState<SearchMode>('search');
  const [viewMode, setViewMode] = useState<SpotlightViewMode>('matrix');
  const [matrixColumnCount, setMatrixColumnCount] = useState<number>(() => (
    typeof window === 'undefined' ? 3 : getSpotlightMatrixColumnCount(window.innerWidth)
  ));
  const [modeNotice, setModeNotice] = useState<string | null>(null);
  const needsAiReadiness = isOpen && (searchMode === 'ai' || query.trim().length >= 4);
  const { readiness: aiReadiness } = useAiReadiness({
    enabled: needsAiReadiness,
    detail: searchMode === 'ai' ? 'full' : 'basic',
  });
  const searchModeRef = useRef<SearchMode>('search');
  const doSearchRef = useRef<(q: string, modeOverride?: SearchMode) => Promise<void>>(async () => {});
  const searchRequestRef = useRef(0);

  const canUseSensitiveSemanticSearch = useMemo(
    () => canUseAiTask(aiReadiness, 'semantic_search', { sensitive: true }),
    [aiReadiness],
  );
  const canUseSensitiveSmartSearch = useMemo(
    () => canUseAiTask(aiReadiness, 'smart_search', { sensitive: true }),
    [aiReadiness],
  );

  const getFilterLabel = useCallback((filter: ContentFilter) => {
    switch (filter) {
      case 'all':
        return t('quickpaste.filter.all', 'ALL');
      case 'text':
        return t('quickpaste.filter.text', 'TXT');
      case 'code':
        return t('quickpaste.filter.code', 'CODE');
      case 'link':
        return t('quickpaste.filter.link', 'LINK');
      case 'image':
        return t('quickpaste.filter.image', 'IMG');
      case 'file':
        return t('quickpaste.filter.file', 'FILE');
    }
  }, [t]);

  const getContentTypeLabel = useCallback((contentType: Clip['content_type']) => {
    switch (contentType) {
      case 'text':
        return t('quickpaste.filter.text', 'TXT');
      case 'code':
        return t('quickpaste.filter.code', 'CODE');
      case 'link':
        return t('quickpaste.filter.link', 'LINK');
      case 'image':
        return t('quickpaste.filter.image', 'IMG');
      case 'file':
        return t('quickpaste.filter.file', 'FILE');
    }
  }, [t]);

  const getSearchReasonLabel = useCallback((reason: SearchReason | null) => {
    switch (reason) {
      case 'exact':
        return t('spotlight.reason_exact', 'EXACT');
      case 'meaning':
        return t('spotlight.reason_meaning', 'MEANING');
      case 'ai':
        return t('spotlight.reason_ai', 'AI');
      default:
        return null;
    }
  }, [t]);

  // Debounced search
  const debounceRef = useRef<number>(0);

  const getBlockedNotice = useCallback((task: 'semantic_search' | 'smart_search') => {
    const status = getAiTaskStatus(aiReadiness, task, { sensitive: true });
    if (status === 'blocked_privacy') {
      return t(localAiPolicyDescriptionKey(aiReadiness.sensitivePolicy));
    }
    if (status === 'blocked_mode') {
      return t(localAiModeDescriptionKey(aiReadiness.mode));
    }
    if (status === 'provider_limit' && task === 'semantic_search') {
      return t('spotlight.semantic_unavailable');
    }
    return t('spotlight.ai_setup_required');
  }, [aiReadiness, t]);

  const doSearch = useCallback(async (q: string, modeOverride?: SearchMode) => {
    const activeMode = modeOverride ?? searchModeRef.current;
    const requestId = ++searchRequestRef.current;
    setModeNotice(null);

    if (!q.trim()) {
      // Show recent clips when empty
      try {
        const clips = await invoke<Clip[]>('get_clips', { limit: 40 });
        if (requestId !== searchRequestRef.current) {
          return;
        }
        setResults(clips.map((clip) => ({ ...clip, searchReason: null })));
        setSnippets(new Map());
      } catch { setResults([]); }
      if (requestId === searchRequestRef.current) {
        setIsSearching(false);
      }
      return;
    }

    const { actualQuery, sourceFilter } = parseSpotlightQuery(q);

    setIsSearching(true);
    try {
      let clips: SpotlightClip[] = [];
      let nextSnippets = new Map<string, string>();

      if (activeMode === 'ai' && actualQuery.trim()) {
        if (!canUseSensitiveSmartSearch) {
          if (requestId === searchRequestRef.current) {
            setResults([]);
            setSnippets(new Map());
            setModeNotice(getBlockedNotice('smart_search'));
            setIsSearching(false);
          }
          return;
        }
        const aiClips = await invoke<Clip[]>('ai_smart_search', {
          query: actualQuery,
          privacySensitive: true,
        });
        clips = withSearchReason(aiClips, 'ai');
      } else if (actualQuery.trim()) {
        // Regular search always starts with deterministic full-text matches.
        let ftsClips: Clip[] = [];
        try {
          const raw = await invoke<SearchResult[]>('search_clips_highlighted', { query: actualQuery, limit: 60 });
          ftsClips = raw.map(({ snippet: _s, ...clip }) => clip as Clip);
          const snipMap = new Map<string, string>();
          for (const r of raw) {
            if (r.snippet) snipMap.set(r.id, r.snippet);
          }
          nextSnippets = snipMap;
        } catch {
          ftsClips = await invoke<Clip[]>('search_clips', { query: actualQuery, limit: 60 });
        }
        clips = withSearchReason(ftsClips, 'exact');

        // When semantic search is available, enrich normal search with meaning-based matches.
        if (
          canUseSensitiveSemanticSearch
          && actualQuery.trim().length >= 4
          && ftsClips.length < 18
        ) {
          try {
            const semanticClips = await invoke<Clip[]>('semantic_search', {
              query: actualQuery,
              privacySensitive: true,
            });
            clips = mergeUniqueClips(clips, withSearchReason(semanticClips, 'meaning'));
          } catch {
            // Keep the deterministic full-text results if semantic search fails.
          }
        }
      } else {
        // No text query — just show all clips (source filter will apply)
        const recentClips = await invoke<Clip[]>('get_clips', { limit: 40 });
        clips = recentClips.map((clip) => ({ ...clip, searchReason: null }));
      }

      if (requestId !== searchRequestRef.current) {
        return;
      }

      // Apply source filter if present
      if (sourceFilter) {
        clips = clips.filter(c => {
          const app = (c.source_app || '').toLowerCase();
          const url = (c.source_url || c.content || '').toLowerCase();
          return app.includes(sourceFilter!) || url.includes(sourceFilter!);
        });
      }

      setResults(clips);
      setSnippets(nextSnippets);
    } catch {
      if (requestId === searchRequestRef.current) {
        setResults([]);
        setSnippets(new Map());
      }
    }

    if (requestId === searchRequestRef.current) {
      setIsSearching(false);
    }
  }, [
    canUseSensitiveSemanticSearch,
    canUseSensitiveSmartSearch,
    getBlockedNotice,
  ]);

  useEffect(() => {
    searchModeRef.current = searchMode;
  }, [searchMode]);

  useEffect(() => {
    doSearchRef.current = doSearch;
  }, [doSearch]);

  // Handle input change with debounce
  const handleInput = useCallback((val: string) => {
    setQuery(val);
    setFocusedIdx(-1);
    clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      void doSearchRef.current(val);
    }, 200);
  }, [doSearch]);

  useEffect(() => () => {
    clearTimeout(debounceRef.current);
  }, []);

  // Filter results client-side
  const filteredResults = useMemo(() => {
    if (activeFilter === 'all') return results;
    return results.filter(c => c.content_type === activeFilter);
  }, [results, activeFilter]);
  const parsedQuery = useMemo(() => parseSpotlightQuery(query), [query]);
  const highlightQuery = parsedQuery.actualQuery.trim();
  const clipIndexById = useMemo(
    () => new Map(filteredResults.map((clip, index) => [clip.id, index])),
    [filteredResults],
  );
  const matrixCols = useMemo<SpotlightClip[][]>(
    () => masonryColumns(filteredResults, matrixColumnCount) as SpotlightClip[][],
    [filteredResults, matrixColumnCount],
  );

  // Focus input on open
  useEffect(() => {
    if (!isOpen) {
      clearTimeout(debounceRef.current);
      return undefined;
    }

    setQuery('');
    setResults([]);
    setSnippets(new Map());
    setModeNotice(null);
    setSelectedIds(new Set());
    setFocusedIdx(-1);
    setActiveFilter('all');
    searchModeRef.current = 'search';
    setSearchMode('search');
    void doSearchRef.current('', 'search');

    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 100);
    return () => {
      window.clearTimeout(focusTimer);
    };
  }, [isOpen]);

  // Load thumbnails for visible image clips
  useEffect(() => {
    if (viewMode !== 'list') {
      return;
    }
    const imageClips = filteredResults.filter(c => c.content_type === 'image' && !thumbCache.has(c.id));
    if (imageClips.length === 0) return;
    let cancelled = false;
    (async () => {
      for (const clip of imageClips.slice(0, 8)) {
        if (cancelled) break;
        try {
          const src = await invoke<string>('get_image_thumbnail', { id: clip.id });
          if (!cancelled) {
            setThumbCache(prev => new Map(prev).set(clip.id, src));
          }
        } catch { /* skip */ }
      }
    })();
    return () => { cancelled = true; };
  }, [filteredResults, thumbCache, viewMode]);

  // ── Toggle selection ─────────────────────
  const toggleSelect = useCallback((id: string, e?: React.MouseEvent) => {
    if (e?.ctrlKey || e?.metaKey || e?.shiftKey) {
      setSelectedIds(prev => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
      });
    } else if (selectedIds.size > 0) {
      setSelectedIds(prev => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
      });
    } else {
      // Single click = select clip and close
      const clip = filteredResults.find(c => c.id === id);
      if (clip && onSelectClip) {
        onSelectClip(clip);
        onClose();
      }
    }
  }, [selectedIds, filteredResults, onSelectClip, onClose]);

  // ── Quick actions on selection ──────────
  const handleCopySelected = useCallback(async () => {
    const selected = filteredResults.filter(c => selectedIds.has(c.id));
    const text = selected.map(c => c.content).join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
    } catch { /* fallback */ }
    setSelectedIds(new Set());
  }, [filteredResults, selectedIds]);

  const handleDeleteSelected = useCallback(async () => {
    for (const id of selectedIds) {
      try { await invoke('delete_clip', { id }); } catch { /* skip */ }
    }
    setResults(prev => prev.filter(c => !selectedIds.has(c.id)));
    setSelectedIds(new Set());
  }, [selectedIds]);

  const handlePinSelected = useCallback(async () => {
    for (const id of selectedIds) {
      try { await invoke('toggle_pin', { id }); } catch { /* skip */ }
    }
  }, [selectedIds]);

  const handleFavSelected = useCallback(async () => {
    for (const id of selectedIds) {
      try { await invoke('toggle_favorite', { id }); } catch { /* skip */ }
    }
  }, [selectedIds]);

  const handleCreateNote = useCallback(() => {
    if (onCreateNote && selectedIds.size > 0) {
      onCreateNote(Array.from(selectedIds));
      setSelectedIds(new Set());
      onClose();
    }
  }, [onCreateNote, selectedIds, onClose]);

  const handleAddToCollection = useCallback(() => {
    if (onAddToCollection && selectedIds.size > 0) {
      onAddToCollection(Array.from(selectedIds));
      setSelectedIds(new Set());
      onClose();
    }
  }, [onAddToCollection, selectedIds, onClose]);

  const handleSelectAll = useCallback(() => {
    setSelectedIds(new Set(filteredResults.map(c => c.id)));
  }, [filteredResults]);

  const handleClearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  // ── Keyboard navigation ────────────────
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedIds.size > 0) {
          setSelectedIds(new Set());
        } else {
          onClose();
        }
        e.preventDefault();
        return;
      }
      const total = filteredResults.length;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusedIdx(prev => prev < total - 1 ? prev + 1 : 0);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusedIdx(prev => prev > 0 ? prev - 1 : total - 1);
      } else if (e.key === 'Enter' && focusedIdx >= 0 && focusedIdx < total) {
        e.preventDefault();
        const clip = filteredResults[focusedIdx];
        if (e.ctrlKey || e.metaKey) {
          toggleSelect(clip.id);
        } else if (selectedIds.size > 0) {
          toggleSelect(clip.id);
        } else if (onSelectClip) {
          onSelectClip(clip);
          onClose();
        }
      } else if (e.ctrlKey && e.key === 'a') {
        e.preventDefault();
        handleSelectAll();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, filteredResults, focusedIdx, selectedIds, onClose, onSelectClip, toggleSelect, handleSelectAll]);

  // Scroll focused item into view
  useEffect(() => {
    if (focusedIdx < 0) return;
    const el = gridRef.current?.querySelector(`[data-spot-idx="${focusedIdx}"], [data-focus-idx="${focusedIdx}"]`);
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [focusedIdx]);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const syncColumns = () => {
      setMatrixColumnCount(getSpotlightMatrixColumnCount(window.innerWidth));
    };

    syncColumns();
    window.addEventListener('resize', syncColumns);
    return () => window.removeEventListener('resize', syncColumns);
  }, [isOpen]);

  // ── Time formatting ────────────────────
  const timeAgo = useCallback((ts: string | number) => {
    try {
      const d = new Date(ts);
      const diff = Date.now() - d.getTime();
      const min = Math.floor(diff / 60000);
      if (min < 1) return t('spotlight.just_now', 'NOW');
      if (min < 60) return `${min}m`;
      const hrs = Math.floor(min / 60);
      if (hrs < 24) return `${hrs}h`;
      const days = Math.floor(hrs / 24);
      return `${days}d`;
    } catch { return ''; }
  }, [t]);

  const renderListClip = useCallback((clip: SpotlightClip, index: number) => {
    const isSelected = selectedIds.has(clip.id);
    const isFocused = index === focusedIdx;
    const snippetHtml = snippets.get(clip.id) ?? null;
    const statusClass = clip.privacy_flag
      ? ' cn-spotlight__list-status--private'
      : clip.pinned
        ? ' cn-spotlight__list-status--pinned'
        : clip.favorited
          ? ' cn-spotlight__list-status--favorite'
          : '';

    return (
      <div
        key={clip.id}
        data-spot-idx={index}
        className={`cn-spotlight__list-item${isSelected ? ' cn-spotlight__list-item--selected' : ''}${isFocused ? ' cn-spotlight__list-item--focused' : ''}`}
        onClick={(e) => toggleSelect(clip.id, e)}
      >
        <span className="cn-spotlight__list-badge">
          {getContentTypeLabel(clip.content_type)}
        </span>

        {clip.content_type === 'image' ? (
          thumbCache.has(clip.id) ? (
            <img className="cn-spotlight__list-thumb" src={thumbCache.get(clip.id)} alt="" />
          ) : (
            <span className="cn-spotlight__list-thumb-placeholder" />
          )
        ) : null}

        <div className="cn-spotlight__list-copy">
          <div className="cn-spotlight__list-meta">
            {clip.source_app && (
              <span className="cn-spotlight__list-source">{clip.source_app}</span>
            )}
            {clip.searchReason && (
              <span className={`cn-spotlight__list-reason cn-spotlight__list-reason--${clip.searchReason}`}>
                {getSearchReasonLabel(clip.searchReason)}
              </span>
            )}
          </div>

          {snippetHtml ? (
            <span
              className="cn-spotlight__list-content cn-spotlight__list-content--snippet"
              dangerouslySetInnerHTML={{ __html: snippetHtml }}
            />
          ) : (
            <span className="cn-spotlight__list-content">
              {clip.content.slice(0, 220)}
            </span>
          )}
        </div>

        <span className="cn-spotlight__list-time">{timeAgo(clip.created_at)}</span>
        <span className={`cn-spotlight__list-status${statusClass}`} />
      </div>
    );
  }, [focusedIdx, getContentTypeLabel, getSearchReasonLabel, selectedIds, snippets, thumbCache, timeAgo, toggleSelect]);

  if (!isOpen) return null;

  return (
    <div className="cn-spotlight" onClick={onClose}>
      <div className="cn-spotlight__container" onClick={e => e.stopPropagation()}>

        {/* ── Header: Search Input ── */}
        <div className="cn-spotlight__header">
          <div className="cn-spotlight__search-wrap">
            <IconSearch size={18} className="cn-spotlight__search-icon" />
            <input
              ref={inputRef}
              className="cn-spotlight__input"
              type="text"
              placeholder={t('spotlight.placeholder', 'SEARCH ALL CLIPS...')}
              value={query}
              onChange={e => handleInput(e.target.value)}
              autoFocus
            />
            {query && (
              <button className="cn-spotlight__clear" onClick={() => handleInput('')}>
                <IconClose size={14} />
              </button>
            )}
          </div>

          {/* Type filters + AI toggle */}
          <div className="cn-spotlight__filters">
            {FILTERS.map((filter) => (
              <button
                key={filter}
                className={`cn-spotlight__filter ${activeFilter === filter ? 'cn-spotlight__filter--active' : ''}`}
                onClick={() => setActiveFilter(filter)}
              >
                {getFilterLabel(filter)}
              </button>
            ))}
            <span className="cn-spotlight__filter-divider" />
            <div className="cn-spotlight__mode-buttons">
              <button
                className={`cn-spotlight__filter${searchMode === 'search' ? ' cn-spotlight__filter--active' : ''}`}
                onClick={() => { setSearchMode('search'); if (query) void doSearch(query, 'search'); }}
                title={t('actions.search', 'SEARCH')}
              >
                <span>{t('actions.search', 'SEARCH')}</span>
              </button>
              <button
                className={`cn-spotlight__filter cn-spotlight__filter--ai ${searchMode === 'ai' ? 'cn-spotlight__filter--active' : ''}`}
                onClick={() => { setSearchMode('ai'); if (query) void doSearch(query, 'ai'); }}
                title={t('spotlight.ai_search', 'AI SEARCH')}
              >
                <IconBrain size={12} />
                <span>{t('labels.ai', 'AI')}</span>
              </button>
            </div>
          </div>

          {/* Result count + keyboard hints */}
          <div className="cn-spotlight__meta">
            <span className="cn-spotlight__count">
              {isSearching ? t('status.loading', 'SEARCHING...') : `${filteredResults.length} ${t('spotlight.results', 'RESULTS')}`}
            </span>
            <div className="cn-spotlight__meta-right">
              <div className="cn-spotlight__view-toggle" role="group" aria-label={t('actions.view', 'VIEW')}>
                <button
                  type="button"
                  className={`cn-spotlight__view-btn${viewMode === 'matrix' ? ' cn-spotlight__view-btn--active' : ''}`}
                  onClick={() => setViewMode('matrix')}
                  title={t('tooltips.matrix_view', 'Matrix view')}
                  aria-pressed={viewMode === 'matrix'}
                >
                  <IconLayoutGrid size={14} />
                </button>
                <button
                  type="button"
                  className={`cn-spotlight__view-btn${viewMode === 'list' ? ' cn-spotlight__view-btn--active' : ''}`}
                  onClick={() => setViewMode('list')}
                  title={t('tooltips.list_view', 'List view')}
                  aria-pressed={viewMode === 'list'}
                >
                  <IconList size={14} />
                </button>
              </div>
              <span className="cn-spotlight__hints">
                ↑↓ {t('spotlight.hint_nav', 'NAV')} · Enter {t('spotlight.hint_select', 'SELECT')} · Ctrl+A {t('spotlight.hint_all', 'ALL')} · Esc {t('spotlight.hint_close', 'CLOSE')}
              </span>
            </div>
          </div>
          {modeNotice && <div className="cn-spotlight__notice">{modeNotice}</div>}
        </div>

        {/* ── Results Grid ── */}
        <div className="cn-spotlight__body">
          <div className={`cn-spotlight__grid cn-spotlight__grid--${viewMode}`} ref={gridRef}>
            {filteredResults.length === 0 && !isSearching ? (
              <div className="cn-spotlight__empty">
                <span className="cn-spotlight__empty-icon">[ ? ]</span>
                <span>{query ? t('spotlight.no_results', 'NO RESULTS') : t('spotlight.start_typing', 'START TYPING TO SEARCH')}</span>
              </div>
            ) : viewMode === 'list' ? (
              filteredResults.map(renderListClip)
            ) : (
              <div className="cn-spotlight__masonry" data-columns={matrixColumnCount}>
                {matrixCols.map((column, columnIndex) => (
                  <div className="cn-spotlight__masonry-col" key={`spotlight-col-${columnIndex}`}>
                    {column.map((clip) => {
                      const clipIndex = clipIndexById.get(clip.id) ?? -1;
                      const isSelected = selectedIds.has(clip.id);
                      const isFocused = clipIndex === focusedIdx;

                      return (
                        <div
                          key={clip.id}
                          data-spot-idx={clipIndex}
                          className="cn-spotlight__matrix-item"
                        >
                          {clip.searchReason && (
                            <span
                              className={`cn-spotlight__matrix-reason cn-spotlight__matrix-reason--${clip.searchReason}`}
                              title={getSearchReasonLabel(clip.searchReason) ?? undefined}
                            >
                              {getSearchReasonLabel(clip.searchReason)}
                            </span>
                          )}
                          <ClipCard
                            clip={clip}
                            isActive={false}
                            isSelected={isSelected}
                            isFocused={isFocused}
                            canUseOcr={false}
                            focusIndex={clipIndex}
                            highlightQuery={highlightQuery || undefined}
                            onClick={(clickedClip, e) => toggleSelect(clickedClip.id, e)}
                          />
                          {isSelected && <span className="cn-spotlight__matrix-checkmark">✓</span>}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* ── Selection Actions Sidebar ── */}
          {selectedIds.size > 0 && (
            <div className="cn-spotlight__actions">
              <div className="cn-spotlight__actions-header">
                <span className="cn-spotlight__actions-count">{selectedIds.size}</span>
                <span>{t('spotlight.selected', 'SELECTED')}</span>
              </div>
              <div className="cn-spotlight__actions-list">
                <button className="cn-spotlight__action-btn" onClick={handleCopySelected}>
                  <IconCopy size={14} />
                  <span>{t('actions.copy', 'COPY')}</span>
                </button>
                <button className="cn-spotlight__action-btn" onClick={handlePinSelected}>
                  <IconPin size={14} />
                  <span>{t('actions.pin', 'PIN')}</span>
                </button>
                <button className="cn-spotlight__action-btn" onClick={handleFavSelected}>
                  <IconStar size={14} />
                  <span>{t('spotlight.favorite', 'FAVORITE')}</span>
                </button>
                <button className="cn-spotlight__action-btn" onClick={handleCreateNote}>
                  <IconNotes size={14} />
                  <span>{t('spotlight.to_note', 'NOTE')}</span>
                </button>
                <button className="cn-spotlight__action-btn" onClick={handleAddToCollection}>
                  <IconCollection size={14} />
                  <span>{t('spotlight.to_collection', 'COLLECTION')}</span>
                </button>
                <div className="cn-spotlight__actions-sep" />
                <button className="cn-spotlight__action-btn" onClick={handleSelectAll}>
                  <IconCompose size={14} />
                  <span>{t('spotlight.select_all', 'ALL')}</span>
                </button>
                <button className="cn-spotlight__action-btn" onClick={handleClearSelection}>
                  <IconClose size={14} />
                  <span>{t('spotlight.clear', 'CLEAR')}</span>
                </button>
                <button className="cn-spotlight__action-btn cn-spotlight__action-btn--danger" onClick={handleDeleteSelected}>
                  <IconDelete size={14} />
                  <span>{t('actions.delete', 'DELETE')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
