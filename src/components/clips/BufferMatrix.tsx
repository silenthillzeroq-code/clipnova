import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import {
  IconCopy, IconPin, IconStar, IconEye, IconEyeOff, IconLink, IconBrain, IconTag, IconDelete,
  IconArrowRight, IconNotes,
} from '../common/BrutalIcons';
import type { Clip, ViewMode } from '../../lib/types';
import { CalendarView } from './CalendarView';
import { masonryColumns } from '../../lib/layout';
import { useClipStore } from '../../store/clipStore';
import { useComposeStore } from '../../store/composeStore';
import { useDragClipStore } from '../../store/dragClipStore';
import { useNoteStore } from '../../store/noteStore';
import { BufferHeader } from './BufferHeader';
import { ClipCard } from './ClipCard';
import { SelectionToolbar } from './SelectionToolbar';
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
  isNotesActive?: boolean;
  onCreateNoteFromClips?: (clipIds: string[]) => void;
  onCreateComposeFromClips?: (clipIds: string[]) => void;
  onAddClipsToCollection?: (clipIds: string[]) => void;
}

const PAGE_SIZE = 200;

export function BufferMatrix({
  clips,
  activeClipId,
  onClipClick,
  viewMode,
  onViewModeChange,
  isComposeActive = false,
  isNotesActive = false,
  onCreateNoteFromClips,
  onCreateComposeFromClips,
  onAddClipsToCollection,
}: BufferMatrixProps) {
  const { t } = useTranslation();
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [showCalendar, setShowCalendar] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);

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

  // Notes mode: noteStore integration
  const hasActiveNote = useNoteStore((s) => s.activeNote !== null);
  const editorInsertClip = useNoteStore((s) => s.editorInsertClip);

  // Determine if we are really in compose mode (compose active + document open)
  const composeMode = isComposeActive && hasActiveDocument;
  // Determine if we are in notes mode (notes active + note open + editor ready)
  const notesMode = isNotesActive && hasActiveNote && editorInsertClip !== null;
  // Combined "integrating" mode: either compose or notes
  const integrationMode = composeMode || notesMode;

  // Reset selection when leaving integration mode
  useEffect(() => {
    if (!integrationMode) {
      setSelectedClipIds(new Set());
    }
  }, [integrationMode]);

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
  const searchSnippets = useClipStore((s) => s.searchSnippets);

  // Use store's sorted + filtered clips
  const displayClips = useMemo(() => getDisplayClips(), [clips, getDisplayClips]);
  const visibleClips = useMemo(() => displayClips.slice(0, visibleCount), [displayClips, visibleCount]);
  const [leftCol, rightCol] = useMemo(() => masonryColumns(visibleClips), [visibleClips]);
  const hasMore = displayClips.length > visibleCount;

  // ── Keyboard navigation ──────────────────
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (showCalendar) return;
    const total = visibleClips.length;
    if (total === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setFocusedIndex((prev) => {
        const next = prev < total - 1 ? prev + 1 : 0;
        setTimeout(() => {
          const el = containerRef.current?.querySelector(`[data-focus-idx="${next}"]`);
          el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }, 0);
        return next;
      });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setFocusedIndex((prev) => {
        const next = prev > 0 ? prev - 1 : total - 1;
        setTimeout(() => {
          const el = containerRef.current?.querySelector(`[data-focus-idx="${next}"]`);
          el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }, 0);
        return next;
      });
    } else if (e.key === 'Enter' && focusedIndex >= 0 && focusedIndex < total) {
      e.preventDefault();
      onClipClick(visibleClips[focusedIndex]);
    }
  }, [showCalendar, visibleClips, focusedIndex, onClipClick]);

  // ── Infinite scroll: auto-load next page when sentinel is visible ──
  const sentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisibleCount((prev) => prev + PAGE_SIZE);
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, visibleCount]);

  // ── Clip click handler ──────────────────────
  const handleClipClick = useCallback((clip: Clip, e?: React.MouseEvent) => {
    if (integrationMode) {
      // Suppress click that follows a drag mouseup
      if (dragJustEndedRef.current) return;

      if (notesMode && !e?.ctrlKey && !e?.metaKey && !e?.shiftKey) {
        // Notes mode: single click = instant insert into editor
        editorInsertClip?.(clip);
        return;
      }

      // Multi-select mode (Ctrl+Click or Shift+Click, or compose mode click)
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
    } else if (e?.ctrlKey || e?.metaKey) {
      // Normal mode + Ctrl/Cmd: multi-select for bulk actions
      setSelectedClipIds((prev) => {
        const next = new Set(prev);
        if (next.has(clip.id)) next.delete(clip.id); else next.add(clip.id);
        return next;
      });
    } else if (e?.shiftKey && selectedClipIds.size > 0) {
      // Normal mode + Shift: range select
      setSelectedClipIds((prev) => {
        const next = new Set(prev);
        const allIds = visibleClips.map((c) => c.id);
        const lastSelected = Array.from(prev).pop()!;
        const lastIdx = allIds.indexOf(lastSelected);
        const curIdx = allIds.indexOf(clip.id);
        const [start, end] = lastIdx < curIdx ? [lastIdx, curIdx] : [curIdx, lastIdx];
        for (let i = start; i <= end; i++) {
          next.add(allIds[i]);
        }
        return next;
      });
    } else {
      // Normal click: open in FOCUS_AREA, clear any selection
      if (selectedClipIds.size > 0) {
        setSelectedClipIds(new Set());
      }
      onClipClick(clip);
    }
  }, [integrationMode, notesMode, editorInsertClip, onClipClick, visibleClips, selectedClipIds]);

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

  // ── Add selected clips to note ──────────────
  const handleAddToNote = useCallback(async () => {
    if (!editorInsertClip || selectedClipIds.size === 0) return;
    const selectedClips = visibleClips.filter((c) => selectedClipIds.has(c.id));
    for (const clip of selectedClips) {
      await editorInsertClip(clip);
    }
    setSelectedClipIds(new Set());
  }, [editorInsertClip, selectedClipIds, visibleClips]);

  // ── Start custom drag (mousedown on selected clip) ──
  const handleStartDrag = useCallback((clip: Clip, e: React.MouseEvent) => {
    if (!integrationMode) return;
    e.preventDefault();
    // Collect all selected clips + always include the one being dragged
    const ids = new Set(selectedClipIds);
    ids.add(clip.id);
    const clips = visibleClips.filter((c) => ids.has(c.id));
    startDrag(
      clips.map((c) => ({ id: c.id, content: c.content, content_type: c.content_type })),
      e.clientX,
      e.clientY,
    );
  }, [integrationMode, selectedClipIds, visibleClips, startDrag]);

  // ── IconCopy clip to clipboard ─────────────────
  const handleCopy = useCallback(async (clip: Clip) => {
    try {
      if (clip.content_type === 'image') {
        const base64 = await invoke<string>('get_image_original', { id: clip.id });
        await invoke('copy_image_to_clipboard', { base64Data: base64 });
      } else {
        await navigator.clipboard.writeText(clip.content);
      }
    } catch (e) {
      console.error('[BufferMatrix] IconCopy failed:', e);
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
      { id: 'IconCopy', label: t('actions.copy', 'COPY'), icon: IconCopy },
      { id: 'IconPin', label: clip.pinned ? t('actions.unpin', 'UNPIN') : t('actions.pin', 'PIN'), icon: IconPin },
      { id: 'favorite', label: t('actions.favorite', 'FAVORITE'), icon: IconStar },
      { id: 'privacy', label: clip.privacy_flag ? t('actions.show', 'SHOW') : t('actions.hide', 'HIDE'), icon: clip.privacy_flag ? IconEye : IconEyeOff },
      { type: 'separator' },
      { id: 'related', label: t('actions.related', 'RELATED'), icon: IconLink },
      { id: 'workflows', label: t('actions.run_workflows', 'RUN WORKFLOWS'), icon: IconBrain },
      { id: 'ai', label: t('actions.ai_process', 'AI PROCESS'), icon: IconBrain },
      { id: 'tags', label: t('actions.tags', 'TAGS'), icon: IconTag },
      { type: 'separator' },
      { id: 'delete', label: t('actions.delete', 'DELETE'), icon: IconDelete, danger: true },
    ];
  }, [ctxMenu, t]);

  const handleCtxSelect = useCallback(async (id: string) => {
    if (!ctxMenu) return;
    const clip = ctxMenu.clip;
    switch (id) {
      case 'IconCopy': handleCopy(clip); break;
      case 'IconPin': togglePin(clip.id); break;
      case 'favorite': toggleFavorite(clip.id); break;
      case 'privacy': togglePrivacy(clip.id); break;
      case 'delete': deleteClip(clip.id); break;
      case 'related':
        onClipClick(clip);
        break;
      case 'workflows':
        try {
          const applied = await invoke<string[]>('run_workflows_on_clip', { clipId: clip.id });
          if (applied.length > 0) alert(`Applied ${applied.length} workflow(s)`);
        } catch (e) { console.error(e); }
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
    <div className="cn-buffer" ref={containerRef} tabIndex={0} onKeyDown={handleKeyDown} style={{ outline: 'none' }}>
      <BufferHeader
        clipCount={clips.length}
        viewMode={viewMode}
        onViewModeChange={onViewModeChange}
        onCalendarToggle={() => setShowCalendar((v) => !v)}
        isCalendarOpen={showCalendar}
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
                    isComposeMode={integrationMode}
                    snippet={searchSnippets.get(clip.id)}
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
          {hasMore && <div ref={sentinelRef} className="cn-buffer__sentinel" />}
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
                data-focus-idx={visibleClips.indexOf(clip)}
                className={`cn-buffer__list-item${clip.id === activeClipId ? ' cn-buffer__list-item--active' : ''}${isSelected ? ' cn-buffer__list-item--selected' : ''}${visibleClips.indexOf(clip) === focusedIndex ? ' cn-buffer__list-item--focused' : ''}`}
                onClick={(e) => handleClipClick(clip, e)}
                onContextMenu={(e) => { e.preventDefault(); handleContextMenu(e, clip); }}
                onMouseDown={(e) => {
                  if (e.button === 0 && integrationMode) {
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
                ) : searchSnippets.get(clip.id) ? (
                  <span
                    className="cn-buffer__list-content cn-buffer__list-content--highlighted"
                    dangerouslySetInnerHTML={{ __html: searchSnippets.get(clip.id)! }}
                  />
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
                    title={t('actions.IconCopy')}
                  >
                    <IconCopy size={12} />
                  </button>
                  <button
                    className={`cn-buffer__list-action-btn${clip.pinned ? ' cn-buffer__list-action-btn--active' : ''}`}
                    onClick={(e) => { e.stopPropagation(); handlePin(clip); }}
                    title={clip.pinned ? t('actions.unpin') : t('actions.IconPin')}
                  >
                    <IconPin size={12} />
                  </button>
                  <button
                    className="cn-buffer__list-action-btn cn-buffer__list-action-btn--danger"
                    onClick={(e) => { e.stopPropagation(); handleDelete(clip); }}
                    title={t('actions.delete')}
                  >
                    <IconDelete size={12} />
                  </button>
                </div>

                <span className={`cn-buffer__list-status${statusClass}`} />
              </div>
            );
          })}
          {hasMore && <div ref={sentinelRef} className="cn-buffer__sentinel" />}
        </div>
      ) : null}

      {/* ── Calendar popup overlay ── */}
      {showCalendar && (
        <CalendarView
          onSelectClip={(clip) => onClipClick(clip)}
          onClose={() => setShowCalendar(false)}
        />
      )}

      {/* ── Add to Canvas bar (Compose mode) ── */}
      {composeMode && selectedClipIds.size > 0 && (
        <div className="cn-buffer__add-to-canvas">
          <button className="cn-buffer__add-to-canvas-btn" onClick={handleAddToCanvas}>
            <IconArrowRight size={14} />
            <span>{t('actions.add_to_canvas', { count: selectedClipIds.size, defaultValue: `ADD TO CANVAS (${selectedClipIds.size})` })}</span>
          </button>
        </div>
      )}

      {/* ── Add to Note bar (Notes mode) ── */}
      {notesMode && selectedClipIds.size > 0 && (
        <div className="cn-buffer__add-to-canvas">
          <button className="cn-buffer__add-to-canvas-btn" onClick={handleAddToNote}>
            <IconNotes size={14} />
            <span>{t('actions.add_to_note', { count: selectedClipIds.size, defaultValue: `ADD TO NOTE (${selectedClipIds.size})` })}</span>
          </button>
        </div>
      )}

      {/* ── Selection Toolbar (standalone mode, no compose/notes active) ── */}
      {!integrationMode && selectedClipIds.size > 0 && (
        <SelectionToolbar
          count={selectedClipIds.size}
          onCreateNote={() => {
            const ids = Array.from(selectedClipIds);
            onCreateNoteFromClips?.(ids);
            setSelectedClipIds(new Set());
          }}
          onCreateCompose={() => {
            const ids = Array.from(selectedClipIds);
            onCreateComposeFromClips?.(ids);
            setSelectedClipIds(new Set());
          }}
          onAddToCollection={() => {
            const ids = Array.from(selectedClipIds);
            onAddClipsToCollection?.(ids);
            setSelectedClipIds(new Set());
          }}
          onGenerateSnippet={async () => {
            if (selectedClipIds.size === 0) return;
            try {
              await invoke('generate_snippet_from_clips', { clipIds: Array.from(selectedClipIds) });
              setSelectedClipIds(new Set());
            } catch (e) {
              console.error('[BufferMatrix] generate_snippet failed:', e);
            }
          }}
          onMerge={async () => {
            if (selectedClipIds.size < 2) return;
            try {
              await invoke('merge_clips', { clipIds: Array.from(selectedClipIds), separator: '\n\n' });
              setSelectedClipIds(new Set());
              useClipStore.getState().loadClips();
            } catch (e) {
              console.error('[BufferMatrix] merge failed:', e);
            }
          }}
          onDelete={async () => {
            for (const id of selectedClipIds) {
              await deleteClip(id);
            }
            setSelectedClipIds(new Set());
          }}
          onClear={() => setSelectedClipIds(new Set())}
          onSelectAll={() => {
            const allIds = new Set(visibleClips.map((c) => c.id));
            setSelectedClipIds(allIds);
          }}
        />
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
