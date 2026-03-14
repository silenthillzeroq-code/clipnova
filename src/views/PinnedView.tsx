import { motion } from 'framer-motion';
import { Pin } from 'lucide-react';
import { ClipCard } from '../components/clips/ClipCard';
import { useClipStore } from '../store/clipStore';
import { useI18n } from '../i18n';
import './PinnedView.css';

export function PinnedView() {
    const { clips } = useClipStore();
    const { t } = useI18n();

    const pinned = clips.filter(c => c.pinned);

    if (pinned.length === 0) {
        return (
            <div className="pinned-view">
                <div className="pinned-view__empty">
                    <motion.div
                        className="pinned-view__empty-icon"
                        animate={{ rotate: [0, -10, 10, 0] }}
                        transition={{ repeat: Infinity, duration: 3, ease: 'easeInOut' }}
                    >
                        📌
                    </motion.div>
                    <h2>{t('empty.noPinned')}</h2>
                    <p>{t('pinned.hint')}</p>
                </div>
            </div>
        );
    }

    return (
        <div className="pinned-view">
            <div className="pinned-view__header">
                <Pin size={18} />
                <h1>{t('sections.pinned')}</h1>
                <span className="pinned-view__count">{pinned.length}</span>
            </div>
            <div className="pinned-view__grid">
                {pinned.map((clip, i) => (
                    <ClipCard key={clip.id} clip={clip} index={i} />
                ))}
            </div>
        </div>
    );
}
