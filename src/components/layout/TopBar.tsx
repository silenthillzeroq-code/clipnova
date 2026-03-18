import { useState, useCallback, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import {
  IconSearch, IconHome, IconSort, IconFilter,
  IconMinus, IconMaximize, IconChevronDown, IconCheck, IconCalendar, IconMenu, IconClose,
} from '../common/BrutalIcons';
import type { SectionId } from '../../lib/types';
import { useClipStore, type SortKey, type FilterKey } from '../../store/clipStore';
import './TopBar.css';

/* ── Inline SVG logo (theme-adaptive via currentColor + --accent-1) ── */
function ClipNovaLogo({ size = 20 }: { size?: number }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={size}
      height={size}
      className="cn-topbar__logo-svg"
    >
      {/* Bracket outline (dark, for visibility) */}
      <path
        d="M 128 80 L 64 80 L 64 432 L 128 432"
        fill="none"
        stroke="currentColor"
        strokeWidth="58"
        strokeLinecap="square"
        opacity="0.3"
      />
      <path
        d="M 384 80 L 448 80 L 448 432 L 384 432"
        fill="none"
        stroke="currentColor"
        strokeWidth="58"
        strokeLinecap="square"
        opacity="0.3"
      />
      {/* Left bracket */}
      <path
        d="M 128 80 L 64 80 L 64 432 L 128 432"
        fill="none"
        stroke="currentColor"
        strokeWidth="44"
        strokeLinecap="square"
      />
      {/* Right bracket */}
      <path
        d="M 384 80 L 448 80 L 448 432 L 384 432"
        fill="none"
        stroke="currentColor"
        strokeWidth="44"
        strokeLinecap="square"
      />
      {/* Lightning bolt */}
      <path
        d="M 304 48 L 144 272 L 272 272 L 208 464 L 368 240 L 240 240 Z"
        fill="var(--accent-1)"
      />
    </svg>
  );
}

interface TopBarProps {
  activeSection: SectionId | null;
  onActivateSection: (id: SectionId) => void;
  onCollapseSection: () => void;
  onOpenSpotlight?: () => void;
}

export function TopBar({ activeSection, onActivateSection, onCollapseSection, onOpenSpotlight }: TopBarProps) {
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

  // Nav menu
  const [navOpen, setNavOpen] = useState(false);
  const navRef = useRef<HTMLDivElement>(null);

  const sortKey = useClipStore((s) => s.sortKey);
  const filterKeys = useClipStore((s) => s.filterKeys);
  const dateFrom = useClipStore((s) => s.dateFrom);
  const dateTo = useClipStore((s) => s.dateTo);
  const setSortKey = useClipStore((s) => s.setSortKey);
  const toggleFilterKey = useClipStore((s) => s.toggleFilterKey);
  const setDateRange = useClipStore((s) => s.setDateRange);
  const loadClips = useClipStore((s) => s.loadClips);
  const searchClips = useClipStore((s) => s.searchClips);

  // Search
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toggleSearch = useCallback(() => {
    setSearchOpen((prev) => {
      if (!prev) {
        setTimeout(() => searchRef.current?.focus(), 50);
      } else {
        // Closing search — clear query and reload full list
        setSearchQuery('');
        loadClips();
      }
      return !prev;
    });
  }, [loadClips]);

  const handleSearchChange = useCallback(
    (value: string) => {
      setSearchQuery(value);
      // Debounced as-you-type search
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        if (value.trim()) {
          searchClips(value.trim());
        } else {
          loadClips();
        }
      }, 300);
    },
    [searchClips, loadClips],
  );

  const handleSearchKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setSearchQuery('');
        loadClips();
      }
      // Enter still does immediate search (bypass debounce)
      if (e.key === 'Enter' && searchQuery.trim()) {
        if (debounceRef.current) clearTimeout(debounceRef.current);
        searchClips(searchQuery.trim());
      }
    },
    [searchQuery, searchClips, loadClips],
  );

  // Close search input on outside click but keep results visible
  useEffect(() => {
    if (!searchOpen) return;
    const handler = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        // Just collapse the input, don't clear results
        // Results stay visible so user can click on them
        setSearchOpen(false);
        // Only reload if there was no search query
        if (!searchQuery.trim()) {
          setSearchQuery('');
        }
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [searchOpen, searchQuery]);

  // Ctrl+F interceptor — open Spotlight search overlay
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
        e.preventDefault();
        e.stopPropagation();
        if (onOpenSpotlight) {
          onOpenSpotlight();
        } else {
          setSearchOpen(true);
          setTimeout(() => searchRef.current?.focus(), 50);
        }
      }
    };
    document.addEventListener('keydown', handler, true);
    return () => document.removeEventListener('keydown', handler, true);
  }, [onOpenSpotlight]);

  // Close dropdowns on outside click
  useEffect(() => {
    if (!sortOpen && !filterOpen && !navOpen) return;
    const handler = (e: MouseEvent) => {
      if (sortOpen && sortRef.current && !sortRef.current.contains(e.target as Node)) {
        setSortOpen(false);
      }
      if (filterOpen && filterRef.current && !filterRef.current.contains(e.target as Node)) {
        setFilterOpen(false);
      }
      if (navOpen && navRef.current && !navRef.current.contains(e.target as Node)) {
        setNavOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [sortOpen, filterOpen, navOpen]);

  // Apply sort
  const handleSort = useCallback((key: SortKey) => {
    setSortKey(key);
    setSortOpen(false);
  }, [setSortKey]);

  // Nav section click
  const handleNavSection = useCallback((section: SectionId) => {
    if (activeSection === section) {
      onCollapseSection();
    } else {
      onActivateSection(section);
    }
    setNavOpen(false);
  }, [activeSection, onActivateSection, onCollapseSection]);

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
    { key: 'pinned', label: '[⫽] PINNED' },
    { key: 'favorite', label: '[★] FAVORITES' },
  ];

  const navSections: { id: SectionId; glyph: string; label: string }[] = [
    { id: 'notes', glyph: '[T]', label: t('sections.notes') },
    { id: 'compose', glyph: '[>_]', label: t('sections.compose') },
    { id: 'collections', glyph: '[≡]', label: t('sections.collections') },
    { id: 'tools', glyph: '[⚙]', label: t('sections.tools') },
    { id: 'stats', glyph: '[%]', label: t('sections.stats') },
    { id: 'settings', glyph: '[#]', label: t('sections.settings') },
  ];

  // Count active filters for badge
  const activeFilterCount = filterKeys.has('all') ? 0 : filterKeys.size + (dateFrom || dateTo ? 1 : 0);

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
            <IconSearch size={16} />
          </button>
          <input
            ref={searchRef}
            className={`cn-topbar__search-input${searchOpen ? ' cn-topbar__search-input--open' : ''}`}
            type="text"
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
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
            <IconSort size={16} />
            <span>{t('actions.sort')}</span>
            <IconChevronDown size={12} />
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

        {/* FILTER dropdown — multi-select with checkboxes + date range */}
        <div ref={filterRef} className="cn-topbar__dropdown-wrapper">
          <button
            className={`cn-topbar__btn${filterOpen ? ' cn-topbar__btn--active' : ''}`}
            onClick={() => { setFilterOpen(!filterOpen); setSortOpen(false); }}
            title={t('actions.filter')}
          >
            <IconFilter size={16} />
            <span>{t('actions.filter')}</span>
            {activeFilterCount > 0 && <span className="cn-topbar__filter-badge">{activeFilterCount}</span>}
            <IconChevronDown size={12} />
          </button>
          {filterOpen && (
            <div className="cn-topbar__dropdown cn-topbar__dropdown--filter">
              {filterOptions.map((opt) => {
                const isChecked = filterKeys.has(opt.key);
                return (
                  <button
                    key={opt.key}
                    className={`cn-topbar__dropdown-item cn-topbar__dropdown-check${isChecked ? ' cn-topbar__dropdown-check--active' : ''}`}
                    onClick={() => toggleFilterKey(opt.key)}
                  >
                    <span className="cn-topbar__check-box">
                      {isChecked && <IconCheck size={10} />}
                    </span>
                    {opt.label}
                  </button>
                );
              })}

              {/* Date range filter */}
              <div className="cn-topbar__dropdown-divider" />
              <div className="cn-topbar__date-section">
                <span className="cn-topbar__date-label">
                  <IconCalendar size={11} />
                  DATE RANGE
                </span>
                <div className="cn-topbar__date-inputs">
                  <input
                    type="date"
                    className="cn-topbar__date-input"
                    value={dateFrom ?? ''}
                    onChange={(e) => setDateRange(e.target.value || null, dateTo)}
                  />
                  <span className="cn-topbar__date-dash">—</span>
                  <input
                    type="date"
                    className="cn-topbar__date-input"
                    value={dateTo ?? ''}
                    onChange={(e) => setDateRange(dateFrom, e.target.value || null)}
                  />
                </div>
                {(dateFrom || dateTo) && (
                  <button
                    className="cn-topbar__date-clear"
                    onClick={() => setDateRange(null, null)}
                  >
                    CLEAR DATES
                  </button>
                )}
              </div>

              {/* Quick date presets */}
              <div className="cn-topbar__preset-section">
                <button
                  className="cn-topbar__preset-btn"
                  onClick={() => {
                    const today = new Date().toISOString().split('T')[0];
                    setDateRange(today, today);
                  }}
                >
                  TODAY
                </button>
                <button
                  className="cn-topbar__preset-btn"
                  onClick={() => {
                    const now = new Date();
                    const weekAgo = new Date(now.getTime() - 7 * 86400000).toISOString().split('T')[0];
                    const today = now.toISOString().split('T')[0];
                    setDateRange(weekAgo, today);
                  }}
                >
                  THIS WEEK
                </button>
              </div>

              {/* Reset all */}
              {activeFilterCount > 0 && (
                <>
                  <div className="cn-topbar__dropdown-divider" />
                  <button
                    className="cn-topbar__dropdown-item cn-topbar__preset-reset"
                    onClick={() => {
                      toggleFilterKey('all');
                      setDateRange(null, null);
                    }}
                  >
                    ✕ RESET ALL
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── CENTER ZONE — Brand + Nav Menu ───── */}
      <div className="cn-topbar__center">
        <div ref={navRef} className="cn-topbar__dropdown-wrapper">
          <button
            className={`cn-topbar__brand-btn${navOpen ? ' cn-topbar__brand-btn--open' : ''}${activeSection ? ' cn-topbar__brand-btn--has-section' : ''}`}
            onClick={() => { setNavOpen(!navOpen); setSortOpen(false); setFilterOpen(false); }}
          >
            <ClipNovaLogo size={24} />
            <span className="cn-topbar__brand-text">{t('brand')}</span>
            {activeSection && (
              <span className="cn-topbar__active-section">
                {t(`sections.${activeSection}`)}
              </span>
            )}
            <IconMenu size={14} className="cn-topbar__menu-icon" />
          </button>

          {navOpen && (
            <div className="cn-topbar__nav-popup">
              <div className="cn-topbar__nav-header">
                <ClipNovaLogo size={28} />
                <span>{t('brand')}</span>
              </div>
              <div className="cn-topbar__nav-divider" />

              {activeSection && (
                <>
                  <button
                    className="cn-topbar__nav-item cn-topbar__nav-item--home"
                    onClick={() => { onCollapseSection(); setNavOpen(false); }}
                  >
                    <IconHome size={15} className="cn-topbar__nav-icon" />
                    <span>{t("panels.buffer", "BUFFER")}</span>
                  </button>
                  <div className="cn-topbar__nav-divider" />
                </>
              )}

              {navSections.map(({ id, glyph, label }) => (
                <button
                  key={id}
                  className={`cn-topbar__nav-item${activeSection === id ? ' cn-topbar__nav-item--active' : ''}`}
                  onClick={() => handleNavSection(id)}
                >
                  <span className="cn-topbar__nav-glyph">{glyph}</span>
                  <span>{label}</span>
                  {activeSection === id && <IconCheck size={12} className="cn-topbar__nav-check" />}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── RIGHT ZONE — Window Controls ─────── */}
      <div className="cn-topbar__right">
        <div className="cn-topbar__window-controls">
          <button className="cn-topbar__window-btn" onClick={handleWindowMinimize}>
            <IconMinus size={14} />
          </button>
          <button className="cn-topbar__window-btn" onClick={handleWindowMaximize}>
            <IconMaximize size={12} />
          </button>
          <button className="cn-topbar__window-btn cn-topbar__window-btn--close" onClick={handleWindowClose}>
            <IconClose size={14} />
          </button>
        </div>
      </div>
    </header>
  );
}
