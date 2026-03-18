// CalendarView.tsx — Calendar popup overlay with month grid + clip cards/list + timeline scrubber
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import {
  IconChevronLeft, IconChevronRight, IconCalendar, IconCopy, IconPin, IconStar, IconDelete, IconClose,
  IconLayoutGrid, IconList,
} from '../common/BrutalIcons';
import type { Clip } from '../../lib/types';
import './CalendarView.css';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

interface CalendarViewProps {
  onSelectClip?: (clip: Clip) => void;
  onClose: () => void;
}

export function CalendarView({ onSelectClip, onClose }: CalendarViewProps) {
  const { t } = useTranslation();
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [month, setMonth] = useState(() => new Date().getMonth());
  const [dailyCounts, setDailyCounts] = useState<Map<string, number>>(new Map());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [dateClips, setDateClips] = useState<Clip[]>([]);
  const [loading, setLoading] = useState(false);
  const [clipsViewMode, setClipsViewMode] = useState<'cards' | 'list'>('cards');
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

  // Get unique hours for timeline
  const timelineHours = useMemo(() => {
    if (dateClips.length === 0) return [];
    const hours = new Set<number>();
    for (const clip of dateClips) {
      hours.add(new Date(clip.created_at).getHours());
    }
    return Array.from(hours).sort((a, b) => b - a); // descending (newest first)
  }, [dateClips]);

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
    const map: Record<string, string> = { text: 'TXT', code: 'CODE', link: 'LINK', image: 'IMG', file: 'FILE' };
    return map[type] || type.toUpperCase();
  };

  // Group clips by hour for timeline markers
  const clipsWithHourMarkers = useMemo(() => {
    const result: { clip: Clip; hourMarker?: number }[] = [];
    let lastHour = -1;
    for (const clip of dateClips) {
      const h = new Date(clip.created_at).getHours();
      if (h !== lastHour) {
        result.push({ clip, hourMarker: h });
        lastHour = h;
      } else {
        result.push({ clip });
      }
    }
    return result;
  }, [dateClips]);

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
          {/* Left side: Calendar grid */}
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
                {/* Clips header */}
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

                {/* Clips content + timeline */}
                {loading ? (
                  <div className="cn-cal-popup__clips-loading">{t('status.loading')}</div>
                ) : dateClips.length === 0 ? (
                  <div className="cn-cal-popup__clips-empty">
                    <span>{t('calendar.no_clips', 'No clips on this date')}</span>
                  </div>
                ) : (
                  <div className="cn-cal-popup__clips-area">
                    {/* Timeline scrubber (right edge) */}
                    {timelineHours.length > 1 && (
                      <div className="cn-cal-popup__timeline">
                        {timelineHours.map((h) => (
                          <button
                            key={h}
                            className="cn-cal-popup__timeline-hour"
                            onClick={() => scrollToHour(h)}
                            title={`${String(h).padStart(2, '0')}:00`}
                          >
                            {String(h).padStart(2, '0')}
                          </button>
                        ))}
                      </div>
                    )}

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
                                {clip.content_type === 'image' ? '[Image]' : clip.content.slice(0, 100)}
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
                                {clip.content_type === 'image' ? '[Image]' : clip.content.slice(0, 150)}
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
