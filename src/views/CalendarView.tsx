import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, ChevronRight, X, Calendar, Copy, FileText, Code, Link, Image } from 'lucide-react';
import { useI18n } from '../i18n';
import * as api from '../lib/tauri';
import type { Clip } from '../lib/types';
import { ClipCard } from '../components/clips/ClipCard';
import './CalendarView.css';



function getDaysInMonth(year: number, month: number) {
    return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfWeek(year: number, month: number) {
    const day = new Date(year, month, 1).getDay();
    return day === 0 ? 6 : day - 1; // Monday = 0
}

function formatDate(year: number, month: number, day: number) {
    return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getIntensity(count: number): number {
    if (count === 0) return 0;
    if (count <= 3) return 1;
    if (count <= 8) return 2;
    if (count <= 15) return 3;
    return 4;
}

const typeIcons: Record<string, React.ReactElement> = {
    text: <FileText size={12} />,
    code: <Code size={12} />,
    link: <Link size={12} />,
    image: <Image size={12} />,
};

export function CalendarView() {
    const { t } = useI18n();
    const now = new Date();
    const [year, setYear] = useState(now.getFullYear());
    const [month, setMonth] = useState(now.getMonth());
    const [dailyCounts, setDailyCounts] = useState<Map<string, number>>(new Map());
    const [selectedDate, setSelectedDate] = useState<string | null>(null);
    const [selectedClips, setSelectedClips] = useState<Clip[]>([]);
    const [modalLoading, setModalLoading] = useState(false);

    // Load daily counts
    useEffect(() => {
        api.getDailyCounts().then(data => {
            const map = new Map<string, number>();
            data.forEach(([date, count]) => map.set(date, count));
            setDailyCounts(map);
        }).catch(console.error);
    }, []);

    // Go to prev/next month
    const goMonth = useCallback((delta: number) => {
        let m = month + delta;
        let y = year;
        if (m < 0) { m = 11; y--; }
        if (m > 11) { m = 0; y++; }
        setMonth(m);
        setYear(y);
    }, [month, year]);

    // Click on a day
    const openDay = useCallback(async (dateStr: string) => {
        setSelectedDate(dateStr);
        setModalLoading(true);
        try {
            const clips = await api.getClipsForDate(dateStr);
            setSelectedClips(clips);
        } catch (e) {
            console.error(e);
            setSelectedClips([]);
        }
        setModalLoading(false);
    }, []);

    // Build calendar grid
    const daysInMonth = getDaysInMonth(year, month);
    const firstDay = getFirstDayOfWeek(year, month);
    const totalCells = firstDay + daysInMonth;
    const rows = Math.ceil(totalCells / 7);

    // Monthly total
    let monthTotal = 0;
    for (let d = 1; d <= daysInMonth; d++) {
        const key = formatDate(year, month, d);
        monthTotal += dailyCounts.get(key) || 0;
    }

    // Today string for highlighting
    const todayStr = formatDate(now.getFullYear(), now.getMonth(), now.getDate());

    // Count by type for selected date
    const typeBreakdown = selectedClips.reduce((acc, clip) => {
        acc[clip.content_type] = (acc[clip.content_type] || 0) + 1;
        return acc;
    }, {} as Record<string, number>);

    return (
        <motion.div
            className="calendar-view"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.3 }}
        >
            <div className="calendar-view__header">
                <div className="calendar-view__header-left">
                    <Calendar size={20} />
                    <h2>{t('calendar.title')}</h2>
                </div>
                <div className="calendar-view__nav">
                    <button className="calendar-view__nav-btn" onClick={() => goMonth(-1)}>
                        <ChevronLeft size={18} />
                    </button>
                    <span className="calendar-view__month-label">
                        {t(`calendar.months.${month}`)} {year}
                    </span>
                    <button className="calendar-view__nav-btn" onClick={() => goMonth(1)}>
                        <ChevronRight size={18} />
                    </button>
                </div>
                <div className="calendar-view__summary">
                    <span className="calendar-view__stat">{monthTotal}</span>
                    <span className="calendar-view__stat-label">{t('calendar.monthTotal')}</span>
                </div>
            </div>

            {/* Legend */}
            <div className="calendar-view__legend">
                <span className="calendar-view__legend-label">{t('calendar.less')}</span>
                {[0, 1, 2, 3, 4].map(i => (
                    <div key={i} className={`calendar-view__legend-cell calendar-view__cell--level-${i}`} />
                ))}
                <span className="calendar-view__legend-label">{t('calendar.more')}</span>
            </div>

            {/* Calendar Grid */}
            <div className="calendar-view__grid">
                {/* Weekday headers */}
                {[0, 1, 2, 3, 4, 5, 6].map(i => (
                    <div key={i} className="calendar-view__weekday">{t(`calendar.weekdays.${i}`)}</div>
                ))}

                {/* Day cells */}
                {Array.from({ length: rows * 7 }, (_, i) => {
                    const dayNum = i - firstDay + 1;
                    const isValidDay = dayNum >= 1 && dayNum <= daysInMonth;
                    const dateStr = isValidDay ? formatDate(year, month, dayNum) : '';
                    const count = isValidDay ? (dailyCounts.get(dateStr) || 0) : 0;
                    const intensity = getIntensity(count);
                    const isToday = dateStr === todayStr;

                    return (
                        <motion.div
                            key={i}
                            className={`calendar-view__cell calendar-view__cell--level-${intensity} ${isToday ? 'calendar-view__cell--today' : ''} ${!isValidDay ? 'calendar-view__cell--empty' : ''}`}
                            onClick={() => isValidDay && count > 0 && openDay(dateStr)}
                            whileHover={isValidDay && count > 0 ? { scale: 1.15 } : {}}
                            whileTap={isValidDay && count > 0 ? { scale: 0.95 } : {}}
                            title={isValidDay ? t('calendar.clipCount', { count: String(count) }) : ''}
                        >
                            {isValidDay && (
                                <>
                                    <span className="calendar-view__cell-day">{dayNum}</span>
                                    {count > 0 && (
                                        <span className="calendar-view__cell-count">{count}</span>
                                    )}
                                </>
                            )}
                        </motion.div>
                    );
                })}
            </div>

            {/* Modal for day detail */}
            <AnimatePresence>
                {selectedDate && (
                    <motion.div
                        className="calendar-modal__overlay"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={() => setSelectedDate(null)}
                    >
                        <motion.div
                            className="calendar-modal"
                            initial={{ opacity: 0, scale: 0.9, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.9, y: 20 }}
                            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
                            onClick={e => e.stopPropagation()}
                        >
                            <div className="calendar-modal__header">
                                <div className="calendar-modal__title">
                                    <Calendar size={18} />
                                    <h3>{selectedDate}</h3>
                                    <span className="calendar-modal__count">
                                        {selectedClips.length} {t('calendar.clips')}
                                    </span>
                                </div>

                                {/* Type breakdown */}
                                <div className="calendar-modal__types">
                                    {Object.entries(typeBreakdown).map(([type, count]) => (
                                        <span key={type} className="calendar-modal__type-badge">
                                            {typeIcons[type] || <Copy size={12} />}
                                            {count}
                                        </span>
                                    ))}
                                </div>

                                <button className="calendar-modal__close" onClick={() => setSelectedDate(null)}>
                                    <X size={18} />
                                </button>
                            </div>

                            <div className="calendar-modal__content">
                                {modalLoading ? (
                                    <div className="calendar-modal__loading">
                                        <div className="calendar-modal__spinner" />
                                    </div>
                                ) : selectedClips.length === 0 ? (
                                    <div className="calendar-modal__empty">
                                        {t('calendar.noClips')}
                                    </div>
                                ) : (
                                    <div className="calendar-modal__clips">
                                        {selectedClips.map((clip, idx) => (
                                            <motion.div
                                                key={clip.id}
                                                initial={{ opacity: 0, y: 10 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                transition={{ delay: idx * 0.03 }}
                                            >
                                                <ClipCard clip={clip} />
                                            </motion.div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.div>
    );
}
