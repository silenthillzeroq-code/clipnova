import { useState, useCallback, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Search,
  ArrowDownWideNarrow,
  SlidersHorizontal,
  FileText,
  PenTool,
  Wrench,
  Minus,
  Square,
  X,
  ChevronDown,
} from 'lucide-react';
import type { SectionId } from '../../lib/types';
import { useClipStore, type SortKey, type FilterKey } from '../../store/clipStore';
import './TopBar.css';

interface TopBarProps {
  activeSection: SectionId | null;
  onActivateSection: (id: SectionId) => void;
  onCollapseSection: () => void;
}

export function TopBar({ activeSection, onActivateSection, onCollapseSection }: TopBarProps) {
  const { t } = useTranslation();
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  // Sort & Filter from store
  const [sortOpen, setSortOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const sortRef = useRef<HTMLDivElement>(null);
  const filterRef = useRef<HTMLDivElement>(null);

  const sortKey = useClipStore((s) => s.sortKey);
  const filterKey = useClipStore((s) => s.filterKey);
  const setSortKey = useClipStore((s) => s.setSortKey);
  const setFilterKey = useClipStore((s) => s.setFilterKey);
  const loadClips = useClipStore((s) => s.loadClips);
  const searchClips = useClipStore((s) => s.searchClips);

  // Search
  const toggleSearch = useCallback(() => {
    setSearchOpen((prev) => {
      if (!prev) {
        setTimeout(() => searchRef.current?.focus(), 50);
      }
      return !prev;
    });
  }, []);

  const handleSearchKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setSearchQuery('');
      }
      if (e.key === 'Enter' && searchQuery.trim()) {
        searchClips(searchQuery.trim());
      }
    },
    [searchQuery, searchClips],
  );

  // Close search on outside click
  useEffect(() => {
    if (!searchOpen) return;
    const handler = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
        if (!searchQuery.trim()) setSearchQuery('');
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [searchOpen, searchQuery]);

  // Close dropdowns on outside click
  useEffect(() => {
    if (!sortOpen && !filterOpen) return;
    const handler = (e: MouseEvent) => {
      if (sortOpen && sortRef.current && !sortRef.current.contains(e.target as Node)) {
        setSortOpen(false);
      }
      if (filterOpen && filterRef.current && !filterRef.current.contains(e.target as Node)) {
        setFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [sortOpen, filterOpen]);

  // Apply sort
  const handleSort = useCallback((key: SortKey) => {
    setSortKey(key);
    setSortOpen(false);
  }, [setSortKey]);

  // Apply filter
  const handleFilter = useCallback((key: FilterKey) => {
    setFilterKey(key);
    setFilterOpen(false);
  }, [setFilterKey]);

  // Restore full list when search closes
  useEffect(() => {
    if (!searchOpen) {
      setSearchQuery('');
      loadClips();
    }
  }, [searchOpen, loadClips]);

  const handleBrandClick = useCallback(() => {
    if (activeSection) onCollapseSection();
  }, [activeSection, onCollapseSection]);

  const handleWindowMinimize = useCallback(async () => {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().minimize();
    } catch { /* dev mode fallback */ }
  }, []);

  const handleWindowMaximize = useCallback(async () => {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      const win = getCurrentWindow();
      if (await win.isMaximized()) await win.unmaximize();
      else await win.maximize();
    } catch { /* dev mode fallback */ }
  }, []);

  const handleWindowClose = useCallback(async () => {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().close();
    } catch { /* dev mode fallback */ }
  }, []);

  const brandClass = `cn-topbar__brand${activeSection ? ' cn-topbar__brand--has-section' : ''}`;

  const sortOptions: { key: SortKey; label: string }[] = [
    { key: 'newest', label: 'NEWEST FIRST' },
    { key: 'oldest', label: 'OLDEST FIRST' },
    { key: 'app', label: 'BY APP' },
    { key: 'type', label: 'BY TYPE' },
  ];

  const filterOptions: { key: FilterKey; label: string }[] = [
    { key: 'all', label: 'ALL' },
    { key: 'text', label: 'TEXT' },
    { key: 'code', label: 'CODE' },
    { key: 'link', label: 'LINK' },
    { key: 'image', label: 'IMAGE' },
    { key: 'file', label: 'FILE' },
    { key: 'pinned', label: '📌 PINNED' },
    { key: 'favorite', label: '⭐ FAVORITES' },
  ];

  return (
    <header className="cn-topbar">
      {/* ── LEFT ZONE ──────────────────────────── */}
      <div className="cn-topbar__left">
        <div ref={searchWrapRef} className="cn-topbar__search-wrapper">
          <button
            className="cn-topbar__btn cn-topbar__btn--icon"
            onClick={toggleSearch}
            title={t('actions.search')}
          >
            <Search size={16} />
          </button>
          <input
            ref={searchRef}
            className={`cn-topbar__search-input${searchOpen ? ' cn-topbar__search-input--open' : ''}`}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder={t('actions.search')}
          />
        </div>

        {/* SORT dropdown */}
        <div ref={sortRef} className="cn-topbar__dropdown-wrapper">
          <button
            className={`cn-topbar__btn${sortOpen ? ' cn-topbar__btn--active' : ''}`}
            onClick={() => { setSortOpen(!sortOpen); setFilterOpen(false); }}
            title={t('actions.sort')}
          >
            <ArrowDownWideNarrow size={16} />
            <span>{t('actions.sort')}</span>
            <ChevronDown size={12} />
          </button>
          {sortOpen && (
            <div className="cn-topbar__dropdown">
              {sortOptions.map((opt) => (
                <button
                  key={opt.key}
                  className={`cn-topbar__dropdown-item${sortKey === opt.key ? ' cn-topbar__dropdown-item--active' : ''}`}
                  onClick={() => handleSort(opt.key)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* FILTER dropdown */}
        <div ref={filterRef} className="cn-topbar__dropdown-wrapper">
          <button
            className={`cn-topbar__btn${filterOpen ? ' cn-topbar__btn--active' : ''}`}
            onClick={() => { setFilterOpen(!filterOpen); setSortOpen(false); }}
            title={t('actions.filter')}
          >
            <SlidersHorizontal size={16} />
            <span>{t('actions.filter')}</span>
            {filterKey !== 'all' && <span className="cn-topbar__filter-badge">{filterKey.toUpperCase()}</span>}
            <ChevronDown size={12} />
          </button>
          {filterOpen && (
            <div className="cn-topbar__dropdown">
              {filterOptions.map((opt) => (
                <button
                  key={opt.key}
                  className={`cn-topbar__dropdown-item${filterKey === opt.key ? ' cn-topbar__dropdown-item--active' : ''}`}
                  onClick={() => handleFilter(opt.key)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── CENTER ZONE — Brand + Section ──────── */}
      <div className="cn-topbar__center">
        <div className={brandClass} onClick={handleBrandClick}>
          <span className="cn-topbar__brand-logo">{t('brand')}</span>
          <span className="cn-topbar__section-name">
            {activeSection ? t(`sections.${activeSection}`) : ''}
          </span>
        </div>
      </div>

      {/* ── RIGHT ZONE ─────────────────────────── */}
      <div className="cn-topbar__right">
        <button
          className={`cn-topbar__btn cn-topbar__btn--section${activeSection === 'notes' ? ' cn-topbar__btn--active' : ''}`}
          onClick={() => onActivateSection('notes')}
          title={t('sections.notes')}
        >
          <FileText size={16} />
          <span>{t('sections.notes')}</span>
        </button>

        <button
          className={`cn-topbar__btn cn-topbar__btn--section${activeSection === 'compose' ? ' cn-topbar__btn--active' : ''}`}
          onClick={() => onActivateSection('compose')}
          title={t('sections.compose')}
        >
          <PenTool size={16} />
          <span>{t('sections.compose')}</span>
        </button>

        <button
          className={`cn-topbar__btn cn-topbar__btn--section${activeSection === 'tools' ? ' cn-topbar__btn--active' : ''}`}
          onClick={() => onActivateSection('tools')}
          title={t('sections.tools')}
        >
          <Wrench size={16} />
          <span>{t('sections.tools')}</span>
        </button>

        {/* Window Controls */}
        <div className="cn-topbar__window-controls">
          <button className="cn-topbar__window-btn" onClick={handleWindowMinimize}>
            <Minus size={14} />
          </button>
          <button className="cn-topbar__window-btn" onClick={handleWindowMaximize}>
            <Square size={12} />
          </button>
          <button className="cn-topbar__window-btn cn-topbar__window-btn--close" onClick={handleWindowClose}>
            <X size={14} />
          </button>
        </div>
      </div>
    </header>
  );
}
