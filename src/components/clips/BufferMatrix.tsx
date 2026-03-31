import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import {
  IconCopy, IconPin, IconStar, IconEye, IconEyeOff, IconLink, IconBrain, IconTag, IconDelete,
  IconArrowRight, IconChevronRight, IconNotes,
} from '../common/BrutalIcons';
import type { Clip, SelectionWorkflowMode, SourceFileActionProbe, ViewMode } from '../../lib/types';
import { CalendarView } from './CalendarView';
import { canUseAiTask } from '../../lib/aiCapabilities';
import { useAiReadiness } from '../../lib/aiReadiness';
import { shouldLoadBufferAiReadiness } from '../../lib/bufferAiReadiness';
import { getMasonryColumnCount, masonryColumns } from '../../lib/layout';
import { clipToComposeDraftSpec } from '../../lib/composeClipBlocks';
import { buildClipHighlightedSnippet } from '../../lib/highlightSnippet';
import { buildFallbackSourceFileActions, buildSourceFileContext, probeSourceFileActions } from '../../lib/sourceContext';
import { buildSourceFileGroups, type SourceFileGroup } from '../../lib/sourceSearch';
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

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  if (target.isContentEditable) {
    return true;
  }

  const tagName = target.tagName;
  if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') {
    return true;
  }

  return Boolean(target.closest('.ProseMirror, .cm-editor, [contenteditable="true"], .cn-app-dialog__panel'));
}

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
const CLIP_DRAG_THRESHOLD_PX = 6;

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
  const { showAlert, showConfirm, showPrompt } = useAppDialogs();
  const deleteClipStore = useClipStore((s) => s.deleteClip);
  const setActiveClip = useClipStore((s) => s.setActiveClip);
  const updateTags = useClipStore((s) => s.updateTags);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [showCalendar, setShowCalendar] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const [selectionWorkflowKind, setSelectionWorkflowKind] = useState<'note' | 'compose' | null>(null);
  const [selectionWorkflowBusyMode, setSelectionWorkflowBusyMode] = useState<SelectionWorkflowMode | null>(null);
  const [groupMenuKey, setGroupMenuKey] = useState<string | null>(null);
  const [groupSourceFileActions, setGroupSourceFileActions] = useState<SourceFileActionProbe | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; clip: Clip } | null>(null);
  const [ctxSourceFileActions, setCtxSourceFileActions] = useState<SourceFileActionProbe | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const groupMenuRef = useRef<HTMLDivElement>(null);
  const pendingDragRef = useRef<{ clip: Clip; startX: number; startY: number } | null>(null);
  const dragStartedRef = useRef(false);

  // Shared clip selection: BufferMatrix and NoteEditor use the same source of truth
  const selectedClipIds = useClipStore((s) => s.selectedClipIds);
  const setSelectedClipIds = useClipStore((s) => s.setSelectedClipIds);
  const clearSelectedClips = useClipStore((s) => s.clearSelection);
  const hasActiveDocument = useComposeStore((s) => s.activeDocument !== null);
  const appendRowFromSpecs = useComposeStore((s) => s.appendRowFromSpecs);
  const startDrag = useDragClipStore((s) => s.startDrag);
  const cancelDrag = useDragClipStore((s) => s.cancelDrag);
  const wasDropped = useDragClipStore((s) => s.wasDropped);
  const clearDropFlag = useDragClipStore((s) => s.clearDropFlag);

  // Track whether we just finished a drag to suppress click
  const dragJustEndedRef = useRef(false);

  const suppressClickAfterDrag = useCallback(() => {
    dragJustEndedRef.current = true;
    window.setTimeout(() => {
      dragJustEndedRef.current = false;
    }, 100);
  }, []);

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
      clearSelectedClips();
    }
  }, [clearSelectedClips, integrationMode]);

  // Clear selection after successful drop
  useEffect(() => {
    if (wasDropped) {
      clearSelectedClips();
      clearDropFlag();
      suppressClickAfterDrag();
    }
  }, [clearDropFlag, clearSelectedClips, suppressClickAfterDrag, wasDropped]);

  // Store actions
  const togglePin = useClipStore((s) => s.togglePin);
  const deleteClip = useClipStore((s) => s.deleteClip);
  const getDisplayClips = useClipStore((s) => s.getDisplayClips);
  const searchSnippets = useClipStore((s) => s.searchSnippets);
  const searchQuery = useClipStore((s) => s.searchQuery);
  const sourceFileContext = useClipStore((s) => s.sourceFileContext);
  const loadClipsBySourceFile = useClipStore((s) => s.loadClipsBySourceFile);
  const clearSourceFileContext = useClipStore((s) => s.clearSourceFileContext);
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
  const shouldLoadAiReadiness = shouldLoadBufferAiReadiness({
    selectionWorkflowKind,
    hasContextMenu: ctxMenu !== null,
    activeClipId,
    clips: visibleClips,
  });
  const {
    readiness: bufferAiReadiness,
    loading: bufferAiLoading,
  } = useAiReadiness({
    enabled: true,
    detail: shouldLoadAiReadiness ? 'full' : 'basic',
  });
  const selectionHasSensitiveClips = useMemo(
    () => visibleClips.some((clip) => selectedClipIds.has(clip.id) && clip.privacy_flag),
    [selectedClipIds, visibleClips],
  );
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
  const sourceGroups = useMemo(
    () => (sortKey === 'source_file'
      ? buildSourceFileGroups(visibleClips, t('labels.no_source_file', 'NO SOURCE FILE'))
      : []),
    [sortKey, t, visibleClips],
  );
  const activeGroupMenu = useMemo(
    () => sourceGroups.find((group) => group.key === groupMenuKey) ?? null,
    [groupMenuKey, sourceGroups],
  );
  const groupMenuContext = activeGroupMenu?.context ?? null;
  const fallbackGroupSourceFileActions = useMemo<SourceFileActionProbe>(
    () => buildFallbackSourceFileActions(groupMenuContext),
    [groupMenuContext],
  );
  const effectiveGroupSourceFileActions = groupSourceFileActions ?? fallbackGroupSourceFileActions;
  const hasMore = displayClips.length > visibleCount;
  const ctxClip = ctxMenu?.clip ?? null;
  const ctxClipCanUseAi = ctxClip
    ? canUseAiTask(bufferAiReadiness, 'clip_processing', { sensitive: ctxClip.privacy_flag })
    : false;

  useEffect(() => {
    if (!groupMenuContext) {
      setGroupMenuKey(null);
      setGroupSourceFileActions(null);
    }
  }, [groupMenuContext]);

  useEffect(() => {
    if (!groupMenuKey || !groupMenuContext) {
      setGroupSourceFileActions(null);
      return;
    }

    let cancelled = false;
    setGroupSourceFileActions(null);

    probeSourceFileActions(groupMenuContext)
      .then((probe) => {
        if (!cancelled) {
          setGroupSourceFileActions(probe);
        }
      })
      .catch((error) => {
        console.error('[BufferMatrix] probe_source_file_actions(group) failed:', error);
        if (!cancelled) {
          setGroupSourceFileActions(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [groupMenuContext, groupMenuKey]);

  useEffect(() => {
    if (!groupMenuKey) {
      return;
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (!groupMenuRef.current?.contains(event.target as Node)) {
        setGroupMenuKey(null);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setGroupMenuKey(null);
      }
    };

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleEscape);

    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [groupMenuKey]);

  // ── Auto-focus so arrow-key navigation works immediately ──
  useEffect(() => {
    // Focus the buffer container on mount so keyboard nav works without clicking
    const timer = setTimeout(() => {
      containerRef.current?.focus();
    }, 100);
    return () => clearTimeout(timer);
  }, []);

  // ── Keyboard navigation ──────────────────
  useEffect(() => {
    if (!activeClipId) {
      return;
    }

    const nextIndex = clipIndexById.get(activeClipId);
    if (typeof nextIndex === 'number') {
      setFocusedIndex(nextIndex);
    }
  }, [activeClipId, clipIndexById]);

  useEffect(() => {
    if (visibleClips.length === 0) {
      setFocusedIndex(-1);
      return;
    }

    setFocusedIndex((prev) => {
      if (prev < 0) {
        return prev;
      }
      return Math.min(prev, visibleClips.length - 1);
    });
  }, [visibleClips.length]);

  const focusClipAtIndex = useCallback((nextIndex: number) => {
    setFocusedIndex(nextIndex);
    window.setTimeout(() => {
      const el = containerRef.current?.querySelector<HTMLElement>(`[data-focus-idx="${nextIndex}"]`);
      el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, 0);
  }, []);

  const moveFocus = useCallback((delta: number) => {
    const total = visibleClips.length;
    if (total === 0) {
      return;
    }

    const nextIndex = focusedIndex < 0
      ? (delta >= 0 ? 0 : total - 1)
      : (focusedIndex + delta + total) % total;

    focusClipAtIndex(nextIndex);
  }, [focusClipAtIndex, focusedIndex, visibleClips.length]);

  const activateFocusedClip = useCallback(() => {
    const total = visibleClips.length;
    if (focusedIndex >= 0 && focusedIndex < total) {
      onClipClick(visibleClips[focusedIndex]);
    }
  }, [focusedIndex, onClipClick, visibleClips]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (showCalendar) return;
    const total = visibleClips.length;
    if (total === 0) return;

    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      moveFocus(1);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      moveFocus(-1);
    } else if (e.key === 'Enter' && focusedIndex >= 0 && focusedIndex < total) {
      e.preventDefault();
      activateFocusedClip();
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
  }, [showCalendar, visibleClips, focusedIndex, activateFocusedClip, moveFocus, showConfirm, deleteClipStore, setActiveClip, t]);

  // ── Infinite scroll: auto-load next page when sentinel is visible ──
  useEffect(() => {
    const handleWindowKeyDown = (event: KeyboardEvent) => {
      if (showCalendar || ctxMenu || selectionWorkflowKind || event.defaultPrevented) {
        return;
      }

      if (event.ctrlKey || event.metaKey || event.altKey || isEditableTarget(event.target)) {
        return;
      }

      if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
        event.preventDefault();
        moveFocus(1);
      } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
        event.preventDefault();
        moveFocus(-1);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        activateFocusedClip();
      }
    };

    window.addEventListener('keydown', handleWindowKeyDown);
    return () => window.removeEventListener('keydown', handleWindowKeyDown);
  }, [activateFocusedClip, ctxMenu, moveFocus, selectionWorkflowKind, showCalendar]);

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
    const nextIndex = clipIndexById.get(clip.id);
    if (typeof nextIndex === 'number') {
      setFocusedIndex(nextIndex);
    }

    if (integrationMode) {
      // Suppress click that follows a drag mouseup
      if (dragJustEndedRef.current) return;

      if (notesMode && !e?.ctrlKey && !e?.metaKey && !e?.shiftKey) {
        if (selectedClipIds.size > 0) {
          if (selectedClipIds.has(clip.id)) {
            return;
          }
          clearSelectedClips();
        }

        // Notes mode: single click = instant insert into editor
        cancelDrag();
        editorInsertClip?.(clip);
        return;
      }

      if (composeMode && !e?.ctrlKey && !e?.metaKey && !e?.shiftKey) {
        if (selectedClipIds.size > 0) {
          clearSelectedClips();
        }
        onClipClick(clip);
        return;
      }

      // Intentional multi-select mode (Ctrl/Cmd/Shift click)
      const next = new Set(selectedClipIds);
      if (e?.shiftKey && selectedClipIds.size > 0) {
        const allIds = visibleClips.map((c) => c.id);
        const lastSelected = Array.from(selectedClipIds).pop()!;
        const lastIdx = allIds.indexOf(lastSelected);
        const curIdx = allIds.indexOf(clip.id);
        const [start, end] = lastIdx < curIdx ? [lastIdx, curIdx] : [curIdx, lastIdx];
        for (let i = start; i <= end; i++) {
          next.add(allIds[i]);
        }
      } else if (next.has(clip.id)) {
        next.delete(clip.id);
      } else {
        next.add(clip.id);
      }
      setSelectedClipIds(next);
    } else if (e?.ctrlKey || e?.metaKey) {
      // Normal mode + Ctrl/Cmd: multi-select for bulk actions
      const next = new Set(selectedClipIds);
      if (next.has(clip.id)) next.delete(clip.id); else next.add(clip.id);
      setSelectedClipIds(next);
    } else if (e?.shiftKey && selectedClipIds.size > 0) {
      // Normal mode + Shift: range select
      const next = new Set(selectedClipIds);
      const allIds = visibleClips.map((c) => c.id);
      const lastSelected = Array.from(selectedClipIds).pop()!;
      const lastIdx = allIds.indexOf(lastSelected);
      const curIdx = allIds.indexOf(clip.id);
      const [start, end] = lastIdx < curIdx ? [lastIdx, curIdx] : [curIdx, lastIdx];
      for (let i = start; i <= end; i++) {
        next.add(allIds[i]);
      }
      setSelectedClipIds(next);
    } else {
      // Normal click: open in FOCUS_AREA, clear any selection
      if (selectedClipIds.size > 0) {
        clearSelectedClips();
      }
      onClipClick(clip);
    }
  }, [cancelDrag, clearSelectedClips, clipIndexById, composeMode, integrationMode, notesMode, editorInsertClip, onClipClick, selectedClipIds, setSelectedClipIds, visibleClips]);

  // ── Wrap click for matrix cards ─────────────
  const handleCardClick = useCallback((clip: Clip, e: React.MouseEvent) => {
    handleClipClick(clip, e);
  }, [handleClipClick]);

  // ── Add selected clips to compose rows ─────
  const handleAddToCompose = useCallback(async () => {
    if (selectedClipIds.size === 0) return;
    const selectedClips = visibleClips.filter((c) => selectedClipIds.has(c.id));

    for (let index = 0; index < selectedClips.length; index += 3) {
      const rowClips = selectedClips.slice(index, index + 3);
      await appendRowFromSpecs(
        rowClips.map((clip) => clipToComposeDraftSpec(clip)),
      );
    }

    clearSelectedClips();
  }, [appendRowFromSpecs, clearSelectedClips, selectedClipIds, visibleClips]);

  // ── Add selected clips to note ──────────────
  const handleAddToNote = useCallback(async () => {
    if (!editorInsertClip || selectedClipIds.size === 0) return;
    const selectedClips = visibleClips.filter((c) => selectedClipIds.has(c.id));
    for (const clip of selectedClips) {
      await editorInsertClip(clip);
    }
    clearSelectedClips();
  }, [clearSelectedClips, editorInsertClip, selectedClipIds, visibleClips]);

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
        clearSelectedClips();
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
  }, [clearSelectedClips, onCreateComposeFromClips, onCreateNoteFromClips, selectedClipIds, selectionWorkflowKind, showAlert, t]);

  const canStartDragForClip = useCallback((clip: Clip) => {
    if (!integrationMode) {
      return false;
    }

    if (composeMode) {
      return true;
    }

    if (!notesMode) {
      return false;
    }

    return selectedClipIds.size > 0 && selectedClipIds.has(clip.id);
  }, [composeMode, integrationMode, notesMode, selectedClipIds]);

  const startClipDrag = useCallback((clip: Clip, clientX: number, clientY: number) => {
    const ids = new Set(selectedClipIds);
    if (ids.size === 0 || !ids.has(clip.id)) {
      ids.clear();
      ids.add(clip.id);
    }

    const dragClips = visibleClips.filter((entry) => ids.has(entry.id));
    if (dragClips.length === 0) {
      return;
    }

    startDrag(
      dragClips.map((entry) => ({ id: entry.id, content: entry.content, content_type: entry.content_type })),
      clientX,
      clientY,
    );
  }, [selectedClipIds, startDrag, visibleClips]);

  // ── Queue custom drag until the pointer actually moves ──
  const handleStartDrag = useCallback((clip: Clip, e: React.MouseEvent) => {
    if (e.button !== 0 || !canStartDragForClip(clip)) {
      return;
    }

    e.preventDefault();

    pendingDragRef.current = {
      clip,
      startX: e.clientX,
      startY: e.clientY,
    };
  }, [canStartDragForClip]);

  useEffect(() => {
    const handleWindowMouseMove = (event: MouseEvent) => {
      const pending = pendingDragRef.current;
      if (!pending) {
        return;
      }

      const distance = Math.hypot(
        event.clientX - pending.startX,
        event.clientY - pending.startY,
      );
      if (distance < CLIP_DRAG_THRESHOLD_PX) {
        return;
      }

      dragStartedRef.current = true;
      pendingDragRef.current = null;
      startClipDrag(pending.clip, event.clientX, event.clientY);
    };

    const handleWindowMouseUp = () => {
      pendingDragRef.current = null;
      if (!dragStartedRef.current) {
        return;
      }

      dragStartedRef.current = false;
      suppressClickAfterDrag();
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', handleWindowMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', handleWindowMouseUp);
    };
  }, [startClipDrag, suppressClickAfterDrag]);

  // ── IconCopy clip to clipboard ─────────────────
  const handleCopy = useCallback(async (clip: Clip) => {
    try {
      if (clip.content_type === 'image') {
        await invoke('copy_clip_to_clipboard', { id: clip.id });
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

  const handleSourceFileScope = useCallback(async (clip: Clip) => {
    const context = buildSourceFileContext(clip);
    if (!context) {
      return;
    }

    try {
      await loadClipsBySourceFile(context);
      onClipClick(clip);
    } catch (error) {
      console.error('[BufferMatrix] loadClipsBySourceFile failed:', error);
      await showAlert({
        title: t('labels.source', 'SOURCE'),
        message: t('messages.source_file_scope_failed', 'Could not load clips from this source file.'),
      });
    }
  }, [loadClipsBySourceFile, onClipClick, showAlert, t]);

  const handleGroupSourceFileScope = useCallback(async (group: SourceFileGroup) => {
    if (!group.context) {
      return;
    }

    try {
      await loadClipsBySourceFile(group.context);
      setGroupMenuKey(null);
    } catch (error) {
      console.error('[BufferMatrix] loadClipsBySourceFile(group) failed:', error);
      await showAlert({
        title: t('labels.source', 'SOURCE'),
        message: t('messages.source_file_scope_failed', 'Could not load clips from this source file.'),
      });
    }
  }, [loadClipsBySourceFile, showAlert, t]);

  const handleGroupSourceFileAction = useCallback(async (
    filePath: string,
    command: 'copy_source_file_path' | 'reveal_in_explorer' | 'open_source_file',
    failureKey: 'source_file_copy_failed' | 'source_file_reveal_failed' | 'source_file_open_failed',
  ) => {
    try {
      await invoke(command, { filePath });
      setGroupMenuKey(null);
    } catch (error) {
      console.error(`[BufferMatrix] ${command}(group) failed:`, error);
      await showAlert({
        title: t('labels.source', 'SOURCE'),
        message: t(`messages.${failureKey}`, 'Could not complete this source file action.'),
      });
    }
  }, [showAlert, t]);

  // ── Context Menu ───────────────────────────
  const handleContextMenu = useCallback((e: React.MouseEvent, clip: Clip) => {
    setCtxMenu({ x: e.clientX, y: e.clientY, clip });
  }, []);

  const toggleFavorite = useClipStore((s) => s.toggleFavorite);
  const togglePrivacy = useClipStore((s) => s.togglePrivacy);
  const ctxSourceFileContext = useMemo(
    () => (ctxMenu ? buildSourceFileContext(ctxMenu.clip) : null),
    [ctxMenu],
  );
  const ctxFallbackSourceFileActions = useMemo<SourceFileActionProbe>(
    () => buildFallbackSourceFileActions(ctxSourceFileContext),
    [ctxSourceFileContext],
  );
  const effectiveCtxSourceFileActions = ctxSourceFileActions ?? ctxFallbackSourceFileActions;

  useEffect(() => {
    if (!ctxSourceFileContext) {
      setCtxSourceFileActions(null);
      return;
    }

    let cancelled = false;

    probeSourceFileActions(ctxSourceFileContext)
      .then((probe) => {
        if (!cancelled) {
          setCtxSourceFileActions(probe);
        }
      })
      .catch((error) => {
        console.error('[BufferMatrix] probe_source_file_actions failed:', error);
        if (!cancelled) {
          setCtxSourceFileActions(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [ctxSourceFileContext]);

  const handleCtxSourceFileAction = useCallback(async (
    filePath: string,
    command: 'copy_source_file_path' | 'reveal_in_explorer' | 'open_source_file',
    failureKey: 'source_file_copy_failed' | 'source_file_reveal_failed' | 'source_file_open_failed',
  ) => {
    try {
      await invoke(command, { filePath });
    } catch (error) {
      console.error(`[BufferMatrix] ${command} failed:`, error);
      await showAlert({
        title: t('labels.source', 'SOURCE'),
        message: t(`messages.${failureKey}`, 'Could not complete this source file action.'),
      });
    }
  }, [showAlert, t]);

  const handleEditTags = useCallback(async (clip: Clip) => {
    const value = await showPrompt({
      title: t('actions.tags', 'TAGS'),
      message: t('dialogs.edit_tags', 'Edit comma-separated tags for this clip.'),
      defaultValue: clip.tags.join(', '),
      allowEmpty: true,
    });

    if (value === null) {
      return;
    }

    const tags = value
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);

    try {
      await updateTags(clip.id, tags);
    } catch (error) {
      console.error('[BufferMatrix] update_tags failed:', error);
      await showAlert({
        title: t('actions.tags', 'TAGS'),
        message: t('messages.tags_update_failed', 'Could not update clip tags.'),
      });
    }
  }, [showAlert, showPrompt, t, updateTags]);

  const ctxItems = useMemo((): ContextMenuEntry[] => {
    if (!ctxMenu) return [];
    const clip = ctxMenu.clip;
    const sourceEntries: ContextMenuEntry[] = ctxSourceFileContext
      ? [
        { id: 'source-file', label: t('actions.show_all_from_file', 'SHOW ALL FROM FILE'), icon: IconLink },
        ...(effectiveCtxSourceFileActions.can_copy_path
          ? [{ id: 'source-file-copy', label: t('actions.copy_path', 'COPY PATH'), icon: IconCopy } satisfies ContextMenuEntry]
          : []),
        ...(effectiveCtxSourceFileActions.can_reveal_in_explorer
          ? [{ id: 'source-file-reveal', label: t('actions.reveal', 'REVEAL'), icon: IconLink } satisfies ContextMenuEntry]
          : []),
        ...(effectiveCtxSourceFileActions.can_open_file
          ? [{ id: 'source-file-open', label: t('actions.open', 'OPEN'), icon: IconArrowRight } satisfies ContextMenuEntry]
          : []),
        ...(ctxSourceFileActions?.has_path && !ctxSourceFileActions.exists
          ? [{ type: 'label', text: t('labels.not_found', 'NOT FOUND') } satisfies ContextMenuEntry]
          : []),
      ]
      : [];
    return [
      { id: 'IconCopy', label: t('actions.copy', 'COPY'), icon: IconCopy },
      { id: 'IconPin', label: clip.pinned ? t('actions.unpin', 'UNPIN') : t('actions.pin', 'PIN'), icon: IconPin },
      { id: 'favorite', label: t('actions.favorite', 'FAVORITE'), icon: IconStar },
      { id: 'privacy', label: clip.privacy_flag ? t('actions.show', 'SHOW') : t('actions.hide', 'HIDE'), icon: clip.privacy_flag ? IconEye : IconEyeOff },
      { type: 'separator' },
      ...sourceEntries,
      { id: 'workflows', label: t('actions.run_workflows', 'RUN WORKFLOWS'), icon: IconBrain },
      {
        id: 'ai',
        label: t('actions.ai_process', 'AI ANALYZE'),
        icon: IconBrain,
        disabled: !ctxClipCanUseAi,
      },
      { id: 'tags', label: t('actions.tags', 'TAGS'), icon: IconTag },
      { type: 'separator' },
      { id: 'delete', label: t('actions.delete', 'DELETE'), icon: IconDelete, danger: true },
    ];
  }, [
    ctxClipCanUseAi,
    ctxMenu,
    ctxSourceFileActions,
    ctxSourceFileContext,
    effectiveCtxSourceFileActions.can_copy_path,
    effectiveCtxSourceFileActions.can_open_file,
    effectiveCtxSourceFileActions.can_reveal_in_explorer,
    t,
  ]);

  const handleCtxSelect = useCallback(async (id: string) => {
    if (!ctxMenu) return;
    const clip = ctxMenu.clip;
    switch (id) {
      case 'IconCopy':
        await handleCopy(clip);
        break;
      case 'IconPin':
        await togglePin(clip.id);
        break;
      case 'favorite':
        await toggleFavorite(clip.id);
        break;
      case 'privacy':
        await togglePrivacy(clip.id);
        break;
      case 'delete':
        await deleteClip(clip.id);
        break;
      case 'source-file':
        await handleSourceFileScope(clip);
        break;
      case 'source-file-copy':
        if (clip.source_file_path) {
          await handleCtxSourceFileAction(clip.source_file_path, 'copy_source_file_path', 'source_file_copy_failed');
        }
        break;
      case 'source-file-reveal':
        if (clip.source_file_path) {
          await handleCtxSourceFileAction(clip.source_file_path, 'reveal_in_explorer', 'source_file_reveal_failed');
        }
        break;
      case 'source-file-open':
        if (clip.source_file_path) {
          await handleCtxSourceFileAction(clip.source_file_path, 'open_source_file', 'source_file_open_failed');
        }
        break;
      case 'workflows':
        try {
          const applied = await invoke<string[]>('run_workflows_on_clip', { clipId: clip.id });
          await useClipStore.getState().loadClips();
          await showAlert({
            title: t('actions.run_workflows', 'RUN WORKFLOWS'),
            message: applied.length > 0
              ? t('messages.workflows_applied', {
                count: applied.length,
                defaultValue: `Applied ${applied.length} workflow(s)`,
              })
              : t('messages.workflows_none_applied', 'No workflows matched this clip.'),
          });
        } catch (error) {
          console.error('[BufferMatrix] run_workflows_on_clip failed:', error);
          await showAlert({
            title: t('actions.run_workflows', 'RUN WORKFLOWS'),
            message: t('messages.workflows_none_applied', 'No workflows matched this clip.'),
          });
        }
        break;
      case 'ai':
        if (!ctxClipCanUseAi) {
          break;
        }
        try {
          await invoke('ai_process_clip', { clipId: clip.id });
          await showAlert({
            title: t('actions.ai_process', 'AI ANALYZE'),
            message: t('messages.ai_action_done', 'AI processing finished for this clip.'),
          });
        } catch (error) {
          console.error('[BufferMatrix] ai_process_clip failed:', error);
          await showAlert({
            title: t('actions.ai_process', 'AI ANALYZE'),
            message: t('messages.ai_action_failed', 'AI action failed. Check provider settings and try again.'),
          });
        }
        break;
      case 'tags':
        await handleEditTags(clip);
        break;
      default: break;
    }
    setCtxMenu(null);
  }, [ctxClipCanUseAi, ctxMenu, deleteClip, handleCopy, handleCtxSourceFileAction, handleEditTags, handleSourceFileScope, showAlert, t, toggleFavorite, togglePin, togglePrivacy]);

  const badgeMap: Record<string, string> = {
    text: 'TEXT', code: 'CODE', link: 'LINK', image: 'IMG', file: 'FILE',
  };

  const renderMatrixCard = useCallback((clip: Clip) => (
    <ClipCard
      key={clip.id}
      clip={clip}
      isActive={clip.id === activeClipId}
      isSelected={selectedClipIds.has(clip.id)}
      isFocused={clipIndexById.get(clip.id) === focusedIndex}
      canStartDrag={canStartDragForClip(clip)}
      canUseOcr={canUseAiTask(bufferAiReadiness, 'ocr', { sensitive: clip.privacy_flag })}
      focusIndex={clipIndexById.get(clip.id)}
      highlightQuery={searchSnippets.has(clip.id) ? searchQuery : undefined}
      onClick={handleCardClick}
      onStartDrag={handleStartDrag}
      onCopy={handleCopy}
      onPin={handlePin}
      onDelete={handleDelete}
      onSourceFileClick={(clip) => {
        void handleSourceFileScope(clip);
      }}
      onContextMenu={handleContextMenu}
    />
  ), [
    activeClipId,
    selectedClipIds,
    focusedIndex,
    canStartDragForClip,
    clipIndexById,
    bufferAiReadiness,
    searchSnippets,
    searchQuery,
    handleCardClick,
    handleStartDrag,
    handleCopy,
    handlePin,
    handleDelete,
    handleSourceFileScope,
    handleContextMenu,
  ]);

  const renderListClip = useCallback((clip: Clip) => {
    const highlightedMatch = searchSnippets.has(clip.id)
      ? buildClipHighlightedSnippet(clip, searchQuery)
      : { parts: null, fromOcr: false };
    const highlightedSnippet = highlightedMatch.parts;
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
          if (canStartDragForClip(clip)) {
            handleStartDrag(clip, e);
          }
        }}
      >
        <span className="cn-buffer__list-badge">
          {badgeMap[clip.content_type] ?? 'TEXT'}
        </span>
        {highlightedMatch.fromOcr && (
          <span className="cn-buffer__list-badge cn-buffer__list-badge--secondary">
            {t('tooltips.ocr', 'OCR')}
          </span>
        )}

        {clip.content_type === 'image' ? (
          <>
            <ListThumb clipId={clip.id} />
            {highlightedSnippet && highlightedMatch.fromOcr && (
              <span className="cn-buffer__list-content cn-buffer__list-content--highlighted">
                {highlightedSnippet.map((part, index) =>
                  part.highlighted ? <mark key={index}>{part.text}</mark> : <span key={index}>{part.text}</span>)}
              </span>
            )}
          </>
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
  }, [
    activeClipId,
    badgeMap,
    clipIndexById,
    focusedIndex,
    handleClipClick,
    handleContextMenu,
    handleCopy,
    handleDelete,
    handlePin,
    handleStartDrag,
    canStartDragForClip,
    searchQuery,
    searchSnippets,
    selectedClipIds,
    t,
  ]);

  const renderSourceGroupHeader = useCallback((group: SourceFileGroup) => {
    const isMenuOpen = groupMenuKey === group.key;
    const canShowGroupMenu = Boolean(group.context);
    const groupFilePath = group.context?.filePath ?? null;

    return (
      <div
        ref={isMenuOpen ? groupMenuRef : null}
        className={`cn-buffer__group-header${group.isFallback ? ' cn-buffer__group-header--fallback' : ''}`}
        title={group.path || group.label}
      >
        <div className="cn-buffer__group-copy">
          <span className="cn-buffer__group-label">{group.label}</span>
          {group.path && <span className="cn-buffer__group-path">{group.path}</span>}
        </div>
        <div className="cn-buffer__group-meta">
          <span className="cn-buffer__group-count">{group.clips.length}</span>
          {canShowGroupMenu && (
            <div className="cn-buffer__group-actions">
              <button
                className={`cn-buffer__group-actions-trigger${isMenuOpen ? ' cn-buffer__group-actions-trigger--open' : ''}`}
                onClick={() => {
                  setGroupMenuKey((current) => (current === group.key ? null : group.key));
                }}
                title={t('labels.source', 'SOURCE')}
                type="button"
              >
                <span className="cn-buffer__group-actions-label">
                  {t('labels.source', 'SOURCE')}
                </span>
                <span className="cn-buffer__group-actions-chevron" aria-hidden="true">
                  <IconChevronRight size={12} />
                </span>
              </button>
              {isMenuOpen && (
                <div className="cn-buffer__group-menu">
                  <button
                    className="cn-buffer__group-menu-btn"
                    onClick={() => {
                      void handleGroupSourceFileScope(group);
                    }}
                    type="button"
                  >
                    <IconLink size={14} />
                    <span>{t('actions.show_all_from_file', 'SHOW ALL FROM FILE')}</span>
                  </button>
                  {effectiveGroupSourceFileActions.can_copy_path && groupFilePath && (
                    <button
                      className="cn-buffer__group-menu-btn"
                      onClick={() => {
                        void handleGroupSourceFileAction(groupFilePath, 'copy_source_file_path', 'source_file_copy_failed');
                      }}
                      type="button"
                    >
                      <IconCopy size={14} />
                      <span>{t('actions.copy_path', 'COPY PATH')}</span>
                    </button>
                  )}
                  {effectiveGroupSourceFileActions.can_reveal_in_explorer && groupFilePath && (
                    <button
                      className="cn-buffer__group-menu-btn"
                      onClick={() => {
                        void handleGroupSourceFileAction(groupFilePath, 'reveal_in_explorer', 'source_file_reveal_failed');
                      }}
                      type="button"
                    >
                      <IconLink size={14} />
                      <span>{t('actions.reveal', 'REVEAL')}</span>
                    </button>
                  )}
                  {effectiveGroupSourceFileActions.can_open_file && groupFilePath && (
                    <button
                      className="cn-buffer__group-menu-btn"
                      onClick={() => {
                        void handleGroupSourceFileAction(groupFilePath, 'open_source_file', 'source_file_open_failed');
                      }}
                      type="button"
                    >
                      <IconArrowRight size={14} />
                      <span>{t('actions.open', 'OPEN')}</span>
                    </button>
                  )}
                  {groupSourceFileActions?.has_path && !groupSourceFileActions.exists && (
                    <div className="cn-buffer__group-menu-state">
                      {t('labels.not_found', 'NOT FOUND')}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }, [
    effectiveGroupSourceFileActions.can_copy_path,
    effectiveGroupSourceFileActions.can_open_file,
    effectiveGroupSourceFileActions.can_reveal_in_explorer,
    groupMenuKey,
    groupSourceFileActions?.exists,
    groupSourceFileActions?.has_path,
    handleGroupSourceFileAction,
    handleGroupSourceFileScope,
    t,
  ]);

  return (
    <div
      className="cn-buffer"
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseDown={() => {
        containerRef.current?.focus();
      }}
      style={{ outline: 'none' }}
    >
      <BufferHeader
        clipCount={displayClips.length}
        viewMode={viewMode}
        onViewModeChange={onViewModeChange}
        onCalendarToggle={() => setShowCalendar((v) => !v)}
        isCalendarOpen={showCalendar}
        sourceFileContext={sourceFileContext}
        onClearSourceFileContext={() => {
          void clearSourceFileContext();
        }}
      />

      {displayClips.length === 0 ? (
        <div className="cn-buffer__empty">
          <span>{t('empty_state.no_clips')}</span>
        </div>
      ) : viewMode === 'matrix' ? (
        <>
          {sortKey === 'source_file' ? (
            <div className="cn-buffer__groups cn-buffer__groups--matrix">
              {sourceGroups.map((group) => {
                const groupColumnCount = getMasonryColumnCount(group.clips.length);
                const groupColumns = masonryColumns(group.clips, groupColumnCount);
                return (
                  <section className="cn-buffer__group" key={group.key}>
                    {renderSourceGroupHeader(group)}
                    <div className="cn-buffer__group-masonry" data-columns={groupColumnCount}>
                      {groupColumns.map((column, columnIndex) => (
                        <div className="cn-buffer__group-masonry-col" key={`${group.key}-${columnIndex}`}>
                          {column.map(renderMatrixCard)}
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : (
            <div
              className="cn-buffer__masonry"
              data-columns={masonryColumnCount}
            >
              {masonryCols.map((col, colIdx) => (
                <div className="cn-buffer__masonry-col" key={colIdx}>
                  {col.map(renderMatrixCard)}
                </div>
              ))}
            </div>
          )}
          {hasMore && <div ref={sentinelRef} className="cn-buffer__sentinel" />}
        </>
      ) : viewMode === 'list' ? (
        <div className="cn-buffer__list">
          {sortKey === 'source_file' ? (
            <div className="cn-buffer__groups cn-buffer__groups--list">
              {sourceGroups.map((group) => (
                <section className="cn-buffer__group" key={group.key}>
                  {renderSourceGroupHeader(group)}
                  <div className="cn-buffer__group-list">
                    {group.clips.map(renderListClip)}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            visibleClips.map(renderListClip)
          )}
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

      {/* ── Add to Compose bar (Compose mode) ── */}
      {composeMode && selectedClipIds.size > 0 && (
        <div className="cn-buffer__add-to-compose">
          <button className="cn-buffer__add-to-compose-btn" onClick={handleAddToCompose}>
            <IconArrowRight size={14} />
            <span>{t('actions.add_to_compose', { count: selectedClipIds.size, defaultValue: `ADD TO COMPOSE (${selectedClipIds.size})` })}</span>
          </button>
        </div>
      )}

      {/* ── Add to Note bar (Notes mode) ── */}
      {notesMode && selectedClipIds.size > 0 && (
        <div className="cn-buffer__add-to-compose">
          <button className="cn-buffer__add-to-compose-btn" onClick={handleAddToNote}>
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
            clearSelectedClips();
          }}
          onGenerateSnippet={async () => {
            if (selectedClipIds.size === 0) return;
            try {
              await invoke('generate_snippet_from_clips', { clipIds: Array.from(selectedClipIds) });
              clearSelectedClips();
            } catch (e) {
              console.error('[BufferMatrix] generate_snippet failed:', e);
            }
          }}
          onMerge={async () => {
            if (selectedClipIds.size < 2) return;
            try {
              await invoke('merge_clips', { clipIds: Array.from(selectedClipIds), separator: '\n\n' });
              clearSelectedClips();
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
            clearSelectedClips();
          }}
          onClear={clearSelectedClips}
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
          aiVisible={bufferAiReadiness.mode !== 'no_ai'}
          aiEnabled={canUseAiTask(bufferAiReadiness, 'compose', { sensitive: selectionHasSensitiveClips })}
          aiLoading={bufferAiLoading}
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
