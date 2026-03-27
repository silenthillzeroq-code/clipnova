// CalendarView.tsx — Enhanced Calendar with visual 24h timeline + type filters + activity stats
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import {
  IconChevronLeft, IconChevronRight, IconCalendar, IconCopy, IconPin, IconStar, IconDelete, IconClose,
  IconLayoutGrid, IconList,
} from '../common/BrutalIcons';
import type { Clip } from '../../lib/types';
import './CalendarView.css';

const CONTENT_TYPE_FILTERS = ['all', 'text', 'code', 'link', 'image', 'file'] as const;
type ContentTypeFilter = typeof CONTENT_TYPE_FILTERS[number];

interface CalendarViewProps {
  onSelectClip?: (clip: Clip) => void;
  onClose: () => void;
}

export function CalendarView({ onSelectClip, onClose }: CalendarViewProps) {
  const { t } = useTranslation();

  const WEEKDAYS = useMemo(() => [
    t('calendar.weekdays.mon', 'Mon'), t('calendar.weekdays.tue', 'Tue'),
    t('calendar.weekdays.wed', 'Wed'), t('calendar.weekdays.thu', 'Thu'),
    t('calendar.weekdays.fri', 'Fri'), t('calendar.weekdays.sat', 'Sat'),
    t('calendar.weekdays.sun', 'Sun'),
  ], [t]);

  const MONTH_NAMES = useMemo(() => [
    t('calendar.months.january', 'January'), t('calendar.months.february', 'February'),
    t('calendar.months.march', 'March'), t('calendar.months.april', 'April'),
    t('calendar.months.may', 'May'), t('calendar.months.june', 'June'),
    t('calendar.months.july', 'July'), t('calendar.months.august', 'August'),
    t('calendar.months.september', 'September'), t('calendar.months.october', 'October'),
    t('calendar.months.november', 'November'), t('calendar.months.december', 'December'),
  ], [t]);

  const FILTER_LABELS: Record<ContentTypeFilter, string> = useMemo(() => ({
    all: t('clip_types.all', 'ALL'), text: t('clip_types.text', 'TXT'),
    code: t('clip_types.code', 'CODE'), link: t('clip_types.link', 'LINK'),
    image: t('clip_types.image', 'IMG'), file: t('clip_types.file', 'FILE'),
  }), [t]);
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [month, setMonth] = useState(() => new Date().getMonth());
  const [dailyCounts, setDailyCounts] = useState<Map<string, number>>(new Map());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [dateClips, setDateClips] = useState<Clip[]>([]);
  const [loading, setLoading] = useState(false);
  const [clipsViewMode, setClipsViewMode] = useState<'cards' | 'list'>('cards');
  const [typeFilter, setTypeFilter] = useState<ContentTypeFilter>('all');
  const overlayRef = useRef<HTMLDivElement>(null);
  const clipsListRef = useRef<HTMLDivElement>(null);

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  // Close on overlay click
  const handleOverlayClick = useCallback((e: React.MouseEvent) => {
    if (e.target === overlayRef.current) onClose();
  }, [onClose]);

  // Load daily counts
  useEffect(() => {
    (async () => {
      try {
        const counts = await invoke<[string, number][]>('get_daily_counts');
        const map = new Map<string, number>();
        for (const [date, count] of counts) {
          map.set(date, count);
        }
        setDailyCounts(map);
      } catch (e) {
        console.error('[CalendarView] get_daily_counts:', e);
      }
    })();
  }, []);

  // Load clips for selected date
  useEffect(() => {
    if (!selectedDate) { setDateClips([]); return; }
    setLoading(true);
    (async () => {
      try {
        const clips = await invoke<Clip[]>('get_clips_for_date', { date: selectedDate });
        setDateClips(clips);
      } catch (e) {
        console.error('[CalendarView] get_clips_for_date:', e);
        setDateClips([]);
      } finally {
        setLoading(false);
      }
    })();
  }, [selectedDate]);

  const handlePrevMonth = useCallback(() => {
    if (month === 0) { setYear((y) => y - 1); setMonth(11); }
    else setMonth((m) => m - 1);
    setSelectedDate(null);
  }, [month]);

  const handleNextMonth = useCallback(() => {
    if (month === 11) { setYear((y) => y + 1); setMonth(0); }
    else setMonth((m) => m + 1);
    setSelectedDate(null);
  }, [month]);

  const handleToday = useCallback(() => {
    const now = new Date();
    setYear(now.getFullYear());
    setMonth(now.getMonth());
    const dateStr = now.toISOString().slice(0, 10);
    setSelectedDate(dateStr);
  }, []);

  // Build calendar grid
  const calendarDays = useMemo(() => {
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const daysInMonth = lastDay.getDate();
    let startDow = firstDay.getDay() - 1;
    if (startDow < 0) startDow = 6;

    const days: { date: string; day: number; isCurrentMonth: boolean; isToday: boolean }[] = [];

    // Previous month padding
    const prevMonthLast = new Date(year, month, 0).getDate();
    for (let i = startDow - 1; i >= 0; i--) {
      const d = prevMonthLast - i;
      const pm = month === 0 ? 11 : month - 1;
      const py = month === 0 ? year - 1 : year;
      days.push({ date: `${py}-${String(pm + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`, day: d, isCurrentMonth: false, isToday: false });
    }

    const today = new Date();
    const todayStr = today.toISOString().slice(0, 10);
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      days.push({ date: dateStr, day: d, isCurrentMonth: true, isToday: dateStr === todayStr });
    }

    const remaining = 42 - days.length;
    for (let d = 1; d <= remaining; d++) {
      const nm = month === 11 ? 0 : month + 1;
      const ny = month === 11 ? year + 1 : year;
      days.push({ date: `${ny}-${String(nm + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`, day: d, isCurrentMonth: false, isToday: false });
    }
    return days;
  }, [year, month]);

  const maxCount = useMemo(() => {
    let max = 0;
    for (const d of calendarDays) {
      const c = dailyCounts.get(d.date) || 0;
      if (c > max) max = c;
    }
    return max || 1;
  }, [calendarDays, dailyCounts]);

  // ── Type breakdown stats ──
  const typeStats = useMemo(() => {
    const stats: Record<string, number> = { text: 0, code: 0, link: 0, image: 0, file: 0 };
    for (const clip of dateClips) {
      stats[clip.content_type] = (stats[clip.content_type] || 0) + 1;
    }
    return stats;
  }, [dateClips]);

  // ── Filtered clips by content type ──
  const filteredClips = useMemo(() => {
    if (typeFilter === 'all') return dateClips;
    return dateClips.filter(c => c.content_type === typeFilter);
  }, [dateClips, typeFilter]);

  // ── Visual 24h timeline data ──
  const hourlyData = useMemo(() => {
    const hours = Array.from({ length: 24 }, (_, i) => ({ hour: i, count: 0, clips: [] as Clip[] }));
    for (const clip of dateClips) {
      const h = new Date(clip.created_at).getHours();
      hours[h].count++;
      hours[h].clips.push(clip);
    }
    return hours;
  }, [dateClips]);

  const maxHourlyCount = useMemo(() => {
    return Math.max(1, ...hourlyData.map(h => h.count));
  }, [hourlyData]);

  // ── Weekly activity (last 7 days from selected or today) ──
  const weekActivity = useMemo(() => {
    const base = selectedDate ? new Date(selectedDate + 'T00:00:00') : new Date();
    const result: { date: string; count: number; day: string }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(base);
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().slice(0, 10);
      const dayName = [
        t('calendar.weekdays_short.sun', 'SUN'), t('calendar.weekdays_short.mon', 'MON'),
        t('calendar.weekdays_short.tue', 'TUE'), t('calendar.weekdays_short.wed', 'WED'),
        t('calendar.weekdays_short.thu', 'THU'), t('calendar.weekdays_short.fri', 'FRI'),
        t('calendar.weekdays_short.sat', 'SAT'),
      ][d.getDay()];
      result.push({ date: dateStr, count: dailyCounts.get(dateStr) || 0, day: dayName });
    }
    return result;
  }, [selectedDate, dailyCounts]);

  const maxWeekCount = useMemo(() => Math.max(1, ...weekActivity.map(d => d.count)), [weekActivity]);

  // Scroll to hour
  const scrollToHour = useCallback((hour: number) => {
    if (!clipsListRef.current) return;
    const target = clipsListRef.current.querySelector(`[data-hour="${hour}"]`);
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  // Clip actions
  const handleCopy = useCallback(async (clip: Clip) => {
    try {
      if (clip.content_type === 'image') {
        const base64 = await invoke<string>('get_image_original', { id: clip.id });
        await invoke('copy_image_to_clipboard', { base64Data: base64 });
      } else {
        await navigator.clipboard.writeText(clip.content);
      }
    } catch (e) { console.error(e); }
  }, []);

  const handlePin = useCallback(async (clip: Clip) => {
    try { await invoke('toggle_pin', { id: clip.id }); } catch (e) { console.error(e); }
  }, []);

  const handleFav = useCallback(async (clip: Clip) => {
    try { await invoke('toggle_favorite', { id: clip.id }); } catch (e) { console.error(e); }
  }, []);

  const handleDelete = useCallback(async (clip: Clip) => {
    try {
      await invoke('delete_clip', { id: clip.id });
      setDateClips((prev) => prev.filter((c) => c.id !== clip.id));
    } catch (e) { console.error(e); }
  }, []);

  const handleClipClick = useCallback((clip: Clip) => {
    onSelectClip?.(clip);
  }, [onSelectClip]);

  const getTypeBadge = (type: string) => {
    const map: Record<string, string> = {
      text: t('clip_types.text', 'TXT'), code: t('clip_types.code', 'CODE'),
      link: t('clip_types.link', 'LINK'), image: t('clip_types.image', 'IMG'),
      file: t('clip_types.file', 'FILE'),
    };
    return map[type] || type.toUpperCase();
  };

  // Group clips by hour for timeline markers
  const clipsWithHourMarkers = useMemo(() => {
    const result: { clip: Clip; hourMarker?: number }[] = [];
    let lastHour = -1;
    for (const clip of filteredClips) {
      const h = new Date(clip.created_at).getHours();
      if (h !== lastHour) {
        result.push({ clip, hourMarker: h });
        lastHour = h;
      } else {
        result.push({ clip });
      }
    }
    return result;
  }, [filteredClips]);

  return (
    <div className="cn-cal-popup__overlay" ref={overlayRef} onClick={handleOverlayClick}>
      <div className="cn-cal-popup">
        {/* Header */}
        <div className="cn-cal-popup__header">
          <IconCalendar size={16} />
          <span className="cn-cal-popup__header-title">{t('calendar.title', 'CLIP CALENDAR')}</span>
          <button className="cn-cal-popup__close" onClick={onClose}><IconClose size={14} /></button>
        </div>

        <div className="cn-cal-popup__body">
          {/* Left side: Calendar grid + weekly sparkline */}
          <div className="cn-cal-popup__calendar">
            {/* Month nav */}
            <div className="cn-cal-popup__month-nav">
              <button className="cn-cal-popup__nav-btn" onClick={handlePrevMonth}>
                <IconChevronLeft size={14} />
              </button>
              <span className="cn-cal-popup__month-label">
                {MONTH_NAMES[month]} {year}
              </span>
              <button className="cn-cal-popup__today-btn" onClick={handleToday}>
                {t('calendar.today', 'TODAY')}
              </button>
              <button className="cn-cal-popup__nav-btn" onClick={handleNextMonth}>
                <IconChevronRight size={14} />
              </button>
            </div>

            {/* Weekdays */}
            <div className="cn-cal-popup__weekdays">
              {WEEKDAYS.map((d) => (
                <div key={d} className="cn-cal-popup__weekday">{d}</div>
              ))}
            </div>

            {/* Grid */}
            <div className="cn-cal-popup__grid">
              {calendarDays.map((day, i) => {
                const count = dailyCounts.get(day.date) || 0;
                const intensity = count > 0 ? Math.min(count / maxCount, 1) : 0;
                const isSelected = day.date === selectedDate;

                return (
                  <button
                    key={i}
                    className={[
                      'cn-cal-popup__day',
                      !day.isCurrentMonth && 'cn-cal-popup__day--muted',
                      day.isToday && 'cn-cal-popup__day--today',
                      isSelected && 'cn-cal-popup__day--selected',
                      count > 0 && 'cn-cal-popup__day--has-clips',
                    ].filter(Boolean).join(' ')}
                    onClick={() => setSelectedDate(day.date)}
                    style={count > 0 ? { '--intensity': intensity } as React.CSSProperties : undefined}
                  >
                    <span className="cn-cal-popup__day-num">{day.day}</span>
                    {count > 0 && <span className="cn-cal-popup__day-count">{count}</span>}
                  </button>
                );
              })}
            </div>

            {/* ── Weekly Activity Sparkline ── */}
            <div className="cn-cal-popup__week-spark">
              <div className="cn-cal-popup__week-spark-label">
                {t('calendar.week_activity', '7-DAY ACTIVITY')}
              </div>
              <div className="cn-cal-popup__week-spark-bars">
                {weekActivity.map((d) => (
                  <div key={d.date} className="cn-cal-popup__week-spark-col" title={`${d.date}: ${d.count}`}>
                    <div
                      className={`cn-cal-popup__week-spark-bar${d.date === selectedDate ? ' cn-cal-popup__week-spark-bar--active' : ''}`}
                      style={{ height: `${Math.max(2, (d.count / maxWeekCount) * 100)}%` }}
                    />
                    <span className="cn-cal-popup__week-spark-day">{d.day}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right side: Clips for selected date */}
          <div className="cn-cal-popup__clips-panel">
            {!selectedDate ? (
              <div className="cn-cal-popup__clips-empty">
                <IconCalendar size={32} />
                <span>{t('calendar.select_date', 'Select a date to view clips')}</span>
              </div>
            ) : (
              <>
                {/* Clips header with type filter pills */}
                <div className="cn-cal-popup__clips-header">
                  <span className="cn-cal-popup__clips-date">{selectedDate}</span>
                  <span className="cn-cal-popup__clips-count">{dateClips.length} {t('calendar.clips_count', 'clips')}</span>
                  <div className="cn-cal-popup__clips-modes">
                    <button
                      className={`cn-cal-popup__mode-btn${clipsViewMode === 'cards' ? ' cn-cal-popup__mode-btn--active' : ''}`}
                      onClick={() => setClipsViewMode('cards')}
                    >
                      <IconLayoutGrid size={12} />
                    </button>
                    <button
                      className={`cn-cal-popup__mode-btn${clipsViewMode === 'list' ? ' cn-cal-popup__mode-btn--active' : ''}`}
                      onClick={() => setClipsViewMode('list')}
                    >
                      <IconList size={12} />
                    </button>
                  </div>
                </div>

                {/* ── Type filter pills + stats ── */}
                {dateClips.length > 0 && (
                  <div className="cn-cal-popup__type-bar">
                    {CONTENT_TYPE_FILTERS.map((f) => {
                      const count = f === 'all' ? dateClips.length : (typeStats[f] || 0);
                      if (f !== 'all' && count === 0) return null;
                      return (
                        <button
                          key={f}
                          className={`cn-cal-popup__type-pill${typeFilter === f ? ' cn-cal-popup__type-pill--active' : ''}`}
                          onClick={() => setTypeFilter(f)}
                        >
                          <span className="cn-cal-popup__type-pill-label">{FILTER_LABELS[f]}</span>
                          <span className="cn-cal-popup__type-pill-count">{count}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* ── Visual 24h Timeline ── */}
                {dateClips.length > 0 && (
                  <div className="cn-cal-popup__timeline-24h">
                    {hourlyData.map(({ hour, count }) => (
                      <button
                        key={hour}
                        className={`cn-cal-popup__tl-bar-wrap${count > 0 ? ' cn-cal-popup__tl-bar-wrap--has' : ''}`}
                        onClick={() => count > 0 && scrollToHour(hour)}
                        title={t('calendar.clips_at_hour', { hour: `${String(hour).padStart(2, '0')}:00`, count, defaultValue: `${String(hour).padStart(2, '0')}:00 — ${count} clips` })}
                      >
                        <div
                          className="cn-cal-popup__tl-bar"
                          style={{ height: `${Math.max(0, (count / maxHourlyCount) * 100)}%` }}
                        />
                        {hour % 3 === 0 && (
                          <span className="cn-cal-popup__tl-label">{String(hour).padStart(2, '0')}</span>
                        )}
                      </button>
                    ))}
                  </div>
                )}

                {/* Clips content */}
                {loading ? (
                  <div className="cn-cal-popup__clips-loading">{t('status.loading')}</div>
                ) : filteredClips.length === 0 ? (
                  <div className="cn-cal-popup__clips-empty">
                    <span>{t('calendar.no_clips', 'No clips on this date')}</span>
                  </div>
                ) : (
                  <div className="cn-cal-popup__clips-area">
                    {/* Clips grid / list */}
                    <div
                      ref={clipsListRef}
                      className={clipsViewMode === 'cards' ? 'cn-cal-popup__clips-grid' : 'cn-cal-popup__clips-list'}
                    >
                      {clipsWithHourMarkers.map(({ clip, hourMarker }) => (
                        <div key={clip.id} data-hour={hourMarker !== undefined ? hourMarker : undefined}>
                          {/* Hour separator */}
                          {hourMarker !== undefined && (
                            <div className="cn-cal-popup__hour-mark" data-hour={hourMarker}>
                              {String(hourMarker).padStart(2, '0')}:00
                            </div>
                          )}

                          {clipsViewMode === 'cards' ? (
                            <div className="cn-cal-popup__card" onClick={() => handleClipClick(clip)}>
                              <div className="cn-cal-popup__card-top">
                                <span className="cn-cal-popup__card-badge">{getTypeBadge(clip.content_type)}</span>
                                <span className="cn-cal-popup__card-time">
                                  {new Date(clip.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </span>
                              </div>
                              <div className="cn-cal-popup__card-content">
                                {clip.content_type === 'image' ? t('calendar.image_placeholder', '[Image]') : clip.content.slice(0, 100)}
                              </div>
                              <div className="cn-cal-popup__card-actions">
                                <button onClick={(e) => { e.stopPropagation(); handleCopy(clip); }}><IconCopy size={10} /></button>
                                <button className={clip.pinned ? 'active' : ''} onClick={(e) => { e.stopPropagation(); handlePin(clip); }}><IconPin size={10} /></button>
                                <button className={clip.favorited ? 'active' : ''} onClick={(e) => { e.stopPropagation(); handleFav(clip); }}><IconStar size={10} /></button>
                                <button className="danger" onClick={(e) => { e.stopPropagation(); handleDelete(clip); }}><IconDelete size={10} /></button>
                              </div>
                            </div>
                          ) : (
                            <div className="cn-cal-popup__list-row" onClick={() => handleClipClick(clip)}>
                              <span className="cn-cal-popup__card-badge">{getTypeBadge(clip.content_type)}</span>
                              <span className="cn-cal-popup__list-content">
                                {clip.content_type === 'image' ? t('calendar.image_placeholder', '[Image]') : clip.content.slice(0, 150)}
                              </span>
                              <span className="cn-cal-popup__list-time">
                                {new Date(clip.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                              <div className="cn-cal-popup__card-actions">
                                <button onClick={(e) => { e.stopPropagation(); handleCopy(clip); }}><IconCopy size={10} /></button>
                                <button className="danger" onClick={(e) => { e.stopPropagation(); handleDelete(clip); }}><IconDelete size={10} /></button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
