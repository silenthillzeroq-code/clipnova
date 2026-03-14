import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Keyboard } from 'lucide-react';
import { useI18n } from '../i18n';
import './ShortcutCheatsheet.css';

const SHORTCUT_DEFS = [
    { keys: ['Ctrl', 'Space'], i18nKey: 'shortcuts.commandPalette' },
    { keys: ['Alt', 'V'], i18nKey: 'shortcuts.quickPaste' },
    { keys: ['Alt', 'Shift', 'V'], i18nKey: 'shortcuts.plainPaste' },
    { keys: ['Ctrl', '1-9'], i18nKey: 'shortcuts.quickNth' },
    { keys: ['Ctrl', 'Shift', 'F'], i18nKey: 'shortcuts.focusMode' },
    { keys: ['?'], i18nKey: 'shortcuts.keyboard' },
    { keys: ['Esc'], i18nKey: 'shortcuts.close' },
];

export function ShortcutCheatsheet() {
    const { t } = useI18n();
    const [open, setOpen] = useState(false);

    const handleKey = useCallback((e: KeyboardEvent) => {
        if (e.key === '?' && !e.ctrlKey && !e.altKey && !e.metaKey) {
            const tag = (e.target as HTMLElement)?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA') return;
            setOpen(prev => !prev);
        }
        if (e.key === 'Escape') setOpen(false);
    }, []);

    useEffect(() => {
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [handleKey]);

    return (
        <AnimatePresence>
            {open && (
                <motion.div
                    className="sc-overlay"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={() => setOpen(false)}
                >
                    <motion.div
                        className="sc-modal"
                        initial={{ opacity: 0, scale: 0.92, y: 20 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.92, y: 20 }}
                        transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="sc-modal__header">
                            <Keyboard size={18} />
                            <h2>Keyboard Shortcuts</h2>
                            <button className="sc-modal__close" onClick={() => setOpen(false)}>
                                <X size={16} />
                            </button>
                        </div>
                        <div className="sc-modal__list">
                            {SHORTCUT_DEFS.map((s, i) => (
                                <motion.div
                                    key={i}
                                    className="sc-row"
                                    initial={{ opacity: 0, x: -10 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    transition={{ delay: i * 0.04 }}
                                >
                                    <div className="sc-row__keys">
                                        {s.keys.map((k, j) => (
                                            <span key={j}>
                                                <kbd className="sc-kbd">{k}</kbd>
                                                {j < s.keys.length - 1 && <span className="sc-plus">+</span>}
                                            </span>
                                        ))}
                                    </div>
                                    <span className="sc-row__desc">{t(s.i18nKey)}</span>
                                </motion.div>
                            ))}
                        </div>
                        <div className="sc-modal__footer">
                            Press <kbd className="sc-kbd sc-kbd--sm">?</kbd> to toggle
                        </div>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}
