// CollectionsView.tsx — Full collections section: list ↔ detail with CRUD
import { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import {
  IconCollectionAdd, IconDelete, IconEdit, IconArrowLeft, IconClose,
  IconCopy, IconSearch, IconCollection, IconImage, IconStar, IconPin,
  IconNotes, IconLight, IconGlobe, IconTools,
} from '../common/BrutalIcons';
import { IconCheck } from '../common/BrutalIcons';
import type { Clip } from '../../lib/types';
import { useCollectionStore } from '../../store/collectionStore';
import { useAppDialogs } from '../common/AppDialogs';
import './CollectionsView.css';

type CollectionIconId =
  | 'collection'
  | 'star'
  | 'pin'
  | 'notes'
  | 'light'
  | 'globe'
  | 'tools'
  | 'image';

const ICON_OPTIONS: Array<{ id: CollectionIconId; icon: typeof IconCollection }> = [
  { id: 'collection', icon: IconCollection },
  { id: 'star', icon: IconStar },
  { id: 'pin', icon: IconPin },
  { id: 'notes', icon: IconNotes },
  { id: 'light', icon: IconLight },
  { id: 'globe', icon: IconGlobe },
  { id: 'tools', icon: IconTools },
  { id: 'image', icon: IconImage },
];

const LEGACY_ICON_ALIASES: Record<string, CollectionIconId> = {
  '📁': 'collection',
  '📂': 'collection',
  '⭐': 'star',
  '❤️': 'star',
  '🔥': 'light',
  '💡': 'light',
  '🎯': 'pin',
  '🚀': 'pin',
  '📌': 'pin',
  '🔖': 'pin',
  '📎': 'collection',
  '🏷️': 'pin',
  '💻': 'tools',
  '🎨': 'image',
  '📝': 'notes',
  '🔧': 'tools',
  '📊': 'collection',
  '🌐': 'globe',
  '🎵': 'notes',
  '📚': 'notes',
  '🛒': 'collection',
  '💬': 'notes',
  '📷': 'image',
  '🔑': 'pin',
  '🏠': 'collection',
  '✈️': 'globe',
  '🎮': 'tools',
  '🧪': 'light',
  '📦': 'collection',
  '🍕': 'collection',
  '☕': 'light',
  '🎉': 'star',
};

function normalizeCollectionIcon(value: string | null | undefined): CollectionIconId {
  if (!value) {
    return 'collection';
  }

  const normalized = value.toLowerCase() as CollectionIconId;
  if (ICON_OPTIONS.some((entry) => entry.id === normalized)) {
    return normalized;
  }

  return LEGACY_ICON_ALIASES[value] ?? 'collection';
}

function CollectionIconGlyph({
  icon,
  className,
  size = 18,
}: {
  icon: string | null | undefined;
  className?: string;
  size?: number;
}) {
  const iconId = normalizeCollectionIcon(icon);
  const entry = ICON_OPTIONS.find((option) => option.id === iconId) ?? ICON_OPTIONS[0];
  const Icon = entry.icon;
  return <Icon size={size} className={className} />;
}

/* ── Tiny thumbnail for image clips ── */
function ClipThumb({ clipId }: { clipId: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    invoke<string>('get_image_thumbnail', { id: clipId })
      .then((data) => { if (!cancelled) setSrc(data); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [clipId]);
  if (!src) return <IconImage size={14} className="cn-coll__clip-thumb-icon" />;
  return <img className="cn-coll__clip-thumb" src={src} alt="" />;
}

export function CollectionsView() {
  const { t } = useTranslation();
  const { showConfirm } = useAppDialogs();

  const collections = useCollectionStore((s) => s.collections);
  const activeCollection = useCollectionStore((s) => s.activeCollection);
  const collectionClips = useCollectionStore((s) => s.collectionClips);
  const isLoading = useCollectionStore((s) => s.isLoading);
  const loadCollections = useCollectionStore((s) => s.loadCollections);
  const createCollection = useCollectionStore((s) => s.createCollection);
  const deleteCollection = useCollectionStore((s) => s.deleteCollection);
  const renameCollection = useCollectionStore((s) => s.renameCollection);
  const updateIcon = useCollectionStore((s) => s.updateIcon);
  const selectCollection = useCollectionStore((s) => s.selectCollection);
  const deselectCollection = useCollectionStore((s) => s.deselectCollection);
  const removeClip = useCollectionStore((s) => s.removeClip);

  // Local UI state
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newIcon, setNewIcon] = useState<CollectionIconId>('collection');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [showIconPicker, setShowIconPicker] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    loadCollections();
  }, [loadCollections]);

  // ── Create ──
  const handleCreate = useCallback(async () => {
    if (!newName.trim()) return;
    await createCollection(newName.trim(), newIcon);
    setNewName('');
    setNewIcon('collection');
    setShowCreate(false);
  }, [newName, newIcon, createCollection]);

  // ── Rename ──
  const handleStartRename = useCallback((id: string, currentName: string) => {
    setEditingId(id);
    setEditName(currentName);
  }, []);

  const handleFinishRename = useCallback(async () => {
    if (editingId && editName.trim()) {
      await renameCollection(editingId, editName.trim());
    }
    setEditingId(null);
  }, [editingId, editName, renameCollection]);

  // ── Delete ──
  const handleDelete = useCallback(async (id: string) => {
    const shouldDelete = await showConfirm({
      title: t('actions.delete', 'DELETE'),
      message: t('collections.confirm_delete', 'Delete this collection? Clips will not be deleted.'),
      confirmLabel: t('actions.delete', 'DELETE'),
      cancelLabel: t('actions.cancel', 'CANCEL'),
      dangerous: true,
    });
    if (shouldDelete) {
      await deleteCollection(id);
    }
  }, [deleteCollection, showConfirm, t]);

  // ── Copy clip ──
  const handleCopyClip = useCallback(async (clip: Clip) => {
    try {
      if (clip.content_type === 'image') {
        await invoke('copy_clip_to_clipboard', { id: clip.id });
      } else {
        await navigator.clipboard.writeText(clip.content);
      }
    } catch (e) {
      console.error('[CollectionsView] copy failed:', e);
    }
  }, []);

  // ── Remove clip from collection ──
  const handleRemoveClip = useCallback(async (clipId: string) => {
    if (!activeCollection) return;
    await removeClip(activeCollection.id, clipId);
  }, [activeCollection, removeClip]);

  // ── Filtered clips ──
  const filteredClips = useMemo(() => {
    if (!searchQuery.trim()) return collectionClips;
    const q = searchQuery.toLowerCase();
    return collectionClips.filter((c) =>
      c.content.toLowerCase().includes(q) ||
      c.content_type.includes(q) ||
      c.source_app?.toLowerCase().includes(q)
    );
  }, [collectionClips, searchQuery]);

  // ── Detail View (inside a collection) ──
  if (activeCollection) {
    return (
      <div className="cn-coll">
        <div className="cn-coll__header">
          <button className="cn-coll__back-btn" onClick={deselectCollection}>
            <IconArrowLeft size={14} />
          </button>
          <span className="cn-coll__header-icon">
            <CollectionIconGlyph icon={activeCollection.icon} className="cn-coll__icon-glyph" size={18} />
          </span>
          <span className="cn-coll__header-title">{activeCollection.name}</span>
          <span className="cn-coll__header-count">{collectionClips.length}</span>
        </div>

        {/* Search */}
        <div className="cn-coll__search">
          <IconSearch size={12} />
          <input
            className="cn-coll__search-input"
            placeholder={t('actions.search', 'Search') + '...'}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button className="cn-coll__search-clear" onClick={() => setSearchQuery('')}>
              <IconClose size={10} />
            </button>
          )}
        </div>

        {/* Clips list */}
        <div className="cn-coll__clips">
          {filteredClips.length === 0 ? (
            <div className="cn-coll__empty">
              <span>{t('collections.no_clips', 'No clips in this collection')}</span>
              <span className="cn-coll__empty-hint">{t('collections.add_hint', 'Ctrl+Click clips → COLLECTION')}</span>
            </div>
          ) : (
            filteredClips.map((clip) => {
              const badgeMap: Record<string, string> = {
                text: 'TEXT', code: 'CODE', link: 'LINK', image: 'IMG', file: 'FILE',
              };
              return (
                <div key={clip.id} className="cn-coll__clip-item">
                  <span className="cn-coll__clip-badge">
                    {badgeMap[clip.content_type] ?? 'TEXT'}
                  </span>
                  {clip.content_type === 'image' ? (
                    <ClipThumb clipId={clip.id} />
                  ) : (
                    <span className="cn-coll__clip-content">
                      {clip.content.slice(0, 120)}
                      {clip.content.length > 120 ? '…' : ''}
                    </span>
                  )}
                  <div className="cn-coll__clip-actions">
                    <button
                      className="cn-coll__clip-action"
                      onClick={() => handleCopyClip(clip)}
                      title={t('actions.copy', 'Copy')}
                    >
                      <IconCopy size={12} />
                    </button>
                    <button
                      className="cn-coll__clip-action cn-coll__clip-action--danger"
                      onClick={() => handleRemoveClip(clip.id)}
                      title={t('collections.remove_clip', 'Remove from collection')}
                    >
                      <IconClose size={12} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // ── List View (all collections) ──
  return (
    <div className="cn-coll">
      <div className="cn-coll__header">
        <span className="cn-coll__header-title">{t('sections.collections', 'COLLECTIONS')}</span>
        <span className="cn-coll__header-count">{collections.length}</span>
        <div className="cn-coll__header-spacer" />
        <button
          className="cn-coll__create-btn"
          onClick={() => setShowCreate(!showCreate)}
          title={t('collections.new', 'New Collection')}
        >
          <IconCollectionAdd size={14} />
          <span>{t('actions.new', 'NEW')}</span>
        </button>
      </div>

      {/* Create form */}
      {showCreate && (
        <div className="cn-coll__create-form">
          <button
            className="cn-coll__icon-picker-trigger"
            onClick={() => setShowIconPicker(showIconPicker === 'create' ? null : 'create')}
          >
            <CollectionIconGlyph icon={newIcon} className="cn-coll__icon-glyph" size={18} />
          </button>
          {showIconPicker === 'create' && (
            <div className="cn-coll__icon-palette">
              {ICON_OPTIONS.map(({ id, icon: Icon }) => (
                <button
                  key={id}
                  className={`cn-coll__icon-option${id === newIcon ? ' cn-coll__icon-option--active' : ''}`}
                  onClick={() => { setNewIcon(id); setShowIconPicker(null); }}
                >
                  <Icon size={16} />
                </button>
              ))}
            </div>
          )}
          <input
            className="cn-coll__create-input"
            placeholder={t('collections.name_placeholder', 'Collection name...')}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleCreate(); if (e.key === 'Escape') setShowCreate(false); }}
            autoFocus
          />
          <button className="cn-coll__create-confirm" onClick={handleCreate} disabled={!newName.trim()}>
            <IconCheck size={14} />
          </button>
          <button className="cn-coll__create-cancel" onClick={() => setShowCreate(false)}>
            <IconClose size={14} />
          </button>
        </div>
      )}

      {/* Collections list */}
      <div className="cn-coll__list">
        {isLoading ? (
          <div className="cn-coll__empty">
            <span>{t('status.loading', 'Loading...')}</span>
          </div>
        ) : collections.length === 0 ? (
          <div className="cn-coll__empty">
            <span><IconCollection size={32} /></span>
            <span>{t('collections.no_collections', 'No collections yet')}</span>
            <span className="cn-coll__empty-hint">{t('collections.create_hint', 'Click NEW to create one')}</span>
          </div>
        ) : (
          collections.map((coll) => (
            <div
              key={coll.id}
              className="cn-coll__item"
              onClick={() => selectCollection(coll)}
            >
              {/* Icon */}
              <span
                className="cn-coll__item-icon"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowIconPicker(showIconPicker === coll.id ? null : coll.id);
                }}
              >
                <CollectionIconGlyph icon={coll.icon} className="cn-coll__icon-glyph" size={18} />
              </span>

              {/* Icon Picker */}
              {showIconPicker === coll.id && (
                <div className="cn-coll__icon-palette cn-coll__icon-palette--inline" onClick={(e) => e.stopPropagation()}>
                  {ICON_OPTIONS.map(({ id, icon: Icon }) => (
                    <button
                      key={id}
                      className={`cn-coll__icon-option${id === normalizeCollectionIcon(coll.icon) ? ' cn-coll__icon-option--active' : ''}`}
                      onClick={() => { updateIcon(coll.id, id); setShowIconPicker(null); }}
                    >
                      <Icon size={16} />
                    </button>
                  ))}
                </div>
              )}

              {/* Name / Rename */}
              {editingId === coll.id ? (
                <input
                  className="cn-coll__rename-input"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  onBlur={handleFinishRename}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleFinishRename(); if (e.key === 'Escape') setEditingId(null); }}
                  onClick={(e) => e.stopPropagation()}
                  autoFocus
                />
              ) : (
                <span className="cn-coll__item-name">{coll.name}</span>
              )}

              {/* Clip count */}
              <span className="cn-coll__item-count">{coll.clip_count}</span>

              {/* Actions */}
              <div className="cn-coll__item-actions">
                <button
                  className="cn-coll__item-action"
                  onClick={(e) => { e.stopPropagation(); handleStartRename(coll.id, coll.name); }}
                  title={t('actions.edit', 'Edit')}
                >
                  <IconEdit size={12} />
                </button>
                <button
                  className="cn-coll__item-action cn-coll__item-action--danger"
                  onClick={(e) => { e.stopPropagation(); handleDelete(coll.id); }}
                  title={t('actions.delete', 'Delete')}
                >
                  <IconDelete size={12} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
