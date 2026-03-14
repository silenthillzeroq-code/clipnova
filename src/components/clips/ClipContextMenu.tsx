import { useState, useEffect, useRef, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useI18n } from '../../i18n';
import { useClipStore } from '../../store/clipStore';
import { listCollections, addClipToCollection, type Collection } from '../../lib/tauri';
import type { Clip } from '../../lib/types';
import './ClipContextMenu.css';

interface ContextMenuProps {
    clip: Clip | null;
    x: number;
    y: number;
    visible: boolean;
    onClose: () => void;
}

export function ClipContextMenu({ clip, x, y, visible, onClose }: ContextMenuProps) {
    const { t } = useI18n();
    const { togglePin, toggleFavorite, deleteClip } = useClipStore();
    const ref = useRef<HTMLDivElement>(null);
    const [collectionsOpen, setCollectionsOpen] = useState(false);
    const [collections, setCollections] = useState<Collection[]>([]);

    // Close on outside click or Escape
    useEffect(() => {
        if (!visible) return;
        const handleClick = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) onClose();
        };
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        document.addEventListener('mousedown', handleClick);
        document.addEventListener('keydown', handleKey);
        return () => {
            document.removeEventListener('mousedown', handleClick);
            document.removeEventListener('keydown', handleKey);
        };
    }, [visible, onClose]);

    // Reset submenu on close
    useEffect(() => {
        if (!visible) setCollectionsOpen(false);
    }, [visible]);

    if (!visible || !clip) return null;

    // Adjust position to not overflow viewport
    const style: React.CSSProperties = {
        position: 'fixed',
        top: y,
        left: x,
        zIndex: 9999,
    };

    const handleCopy = async () => {
        if (clip.content_type === 'image') {
            await invoke('copy_image_to_clipboard', { base64Data: clip.content }).catch(console.error);
        } else {
            await navigator.clipboard.writeText(clip.content).catch(() => {});
        }
        onClose();
    };

    const handlePin = () => {
        togglePin(clip.id);
        onClose();
    };

    const handleFavorite = () => {
        toggleFavorite(clip.id);
        onClose();
    };

    const handleDelete = () => {
        deleteClip(clip.id);
        onClose();
    };

    const handleCollectionsClick = async () => {
        if (!collectionsOpen) {
            try {
                const cols = await listCollections();
                setCollections(cols);
            } catch { setCollections([]); }
        }
        setCollectionsOpen(!collectionsOpen);
    };

    const handleAddToCollection = async (colId: string) => {
        try {
            await addClipToCollection(colId, clip.id);
        } catch (e) { console.error('Add to collection failed:', e); }
        onClose();
    };

    return (
        <div className="clip-ctx" ref={ref} style={style}>
            <button className="clip-ctx__item" onClick={handleCopy}>
                <span className="clip-ctx__icon">⊏</span>
                {t('context.copy')}
            </button>
            <button className="clip-ctx__item" onClick={handlePin}>
                <span className="clip-ctx__icon">{clip.pinned ? '◇' : '◆'}</span>
                {clip.pinned ? t('context.unpin') : t('context.pin')}
            </button>
            <button className="clip-ctx__item" onClick={handleFavorite}>
                <span className="clip-ctx__icon">{clip.favorited ? '☆' : '★'}</span>
                {t('context.favorite')}
            </button>
            <button className="clip-ctx__item" onClick={handleCollectionsClick}>
                <span className="clip-ctx__icon">▤</span>
                {t('context.addToCollection')}
            </button>
            {collectionsOpen && (
                <div className="clip-ctx__sub">
                    {collections.length === 0 && (
                        <div className="clip-ctx__empty">{t('collections.empty')}</div>
                    )}
                    {collections.map(col => (
                        <button key={col.id} className="clip-ctx__item" onClick={() => handleAddToCollection(col.id)}>
                            <span className="clip-ctx__icon">◻</span>
                            {col.name}
                        </button>
                    ))}
                </div>
            )}
            <div className="clip-ctx__sep" />
            <button className="clip-ctx__item clip-ctx__item--danger" onClick={handleDelete}>
                <span className="clip-ctx__icon">✕</span>
                {t('context.delete')}
            </button>
        </div>
    );
}

// Hook for context menu state
export function useContextMenu() {
    const [state, setState] = useState<{
        clip: Clip | null;
        x: number;
        y: number;
        visible: boolean;
    }>({ clip: null, x: 0, y: 0, visible: false });

    const show = useCallback((clip: Clip, e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setState({ clip, x: e.clientX, y: e.clientY, visible: true });
    }, []);

    const hide = useCallback(() => {
        setState(prev => ({ ...prev, visible: false }));
    }, []);

    return { ...state, show, hide };
}
