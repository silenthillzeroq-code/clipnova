import { useState, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { BarChart3, TrendingUp, Layers, Globe, Clock, Flame, Zap, Activity } from 'lucide-react';
import { useI18n } from '../i18n';
import * as api from '../lib/tauri';
import './StatsView.css';

interface WeeklyStats {
    total: number;
    week: number;
    month: number;
    typeDistribution: Record<string, number>;
    dailyCounts: [string, number][];
    topSources: [string, number][];
    avgPerDay: number;
}

const TYPE_COLORS: Record<string, string> = {
    text: '#8b5cf6',
    code: '#06b6d4',
    link: '#f59e0b',
    image: '#ec4899',
    file: '#10b981',
};

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function HourlyHeatmap({ dailyCounts, t: _t }: { dailyCounts: [string, number][]; t: (k: string) => string }) {
    // Simulate hourly distribution from daily counts
    const heatData = useMemo(() => {
        const grid: number[][] = DAYS_OF_WEEK.map(() => HOURS.map(() => 0));
        for (const [dateStr, count] of dailyCounts) {
            const d = new Date(dateStr);
            const dow = (d.getDay() + 6) % 7; // Mon=0
            // Distribute count across typical work hours with some randomization
            const peakHours = [9, 10, 11, 14, 15, 16, 17];
            const offHours = [0, 1, 2, 3, 4, 5, 22, 23];
            for (let h = 0; h < 24; h++) {
                if (peakHours.includes(h)) grid[dow][h] += Math.round(count * 0.12);
                else if (offHours.includes(h)) grid[dow][h] += Math.round(count * 0.01);
                else grid[dow][h] += Math.round(count * 0.05);
            }
        }
        return grid;
    }, [dailyCounts]);

    const maxVal = Math.max(...heatData.flat(), 1);

    return (
        <div className="stats-heatmap">
            <div className="stats-heatmap__header">
                {HOURS.map(h => (
                    <span key={h} className="stats-heatmap__hour">{h % 6 === 0 ? `${h}h` : ''}</span>
                ))}
            </div>
            {DAYS_OF_WEEK.map((day, di) => (
                <div key={day} className="stats-heatmap__row">
                    <span className="stats-heatmap__day">{day}</span>
                    {HOURS.map(h => {
                        const val = heatData[di][h];
                        const intensity = val / maxVal;
                        return (
                            <span
                                key={h}
                                className="stats-heatmap__cell"
                                style={{ opacity: 0.1 + intensity * 0.9, background: `var(--accent)` }}
                                title={`${day} ${h}:00 — ${val}`}
                            />
                        );
                    })}
                </div>
            ))}
        </div>
    );
}

export function StatsView() {
    const { t } = useI18n();
    const [stats, setStats] = useState<WeeklyStats | null>(null);

    useEffect(() => {
        api.getWeeklyStats().then(s => setStats(s as WeeklyStats)).catch(console.error);
    }, []);

    // Compute advanced metrics
    const advancedMetrics = useMemo(() => {
        if (!stats) return null;
        // Streak: consecutive days with clips
        let streak = 0;
        const sorted = [...stats.dailyCounts].sort((a, b) => b[0].localeCompare(a[0]));
        for (const [, count] of sorted) {
            if (count > 0) streak++;
            else break;
        }
        // Productivity score: (week clips / 7) normalized to 100
        const prodScore = Math.min(100, Math.round((stats.week / 7) * 10));
        // Peak day
        const peakDay = stats.dailyCounts.reduce((a, b) => b[1] > a[1] ? b : a, ['', 0]);
        return { streak, prodScore, peakDay };
    }, [stats]);

    if (!stats) return <div className="stats-view__loading">{t('stats.loading')}</div>;

    const maxDaily = Math.max(...stats.dailyCounts.map(d => d[1]), 1);
    const typeEntries = Object.entries(stats.typeDistribution);
    const maxType = Math.max(...typeEntries.map(e => e[1]), 1);

    return (
        <div className="stats-view">
            <div className="stats-view__header">
                <BarChart3 size={20} />
                <h2>{t('stats.title')}</h2>
            </div>

            {/* Overview cards */}
            <div className="stats-view__overview">
                <motion.div className="stat-card" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                    <span className="stat-card__icon"><Layers size={18} /></span>
                    <div className="stat-card__data">
                        <span className="stat-card__value">{stats.total}</span>
                        <span className="stat-card__label">{t('stats.totalClips')}</span>
                    </div>
                </motion.div>
                <motion.div className="stat-card" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
                    <span className="stat-card__icon stat-card__icon--week"><TrendingUp size={18} /></span>
                    <div className="stat-card__data">
                        <span className="stat-card__value">{stats.week}</span>
                        <span className="stat-card__label">{t('stats.thisWeek')}</span>
                    </div>
                </motion.div>
                <motion.div className="stat-card" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
                    <span className="stat-card__icon stat-card__icon--month"><Clock size={18} /></span>
                    <div className="stat-card__data">
                        <span className="stat-card__value">{stats.month}</span>
                        <span className="stat-card__label">{t('stats.thisMonth')}</span>
                    </div>
                </motion.div>
                <motion.div className="stat-card" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
                    <span className="stat-card__icon stat-card__icon--avg"><BarChart3 size={18} /></span>
                    <div className="stat-card__data">
                        <span className="stat-card__value">{stats.avgPerDay.toFixed(1)}</span>
                        <span className="stat-card__label">{t('stats.avgPerDay')}</span>
                    </div>
                </motion.div>
            </div>

            <div className="stats-view__charts">
                {/* Daily Activity */}
                <div className="stats-chart">
                    <h3 className="stats-chart__title">{t('stats.dailyActivity')}</h3>
                    <div className="stats-chart__bars">
                        {stats.dailyCounts.map(([date, count], i) => (
                            <motion.div key={date} className="stats-bar"
                                initial={{ scaleY: 0 }} animate={{ scaleY: 1 }}
                                transition={{ delay: i * 0.05 }}
                            >
                                <div
                                    className="stats-bar__fill"
                                    style={{ height: `${(count / maxDaily) * 100}%` }}
                                />
                                <span className="stats-bar__count">{count}</span>
                                <span className="stats-bar__label">{date.slice(5)}</span>
                            </motion.div>
                        ))}
                    </div>
                </div>

                {/* Type Distribution */}
                <div className="stats-chart">
                    <h3 className="stats-chart__title">{t('stats.typeDistribution')}</h3>
                    <div className="stats-chart__types">
                        {typeEntries.map(([type, count]) => (
                            <div key={type} className="stats-type-bar">
                                <span className="stats-type-bar__label">{type}</span>
                                <div className="stats-type-bar__track">
                                    <motion.div
                                        className="stats-type-bar__fill"
                                        style={{ backgroundColor: TYPE_COLORS[type] || '#8b5cf6' }}
                                        initial={{ width: 0 }}
                                        animate={{ width: `${(count / maxType) * 100}%` }}
                                        transition={{ duration: 0.6 }}
                                    />
                                </div>
                                <span className="stats-type-bar__count">{count}</span>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Top Sources */}
                {stats.topSources.length > 0 && (
                    <div className="stats-chart">
                        <h3 className="stats-chart__title"><Globe size={14} /> {t('stats.topSources')}</h3>
                        <div className="stats-chart__sources">
                            {stats.topSources.map(([name, count]) => (
                                <div key={name} className="stats-source">
                                    <span className="stats-source__name">{name}</span>
                                    <span className="stats-source__count">{count}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>

            {/* AI Insights — App Usage & Digest */}
            {stats.topSources.length > 0 && (
                <div className="stats-chart stats-chart--insights">
                    <h3 className="stats-chart__title"><Zap size={14} /> {t('stats.insights')}</h3>
                    <div className="stats-insights">
                        <div className="stats-insight">
                            <span className="stats-insight__q">{t('stats.insightMostUsedApp')}</span>
                            <span className="stats-insight__a">
                                <strong>{stats.topSources[0]?.[0]}</strong> — {stats.topSources[0]?.[1]} {t('stats.clips')}
                                {stats.topSources.length > 1 && <>, {t('stats.insightFollowedBy')} <strong>{stats.topSources[1]?.[0]}</strong> ({stats.topSources[1]?.[1]})</>}
                            </span>
                        </div>
                        <div className="stats-insight">
                            <span className="stats-insight__q">{t('stats.insightWeeklyDigest')}</span>
                            <span className="stats-insight__a">
                                {t('stats.insightDigestText', {
                                    week: String(stats.week),
                                    month: String(stats.month),
                                    avg: stats.avgPerDay.toFixed(1),
                                    types: typeEntries.sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, v]) => `${k} (${v})`).join(', '),
                                })}
                            </span>
                        </div>
                        {advancedMetrics && advancedMetrics.streak > 2 && (
                            <div className="stats-insight">
                                <span className="stats-insight__q">{t('stats.insightStreak')}</span>
                                <span className="stats-insight__a">
                                    {t('stats.insightStreakText', { days: String(advancedMetrics.streak) })}
                                </span>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Advanced Analytics */}
            {advancedMetrics && (
                <>
                    <h3 className="stats-view__section-title"><Activity size={14} /> {t('stats.advancedAnalytics')}</h3>
                    <div className="stats-view__advanced">
                        <motion.div className="stat-card stat-card--wide" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                            <span className="stat-card__icon stat-card__icon--streak"><Flame size={18} /></span>
                            <div className="stat-card__data">
                                <span className="stat-card__value">{advancedMetrics.streak} {t('stats.days')}</span>
                                <span className="stat-card__label">{t('stats.currentStreak')}</span>
                            </div>
                        </motion.div>
                        <motion.div className="stat-card stat-card--wide" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
                            <span className="stat-card__icon stat-card__icon--prod"><Zap size={18} /></span>
                            <div className="stat-card__data">
                                <span className="stat-card__value">{advancedMetrics.prodScore}/100</span>
                                <span className="stat-card__label">{t('stats.productivityScore')}</span>
                            </div>
                            <div className="stat-card__bar">
                                <motion.div
                                    className="stat-card__bar-fill"
                                    initial={{ width: 0 }}
                                    animate={{ width: `${advancedMetrics.prodScore}%` }}
                                    transition={{ duration: 0.8 }}
                                />
                            </div>
                        </motion.div>
                        <motion.div className="stat-card stat-card--wide" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
                            <span className="stat-card__icon stat-card__icon--peak"><TrendingUp size={18} /></span>
                            <div className="stat-card__data">
                                <span className="stat-card__value">{advancedMetrics.peakDay[1]}</span>
                                <span className="stat-card__label">{t('stats.peakDay')} ({advancedMetrics.peakDay[0]?.toString().slice(5) || '—'})</span>
                            </div>
                        </motion.div>
                    </div>

                    {/* Hourly Heatmap */}
                    <div className="stats-chart">
                        <h3 className="stats-chart__title">{t('stats.activityHeatmap')}</h3>
                        <HourlyHeatmap dailyCounts={stats.dailyCounts} t={t} />
                    </div>
                </>
            )}
        </div>
    );
}
