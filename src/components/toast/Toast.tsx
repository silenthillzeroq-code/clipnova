import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Clipboard, X } from 'lucide-react';
import type { Clip } from '../../lib/types';
import './Toast.css';

interface ToastItem {
    id: string;
    clip: Clip;
}

export function ToastContainer() {
    const [toasts, setToasts] = useState<ToastItem[]>([]);

    const addToast = useCallback((clip: Clip) => {
        const id = crypto.randomUUID();
        setToasts(prev => [...prev.slice(-2), { id, clip }]); // max 3 toasts
        setTimeout(() => {
            setToasts(prev => prev.filter(t => t.id !== id));
        }, 2500);
    }, []);

    const dismiss = useCallback((id: string) => {
        setToasts(prev => prev.filter(t => t.id !== id));
    }, []);

    // Expose addToast globally so clipStore can call it
    useEffect(() => {
        (window as any).__clipnova_toast = addToast;
        return () => { delete (window as any).__clipnova_toast; };
    }, [addToast]);

    return (
        <div className="toast-container">
            <AnimatePresence>
                {toasts.map(({ id, clip }) => (
                    <motion.div
                        key={id}
                        className="toast"
                        initial={{ opacity: 0, x: 300, scale: 0.9 }}
                        animate={{ opacity: 1, x: 0, scale: 1 }}
                        exit={{ opacity: 0, x: 300, scale: 0.9 }}
                        transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                    >
                        <div className="toast__icon">
                            <Clipboard size={14} />
                        </div>
                        <div className="toast__body">
                            <span className="toast__type">{clip.content_type}</span>
                            <span className="toast__preview">
                                {clip.content.slice(0, 50)}{clip.content.length > 50 ? '…' : ''}
                            </span>
                        </div>
                        <button className="toast__close" onClick={() => dismiss(id)}>
                            <X size={12} />
                        </button>
                    </motion.div>
                ))}
            </AnimatePresence>
        </div>
    );
}
