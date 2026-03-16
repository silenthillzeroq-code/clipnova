import { useEffect, useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import type { ClipStats, WeeklyStats } from '../../lib/types';
import './StatsView.css';

export function StatsView() {
  const { t } = useTranslation();

  const [stats, setStats] = useState<ClipStats | null>(null);
  const [weeklyStats, setWeeklyStats] = useState<WeeklyStats | null>(null);
  const [dailyCounts, setDailyCounts] = useState<[string, number][]>([]);
  const [insights, setInsights] = useState<[string, number][]>([]);

  useEffect(() => {
    const load = async () => {
      try {
        const [s, ws, dc, ins] = await Promise.all([
          invoke<ClipStats>('get_stats', {}),
          invoke<WeeklyStats>('get_weekly_stats', {}),
          invoke<[string, number][]>('get_daily_counts', {}),
          invoke<[string, number][]>('get_insights', {}),
        ]);
        setStats(s);
        setWeeklyStats(ws);
        setDailyCounts(dc);
        setInsights(ins);
      } catch (error) {
        console.error('[StatsView] load failed:', error);
      }
    };
    load();
  }, []);

  // ── Type bars data ─────────────────────────
  const typeBars = useMemo(() => {
    if (!stats) return [];
    const max = Math.max(stats.text_count, stats.code_count, stats.link_count, stats.image_count, stats.file_count, 1);
    return [
      { label: t('clip_types.text'), count: stats.text_count, pct: (stats.text_count / max) * 100, mod: '' },
      { label: t('clip_types.code'), count: stats.code_count, pct: (stats.code_count / max) * 100, mod: '--code' },
      { label: t('clip_types.link'), count: stats.link_count, pct: (stats.link_count / max) * 100, mod: '--link' },
      { label: t('clip_types.image'), count: stats.image_count, pct: (stats.image_count / max) * 100, mod: '--image' },
      { label: t('clip_types.file'), count: stats.file_count, pct: (stats.file_count / max) * 100, mod: '--file' },
    ];
  }, [stats, t]);

  // ── Heatmap grid (365 cells) ───────────────
  const heatmapCells = useMemo(() => {
    const countMap = new Map<string, number>();
    dailyCounts.forEach(([date, count]) => countMap.set(date, count));

    const cells: { date: string; level: number }[] = [];
    const today = new Date();

    // Find max count for level scaling
    const maxCount = dailyCounts.reduce((max, [, c]) => Math.max(max, c), 1);

    for (let i = 364; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const key = d.toISOString().split('T')[0];
      const count = countMap.get(key) ?? 0;

      let level = 0;
      if (count > 0) {
        const ratio = count / maxCount;
        if (ratio <= 0.25) level = 1;
        else if (ratio <= 0.5) level = 2;
        else if (ratio <= 0.75) level = 3;
        else level = 4;
      }

      cells.push({ date: key, level });
    }

    // Pad to full weeks (53 cols × 7 rows)
    const startDay = new Date(today);
    startDay.setDate(startDay.getDate() - 364);
    const padBefore = startDay.getDay(); // 0=Sun
    const padded = [
      ...Array(padBefore).fill({ date: '', level: -1 }),
      ...cells,
    ];
    // Pad after to fill last column
    while (padded.length % 7 !== 0) {
      padded.push({ date: '', level: -1 });
    }

    return padded;
  }, [dailyCounts]);

  // ── Top sources (from insights) ────────────
  const topSources = useMemo(() => {
    return insights.slice(0, 6);
  }, [insights]);

  return (
    <div className="cn-stats-view">
      {/* ── Top row: 3 cards ──────────────────── */}
      <div className="cn-stats-view__top-row">
        {/* COUNTERS */}
        <div className="cn-stats-card">
          <div className="cn-stats-card__title">{t('stats.title')}</div>
          <div className="cn-stats-card__row">
            <span className="cn-stats-card__label">{t('stats.total')}</span>
            <span className="cn-stats-card__value">{stats?.total ?? 0}</span>
          </div>
          <div className="cn-stats-card__row">
            <span className="cn-stats-card__label">{t('stats.week')}</span>
            <span className="cn-stats-card__value">{weeklyStats?.total ?? 0}</span>
          </div>
          <div className="cn-stats-card__row">
            <span className="cn-stats-card__label">{t('stats.today')}</span>
            <span className="cn-stats-card__value">{stats?.today ?? 0}</span>
          </div>
        </div>

        {/* TYPE BREAKDOWN */}
        <div className="cn-stats-card">
          <div className="cn-stats-card__title">{t('stats.types')}</div>
          {typeBars.map((bar) => (
            <div key={bar.label} className="cn-stats-card__bar-row">
              <span className="cn-stats-card__bar-label">{bar.label}</span>
              <div className="cn-stats-card__bar-track">
                <div
                  className={`cn-stats-card__bar-fill${bar.mod ? ` cn-stats-card__bar-fill${bar.mod}` : ''}`}
                  style={{ width: `${bar.pct}%` } as React.CSSProperties}
                />
              </div>
              <span className="cn-stats-card__bar-count">{bar.count}</span>
            </div>
          ))}
        </div>

        {/* TOP SOURCES */}
        <div className="cn-stats-card">
          <div className="cn-stats-card__title">{t('stats.top_sources')}</div>
          {topSources.length === 0 ? (
            <span className="cn-stats-card__label">{t('stats.no_data')}</span>
          ) : (
            topSources.map(([name, count]) => (
              <div key={name} className="cn-stats-card__source-row">
                <span className="cn-stats-card__source-name">{name}</span>
                <span className="cn-stats-card__source-count">{count}</span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* ── Heatmap ──────────────────────────── */}
      <div className="cn-stats-heatmap">
        <div className="cn-stats-heatmap__title">
          {t('stats.heatmap')} — {t('stats.heatmap_hint')}
        </div>
        <div className="cn-stats-heatmap__grid">
          {heatmapCells.map((cell, i) => (
            <div
              key={i}
              className={`cn-stats-heatmap__cell${cell.level > 0 ? ` cn-stats-heatmap__cell--l${cell.level}` : ''}`}
              title={cell.date ? `${cell.date}` : ''}
              style={cell.level === -1 ? { visibility: 'hidden' } : undefined}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
