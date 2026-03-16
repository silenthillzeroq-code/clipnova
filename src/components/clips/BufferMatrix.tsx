import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import {
  Copy, Pin, Star, Eye, EyeOff, Link2, Brain, Tag, Trash2,
  ArrowRight,
} from 'lucide-react';
import type { Clip, ViewMode } from '../../lib/types';
import { masonryColumns } from '../../lib/layout';
import { useClipStore } from '../../store/clipStore';
import { useComposeStore } from '../../store/composeStore';
import { useDragClipStore } from '../../store/dragClipStore';
import { BufferHeader } from './BufferHeader';
import { ClipCard } from './ClipCard';
import { ContextMenu, type ContextMenuEntry } from '../common/ContextMenu';
import './BufferMatrix.css';

/* ── Tiny thumbnail for list view ──────────────── */
function ListThumb({ clipId }: { clipId: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    invoke<string>('get_image_thumbnail', { id: clipId })
      .then((data) => { if (!cancelled) setSrc(data); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [clipId]);

  if (!src) return <span className="cn-buffer__list-content cn-buffer__list-thumb-placeholder" />;
  return <img className="cn-buffer__list-thumb" src={src} alt="" />;
}


interface BufferMatrixProps {
  clips: Clip[];
  activeClipId: string | null;
  onClipClick: (clip: Clip) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  isComposeActive?: boolean;
}

const PAGE_SIZE = 200;

export function BufferMatrix({
  clips,
  activeClipId,
  onClipClick,
  viewMode,
  onViewModeChange,
  isComposeActive = false,
}: BufferMatrixProps) {
  const { t } = useTranslation();
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Compose-mode multi-select
  const [selectedClipIds, setSelectedClipIds] = useState<Set<string>>(new Set());
  const hasActiveDocument = useComposeStore((s) => s.activeDocument !== null);
  const addBlock = useComposeStore((s) => s.addBlock);
  const activeDocument = useComposeStore((s) => s.activeDocument);
  const startDrag = useDragClipStore((s) => s.startDrag);
  const wasDropped = useDragClipStore((s) => s.wasDropped);
  const clearDropFlag = useDragClipStore((s) => s.clearDropFlag);

  // Track whether we just finished a drag to suppress click
  const dragJustEndedRef = useRef(false);

  // Determine if we are really in compose mode (compose active + document open)
  const composeMode = isComposeActive && hasActiveDocument;

  // Reset selection when leaving compose
  useEffect(() => {
    if (!composeMode) {
      setSelectedClipIds(new Set());
    }
  }, [composeMode]);

  // Clear selection after successful drop
  useEffect(() => {
    if (wasDropped) {
      setSelectedClipIds(new Set());
      clearDropFlag();
      dragJustEndedRef.current = true;
      // Reset flag after a short delay so the click event is suppressed
      setTimeout(() => { dragJustEndedRef.current = false; }, 100);
    }
  }, [wasDropped, clearDropFlag]);

  // Store actions
  const togglePin = useClipStore((s) => s.togglePin);
  const deleteClip = useClipStore((s) => s.deleteClip);
  const getDisplayClips = useClipStore((s) => s.getDisplayClips);

  // Use store's sorted + filtered clips
  const displayClips = useMemo(() => getDisplayClips(), [clips, getDisplayClips]);
  const visibleClips = useMemo(() => displayClips.slice(0, visibleCount), [displayClips, visibleCount]);
  const [leftCol, rightCol] = useMemo(() => masonryColumns(visibleClips), [visibleClips]);
  const hasMore = displayClips.length > visibleCount;

  const handleLoadMore = useCallback(() => {
    setVisibleCount((prev) => prev + PAGE_SIZE);
  }, []);

  // ── Clip click handler ──────────────────────
  const handleClipClick = useCallback((clip: Clip, e?: React.MouseEvent) => {
    if (composeMode) {
      // Suppress click that follows a drag mouseup
      if (dragJustEndedRef.current) return;
      // In compose mode: click = toggle selection (no Ctrl needed)
      setSelectedClipIds((prev) => {
        const next = new Set(prev);
        if (e?.shiftKey && prev.size > 0) {
          // Shift+Click: select range
          const allIds = visibleClips.map((c) => c.id);
          const lastSelected = Array.from(prev).pop()!;
          const lastIdx = allIds.indexOf(lastSelected);
          const curIdx = allIds.indexOf(clip.id);
          const [start, end] = lastIdx < curIdx ? [lastIdx, curIdx] : [curIdx, lastIdx];
          for (let i = start; i <= end; i++) {
            next.add(allIds[i]);
          }
        } else {
          // Regular click: toggle this clip
          if (next.has(clip.id)) {
            next.delete(clip.id);
          } else {
            next.add(clip.id);
          }
        }
        return next;
      });
    } else {
      // Normal mode: open in FOCUS_AREA
      onClipClick(clip);
    }
  }, [composeMode, onClipClick, visibleClips]);

  // ── Wrap click for matrix cards ─────────────
  const handleCardClick = useCallback((clip: Clip, e: React.MouseEvent) => {
    handleClipClick(clip, e);
  }, [handleClipClick]);

  // ── Add selected clips to canvas ────────────
  const handleAddToCanvas = useCallback(async () => {
    if (!activeDocument || selectedClipIds.size === 0) return;
    const selectedClips = visibleClips.filter((c) => selectedClipIds.has(c.id));
    let offsetX = 60;
    let offsetY = 60;
    for (const clip of selectedClips) {
      await addBlock(
        activeDocument.id,
        clip.content_type ?? 'text',
        clip.content ?? '',
        offsetX,
        offsetY,
        clip.id,
      );
      offsetX += 250;
      if (offsetX > 800) {
        offsetX = 60;
        offsetY += 150;
      }
    }
    setSelectedClipIds(new Set());
  }, [activeDocument, selectedClipIds, visibleClips, addBlock]);

  // ── Start custom drag (mousedown on selected clip) ──
  const handleStartDrag = useCallback((clip: Clip, e: React.MouseEvent) => {
    if (!composeMode) return;
    e.preventDefault();
    // Collect all selected clips, or just this one if none selected
    const ids = selectedClipIds.size > 0 ? selectedClipIds : new Set([clip.id]);
    const clips = visibleClips.filter((c) => ids.has(c.id));
    startDrag(
      clips.map((c) => ({ id: c.id, content: c.content, content_type: c.content_type })),
      e.clientX,
      e.clientY,
    );
  }, [composeMode, selectedClipIds, visibleClips, startDrag]);

  // ── Copy clip to clipboard ─────────────────
  const handleCopy = useCallback(async (clip: Clip) => {
    try {
      if (clip.content_type === 'image') {
        const base64 = await invoke<string>('get_image_original', { id: clip.id });
        await invoke('copy_image_to_clipboard', { base64Data: base64 });
      } else {
        await navigator.clipboard.writeText(clip.content);
      }
    } catch (e) {
      console.error('[BufferMatrix] copy failed:', e);
    }
  }, []);

  const handlePin = useCallback((clip: Clip) => {
    togglePin(clip.id);
  }, [togglePin]);

  const handleDelete = useCallback((clip: Clip) => {
    deleteClip(clip.id);
  }, [deleteClip]);

  // ── Context Menu ───────────────────────────
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; clip: Clip } | null>(null);

  const handleContextMenu = useCallback((e: React.MouseEvent, clip: Clip) => {
    setCtxMenu({ x: e.clientX, y: e.clientY, clip });
  }, []);

  const toggleFavorite = useClipStore((s) => s.toggleFavorite);
  const togglePrivacy = useClipStore((s) => s.togglePrivacy);

  const ctxItems = useMemo((): ContextMenuEntry[] => {
    if (!ctxMenu) return [];
    const clip = ctxMenu.clip;
    return [
      { id: 'copy', label: t('actions.copy', 'COPY'), icon: Copy },
      { id: 'pin', label: clip.pinned ? t('actions.unpin', 'UNPIN') : t('actions.pin', 'PIN'), icon: Pin },
      { id: 'favorite', label: t('actions.favorite', 'FAVORITE'), icon: Star },
      { id: 'privacy', label: clip.privacy_flag ? 'SHOW' : 'HIDE', icon: clip.privacy_flag ? Eye : EyeOff },
      { type: 'separator' },
      { id: 'related', label: 'RELATED', icon: Link2 },
      { id: 'ai', label: 'AI PROCESS', icon: Brain },
      { id: 'tags', label: 'TAGS', icon: Tag },
      { type: 'separator' },
      { id: 'delete', label: t('actions.delete', 'DELETE'), icon: Trash2, danger: true },
    ];
  }, [ctxMenu, t]);

  const handleCtxSelect = useCallback(async (id: string) => {
    if (!ctxMenu) return;
    const clip = ctxMenu.clip;
    switch (id) {
      case 'copy': handleCopy(clip); break;
      case 'pin': togglePin(clip.id); break;
      case 'favorite': toggleFavorite(clip.id); break;
      case 'privacy': togglePrivacy(clip.id); break;
      case 'delete': deleteClip(clip.id); break;
      case 'related':
        try { await invoke('find_related_clips', { clipId: clip.id }); } catch (e) { console.error(e); }
        break;
      case 'ai':
        try { await invoke('ai_process_clip', { clipId: clip.id }); } catch (e) { console.error(e); }
        break;
      default: break;
    }
    setCtxMenu(null);
  }, [ctxMenu, handleCopy, togglePin, toggleFavorite, togglePrivacy, deleteClip]);

  const badgeMap: Record<string, string> = {
    text: 'TEXT', code: 'CODE', link: 'LINK', image: 'IMG', file: 'FILE',
  };

  return (
    <div className="cn-buffer">
      <BufferHeader
        clipCount={clips.length}
        viewMode={viewMode}
        onViewModeChange={onViewModeChange}
      />

      {clips.length === 0 ? (
        <div className="cn-buffer__empty">
          <span>{t('empty_state.no_clips')}</span>
        </div>
      ) : viewMode === 'matrix' ? (
        <>
          <div className="cn-buffer__masonry">
            {[leftCol, rightCol].map((col, colIdx) => (
              <div className="cn-buffer__masonry-col" key={colIdx}>
                {col.map((clip) => (
                  <ClipCard
                    key={clip.id}
                    clip={clip}
                    isActive={clip.id === activeClipId}
                    isSelected={selectedClipIds.has(clip.id)}
                    isComposeMode={composeMode}
                    onClick={handleCardClick}
                    onStartDrag={handleStartDrag}
                    onCopy={handleCopy}
                    onPin={handlePin}
                    onDelete={handleDelete}
                    onContextMenu={handleContextMenu}
                  />
                ))}
              </div>
            ))}
          </div>
          {hasMore && (
            <div className="cn-buffer__load-more">
              <button className="cn-buffer__load-more-btn" onClick={handleLoadMore}>
                LOAD MORE · {displayClips.length - visibleCount} left
              </button>
            </div>
          )}
        </>
      ) : viewMode === 'list' ? (
        <div className="cn-buffer__list">
          {visibleClips.map((clip) => {
            const statusClass = clip.privacy_flag
              ? ' cn-buffer__list-status--private'
              : clip.pinned
                ? ' cn-buffer__list-status--pinned'
                : clip.favorited
                  ? ' cn-buffer__list-status--favorite'
                  : '';

            let timeStr = '';
            try {
              const d = new Date(clip.created_at);
              timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            } catch { /* fallback */ }

            const isSelected = selectedClipIds.has(clip.id);

            return (
              <div
                key={clip.id}
                className={`cn-buffer__list-item${clip.id === activeClipId ? ' cn-buffer__list-item--active' : ''}${isSelected ? ' cn-buffer__list-item--selected' : ''}`}
                onClick={(e) => handleClipClick(clip, e)}
                onContextMenu={(e) => { e.preventDefault(); handleContextMenu(e, clip); }}
                onMouseDown={(e) => {
                  if (e.button === 0 && composeMode) {
                    handleStartDrag(clip, e);
                  }
                }}
              >
                <span className="cn-buffer__list-badge">
                  {badgeMap[clip.content_type] ?? 'TEXT'}
                </span>

                {/* Thumbnail for images */}
                {clip.content_type === 'image' ? (
                  <ListThumb clipId={clip.id} />
                ) : (
                  <span className="cn-buffer__list-content">
                    {clip.content.slice(0, 100)}
                  </span>
                )}

                {clip.source_app && (
                  <span className="cn-buffer__list-source">{clip.source_app}</span>
                )}
                <span className="cn-buffer__list-time">{timeStr}</span>

                {/* Quick actions */}
                <div className="cn-buffer__list-actions">
                  <button
                    className="cn-buffer__list-action-btn"
                    onClick={(e) => { e.stopPropagation(); handleCopy(clip); }}
                    title="Copy"
                  >
                    <Copy size={12} />
                  </button>
                  <button
                    className={`cn-buffer__list-action-btn${clip.pinned ? ' cn-buffer__list-action-btn--active' : ''}`}
                    onClick={(e) => { e.stopPropagation(); handlePin(clip); }}
                    title={clip.pinned ? 'Unpin' : 'Pin'}
                  >
                    <Pin size={12} />
                  </button>
                  <button
                    className="cn-buffer__list-action-btn cn-buffer__list-action-btn--danger"
                    onClick={(e) => { e.stopPropagation(); handleDelete(clip); }}
                    title="Delete"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>

                <span className={`cn-buffer__list-status${statusClass}`} />
              </div>
            );
          })}
          {hasMore && (
            <div className="cn-buffer__load-more">
              <button className="cn-buffer__load-more-btn" onClick={handleLoadMore}>
                LOAD MORE · {displayClips.length - visibleCount} left
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="cn-buffer__empty">
          <span>CALENDAR VIEW</span>
          <span>{t('empty_state.hint')}</span>
        </div>
      )}

      {/* ── Add to Canvas bar (Compose mode) ── */}
      {composeMode && selectedClipIds.size > 0 && (
        <div className="cn-buffer__add-to-canvas">
          <button className="cn-buffer__add-to-canvas-btn" onClick={handleAddToCanvas}>
            <ArrowRight size={14} />
            <span>ADD TO CANVAS ({selectedClipIds.size})</span>
          </button>
        </div>
      )}

      {/* ── Context Menu ── */}
      {ctxMenu && (
        <ContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          items={ctxItems}
          onSelect={handleCtxSelect}
          onClose={() => setCtxMenu(null)}
        />
      )}
    </div>
  );
}
