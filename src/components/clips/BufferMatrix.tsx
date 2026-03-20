import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import {
  IconCopy, IconPin, IconStar, IconEye, IconEyeOff, IconLink, IconBrain, IconTag, IconDelete,
  IconArrowRight, IconNotes,
} from '../common/BrutalIcons';
import type { AiConfig, Clip, SelectionWorkflowMode, ViewMode } from '../../lib/types';
import { CalendarView } from './CalendarView';
import { getAiReadiness } from '../../lib/aiCapabilities';
import { getMasonryColumnCount, masonryColumns } from '../../lib/layout';
import { buildHighlightedSnippet } from '../../lib/highlightSnippet';
import { useClipStore } from '../../store/clipStore';
import { useComposeStore } from '../../store/composeStore';
import { useDragClipStore } from '../../store/dragClipStore';
import { useNoteStore } from '../../store/noteStore';
import { BufferHeader } from './BufferHeader';
import { ClipCard } from './ClipCard';
import { SelectionToolbar } from './SelectionToolbar';
import { SelectionWorkflowDialog } from './SelectionWorkflowDialog';
import { ContextMenu, type ContextMenuEntry } from '../common/ContextMenu';
import { useAppDialogs } from '../common/AppDialogs';
import './BufferMatrix.css';

/* ── Tiny thumbnail for list view ──────────────── */
function ListThumb({ clipId }: { clipId: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    invoke<string>('get_image_thumbnail', { id: clipId })
      .then((data) => { if (!cancelled) setSrc(data); })
      .catch(() => { });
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
  onCreateNoteFromClips?: (clipIds: string[], mode?: SelectionWorkflowMode) => Promise<boolean> | boolean | void;
  onCreateComposeFromClips?: (clipIds: string[], mode?: SelectionWorkflowMode) => Promise<boolean> | boolean | void;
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
  const { showAlert, showConfirm } = useAppDialogs();
  const deleteClipStore = useClipStore((s) => s.deleteClip);
  const setActiveClip = useClipStore((s) => s.setActiveClip);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [showCalendar, setShowCalendar] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const [selectionWorkflowKind, setSelectionWorkflowKind] = useState<'note' | 'compose' | null>(null);
  const [selectionWorkflowBusyMode, setSelectionWorkflowBusyMode] = useState<SelectionWorkflowMode | null>(null);
  const [selectionAiConfig, setSelectionAiConfig] = useState<AiConfig | null>(null);
  const [selectionAiLoading, setSelectionAiLoading] = useState(false);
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

  useEffect(() => {
    if (!selectionWorkflowKind) {
      setSelectionAiLoading(false);
      return;
    }

    let cancelled = false;
    setSelectionAiLoading(true);
    invoke<AiConfig>('load_ai_config', {})
      .then((config) => {
        if (!cancelled) {
          setSelectionAiConfig(config);
        }
      })
      .catch((error) => {
        console.error('[BufferMatrix] load_ai_config failed:', error);
        if (!cancelled) {
          setSelectionAiConfig(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setSelectionAiLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectionWorkflowKind]);

  // Store actions
  const togglePin = useClipStore((s) => s.togglePin);
  const deleteClip = useClipStore((s) => s.deleteClip);
  const getDisplayClips = useClipStore((s) => s.getDisplayClips);
  const searchSnippets = useClipStore((s) => s.searchSnippets);
  const searchQuery = useClipStore((s) => s.searchQuery);
  const sortKey = useClipStore((s) => s.sortKey);
  const filterKeys = useClipStore((s) => s.filterKeys);
  const dateFrom = useClipStore((s) => s.dateFrom);
  const dateTo = useClipStore((s) => s.dateTo);

  // Use store's sorted + filtered clips
  const displayClips = useMemo(
    () => getDisplayClips(),
    [clips, getDisplayClips, sortKey, filterKeys, dateFrom, dateTo],
  );
  const visibleClips = useMemo(() => displayClips.slice(0, visibleCount), [displayClips, visibleCount]);
  const selectionAiReadiness = useMemo(() => getAiReadiness(selectionAiConfig), [selectionAiConfig]);
  const clipIndexById = useMemo(
    () => new Map(visibleClips.map((clip, index) => [clip.id, index])),
    [visibleClips],
  );
  const masonryColumnCount = useMemo(
    () => getMasonryColumnCount(visibleClips.length),
    [visibleClips.length],
  );
  const masonryCols = useMemo(
    () => masonryColumns(visibleClips, masonryColumnCount),
    [visibleClips, masonryColumnCount],
  );
  const hasMore = displayClips.length > visibleCount;

  // ── Auto-focus so arrow-key navigation works immediately ──
  useEffect(() => {
    // Focus the buffer container on mount so keyboard nav works without clicking
    const timer = setTimeout(() => {
      containerRef.current?.focus();
    }, 100);
    return () => clearTimeout(timer);
  }, []);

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
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      // Delete the focused clip with confirmation
      if (focusedIndex >= 0 && focusedIndex < total) {
        e.preventDefault();
        const clip = visibleClips[focusedIndex];
        void (async () => {
          const confirmed = await showConfirm({
            title: t('actions.delete', 'DELETE'),
            message: t('dialogs.confirm_delete_clip', {
              defaultValue: `Delete this clip?`,
            }),
            confirmLabel: t('actions.delete', 'DELETE'),
            dangerous: true,
          });
          if (confirmed) {
            await deleteClipStore(clip.id);
          }
        })();
      }
    } else if (e.key === 'Escape') {
      // Deselect active clip
      setActiveClip(null);
      setFocusedIndex(-1);
    } else if (e.key === 'c' && (e.ctrlKey || e.metaKey)) {
      // Copy focused clip content
      if (focusedIndex >= 0 && focusedIndex < total) {
        e.preventDefault();
        const clip = visibleClips[focusedIndex];
        if (clip.content_type !== 'image') {
          void navigator.clipboard.writeText(clip.content);
        }
      }
    }
  }, [showCalendar, visibleClips, focusedIndex, onClipClick, showConfirm, deleteClipStore, setActiveClip, t]);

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

  const closeSelectionWorkflow = useCallback(() => {
    if (selectionWorkflowBusyMode !== null) return;
    setSelectionWorkflowKind(null);
  }, [selectionWorkflowBusyMode]);

  const handleRunSelectionWorkflow = useCallback(async (mode: SelectionWorkflowMode) => {
    const ids = Array.from(selectedClipIds);
    if (ids.length === 0 || !selectionWorkflowKind) return;

    const callback = selectionWorkflowKind === 'note'
      ? onCreateNoteFromClips
      : onCreateComposeFromClips;

    if (!callback) return;

    setSelectionWorkflowBusyMode(mode);

    try {
      const result = await callback(ids, mode);
      if (result !== false) {
        setSelectedClipIds(new Set());
        setSelectionWorkflowKind(null);
      }
    } catch (error) {
      console.error('[BufferMatrix] selection workflow failed:', error);
      await showAlert({
        title: t('labels.ai', 'AI'),
        message: t('messages.ai_action_failed', 'AI action failed. Check provider settings and try again.'),
      });
    } finally {
      setSelectionWorkflowBusyMode(null);
    }
  }, [onCreateComposeFromClips, onCreateNoteFromClips, selectedClipIds, selectionWorkflowKind, showAlert, t]);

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
          if (applied.length > 0) {
            await showAlert({
              title: t('actions.run_workflows', 'RUN WORKFLOWS'),
              message: t('messages.workflows_applied', {
                count: applied.length,
                defaultValue: `Applied ${applied.length} workflow(s)`,
              }),
            });
          }
        } catch (e) { console.error(e); }
        break;
      case 'ai':
        try { await invoke('ai_process_clip', { clipId: clip.id }); } catch (e) { console.error(e); }
        break;
      default: break;
    }
    setCtxMenu(null);
  }, [ctxMenu, deleteClip, handleCopy, onClipClick, showAlert, t, toggleFavorite, togglePin, togglePrivacy]);

  const badgeMap: Record<string, string> = {
    text: 'TEXT', code: 'CODE', link: 'LINK', image: 'IMG', file: 'FILE',
  };

  return (
    <div className="cn-buffer" ref={containerRef} tabIndex={0} onKeyDown={handleKeyDown} style={{ outline: 'none' }}>
      <BufferHeader
        clipCount={displayClips.length}
        viewMode={viewMode}
        onViewModeChange={onViewModeChange}
        onCalendarToggle={() => setShowCalendar((v) => !v)}
        isCalendarOpen={showCalendar}
      />

      {displayClips.length === 0 ? (
        <div className="cn-buffer__empty">
          <span>{t('empty_state.no_clips')}</span>
        </div>
      ) : viewMode === 'matrix' ? (
        <>
          <div
            className="cn-buffer__masonry"
            data-columns={masonryColumnCount}
          >
            {masonryCols.map((col, colIdx) => (
              <div className="cn-buffer__masonry-col" key={colIdx}>
                {col.map((clip) => (
                  <ClipCard
                    key={clip.id}
                    clip={clip}
                    isActive={clip.id === activeClipId}
                    isSelected={selectedClipIds.has(clip.id)}
                    isComposeMode={integrationMode}
                    focusIndex={clipIndexById.get(clip.id)}
                    highlightQuery={searchSnippets.has(clip.id) ? searchQuery : undefined}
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
            const highlightedSnippet = searchSnippets.has(clip.id)
              ? buildHighlightedSnippet(clip.content, searchQuery)
              : null;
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
            const clipIndex = clipIndexById.get(clip.id) ?? -1;

            return (
              <div
                key={clip.id}
                data-focus-idx={clipIndex}
                className={`cn-buffer__list-item${clip.id === activeClipId ? ' cn-buffer__list-item--active' : ''}${isSelected ? ' cn-buffer__list-item--selected' : ''}${clipIndex === focusedIndex ? ' cn-buffer__list-item--focused' : ''}`}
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
                ) : highlightedSnippet ? (
                  <span className="cn-buffer__list-content cn-buffer__list-content--highlighted">
                    {highlightedSnippet.map((part, index) =>
                      part.highlighted ? <mark key={index}>{part.text}</mark> : <span key={index}>{part.text}</span>)}
                  </span>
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
                    title={t('actions.copy')}
                  >
                    <IconCopy size={12} />
                  </button>
                  <button
                    className={`cn-buffer__list-action-btn${clip.pinned ? ' cn-buffer__list-action-btn--active' : ''}`}
                    onClick={(e) => { e.stopPropagation(); handlePin(clip); }}
                    title={clip.pinned ? t('actions.unpin') : t('actions.pin')}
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
            setSelectionWorkflowKind('note');
          }}
          onCreateCompose={() => {
            setSelectionWorkflowKind('compose');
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
            const count = selectedClipIds.size;
            if (count === 0) return;
            const confirmed = await showConfirm({
              title: t('actions.delete', 'DELETE'),
              message: t('dialogs.confirm_delete_selected', {
                count,
                defaultValue: `Delete ${count} selected clips?`,
              }),
              confirmLabel: t('actions.delete', 'DELETE'),
              dangerous: true,
            });
            if (!confirmed) return;
            for (const id of selectedClipIds) {
              await deleteClipStore(id);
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
      {selectionWorkflowKind && selectedClipIds.size > 0 && (
        <SelectionWorkflowDialog
          kind={selectionWorkflowKind}
          count={selectedClipIds.size}
          aiEnabled={selectionAiReadiness.canUseComposeAi}
          aiLoading={selectionAiLoading}
          busyMode={selectionWorkflowBusyMode}
          onClose={closeSelectionWorkflow}
          onSelect={(mode) => { void handleRunSelectionWorkflow(mode); }}
        />
      )}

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
