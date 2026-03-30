import { useState, useCallback, useRef, useEffect, useMemo, type MouseEvent as ReactMouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { getCurrentWindow } from '@tauri-apps/api/window';

import {
  IconSearch, IconHome, IconSort, IconFilter,
  IconMinus, IconMaximize, IconChevronDown, IconCheck, IconCalendar, IconMenu, IconClose,
  IconChevronLeft, IconChevronRight,
} from '../common/BrutalIcons';
import type { SectionId } from '../../lib/types';
import { isFindShortcut } from '../../lib/spotlightHotkey';
import { useClipStore, type SortKey, type FilterKey } from '../../store/clipStore';
import './TopBar.css';

type DateField = 'from' | 'to';

interface PickerDay {
  iso: string;
  day: number;
  isCurrentMonth: boolean;
  isToday: boolean;
}

function padDatePart(value: number): string {
  return String(value).padStart(2, '0');
}

function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${padDatePart(date.getMonth() + 1)}-${padDatePart(date.getDate())}`;
}

function parseIsoDate(value: string | null): Date | null {
  if (!value) return null;
  const parsed = new Date(`${value}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function shiftMonth(date: Date, delta: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + delta, 1);
}

function buildCalendarDays(monthDate: Date): PickerDay[] {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const firstDay = new Date(year, month, 1);
  const firstWeekday = (firstDay.getDay() + 6) % 7;
  const firstGridDay = new Date(year, month, 1 - firstWeekday);
  const todayIso = toIsoDate(new Date());

  return Array.from({ length: 42 }, (_, index) => {
    const dayDate = new Date(
      firstGridDay.getFullYear(),
      firstGridDay.getMonth(),
      firstGridDay.getDate() + index,
    );

    return {
      iso: toIsoDate(dayDate),
      day: dayDate.getDate(),
      isCurrentMonth: dayDate.getMonth() === month,
      isToday: toIsoDate(dayDate) === todayIso,
    };
  });
}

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
  const { t, i18n } = useTranslation();
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  // Sort & Filter from store
  const [sortOpen, setSortOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [activeDateField, setActiveDateField] = useState<DateField>('from');
  const [pickerMonth, setPickerMonth] = useState(() => startOfMonth(new Date()));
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
    if (onOpenSpotlight) {
      return undefined;
    }

    const handler = (e: KeyboardEvent) => {
      if (!isFindShortcut(e)) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      setSearchOpen(true);
      setTimeout(() => searchRef.current?.focus(), 50);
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

  useEffect(() => {
    if (!filterOpen) {
      setDatePickerOpen(false);
    }
  }, [filterOpen]);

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
      await getCurrentWindow().minimize();
    } catch { /* dev mode fallback */ }
  }, []);

  const handleWindowMaximize = useCallback(async () => {
    try {
      const win = getCurrentWindow();
      if (await win.isMaximized()) await win.unmaximize();
      else await win.maximize();
    } catch { /* dev mode fallback */ }
  }, []);

  const handleWindowClose = useCallback(async () => {
    try {
      await getCurrentWindow().close();
    } catch { /* dev mode fallback */ }
  }, []);

  const handleTopBarMouseDown = useCallback(async (event: ReactMouseEvent<HTMLElement>) => {
    if (event.button !== 0) {
      return;
    }

    const target = event.target as HTMLElement | null;
    if (target?.closest('[data-no-drag="true"], button, input, textarea, select, a, [role="button"]')) {
      return;
    }

    try {
      await getCurrentWindow().startDragging();
    } catch { /* dev mode fallback */ }
  }, []);

  const handleTopBarDoubleClick = useCallback(async (event: ReactMouseEvent<HTMLElement>) => {
    if (event.button !== 0) {
      return;
    }

    const target = event.target as HTMLElement | null;
    if (target?.closest('[data-no-drag="true"], button, input, textarea, select, a, [role="button"]')) {
      return;
    }

    try {
      const win = getCurrentWindow();
      if (await win.isMaximized()) {
        await win.unmaximize();
      } else {
        await win.maximize();
      }
    } catch { /* dev mode fallback */ }
  }, []);

  const sortOptions: { key: SortKey; label: string }[] = [
    { key: 'newest', label: t('topbar.sort.newest', 'NEWEST FIRST') },
    { key: 'oldest', label: t('topbar.sort.oldest', 'OLDEST FIRST') },
    { key: 'app', label: t('topbar.sort.app', 'BY APP') },
    { key: 'type', label: t('topbar.sort.type', 'BY TYPE') },
    { key: 'source_file', label: t('topbar.sort.source_file', 'BY FILE') },
  ];

  const filterOptions: { key: FilterKey; label: string }[] = [
    { key: 'all', label: t('quickpaste.filter.all', 'ALL') },
    { key: 'text', label: t('clip_types.text', 'TEXT') },
    { key: 'code', label: t('clip_types.code', 'CODE') },
    { key: 'link', label: t('clip_types.link', 'LINK') },
    { key: 'image', label: t('clip_types.image', 'IMG') },
    { key: 'file', label: t('clip_types.file', 'FILE') },
    { key: 'pinned', label: t('topbar.filter.pinned', '[⫽] PINNED') },
    { key: 'favorite', label: t('topbar.filter.favorites', '[★] FAVORITES') },
  ];

  const typeFilterOptions = filterOptions.filter((option) =>
    ['text', 'code', 'link', 'image', 'file'].includes(option.key),
  );
  const statusFilterOptions = filterOptions.filter((option) =>
    ['pinned', 'favorite'].includes(option.key),
  );

  const navSections: { id: SectionId; glyph: string; label: string }[] = [
    { id: 'notes', glyph: '[T]', label: t('sections.notes') },
    { id: 'compose', glyph: '[>_]', label: t('sections.compose') },
    { id: 'vault', glyph: '[KEY]', label: t('sections.vault', 'VAULT') },
    { id: 'collections', glyph: '[≡]', label: t('sections.collections') },
    { id: 'tools', glyph: '[⚙]', label: t('sections.tools') },
    { id: 'files', glyph: '[/≡]', label: t('sections.files', 'FILES') },
    { id: 'stats', glyph: '[%]', label: t('sections.stats') },
    { id: 'settings', glyph: '[#]', label: t('sections.settings') },
  ];

  // Count active filters for badge
  const activeFilterCount = filterKeys.has('all') ? 0 : filterKeys.size + (dateFrom || dateTo ? 1 : 0);

  const weekdayLabels = useMemo(() => {
    const formatter = new Intl.DateTimeFormat(i18n.language, { weekday: 'short' });
    const monday = new Date(Date.UTC(2026, 2, 16));
    return Array.from({ length: 7 }, (_, index) => {
      const current = new Date(monday);
      current.setUTCDate(monday.getUTCDate() + index);
      return formatter.format(current).slice(0, 2).toUpperCase();
    });
  }, [i18n.language]);

  const monthLabel = useMemo(() => {
    const formatter = new Intl.DateTimeFormat(i18n.language, { month: 'long', year: 'numeric' });
    return formatter.format(pickerMonth).toUpperCase();
  }, [i18n.language, pickerMonth]);

  const pickerDays = useMemo(() => buildCalendarDays(pickerMonth), [pickerMonth]);

  const formatDateValue = useCallback((value: string | null) => {
    if (!value) return '--.--.----';
    const parsed = parseIsoDate(value);
    if (!parsed) return value;
    return new Intl.DateTimeFormat(i18n.language, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(parsed);
  }, [i18n.language]);

  const openDatePicker = useCallback((field: DateField) => {
    setActiveDateField(field);
    setDatePickerOpen(true);
    const currentValue = field === 'from' ? dateFrom : dateTo;
    const anchorDate = parseIsoDate(currentValue) ?? parseIsoDate(field === 'from' ? dateTo : dateFrom) ?? new Date();
    setPickerMonth(startOfMonth(anchorDate));
  }, [dateFrom, dateTo]);

  const applyDateSelection = useCallback((field: DateField, value: string) => {
    const currentFrom = field === 'from' ? value : dateFrom;
    const currentTo = field === 'to' ? value : dateTo;

    if (currentFrom && currentTo) {
      const nextFrom = currentFrom <= currentTo ? currentFrom : currentTo;
      const nextTo = currentFrom <= currentTo ? currentTo : currentFrom;
      setDateRange(nextFrom, nextTo);
    } else {
      setDateRange(currentFrom, currentTo);
    }

    if (field === 'from') {
      setActiveDateField('to');
    } else {
      setDatePickerOpen(false);
    }
  }, [dateFrom, dateTo, setDateRange]);

  const setTodayRange = useCallback(() => {
    const today = toIsoDate(new Date());
    setDateRange(today, today);
    setDatePickerOpen(false);
  }, [setDateRange]);

  const setThisWeekRange = useCallback(() => {
    const now = new Date();
    const weekAgoDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7);
    setDateRange(toIsoDate(weekAgoDate), toIsoDate(now));
    setDatePickerOpen(false);
  }, [setDateRange]);

  return (
    <header className="cn-topbar" onMouseDown={handleTopBarMouseDown} onDoubleClick={handleTopBarDoubleClick}>
      {/* ── LEFT ZONE ──────────────────────────── */}
      <div className="cn-topbar__left" data-no-drag="true">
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
            placeholder={t('topbar.search_placeholder', 'SEARCH / file:main.rs')}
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
              <div className="cn-topbar__sort-grid">
                {sortOptions.map((opt) => (
                  <button
                    key={opt.key}
                    className={`cn-topbar__dropdown-item cn-topbar__dropdown-item--grid${sortKey === opt.key ? ' cn-topbar__dropdown-item--active' : ''}`}
                    onClick={() => handleSort(opt.key)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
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
              <button
                className={`cn-topbar__dropdown-item cn-topbar__dropdown-check${filterKeys.has('all') ? ' cn-topbar__dropdown-check--active' : ''}`}
                onClick={() => toggleFilterKey('all')}
              >
                <span className="cn-topbar__check-box">
                  {filterKeys.has('all') && <IconCheck size={10} />}
                </span>
                {filterOptions[0]?.label ?? t('quickpaste.filter.all', 'ALL')}
              </button>

              <div className="cn-topbar__dropdown-divider" />

              <div className="cn-topbar__filter-grid">
                {typeFilterOptions.map((opt) => {
                  const isChecked = filterKeys.has(opt.key);
                  return (
                    <button
                      key={opt.key}
                      className={`cn-topbar__dropdown-item cn-topbar__dropdown-item--grid cn-topbar__dropdown-check${isChecked ? ' cn-topbar__dropdown-check--active' : ''}`}
                      onClick={() => toggleFilterKey(opt.key)}
                    >
                      <span className="cn-topbar__check-box">
                        {isChecked && <IconCheck size={10} />}
                      </span>
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="cn-topbar__dropdown-divider" />

              <div className="cn-topbar__filter-grid cn-topbar__filter-grid--status">
                {statusFilterOptions.map((opt) => {
                  const isChecked = filterKeys.has(opt.key);
                  return (
                    <button
                      key={opt.key}
                      className={`cn-topbar__dropdown-item cn-topbar__dropdown-item--grid cn-topbar__dropdown-check${isChecked ? ' cn-topbar__dropdown-check--active' : ''}`}
                      onClick={() => toggleFilterKey(opt.key)}
                    >
                      <span className="cn-topbar__check-box">
                        {isChecked && <IconCheck size={10} />}
                      </span>
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {/* Date range filter */}
              <div className="cn-topbar__date-section">
                <span className="cn-topbar__date-label">
                  <IconCalendar size={11} />
                  {t('topbar.date_range', 'DATE RANGE')}
                </span>
                <div className="cn-topbar__date-inputs">
                  <button
                    className={`cn-topbar__date-field${activeDateField === 'from' && datePickerOpen ? ' cn-topbar__date-field--active' : ''}`}
                    onClick={() => openDatePicker('from')}
                  >
                    <span className="cn-topbar__date-field-label">{t('topbar.from', 'FROM')}</span>
                    <span className={`cn-topbar__date-field-value${dateFrom ? '' : ' cn-topbar__date-field-value--placeholder'}`}>
                      {formatDateValue(dateFrom)}
                    </span>
                    <IconCalendar size={10} />
                  </button>
                  <span className="cn-topbar__date-dash">—</span>
                  <button
                    className={`cn-topbar__date-field${activeDateField === 'to' && datePickerOpen ? ' cn-topbar__date-field--active' : ''}`}
                    onClick={() => openDatePicker('to')}
                  >
                    <span className="cn-topbar__date-field-label">{t('topbar.to', 'TO')}</span>
                    <span className={`cn-topbar__date-field-value${dateTo ? '' : ' cn-topbar__date-field-value--placeholder'}`}>
                      {formatDateValue(dateTo)}
                    </span>
                    <IconCalendar size={10} />
                  </button>
                </div>
                {datePickerOpen && (
                  <div className="cn-topbar__date-picker">
                    <div className="cn-topbar__date-picker-header">
                      <button
                        className="cn-topbar__date-picker-nav"
                        onClick={() => setPickerMonth((current) => shiftMonth(current, -1))}
                        aria-label={t('tooltips.previous', 'Previous')}
                      >
                        <IconChevronLeft size={12} />
                      </button>
                      <span className="cn-topbar__date-picker-title">{monthLabel}</span>
                      <button
                        className="cn-topbar__date-picker-nav"
                        onClick={() => setPickerMonth((current) => shiftMonth(current, 1))}
                        aria-label={t('tooltips.next', 'Next')}
                      >
                        <IconChevronRight size={12} />
                      </button>
                    </div>

                    <div className="cn-topbar__date-picker-weekdays">
                      {weekdayLabels.map((day) => (
                        <span key={day} className="cn-topbar__date-picker-weekday">{day}</span>
                      ))}
                    </div>

                    <div className="cn-topbar__date-picker-grid">
                      {pickerDays.map((day) => {
                        const isSelected = day.iso === dateFrom || day.iso === dateTo;
                        const isInRange = Boolean(dateFrom && dateTo && day.iso >= dateFrom && day.iso <= dateTo);

                        return (
                          <button
                            key={day.iso}
                            className={[
                              'cn-topbar__date-picker-day',
                              !day.isCurrentMonth && 'cn-topbar__date-picker-day--muted',
                              day.isToday && 'cn-topbar__date-picker-day--today',
                              isInRange && 'cn-topbar__date-picker-day--range',
                              isSelected && 'cn-topbar__date-picker-day--selected',
                            ].filter(Boolean).join(' ')}
                            onClick={() => applyDateSelection(activeDateField, day.iso)}
                          >
                            {day.day}
                          </button>
                        );
                      })}
                    </div>

                    <div className="cn-topbar__date-picker-footer">
                      <span className="cn-topbar__date-picker-hint">
                        {activeDateField === 'from' ? t('topbar.pick_start', 'PICK START') : t('topbar.pick_end', 'PICK END')}
                      </span>
                      <button className="cn-topbar__date-picker-today" onClick={setTodayRange}>
                        {t('calendar.today', 'TODAY')}
                      </button>
                    </div>
                  </div>
                )}
                {(dateFrom || dateTo) && (
                  <button
                    className="cn-topbar__date-clear"
                    onClick={() => {
                      setDateRange(null, null);
                      setDatePickerOpen(false);
                    }}
                  >
                    {t('topbar.clear_dates', 'CLEAR DATES')}
                  </button>
                )}
              </div>

              {/* Quick date presets */}
              <div className="cn-topbar__preset-section">
                <button
                  className="cn-topbar__preset-btn"
                  onClick={setTodayRange}
                >
                  {t('calendar.today', 'TODAY')}
                </button>
                <button
                  className="cn-topbar__preset-btn"
                  onClick={setThisWeekRange}
                >
                  {t('topbar.this_week', 'THIS WEEK')}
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
                    ✕ {t('topbar.reset_all', 'RESET ALL')}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── CENTER ZONE — Brand + Nav Menu ───── */}
      <div className="cn-topbar__center" data-no-drag="true">
        <div ref={navRef} className="cn-topbar__dropdown-wrapper">
          <button
            className={`cn-topbar__brand-btn${navOpen ? ' cn-topbar__brand-btn--open' : ''}`}
            onClick={() => { setNavOpen(!navOpen); setSortOpen(false); setFilterOpen(false); }}
          >
            <ClipNovaLogo size={24} />
            <span className="cn-topbar__brand-text">{t('brand')}</span>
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

        {activeSection && (
          <button
            className="cn-topbar__section-btn"
            onClick={onCollapseSection}
            title={t('panels.buffer', 'BUFFER_MATRIX')}
          >
            <IconChevronLeft size={12} />
            <span className="cn-topbar__section-btn-label">{t(`sections.${activeSection}`)}</span>
          </button>
        )}
      </div>

      {/* ── RIGHT ZONE — Window Controls ─────── */}
      <div className="cn-topbar__right" data-no-drag="true">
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
