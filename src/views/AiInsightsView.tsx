import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Brain, BarChart3, AlertTriangle, RefreshCw } from 'lucide-react';
import * as api from '../lib/tauri';
import { useClipStore } from '../store/clipStore';
import { useI18n } from '../i18n';
import type { Clip } from '../lib/types';
import './AiInsightsView.css';

export function AiInsightsView() {
    const { t } = useI18n();
    const { stats, fetchStats } = useClipStore();
    const [insights, setInsights] = useState<[string, number][]>([]);
    const [duplicates, setDuplicates] = useState<Clip[]>([]);
    const [loading, setLoading] = useState(true);

    const loadData = async () => {
        setLoading(true);
        try {
            const [ins, dups] = await Promise.all([
                api.getInsights(),
                api.findDuplicates(),
            ]);
            setInsights(ins);
            setDuplicates(dups);
            fetchStats();
        } catch (e) {
            console.error('Insights load failed:', e);
        }
        setLoading(false);
    };

    useEffect(() => { loadData(); }, []);

    const maxCount = insights.length > 0 ? insights[0][1] : 1;

    // Group duplicates by hash
    const dupGroups: Record<string, Clip[]> = {};
    for (const clip of duplicates) {
        if (!dupGroups[clip.content_hash]) dupGroups[clip.content_hash] = [];
        dupGroups[clip.content_hash].push(clip);
    }

    return (
        <div className="ai-insights">
            <div className="ai-insights__header">
                <h2 className="ai-insights__title">
                    <Brain size={18} />
                    {t('insights.title')}
                </h2>
                <button className="ai-insights__refresh" onClick={loadData} disabled={loading}>
                    <RefreshCw size={14} className={loading ? 'spin' : ''} />
                </button>
            </div>

            {/* Session Stats */}
            <motion.section
                className="ai-insights__section"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 }}
            >
                <h3 className="ai-insights__section-title">
                    <BarChart3 size={14} />
                    {t('insights.sessionStats')}
                </h3>
                <div className="ai-insights__stats-grid">
                    <div className="ai-insights__stat">
                        <span className="ai-insights__stat-value">{stats?.total ?? 0}</span>
                        <span className="ai-insights__stat-label">{t('stats.total')}</span>
                    </div>
                    <div className="ai-insights__stat">
                        <span className="ai-insights__stat-value">{stats?.today ?? 0}</span>
                        <span className="ai-insights__stat-label">{t('stats.today')}</span>
                    </div>
                    <div className="ai-insights__stat">
                        <span className="ai-insights__stat-value">{stats?.text_count ?? 0}</span>
                        <span className="ai-insights__stat-label">{t('types.text')}</span>
                    </div>
                    <div className="ai-insights__stat">
                        <span className="ai-insights__stat-value">{stats?.code_count ?? 0}</span>
                        <span className="ai-insights__stat-label">{t('types.code')}</span>
                    </div>
                    <div className="ai-insights__stat">
                        <span className="ai-insights__stat-value">{stats?.link_count ?? 0}</span>
                        <span className="ai-insights__stat-label">{t('types.link')}</span>
                    </div>
                    <div className="ai-insights__stat">
                        <span className="ai-insights__stat-value">{stats?.image_count ?? 0}</span>
                        <span className="ai-insights__stat-label">{t('types.image')}</span>
                    </div>
                </div>
            </motion.section>

            {/* Category Distribution */}
            <motion.section
                className="ai-insights__section"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2 }}
            >
                <h3 className="ai-insights__section-title">
                    <Brain size={14} />
                    {t('insights.categories')}
                </h3>
                {insights.length === 0 ? (
                    <p className="ai-insights__empty">{t('insights.noData')}</p>
                ) : (
                    <div className="ai-insights__bars">
                        {insights.map(([cat, count]) => (
                            <div className="ai-insights__bar-row" key={cat}>
                                <span className="ai-insights__bar-label">{t(`types.${cat.toLowerCase()}`) !== `types.${cat.toLowerCase()}` ? t(`types.${cat.toLowerCase()}`) : cat}</span>
                                <div className="ai-insights__bar-track">
                                    <motion.div
                                        className="ai-insights__bar-fill"
                                        initial={{ width: 0 }}
                                        animate={{ width: `${(count / maxCount) * 100}%` }}
                                        transition={{ duration: 0.6, delay: 0.1 }}
                                    />
                                </div>
                                <span className="ai-insights__bar-count">{count}</span>
                            </div>
                        ))}
                    </div>
                )}
            </motion.section>

            {/* Duplicate Detection */}
            <motion.section
                className="ai-insights__section"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 }}
            >
                <h3 className="ai-insights__section-title">
                    <AlertTriangle size={14} />
                    {t('insights.duplicates')}
                    {Object.keys(dupGroups).length > 0 && (
                        <span className="ai-insights__badge">{Object.keys(dupGroups).length}</span>
                    )}
                </h3>
                {Object.keys(dupGroups).length === 0 ? (
                    <p className="ai-insights__empty">{t('insights.noDuplicates')}</p>
                ) : (
                    <div className="ai-insights__duplicates">
                        {Object.entries(dupGroups).slice(0, 10).map(([hash, clips]) => (
                            <div className="ai-insights__dup-group" key={hash}>
                                <div className="ai-insights__dup-preview">
                                    {clips[0].content.slice(0, 80)}{clips[0].content.length > 80 ? '…' : ''}
                                </div>
                                <span className="ai-insights__dup-count">
                                    ×{clips.length} {t('insights.copies')}
                                </span>
                            </div>
                        ))}
                    </div>
                )}
            </motion.section>
        </div>
    );
}
