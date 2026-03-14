import { useMemo, useRef } from 'react';
import { ChevronLeft, ChevronRight, Calendar } from 'lucide-react';
import { ClipCard } from '../components/clips/ClipCard';
import { useClipStore } from '../store/clipStore';
import { useI18n } from '../i18n';
import type { Clip } from '../lib/types';
import './TimelineView.css';

interface DayGroup {
    dateKey: string;
    label: string;
    hours: HourGroup[];
}

interface HourGroup {
    hour: number;
    label: string;
    clips: Clip[];
}

function getDayLabel(date: Date, t: (k: string) => string): string {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const diffDays = Math.floor((today.getTime() - target.getTime()) / 86400000);

    if (diffDays === 0) return t('timeline.today');
    if (diffDays === 1) return t('timeline.yesterday');
    if (diffDays < 7) return t('timeline.daysAgo').replace('{count}', String(diffDays));

    return date.toLocaleDateString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
    });
}

function getHourLabel(hour: number): string {
    const ampm = hour >= 12 ? 'PM' : 'AM';
    const h = hour % 12 || 12;
    return `${h}:00 ${ampm}`;
}

export function TimelineView() {
    const { clips } = useClipStore();
    const { t } = useI18n();
    const scrollRef = useRef<HTMLDivElement>(null);

    const days: DayGroup[] = useMemo(() => {
        const dayMap = new Map<string, Map<number, any[]>>();

        for (const clip of clips) {
            const date = new Date(clip.created_at);
            const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
            const hour = date.getHours();

            if (!dayMap.has(dateKey)) dayMap.set(dateKey, new Map());
            const hourMap = dayMap.get(dateKey)!;
            if (!hourMap.has(hour)) hourMap.set(hour, []);
            hourMap.get(hour)!.push(clip);
        }

        const sortedDays = Array.from(dayMap.entries()).sort((a, b) => b[0].localeCompare(a[0]));

        return sortedDays.map(([dateKey, hourMap]) => {
            const [y, m, d] = dateKey.split('-').map(Number);
            const date = new Date(y, m - 1, d);

            const hours = Array.from(hourMap.entries())
                .sort((a, b) => b[0] - a[0])
                .map(([hour, hourClips]) => ({
                    hour,
                    label: getHourLabel(hour),
                    clips: hourClips,
                }));

            return {
                dateKey,
                label: getDayLabel(date, t),
                hours,
            };
        });
    }, [clips, t]);

    const scrollLeft = () => {
        scrollRef.current?.scrollBy({ left: -400, behavior: 'smooth' });
    };
    const scrollRight = () => {
        scrollRef.current?.scrollBy({ left: 400, behavior: 'smooth' });
    };

    if (clips.length === 0) {
        return (
            <div className="timeline-view">
                <div className="timeline-view__empty">
                    <div className="timeline-view__empty-icon">📅</div>
                    <h2>{t('empty.noClips')}</h2>
                    <p>{t('empty.startCopying')}</p>
                </div>
            </div>
        );
    }

    return (
        <div className="timeline-view">
            <div className="timeline-view__header">
                <div className="timeline-view__title">
                    <Calendar size={18} />
                    <h1>{t('sidebar.timeline')}</h1>
                </div>
                <div className="timeline-view__nav">
                    <button className="timeline-view__nav-btn" onClick={scrollLeft} aria-label="Scroll left">
                        <ChevronLeft size={18} />
                    </button>
                    <button className="timeline-view__nav-btn" onClick={scrollRight} aria-label="Scroll right">
                        <ChevronRight size={18} />
                    </button>
                </div>
            </div>

            <div className="timeline-view__scroll" ref={scrollRef}>
                <div className="timeline-view__track">
                    <div className="timeline-view__line" />
                    {days.map((day) => (
                        <div key={day.dateKey} className="timeline-view__day">
                            <div className="timeline-view__day-marker">
                                <div className="timeline-view__day-dot" />
                                <span className="timeline-view__day-label">{day.label}</span>
                            </div>
                            <div className="timeline-view__hours">
                                {day.hours.map(hourGroup => (
                                    <div key={hourGroup.hour} className="timeline-view__hour-group">
                                        <div className="timeline-view__hour-label">{hourGroup.label}</div>
                                        <div className="timeline-view__hour-clips">
                                            {hourGroup.clips.map((clip, i) => (
                                                <ClipCard key={clip.id} clip={clip} index={i} />
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
