import { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, ArrowRight } from 'lucide-react';
import {
    TextTypeIcon, ImageTypeIcon, LinkTypeIcon, CodeTypeIcon, FileTypeIcon,
} from '../icons/TypeIcons';
import { useClipStore } from '../../store/clipStore';
import { useI18n } from '../../i18n';
import type { Clip } from '../../lib/types';
import './CommandPalette.css';

const typeIcons: Record<string, React.ReactNode> = {
    text: <TextTypeIcon />,
    image: <ImageTypeIcon />,
    link: <LinkTypeIcon />,
    code: <CodeTypeIcon />,
    file: <FileTypeIcon />,
};

interface CommandPaletteProps {
    isOpen: boolean;
    onClose: () => void;
}

function truncate(text: string, maxLen: number): string {
    if (text.length <= maxLen) return text;
    return text.slice(0, maxLen).trimEnd() + '…';
}

export function CommandPalette({ isOpen, onClose }: CommandPaletteProps) {
    const [query, setQuery] = useState('');
    const [selectedIndex, setSelectedIndex] = useState(0);
    const [results, setResults] = useState<Clip[]>([]);
    const inputRef = useRef<HTMLInputElement>(null);
    const { clips } = useClipStore();
    const { t } = useI18n();

    // Search: use local clips for fast filtering
    useEffect(() => {
        if (!query.trim()) {
            setResults(clips.slice(0, 8));
        } else {
            const q = query.toLowerCase();
            const filtered = clips.filter(clip =>
                clip.content.toLowerCase().includes(q) ||
                (clip.ai_category?.toLowerCase().includes(q)) ||
                clip.tags.some(tag => tag.toLowerCase().includes(q)) ||
                (clip.source_app?.toLowerCase().includes(q)) ||
                (clip.source_title?.toLowerCase().includes(q))
            ).slice(0, 8);
            setResults(filtered);
        }
        setSelectedIndex(0);
    }, [query, clips]);

    useEffect(() => {
        if (isOpen) {
            setQuery('');
            setSelectedIndex(0);
            setTimeout(() => inputRef.current?.focus(), 100);
        }
    }, [isOpen]);

    const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setSelectedIndex(i => Math.min(i + 1, results.length - 1));
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setSelectedIndex(i => Math.max(i - 1, 0));
        } else if (e.key === 'Enter') {
            e.preventDefault();
            const clip = results[selectedIndex];
            if (clip) {
                navigator.clipboard.writeText(clip.content).catch(() => { });
                onClose();
            }
        } else if (e.key === 'Escape') {
            onClose();
        }
    }, [results, selectedIndex, onClose]);

    return (
        <AnimatePresence>
            {isOpen && (
                <>
                    <motion.div
                        className="cmd-overlay"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        onClick={onClose}
                    />
                    <motion.div
                        className="cmd-palette"
                        role="dialog"
                        aria-label="Command Palette"
                        initial={{ opacity: 0, scale: 0.92, y: -20 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.92, y: -20 }}
                        transition={{ type: 'spring', stiffness: 400, damping: 28 }}
                    >
                        <div className="cmd-palette__input-wrapper">
                            <Search size={18} className="cmd-palette__search-icon" />
                            <input
                                ref={inputRef}
                                className="cmd-palette__input"
                                type="text"
                                placeholder={t('search.placeholder')}
                                value={query}
                                onChange={e => setQuery(e.target.value)}
                                onKeyDown={handleKeyDown}
                                autoFocus
                                role="combobox"
                                aria-expanded={results.length > 0}
                                aria-controls="cmd-results"
                                aria-activedescendant={results[selectedIndex] ? `cmd-item-${results[selectedIndex].id}` : undefined}
                            />
                            <kbd className="cmd-palette__shortcut">ESC</kbd>
                        </div>

                        <div className="cmd-palette__results" id="cmd-results" role="listbox">
                            {results.length === 0 && (
                                <div className="cmd-palette__empty">{t('search.noResults')}</div>
                            )}
                            {results.map((clip, i) => (
                                <motion.div
                                    key={clip.id}
                                    id={`cmd-item-${clip.id}`}
                                    className={`cmd-palette__item ${i === selectedIndex ? 'cmd-palette__item--selected' : ''}`}
                                    role="option"
                                    aria-selected={i === selectedIndex}
                                    initial={{ opacity: 0, x: -8 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    transition={{ delay: i * 0.03, duration: 0.2 }}
                                    onMouseEnter={() => setSelectedIndex(i)}
                                    onClick={() => {
                                        navigator.clipboard.writeText(clip.content).catch(() => { });
                                        onClose();
                                    }}
                                >
                                    <span className={`cmd-palette__type-icon cmd-palette__type-icon--${clip.content_type}`}>
                                        {typeIcons[clip.content_type]}
                                    </span>
                                    <div className="cmd-palette__item-content">
                                        <div className="cmd-palette__item-text">
                                            {truncate(clip.content_type === 'link' ? (clip.source_title || clip.content) : clip.content, 60)}
                                        </div>
                                        <div className="cmd-palette__item-meta">
                                            {clip.source_app && <span>{clip.source_app}</span>}
                                            {clip.ai_category && <span>· {clip.ai_category}</span>}
                                        </div>
                                    </div>
                                    {i === selectedIndex && (
                                        <ArrowRight size={14} className="cmd-palette__arrow" />
                                    )}
                                </motion.div>
                            ))}
                        </div>

                        <div className="cmd-palette__footer">
                            <span><kbd>↑↓</kbd> {t('command.footer')}</span>
                            <span><kbd>↵</kbd> {t('actions.copy')}</span>
                            <span><kbd>esc</kbd> {t('command.close')}</span>
                        </div>
                    </motion.div>
                </>
            )}
        </AnimatePresence>
    );
}
