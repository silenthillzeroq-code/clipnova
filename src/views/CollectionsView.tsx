import { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FolderPlus, Folder, Trash2, Plus, X, ChevronRight, Pencil, Check, MinusCircle } from 'lucide-react';
import * as api from '../lib/tauri';
import { useI18n } from '../i18n';
import type { Clip } from '../lib/types';
import { ClipCard } from '../components/clips/ClipCard';
import './CollectionsView.css';

interface Collection {
    id: string;
    name: string;
    icon: string;
    clip_count: number;
}

const EMOJI_PALETTE = ['📁', '⭐', '🔥', '💼', '📌', '🎯', '💡', '🔒', '📝', '🎨', '🧪', '🚀', '📦', '🛠️', '❤️', '💎', '🌟', '📊', '🎵', '🔗'];

export function CollectionsView() {
    const { t } = useI18n();
    const [collections, setCollections] = useState<Collection[]>([]);
    const [activeCollection, setActiveCollection] = useState<string | null>(null);
    const [clips, setClips] = useState<Clip[]>([]);
    const [newName, setNewName] = useState('');
    const [newIcon, setNewIcon] = useState('📁');
    const [creating, setCreating] = useState(false);
    const [renamingId, setRenamingId] = useState<string | null>(null);
    const [renameValue, setRenameValue] = useState('');
    const [emojiPickerId, setEmojiPickerId] = useState<string | null>(null);
    const renameRef = useRef<HTMLInputElement>(null);

    const loadCollections = async () => {
        try {
            const data = await api.listCollections();
            setCollections(data);
        } catch (e) {
            console.error('Failed to load collections:', e);
        }
    };

    const loadCollectionClips = async (id: string) => {
        try {
            const data = await api.getCollectionClips(id);
            setClips(data);
        } catch (e) {
            console.error('Failed to load collection clips:', e);
        }
    };

    useEffect(() => { loadCollections(); }, []);

    const handleCreate = async () => {
        if (!newName.trim()) return;
        try {
            await api.createCollection(newName.trim(), newIcon);
            setNewName('');
            setNewIcon('📁');
            setCreating(false);
            loadCollections();
        } catch (e) {
            console.error('Create collection failed:', e);
        }
    };

    const handleDelete = async (id: string) => {
        try {
            await api.deleteCollection(id);
            if (activeCollection === id) {
                setActiveCollection(null);
                setClips([]);
            }
            loadCollections();
        } catch (e) {
            console.error('Delete collection failed:', e);
        }
    };

    const handleSelectCollection = (id: string) => {
        if (renamingId) return;
        setActiveCollection(id);
        loadCollectionClips(id);
    };

    const handleRemoveClip = async (clipId: string) => {
        if (!activeCollection) return;
        try {
            await api.removeClipFromCollection(activeCollection, clipId);
            loadCollectionClips(activeCollection);
            loadCollections();
        } catch (e) {
            console.error('Remove clip failed:', e);
        }
    };

    // ─── Inline Rename ───
    const startRename = (col: Collection) => {
        setRenamingId(col.id);
        setRenameValue(col.name);
        setTimeout(() => renameRef.current?.focus(), 50);
    };

    const commitRename = async () => {
        if (!renamingId || !renameValue.trim()) { setRenamingId(null); return; }
        try {
            await api.renameCollection(renamingId, renameValue.trim());
            setRenamingId(null);
            loadCollections();
        } catch (e) {
            console.error('Rename failed:', e);
            setRenamingId(null);
        }
    };

    // ─── Emoji Picker ───
    const handleEmojiSelect = async (collId: string, emoji: string) => {
        setEmojiPickerId(null);
        try {
            await api.updateCollectionIcon(collId, emoji);
            loadCollections();
        } catch (e) {
            console.error('Icon update failed:', e);
        }
    };

    // ─── Drag & Drop ───
    const [dragOverId, setDragOverId] = useState<string | null>(null);

    const handleDrop = useCallback(async (collId: string, e: React.DragEvent) => {
        e.preventDefault();
        setDragOverId(null);
        const clipId = e.dataTransfer.getData('text/clip-id');
        if (!clipId) return;
        try {
            await api.addClipToCollection(collId, clipId);
            if (activeCollection === collId) loadCollectionClips(collId);
            loadCollections();
        } catch (err) { console.error('Drop failed:', err); }
    }, [activeCollection]);

    const activeCol = collections.find(c => c.id === activeCollection);

    return (
        <div className="collections">
            <div className="collections__sidebar">
                <div className="collections__header">
                    <h3 className="collections__title">
                        <Folder size={16} />
                        {t('collections.title')}
                    </h3>
                    <button
                        className="collections__add-btn"
                        onClick={() => setCreating(true)}
                    >
                        <FolderPlus size={14} />
                    </button>
                </div>

                {creating && (
                    <div className="collections__new">
                        <button
                            className="collections__emoji-btn"
                            onClick={() => setEmojiPickerId('__new__')}
                            title={t('collections.chooseIcon')}
                        >
                            {newIcon}
                        </button>
                        {emojiPickerId === '__new__' && (
                            <div className="collections__emoji-picker">
                                {EMOJI_PALETTE.map(e => (
                                    <button key={e} onClick={() => { setNewIcon(e); setEmojiPickerId(null); }}>{e}</button>
                                ))}
                            </div>
                        )}
                        <input
                            className="collections__input"
                            value={newName}
                            onChange={e => setNewName(e.target.value)}
                            onKeyDown={e => {
                                if (e.key === 'Enter') handleCreate();
                                if (e.key === 'Escape') setCreating(false);
                            }}
                            placeholder={t('collections.namePlaceholder')}
                            autoFocus
                        />
                        <button className="collections__input-btn" onClick={handleCreate}>
                            <Plus size={12} />
                        </button>
                        <button className="collections__input-btn" onClick={() => { setCreating(false); setEmojiPickerId(null); }}>
                            <X size={12} />
                        </button>
                    </div>
                )}

                <div className="collections__list">
                    {collections.length === 0 ? (
                        <p className="collections__empty">{t('collections.empty')}</p>
                    ) : (
                        collections.map(col => (
                            <motion.div
                                key={col.id}
                                className={`collections__item ${activeCollection === col.id ? 'collections__item--active' : ''} ${dragOverId === col.id ? 'collections__item--drop' : ''}`}
                                onClick={() => handleSelectCollection(col.id)}
                                initial={{ opacity: 0, x: -10 }}
                                animate={{ opacity: 1, x: 0 }}
                                onDragOver={(e: React.DragEvent) => { e.preventDefault(); setDragOverId(col.id); }}
                                onDragLeave={() => setDragOverId(null)}
                                onDrop={(e: React.DragEvent) => handleDrop(col.id, e)}
                            >
                                <button
                                    className="collections__item-icon"
                                    onClick={(e) => { e.stopPropagation(); setEmojiPickerId(emojiPickerId === col.id ? null : col.id); }}
                                    title={t('collections.chooseIcon')}
                                >
                                    {col.icon || '📁'}
                                </button>
                                {emojiPickerId === col.id && (
                                    <div className="collections__emoji-picker collections__emoji-picker--item">
                                        {EMOJI_PALETTE.map(e => (
                                            <button key={e} onClick={(ev) => { ev.stopPropagation(); handleEmojiSelect(col.id, e); }}>{e}</button>
                                        ))}
                                    </div>
                                )}

                                {renamingId === col.id ? (
                                    <input
                                        ref={renameRef}
                                        className="collections__rename-input"
                                        value={renameValue}
                                        onChange={e => setRenameValue(e.target.value)}
                                        onKeyDown={e => {
                                            if (e.key === 'Enter') commitRename();
                                            if (e.key === 'Escape') setRenamingId(null);
                                        }}
                                        onBlur={commitRename}
                                        onClick={e => e.stopPropagation()}
                                    />
                                ) : (
                                    <span
                                        className="collections__item-name"
                                        onDoubleClick={(e) => { e.stopPropagation(); startRename(col); }}
                                    >
                                        {col.name}
                                    </span>
                                )}

                                <span className="collections__item-count">{col.clip_count}</span>

                                {renamingId === col.id ? (
                                    <button
                                        className="collections__item-action-btn"
                                        onClick={(e) => { e.stopPropagation(); commitRename(); }}
                                    >
                                        <Check size={12} />
                                    </button>
                                ) : (
                                    <button
                                        className="collections__item-action-btn collections__item-rename"
                                        onClick={(e) => { e.stopPropagation(); startRename(col); }}
                                        title={t('collections.rename')}
                                    >
                                        <Pencil size={11} />
                                    </button>
                                )}
                                <button
                                    className="collections__item-delete"
                                    onClick={(e) => { e.stopPropagation(); handleDelete(col.id); }}
                                >
                                    <Trash2 size={12} />
                                </button>
                                <ChevronRight size={12} className="collections__item-chevron" />
                            </motion.div>
                        ))
                    )}
                </div>
            </div>

            <div className="collections__content">
                {!activeCollection ? (
                    <div className="collections__welcome">
                        <Folder size={48} className="collections__welcome-icon" />
                        <h3>{t('collections.selectOrCreate')}</h3>
                    </div>
                ) : (
                    <>
                        {activeCol && (
                            <div className="collections__content-header">
                                <span className="collections__content-icon">{activeCol.icon || '📁'}</span>
                                <span className="collections__content-name">{activeCol.name}</span>
                                <span className="collections__content-count">{clips.length} {t('collections.clips')}</span>
                            </div>
                        )}
                        <div className="collections__clips">
                            <AnimatePresence>
                                {clips.map((clip, i) => (
                                    <div key={clip.id} className="collections__clip-wrap">
                                        <ClipCard clip={clip} index={i} />
                                        <button
                                            className="collections__clip-remove"
                                            onClick={() => handleRemoveClip(clip.id)}
                                            title={t('collections.removeClip')}
                                        >
                                            <MinusCircle size={14} />
                                        </button>
                                    </div>
                                ))}
                            </AnimatePresence>
                            {clips.length === 0 && (
                                <p className="collections__no-clips">{t('collections.noClips')}</p>
                            )}
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
