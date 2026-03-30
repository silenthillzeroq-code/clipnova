// ComposeBlock.tsx — Builder block with drag, resize, and inline edit
import { useCallback, useRef, useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import {
  IconClose, IconGripVertical, IconInfo, IconHeading1, IconMinus, IconDelete,
  IconCode2, IconLink, IconImageIcon, IconType, IconWarning, IconTable, IconMaximize2,
  IconLight, IconBookOpen, IconAlertCircle, IconExternalLink, IconPin,
  IconSparkles, IconSplit, IconSigma, IconStats, IconCopy, IconChevronRight,
  IconMenu,
  IconArrowLeft,
} from '../common/BrutalIcons';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { canUseAiTask, getFeatureStatus, navigateToAiSetup } from '../../lib/aiCapabilities';
import { useAiSessionStats } from '../../store/aiSessionStats';
import {
  buildComposeListRows,
  getDefaultComposeBlockWidth,
} from '../../lib/composeListLayout';
import {
  materializeClipsIntoComposeMediaBlock,
  resolveComposeMediaCaption,
  resolveComposeMediaInlineImage,
  stripComposeMediaText,
} from '../../lib/composeMedia';
import { isComposeBlockPrivacySensitive } from '../../lib/privacySignals';
import type { Clip, ComposeBlock as ComposeBlockType } from '../../lib/types';
import { COMPOSE_BLOCK_AI_ACTIONS, TRANSLATE_LANGUAGES } from '../../lib/composeAiActions';
import { clipToComposeDraftSpec, isComposeClipSlot, materializeClipIntoComposeBlock } from '../../lib/composeClipBlocks';
import { useComposeStore } from '../../store/composeStore';
import { useClipStore } from '../../store/clipStore';
import { useDragClipStore } from '../../store/dragClipStore';
import { BlockEditor } from './BlockEditor';
import { CodeHighlight } from './CodeHighlight';
import './ComposeBlock.css';
import './CodeHighlight.css';


interface ComposeBlockProps {
  block: ComposeBlockType;
}

const TYPE_ICONS: Record<string, typeof IconType> = {
  text: IconType,
  media: IconImageIcon,
  code: IconCode2,
  link: IconLink,
  image: IconImageIcon,
  heading: IconHeading1,
  separator: IconMinus,
  callout: IconWarning,
  table: IconTable,
  equation: IconSigma,
  chart: IconStats,
};

type ComposeBlockMenuView =
  | 'root'
  | 'structure'
  | 'analyze'
  | 'ai'
  | 'translate'
  | 'text-encode'
  | 'code'
  | 'table';

interface ComposeBlockMenuItem {
  id: string;
  label: string;
  icon?: typeof IconType;
  disabled?: boolean;
  danger?: boolean;
  view?: ComposeBlockMenuView;
  onSelect?: () => void | Promise<void>;
}

export function ComposeBlock({ block }: ComposeBlockProps) {
  const { t } = useTranslation();

  const selectedBlockId = useComposeStore((s) => s.selectedBlockId);
  const selectBlock = useComposeStore((s) => s.selectBlock);
  const updateBlock = useComposeStore((s) => s.updateBlock);
  const updateBlockSize = useComposeStore((s) => s.updateBlockSize);
  const deleteBlock = useComposeStore((s) => s.deleteBlock);
  const insertBlocksAtTarget = useComposeStore((s) => s.insertBlocksAtTarget);
  const blocks = useComposeStore((s) => s.blocks);
  const pushUndo = useComposeStore((s) => s.pushUndo);
  const aiReadiness = useComposeStore((s) => s.aiReadiness);
  const clips = useClipStore((s) => s.clips);
  const isExternalClipDragActive = useDragClipStore((s) => s.isDragging);

  const blockRef = useRef<HTMLDivElement>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState(block.content || '');
  const [showContextMenu, setShowContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [contextMenuView, setContextMenuView] = useState<ComposeBlockMenuView>('root');
  const [contextMenuPosition, setContextMenuPosition] = useState<{ x: number; y: number } | null>(null);
  const [showExpanded, setShowExpanded] = useState(false);
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [linkPreview, setLinkPreview] = useState<{ title?: string; description?: string; image?: string; favicon?: string } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [showSideCard, setShowSideCard] = useState(false);
  const [showPinnedCards, setShowPinnedCards] = useState(false);
  const [isClipDropTarget, setIsClipDropTarget] = useState(false);
  const editRef = useRef<HTMLTextAreaElement>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);

  const isSelected = selectedBlockId === block.id;
  const isClipSlot = isComposeClipSlot(block);
  const isMediaBlock = block.block_type === 'media';
  const TypeIcon = isClipSlot ? IconCopy : (TYPE_ICONS[block.block_type] || IconType);
  const blockIsPrivacySensitive = isComposeBlockPrivacySensitive(
    block.source_clip_id,
    block.pinned_clip_ids,
    clips,
  );
  const canUseComposeAi = canUseAiTask(aiReadiness, 'compose', { sensitive: blockIsPrivacySensitive });
  const mediaCaption = useMemo(() => resolveComposeMediaCaption(block.meta), [block.meta]);
  const mediaTextPreview = useMemo(() => stripComposeMediaText(block.content), [block.content]);

  // Listen for expand trigger from keyboard shortcut (Enter key)
  const expandBlockId = useComposeStore((s) => s.expandBlockId);
  const setExpandBlockId = useComposeStore((s) => s.setExpandBlockId);
  useEffect(() => {
    if (expandBlockId === block.id) {
      setShowExpanded(true);
      setExpandBlockId(null);
    }
  }, [expandBlockId, block.id, setExpandBlockId]);

  // ── Sync edit content when block changes ────
  useEffect(() => {
    if (!isEditing) {
      setEditContent(block.content || '');
    }
  }, [block.content, isEditing]);

  // ── Load image thumbnail for image blocks ───
  useEffect(() => {
    if (block.block_type !== 'image' && block.block_type !== 'media') {
      setImageSrc(null);
      return;
    }

    if (block.block_type === 'media') {
      const inlineMediaImage = resolveComposeMediaInlineImage(block.meta);
      if (inlineMediaImage) {
        setImageSrc(inlineMediaImage);
        return;
      }
    }

    if (block.content?.startsWith('data:image/')) {
      setImageSrc(block.content);
      return;
    }

    const clipId = block.source_clip_id;
    if (!clipId) {
      setImageSrc(null);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const src = await invoke<string>('get_image_thumbnail', { id: clipId });
        if (!cancelled) setImageSrc(src);
      } catch (e) {
        console.error('[ComposeBlock] image load failed:', e);
        if (!cancelled) setImageSrc(null);
      }
    })();
    return () => { cancelled = true; };
  }, [block.block_type, block.content, block.meta, block.source_clip_id]);

  // ── Fetch link preview for link blocks ───────
  useEffect(() => {
    if (block.block_type !== 'link' || !block.content) return;
    const url = block.content.trim();
    if (!url.startsWith('http')) return;
    let cancelled = false;
    (async () => {
      try {
        const preview = await invoke<{ title?: string; description?: string; image?: string; favicon?: string }>('fetch_link_preview', { url });
        if (!cancelled) setLinkPreview(preview);
      } catch {
        // No preview available
      }
    })();
    return () => { cancelled = true; };
  }, [block.block_type, block.content]);

  // ── Selection / legacy free-position drag (unused in list mode) ───────────────────────
  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      selectBlock(block.id);
    },
    [block.id, selectBlock],
  );

  // ── Resize ──────────────────────────────────
  const handleResizeStart = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const startX = e.clientX;
      const startW = block.width || 220;
      const startH = block.height || 120;

      const handleMove = (me: MouseEvent) => {
        const newW = Math.max(220, startW + (me.clientX - startX));
        updateBlockSize(block.id, Math.round(newW), startH);
      };

      const handleUp = () => {
        window.removeEventListener('mousemove', handleMove);
        window.removeEventListener('mouseup', handleUp);
      };

      window.addEventListener('mousemove', handleMove);
      window.addEventListener('mouseup', handleUp);
    },
    [block.id, block.width, block.height, updateBlockSize],
  );

  // ── Inline editing ──────────────────────────
  const handleDoubleClick = useCallback(
    (e: React.MouseEvent) => {
      if (block.block_type === 'separator') return;
      e.stopPropagation();
      if (block.block_type === 'media') {
        setShowExpanded(true);
        return;
      }
      setIsEditing(true);
      setTimeout(() => editRef.current?.focus(), 0);
    },
    [block.block_type],
  );

  const handleEditBlur = useCallback(() => {
    setIsEditing(false);
    if (editContent !== (block.content || '')) {
      updateBlock({ ...block, content: editContent });
    }
  }, [block, editContent, updateBlock]);

  const handleEditKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsEditing(false);
        setEditContent(block.content || '');
      }
    },
    [block.content],
  );

  // ── Delete ──────────────────────────────────
  const insertGeneratedBlocks = useCallback(
    async (
      specs: Array<{
        blockType: string;
        content: string | null;
        meta?: string | null;
        sourceClipId?: string | null;
        width?: number;
        height?: number;
        pinnedClipIds?: string | null;
      }>,
      selectedId?: string | null,
    ) => {
      if (specs.length === 0) {
        return [];
      }

      const rows = buildComposeListRows(blocks);
      const rowIndex = rows.findIndex((row) => row.blocks.some((entry) => entry.id === block.id));
      if (rowIndex < 0) {
        return insertBlocksAtTarget(
          { kind: 'row', rowIndex: rows.length },
          specs,
          selectedId,
        );
      }

      const columnIndex = rows[rowIndex].blocks.findIndex((entry) => entry.id === block.id);
      return insertBlocksAtTarget(
        { kind: 'cell', rowIndex, columnIndex: columnIndex + 1 },
        specs,
        selectedId,
      );
    },
    [block.id, blocks, insertBlocksAtTarget],
  );

  useEffect(() => {
    if (!isExternalClipDragActive) {
      setIsClipDropTarget(false);
    }
  }, [isExternalClipDragActive]);

  const handleClipDragEnter = useCallback(() => {
    if (!isExternalClipDragActive) {
      return;
    }

    setIsClipDropTarget(true);
  }, [isExternalClipDragActive]);

  const handleClipDragLeave = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    const relatedTarget = event.relatedTarget;
    if (relatedTarget instanceof Node && event.currentTarget.contains(relatedTarget)) {
      return;
    }

    setIsClipDropTarget(false);
  }, []);

  const handleExternalClipDrop = useCallback(async () => {
    const dragStore = useDragClipStore.getState();
    if (!dragStore.isDragging) {
      return;
    }

    const draggedClips = dragStore.endDrag() as Clip[];
    setIsClipDropTarget(false);

    if (draggedClips.length === 0) {
      return;
    }

    pushUndo();

    if (isClipSlot) {
      const [firstClip, ...restClips] = draggedClips;
      await updateBlock(materializeClipIntoComposeBlock(block, firstClip));

      if (restClips.length > 0) {
        await insertGeneratedBlocks(restClips.map((clip) => clipToComposeDraftSpec(clip)), block.id);
      }
      return;
    }

    if (isMediaBlock) {
      const materialized = materializeClipsIntoComposeMediaBlock(block, draggedClips);
      if (materialized.consumedClipIds.length > 0) {
        await updateBlock(materialized.block);
      }

      const remainingClips = draggedClips.filter(
        (clip) => !materialized.consumedClipIds.includes(clip.id),
      );

      if (remainingClips.length > 0) {
        await insertGeneratedBlocks(remainingClips.map((clip) => clipToComposeDraftSpec(clip)), block.id);
      }
      return;
    }

    await insertGeneratedBlocks(draggedClips.map((clip) => clipToComposeDraftSpec(clip)), block.id);
  }, [block, insertGeneratedBlocks, isClipSlot, isMediaBlock, pushUndo, updateBlock]);

  const closeContextMenu = useCallback(() => {
    setShowContextMenu(null);
    setContextMenuPosition(null);
    setContextMenuView('root');
  }, []);

  const openContextMenuAt = useCallback(
    (x: number, y: number) => {
      selectBlock(block.id);
      setShowContextMenu({ x, y });
      setContextMenuPosition({ x, y });
      setContextMenuView('root');
    },
    [block.id, selectBlock],
  );

  // ── Right-click context menu ────────────────
  const handleContextMenu = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      openContextMenuAt(e.clientX, e.clientY);
    },
    [openContextMenuAt],
  );

  const handleOpenContextMenuFromButton = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = e.currentTarget.getBoundingClientRect();
      openContextMenuAt(rect.left, rect.bottom + 6);
    },
    [openContextMenuAt],
  );

  const handleDuplicate = useCallback(async () => {
    pushUndo();
    await insertGeneratedBlocks([
      {
        blockType: block.block_type,
        content: block.content,
        meta: block.meta,
        sourceClipId: block.source_clip_id,
        width: block.width || undefined,
        height: block.height || undefined,
        pinnedClipIds: block.pinned_clip_ids,
      },
    ]);
    closeContextMenu();
  }, [block, closeContextMenu, insertGeneratedBlocks, pushUndo]);

  // Close context menu on outside click
  useEffect(() => {
    if (!showContextMenu) return;
    const handler = () => closeContextMenu();
    window.addEventListener('mousedown', handler);
    return () => window.removeEventListener('mousedown', handler);
  }, [closeContextMenu, showContextMenu]);

  useEffect(() => {
    if (!showContextMenu) {
      return;
    }

    const reposition = () => {
      const menuEl = contextMenuRef.current;
      if (!menuEl) {
        return;
      }

      const rect = menuEl.getBoundingClientRect();
      const padding = 12;
      const nextX = Math.max(
        padding,
        Math.min(showContextMenu.x, window.innerWidth - rect.width - padding),
      );
      const nextY = Math.max(
        padding,
        Math.min(showContextMenu.y, window.innerHeight - rect.height - padding),
      );

      setContextMenuPosition((prev) => {
        if (prev?.x === nextX && prev?.y === nextY) {
          return prev;
        }

        return { x: nextX, y: nextY };
      });
    };

    const rafId = window.requestAnimationFrame(reposition);
    window.addEventListener('resize', reposition);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', reposition);
    };
  }, [contextMenuView, showContextMenu]);

  const aiStatus = getFeatureStatus(aiReadiness, 'compose');
  const hasParagraphSplit = block.block_type === 'text' && !!block.content && block.content.includes('\n\n');
  const canConvertToTable = block.block_type === 'text' && !!block.content && /[,\t]/.test(block.content);
  const canManageTable = block.block_type === 'table' && !!block.content;
  const canAnalyzeText = !!block.content && (block.block_type === 'text' || block.block_type === 'code');

  const readBlockMeta = useCallback(() => {
    try {
      return JSON.parse(block.meta || '{}') as Record<string, unknown>;
    } catch {
      return {};
    }
  }, [block.meta]);

  const handleDeleteFromMenu = useCallback(async () => {
    await deleteBlock(block.id);
    closeContextMenu();
  }, [block.id, closeContextMenu, deleteBlock]);

  const handleSplitParagraphs = useCallback(async () => {
    if (!block.content) {
      closeContextMenu();
      return;
    }

    const paragraphs = block.content.split('\n\n').filter(Boolean);
    if (paragraphs.length < 2) {
      closeContextMenu();
      return;
    }

    pushUndo();
    await updateBlock({ ...block, content: paragraphs[0] });
    await insertGeneratedBlocks(
      paragraphs.slice(1).map((paragraph) => ({
        blockType: block.block_type,
        content: paragraph,
      })),
    );
    closeContextMenu();
  }, [block, closeContextMenu, insertGeneratedBlocks, pushUndo, updateBlock]);

  const handleAiTransform = useCallback(
    async (actionId: string) => {
      if (!block.content) {
        closeContextMenu();
        return;
      }

      setAiLoading(true);
      try {
        const result = await invoke<string>('compose_ai_transform', {
          action: actionId,
          content: block.content,
          privacySensitive: blockIsPrivacySensitive,
        });
        await updateBlock({ ...block, content: result });
        useAiSessionStats.getState().recordAction(aiReadiness.routeKind, blockIsPrivacySensitive);
      } catch (error) {
        console.error('[ComposeBlock] compose_ai_transform failed:', error);
      }
      setAiLoading(false);
      closeContextMenu();
    },
    [aiReadiness.routeKind, block, blockIsPrivacySensitive, closeContextMenu, updateBlock],
  );

  const handleApplyContentTransform = useCallback(
    async (transform: (value: string) => string) => {
      useComposeStore.getState().pushUndo();
      await updateBlock({ ...block, content: transform(block.content || '') });
      closeContextMenu();
    },
    [block, closeContextMenu, updateBlock],
  );

  const typeLabel = isClipSlot
    ? t('labels.clip', 'CLIP')
    : t(`compose.block_types.${block.block_type}`, block.block_type.toUpperCase());

  let className = 'cn-compose-block cn-compose-block--list';
  if (isSelected) className += ' cn-compose-block--selected';
  if (block.block_type === 'heading') className += ' cn-compose-block--heading';
  if (block.block_type === 'separator') className += ' cn-compose-block--separator';
  if (isClipSlot) className += ' cn-compose-block--clip-slot';
  if (isClipDropTarget) className += ' cn-compose-block--clip-drop-target';

  const structureMenuItems = useMemo<ComposeBlockMenuItem[]>(() => {
    const items: ComposeBlockMenuItem[] = [];

    if (hasParagraphSplit) {
      items.push({
        id: 'split',
        label: t('actions.split', 'SPLIT'),
        icon: IconSplit,
        onSelect: handleSplitParagraphs,
      });
    }

    if (canConvertToTable) {
      items.push({
        id: 'convert-table',
        label: t('compose.convert_to_table', 'AS TABLE'),
        icon: IconTable,
        onSelect: async () => {
          useComposeStore.getState().pushUndo();
          await updateBlock({ ...block, block_type: 'table' });
          closeContextMenu();
        },
      });
    }

    if (canManageTable) {
      items.push({
        id: 'convert-text',
        label: t('compose.convert_to_csv_text', 'AS CSV TEXT'),
        icon: IconType,
        onSelect: async () => {
          useComposeStore.getState().pushUndo();
          await updateBlock({ ...block, block_type: 'text' });
          closeContextMenu();
        },
      });
    }

    if (block.content && block.source_clip_id) {
      items.push({
        id: 'footnote',
        label: t('actions.pin_as_footnote', 'PIN AS FOOTNOTE'),
        icon: IconPin,
        onSelect: async () => {
          const nextMeta = readBlockMeta();
          nextMeta.footnote = true;
          delete nextMeta.footnoteRef;
          await updateBlock({ ...block, meta: JSON.stringify(nextMeta) });
          closeContextMenu();
        },
      });
    }

    return items;
  }, [
    block,
    canConvertToTable,
    canManageTable,
    closeContextMenu,
    hasParagraphSplit,
    handleSplitParagraphs,
    readBlockMeta,
    t,
    updateBlock,
  ]);

  const analyzeMenuItems = useMemo<ComposeBlockMenuItem[]>(() => {
    if (!canAnalyzeText) {
      return [];
    }

    const items: ComposeBlockMenuItem[] = [
      {
        id: 'word-count',
        label: t('compose.word_count_summary', {
          count: (block.content || '').trim().split(/\s+/).filter(Boolean).length,
          defaultValue: `WORD COUNT: ${(block.content || '').trim().split(/\s+/).filter(Boolean).length}w`,
        }),
        icon: IconStats,
        onSelect: async () => {
          const words = (block.content || '').trim().split(/\s+/).filter(Boolean).length;
          const readMins = Math.max(1, Math.ceil(words / 200));
          const chars = (block.content || '').length;
          await updateBlock({ ...block, meta: JSON.stringify({ words, readMins, chars }) });
          closeContextMenu();
        },
      },
      {
        id: 'reading-time',
        label: t('compose.reading_time_summary', {
          count: Math.max(1, Math.ceil((block.content || '').trim().split(/\s+/).filter(Boolean).length / 200)),
          defaultValue: `READING TIME: ~${Math.max(1, Math.ceil((block.content || '').trim().split(/\s+/).filter(Boolean).length / 200))}m`,
        }),
        icon: IconBookOpen,
        onSelect: async () => {
          const words = (block.content || '').trim().split(/\s+/).filter(Boolean).length;
          const readMins = Math.max(1, Math.ceil(words / 200));
          const nextMeta = readBlockMeta();
          nextMeta.readingTime = `${readMins}m`;
          await updateBlock({ ...block, meta: JSON.stringify(nextMeta) });
          closeContextMenu();
        },
      },
      {
        id: 'extract-links',
        label: t('compose.extract_links_summary', {
          count: ((block.content || '').match(/https?:\/\/[^\s)]+/g) || []).length,
          defaultValue: `EXTRACT LINKS (${((block.content || '').match(/https?:\/\/[^\s)]+/g) || []).length})`,
        }),
        icon: IconLink,
        onSelect: async () => {
          const urls = (block.content || '').match(/https?:\/\/[^\s)]+/g);
          if (urls && urls.length > 0) {
            pushUndo();
            await insertGeneratedBlocks(
              urls.map((url) => ({
                blockType: 'link',
                content: url,
                width: getDefaultComposeBlockWidth('link'),
              })),
            );
          }
          closeContextMenu();
        },
      },
    ];

    if ((block.content || '').includes('```')) {
      items.push({
        id: 'extract-code',
        label: t('actions.extract_code', 'EXTRACT CODE'),
        icon: IconCode2,
        onSelect: async () => {
          const regex = /```([\w-]*)\n([\s\S]*?)```/g;
          const codeBlocks: Array<{ blockType: string; content: string }> = [];
          let match: RegExpExecArray | null;
          while ((match = regex.exec(block.content || '')) !== null) {
            codeBlocks.push({
              blockType: 'code',
              content: match[2].trim(),
            });
          }
          if (codeBlocks.length > 0) {
            pushUndo();
            await insertGeneratedBlocks(codeBlocks);
          }
          closeContextMenu();
        },
      });
    }

    if (block.block_type === 'text') {
      items.push({
        id: 'flatten',
        label: t('compose.flatten_markdown', 'FLATTEN (STRIP MD)'),
        icon: IconMinus,
        onSelect: async () => {
          const flat = (block.content || '')
            .replace(/(\*\*|__)(.*?)\1/g, '$2')
            .replace(/(\*|_)(.*?)\1/g, '$2')
            .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
            .replace(/^#{1,6}\s+/gm, '')
            .replace(/^>\s+/gm, '')
            .replace(/~~(.*?)~~/g, '$1')
            .trim();
          await updateBlock({ ...block, content: flat });
          closeContextMenu();
        },
      });
    }

    return items;
  }, [
    block,
    canAnalyzeText,
    closeContextMenu,
    insertGeneratedBlocks,
    pushUndo,
    readBlockMeta,
    t,
    updateBlock,
  ]);

  const textEncodeMenuItems = useMemo<ComposeBlockMenuItem[]>(() => {
    if (!canAnalyzeText) {
      return [];
    }

    return ([
      [t('compose.text_tools.uppercase', 'UPPERCASE'), (s: string) => s.toUpperCase()],
      [t('compose.text_tools.lowercase', 'lowercase'), (s: string) => s.toLowerCase()],
      [t('compose.text_tools.title_case', 'Title Case'), (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase())],
      [t('compose.text_tools.trim', 'Trim'), (s: string) => s.split('\n').map((line) => line.trim()).join('\n')],
      [t('compose.text_tools.sort_lines', 'Sort Lines'), (s: string) => s.split('\n').sort().join('\n')],
      [t('compose.text_tools.dedup_lines', 'Dedup Lines'), (s: string) => [...new Set(s.split('\n'))].join('\n')],
      [t('compose.text_tools.base64_encode', 'Base64 Enc'), (s: string) => btoa(unescape(encodeURIComponent(s)))],
      [t('compose.text_tools.base64_decode', 'Base64 Dec'), (s: string) => { try { return decodeURIComponent(escape(atob(s))); } catch { return s; } }],
      [t('compose.text_tools.url_encode', 'URL Encode'), (s: string) => encodeURIComponent(s)],
      [t('compose.text_tools.url_decode', 'URL Decode'), (s: string) => { try { return decodeURIComponent(s); } catch { return s; } }],
    ] as [string, (value: string) => string][]).map(([label, transform]) => ({
      id: label,
      label,
      icon: IconType,
      onSelect: () => handleApplyContentTransform(transform),
    }));
  }, [canAnalyzeText, handleApplyContentTransform, t]);

  const codeMenuItems = useMemo<ComposeBlockMenuItem[]>(() => {
    if (block.block_type !== 'code') {
      return [];
    }

    return [
      {
        id: 'toggle-line-numbers',
        label: t('actions.toggle_line_numbers', 'TOGGLE LINE NUMBERS'),
        icon: IconCode2,
        onSelect: async () => {
          const nextMeta = readBlockMeta();
          nextMeta.showLineNumbers = nextMeta.showLineNumbers === false;
          await updateBlock({ ...block, meta: JSON.stringify(nextMeta) });
          closeContextMenu();
        },
      },
      {
        id: 'toggle-word-wrap',
        label: t('actions.toggle_word_wrap', 'TOGGLE WORD WRAP'),
        icon: IconCode2,
        onSelect: async () => {
          const nextMeta = readBlockMeta();
          nextMeta.wordWrap = !nextMeta.wordWrap;
          await updateBlock({ ...block, meta: JSON.stringify(nextMeta) });
          closeContextMenu();
        },
      },
      {
        id: 'format-json',
        label: t('actions.format_json', 'FORMAT JSON'),
        icon: IconCode2,
        onSelect: async () => {
          try {
            const parsed = JSON.parse(block.content || '');
            await updateBlock({ ...block, content: JSON.stringify(parsed, null, 2) });
          } catch {
            // ignore invalid json and close the menu
          }
          closeContextMenu();
        },
      },
      {
        id: 'minify-json',
        label: t('actions.minify_json', 'MINIFY JSON'),
        icon: IconCode2,
        onSelect: async () => {
          try {
            const parsed = JSON.parse(block.content || '');
            await updateBlock({ ...block, content: JSON.stringify(parsed) });
          } catch {
            // ignore invalid json and close the menu
          }
          closeContextMenu();
        },
      },
    ];
  }, [block, closeContextMenu, readBlockMeta, t, updateBlock]);

  const tableMenuItems = useMemo<ComposeBlockMenuItem[]>(() => {
    const items: ComposeBlockMenuItem[] = [];

    if (canConvertToTable) {
      items.push({
        id: 'table-from-text',
        label: t('compose.convert_to_table', 'AS TABLE'),
        icon: IconTable,
        onSelect: async () => {
          useComposeStore.getState().pushUndo();
          await updateBlock({ ...block, block_type: 'table' });
          closeContextMenu();
        },
      });
    }

    if (canManageTable) {
      items.push(
        {
          id: 'table-to-text',
          label: t('compose.convert_to_csv_text', 'AS CSV TEXT'),
          icon: IconType,
          onSelect: async () => {
            useComposeStore.getState().pushUndo();
            await updateBlock({ ...block, block_type: 'text' });
            closeContextMenu();
          },
        },
        {
          id: 'table-export-csv',
          label: t('actions.export_csv', 'EXPORT CSV'),
          icon: IconExternalLink,
          onSelect: () => {
            const blob = new Blob([block.content || ''], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = `table-${block.id.slice(0, 6)}.csv`;
            anchor.click();
            URL.revokeObjectURL(url);
            closeContextMenu();
          },
        },
        {
          id: 'table-import-csv',
          label: t('actions.import_csv', 'IMPORT CSV'),
          icon: IconExternalLink,
          onSelect: () => {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = '.csv,.tsv,.txt';
            input.onchange = () => {
              const file = input.files?.[0];
              if (!file) {
                return;
              }

              const reader = new FileReader();
              reader.onload = () => {
                const csv = reader.result as string;
                if (!csv.trim()) {
                  return;
                }

                useComposeStore.getState().pushUndo();
                void updateBlock({ ...block, content: csv.trim() });
              };
              reader.readAsText(file);
            };
            input.click();
            closeContextMenu();
          },
        },
      );
    }

    return items;
  }, [block, canConvertToTable, canManageTable, closeContextMenu, t, updateBlock]);

  const aiMenuItems = useMemo<ComposeBlockMenuItem[]>(() => {
    if (aiReadiness.mode === 'no_ai') {
      return [];
    }

    return [
      ...COMPOSE_BLOCK_AI_ACTIONS.map((action) => ({
        id: action.id,
        label: t(action.labelKey, action.defaultLabel),
        icon: IconSparkles,
        disabled: aiLoading || !canUseComposeAi,
        onSelect: () => handleAiTransform(action.id),
      })),
      {
        id: 'translate',
        label: t('compose.ai_actions.translate', 'TRANSLATE'),
        icon: IconLink,
        disabled: aiLoading || !canUseComposeAi,
        view: 'translate' as const,
      },
    ];
  }, [aiLoading, aiReadiness.mode, canUseComposeAi, handleAiTransform, t]);

  const translateMenuItems = useMemo<ComposeBlockMenuItem[]>(() => {
    if (aiReadiness.mode === 'no_ai') {
      return [];
    }

    return TRANSLATE_LANGUAGES.map((lang) => ({
      id: lang.code,
      label: `${lang.flag} ${t(lang.labelKey, lang.defaultLabel)}`,
      icon: IconLink,
      disabled: aiLoading || !canUseComposeAi,
      onSelect: () => handleAiTransform(`translate:${lang.code}`),
    }));
  }, [aiLoading, aiReadiness.mode, canUseComposeAi, handleAiTransform, t]);

  const rootMenuItems = useMemo<ComposeBlockMenuItem[]>(() => {
    const items: ComposeBlockMenuItem[] = [
      {
        id: 'duplicate',
        label: t('actions.duplicate', 'DUPLICATE'),
        icon: IconCopy,
        onSelect: handleDuplicate,
      },
    ];

    if (structureMenuItems.length > 0) {
      items.push({
        id: 'structure',
        label: t('compose.menu.structure', 'STRUCTURE'),
        icon: IconSplit,
        view: 'structure',
      });
    }

    if (analyzeMenuItems.length > 0) {
      items.push({
        id: 'analyze',
        label: t('compose.menu.analyze', 'ANALYZE'),
        icon: IconStats,
        view: 'analyze',
      });
    }

    if (aiMenuItems.length > 0) {
      items.push({
        id: 'ai',
        label: t('labels.ai', 'AI'),
        icon: IconSparkles,
        view: 'ai',
      });
    }

    if (textEncodeMenuItems.length > 0) {
      items.push({
        id: 'text-encode',
        label: t('compose.text_encode_tools', 'TEXT / ENCODE'),
        icon: IconType,
        view: 'text-encode',
      });
    }

    if (codeMenuItems.length > 0) {
      items.push({
        id: 'code',
        label: t('compose.block_types.code'),
        icon: IconCode2,
        view: 'code',
      });
    }

    if (tableMenuItems.length > 0) {
      items.push({
        id: 'table',
        label: t('compose.block_types.table'),
        icon: IconTable,
        view: 'table',
      });
    }

    items.push({
      id: 'delete',
      label: t('compose.delete_block'),
      icon: IconDelete,
      danger: true,
      onSelect: handleDeleteFromMenu,
    });

    return items;
  }, [
    aiMenuItems.length,
    analyzeMenuItems.length,
    codeMenuItems.length,
    handleDeleteFromMenu,
    handleDuplicate,
    structureMenuItems.length,
    t,
    tableMenuItems.length,
    textEncodeMenuItems.length,
  ]);

  const currentMenuItems = useMemo(() => {
    switch (contextMenuView) {
      case 'structure':
        return structureMenuItems;
      case 'analyze':
        return analyzeMenuItems;
      case 'ai':
        return aiMenuItems;
      case 'translate':
        return translateMenuItems;
      case 'text-encode':
        return textEncodeMenuItems;
      case 'code':
        return codeMenuItems;
      case 'table':
        return tableMenuItems;
      default:
        return rootMenuItems;
    }
  }, [
    aiMenuItems,
    analyzeMenuItems,
    codeMenuItems,
    contextMenuView,
    rootMenuItems,
    structureMenuItems,
    tableMenuItems,
    textEncodeMenuItems,
    translateMenuItems,
  ]);

  const currentMenuTitle = useMemo(() => {
    switch (contextMenuView) {
      case 'structure':
        return t('compose.menu.structure', 'STRUCTURE');
      case 'analyze':
        return t('compose.menu.analyze', 'ANALYZE');
      case 'ai':
        return t('labels.ai', 'AI');
      case 'translate':
        return t('compose.ai_actions.translate', 'TRANSLATE');
      case 'text-encode':
        return t('compose.text_encode_tools', 'TEXT / ENCODE');
      case 'code':
        return t('compose.block_types.code');
      case 'table':
        return t('compose.block_types.table');
      default:
        return typeLabel;
    }
  }, [contextMenuView, t, typeLabel]);

  const handleContextMenuItem = useCallback((item: ComposeBlockMenuItem) => {
    if (item.view) {
      setContextMenuView(item.view);
      return;
    }

    if (item.onSelect) {
      void item.onSelect();
    }
  }, []);

  // ── Context menu portal (rendered at body level to escape CSS transform) ──
  const contextMenuEl = showContextMenu && contextMenuPosition
    ? createPortal(
      <div
        ref={contextMenuRef}
        className="cn-compose-block-menu"
        style={{
          position: 'fixed',
          left: contextMenuPosition.x,
          top: contextMenuPosition.y,
          zIndex: 10000,
        }}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="cn-compose-block-menu__header">
          {contextMenuView !== 'root' ? (
            <button
              className="cn-compose-block-menu__back"
              onClick={() => setContextMenuView('root')}
              type="button"
            >
              <IconArrowLeft size={12} />
              <span>{t('compose.back_to_list')}</span>
            </button>
          ) : (
            <span className="cn-compose-block-menu__title">{typeLabel}</span>
          )}
          {contextMenuView !== 'root' && (
            <span className="cn-compose-block-menu__title">{currentMenuTitle}</span>
          )}
        </div>

        {contextMenuView === 'ai' && (
          <div className="cn-compose-block-menu__notice">
            <span className="cn-compose-block-menu__notice-label">
              <IconSparkles size={11} />
              <span>{aiStatus.badge}</span>
            </span>
            {!canUseComposeAi && aiStatus.actionKey && (
              <button
                className="cn-compose-block-menu__notice-action"
                onClick={() => {
                  navigateToAiSetup();
                  closeContextMenu();
                }}
                type="button"
              >
                {t(aiStatus.actionKey)}
              </button>
            )}
          </div>
        )}

        <div className="cn-compose-block-menu__body">
          {currentMenuItems.map((item) => {
            const ItemIcon = item.icon;
            return (
              <button
                key={item.id}
                className={`cn-compose-block-menu__btn${item.danger ? ' cn-compose-block-menu__btn--danger' : ''}`}
                disabled={item.disabled}
                onClick={() => handleContextMenuItem(item)}
                type="button"
              >
                {ItemIcon && <ItemIcon size={12} />}
                <span className="cn-compose-block-menu__btn-label">{item.label}</span>
                {item.view && <IconChevronRight size={12} className="cn-compose-block-menu__btn-arrow" />}
              </button>
            );
          })}
        </div>
      </div>,
      document.body,
    )
    : null;

  // ── Render: separator ───────────────────────
  if (block.block_type === 'separator') {
    return (
      <div
        ref={blockRef}
        id={`compose-block-${block.id}`}
        className={className}
        style={{ width: block.width || 220 }}
        onMouseDown={handleMouseDown}
        onContextMenu={handleContextMenu}
        onClick={(e) => { e.stopPropagation(); selectBlock(block.id); }}
        >
          <div className="cn-compose-block-visual">
            <div className="cn-compose-block__separator-line" />
            {isSelected && (
              <button
                className="cn-compose-block__menu-btn"
                onClick={handleOpenContextMenuFromButton}
                title={t('common.more', 'MORE')}
                type="button"
              >
                <IconMenu size={12} />
              </button>
            )}
          </div>
        <div className="cn-compose-block__resize-handle cn-compose-block__resize-handle--list" onMouseDown={handleResizeStart} />
        {contextMenuEl}
      </div>
    );
  }

  // ── Render: normal block ────────────────────
  return (
    <div
      ref={blockRef}
      id={`compose-block-${block.id}`}
      className={className}
      style={{
        width: block.width || 220,
        minHeight: block.height || 120,
      }}
      onMouseDown={handleMouseDown}
      onMouseEnter={handleClipDragEnter}
      onMouseLeave={handleClipDragLeave}
      onMouseUp={() => { void handleExternalClipDrop(); }}
      onDoubleClick={handleDoubleClick}
      onContextMenu={handleContextMenu}
    >
      <div className="cn-compose-block-visual">
        {/* Header */}
        <div className="cn-compose-block__header">
          <IconGripVertical size={12} className="cn-compose-block__grip" />
          <TypeIcon size={12} className="cn-compose-block__type-icon" />
          <span className="cn-compose-block__type-badge">{typeLabel}</span>
          {/* Status indicators: modified / linked / saved */}
          {(() => {
            const isLinked = !!block.source_clip_id;
            const isModified = block.updated_at !== block.created_at;
            const statusClass = isLinked
              ? ' cn-compose-block__status-dot--linked'
              : isModified
                ? ' cn-compose-block__status-dot--modified'
                : '';
            const statusTitle = isLinked
              ? t('compose.status.linked', 'Linked')
              : isModified
                ? t('compose.status.modified', 'Modified')
                : t('compose.status.saved', 'Saved');
            return <span className={`cn-compose-block__status-dot${statusClass}`} title={statusTitle} />;
          })()}
          {/* Source tracking badge + side card */}
          {block.source_clip_id && (
            <span
              className="cn-compose-block__source-badge"
              title={`Clip: ${block.source_clip_id.slice(0, 8)}`}
              onMouseEnter={() => setShowSideCard(true)}
              onMouseLeave={() => setShowSideCard(false)}
            >
              <IconLink size={9} />
              <span>{t("labels.clip", "CLIP")}</span>
              {/* Side card popup */}
              {showSideCard && (
                <div className="cn-compose-block__side-card">
                  <span className="cn-compose-block__side-card-title">{t("labels.source_clip", "SOURCE CLIP")}</span>
                  <span className="cn-compose-block__side-card-id">{block.source_clip_id.slice(0, 12)}...</span>
                  <span className="cn-compose-block__side-card-content">{(block.content || '').slice(0, 80)}{(block.content || '').length > 80 ? '...' : ''}</span>
                </div>
              )}
            </span>
          )}
          {/* Pinned clips badge + side cards */}
          {(() => {
            let pinnedIds: string[] = [];
            try { pinnedIds = JSON.parse(block.pinned_clip_ids || '[]'); } catch { /* */ }
            if (pinnedIds.length === 0) return null;
            return (
              <span
                className="cn-compose-block__pinned-badge"
                onMouseEnter={() => setShowPinnedCards(true)}
                onMouseLeave={() => setShowPinnedCards(false)}
              >
                <IconPin size={10} />
                <span>{pinnedIds.length}</span>
                {showPinnedCards && (
                  <div className="cn-compose-block__side-card cn-compose-block__side-card--pinned">
                    <span className="cn-compose-block__side-card-title">{t("labels.pinned_clips", "PINNED CLIPS")}</span>
                    {pinnedIds.map((cid) => (
                      <div key={cid} className="cn-compose-block__pinned-item">
                        <span className="cn-compose-block__side-card-id">{cid.slice(0, 12)}...</span>
                        <button
                          className="cn-compose-block__pinned-unpin"
                          onClick={(e) => {
                            e.stopPropagation();
                            const next = pinnedIds.filter((id) => id !== cid);
                            updateBlock({ ...block, pinned_clip_ids: next.length > 0 ? JSON.stringify(next) : null });
                          }}
                          title={t("actions.unpin", "Unpin")}
                        >
                          <IconClose size={10} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </span>
            );
          })()}
            <div className="cn-compose-block__header-spacer" />
            <button
              className="cn-compose-block__expand-btn"
              onClick={(e) => { e.stopPropagation(); setShowExpanded(true); }}
              title={t('tooltips.expand')}
              type="button"
            >
              <IconMaximize2 size={11} />
            </button>
            <button
              className="cn-compose-block__menu-btn"
              onClick={handleOpenContextMenuFromButton}
              title={t('common.more', 'MORE')}
              type="button"
            >
              <IconMenu size={12} />
            </button>
          </div>

        {/* Block Expander */}
        {showExpanded && (
          <BlockEditor block={block} onClose={() => setShowExpanded(false)} />
        )}

        {/* Content */}
        <div className={`cn-compose-block__content${block.block_type === 'code' ? ' cn-compose-block__content--code' : ''}${block.block_type === 'heading' ? ' cn-compose-block__content--heading' : ''}${block.block_type === 'image' ? ' cn-compose-block__content--image' : ''}${block.block_type === 'media' ? ' cn-compose-block__content--media' : ''}${block.block_type === 'callout' ? ' cn-compose-block__content--callout' : ''}${block.block_type === 'link' ? ' cn-compose-block__content--link' : ''}${block.block_type === 'table' ? ' cn-compose-block__content--table' : ''}`}>
          {isClipSlot && !isEditing ? (
            <div className="cn-compose-block__clip-slot">
              <span className="cn-compose-block__clip-slot-title">{t('labels.clip', 'CLIP')}</span>
              <span className="cn-compose-block__clip-slot-hint">{t('compose.drop_clip_here', 'DROP CLIP HERE')}</span>
            </div>
          ) : block.block_type === 'image' ? (
            imageSrc ? (
              <img className="cn-compose-block__image" src={imageSrc} alt="" />
            ) : (
              <span className="cn-compose-block__text">{t('status.loading', 'LOADING...')}</span>
            )
          ) : block.block_type === 'media' ? (
            <div className="cn-compose-block__media">
              {imageSrc ? (
                <img className="cn-compose-block__media-image" src={imageSrc} alt="" />
              ) : (
                <div className="cn-compose-block__media-placeholder">
                  <IconImageIcon size={18} />
                  <span className="cn-compose-block__media-placeholder-title">
                    {t('compose.block_types.image')}
                  </span>
                  <span className="cn-compose-block__media-placeholder-hint">
                    {t('compose.drop_clip_here')}
                  </span>
                </div>
              )}
              {mediaCaption ? (
                <span className="cn-compose-block__media-caption">{mediaCaption}</span>
              ) : null}
              <span className={`cn-compose-block__media-note${mediaTextPreview ? '' : ' cn-compose-block__media-note--empty'}`}>
                {mediaTextPreview
                  ? (mediaTextPreview.length > 220 ? `${mediaTextPreview.slice(0, 220)}...` : mediaTextPreview)
                  : t('compose.type_here')}
              </span>
            </div>
          ) : block.block_type === 'code' && !isEditing ? (
            /* ── Code block: syntax highlighting ── */
            <div className="cn-compose-block__code-wrap">
              {(() => {
                let meta: any = {};
                try { meta = JSON.parse(block.meta || '{}'); } catch { /* */ }

                return (
                  <CodeHighlight
                    code={block.content || ''}
                    language={meta.language || ''}
                    showLineNumbers={meta.showLineNumbers !== false}
                    wordWrap={meta.wordWrap === true}
                    showLanguageSelector={true}
                    onLanguageChange={(newLang) => {
                      meta.language = newLang;
                      updateBlock({ ...block, meta: JSON.stringify(meta) });
                    }}
                  />
                );
              })()}
            </div>
          ) : block.block_type === 'callout' && !isEditing ? (
            /* ── Callout block ── */
            (() => {
              let calloutType = 'IconInfo';
              try { calloutType = block.meta ? JSON.parse(block.meta).calloutType || 'IconInfo' : 'IconInfo'; } catch { /* */ }
              const calloutIcons: Record<string, typeof IconInfo> = { IconInfo: IconInfo, warning: IconWarning, tip: IconLight, note: IconBookOpen, error: IconAlertCircle };
              const CalloutIcon = calloutIcons[calloutType] || IconInfo;
              return (
                <div className={`cn-compose-block__callout cn-compose-block__callout--${calloutType}`}>
                  <CalloutIcon size={14} className="cn-compose-block__callout-icon" />
                  <span className="cn-compose-block__callout-type">{calloutType.toUpperCase()}</span>
                  <span className="cn-compose-block__callout-text">{block.content || t('compose.type_here')}</span>
                </div>
              );
            })()
          ) : block.block_type === 'link' && !isEditing ? (
            /* ── Link block with OG preview ── */
            <div className="cn-compose-block__link-card">
              {linkPreview ? (
                <>
                  {linkPreview.image && <img className="cn-compose-block__link-img" src={linkPreview.image} alt="" />}
                  <div className="cn-compose-block__link-info">
                    <span className="cn-compose-block__link-title">{linkPreview.title || block.content}</span>
                    {linkPreview.description && <span className="cn-compose-block__link-desc">{linkPreview.description.slice(0, 120)}</span>}
                    <span className="cn-compose-block__link-url">
                      {linkPreview.favicon && <img src={linkPreview.favicon} alt="" width={12} height={12} />}
                      <IconExternalLink size={10} />
                      {block.content?.slice(0, 50)}
                    </span>
                  </div>
                </>
              ) : (
                <span className="cn-compose-block__link-raw">
                  <IconLink size={12} />
                  {block.content || t('compose.type_here')}
                </span>
              )}
            </div>
          ) : block.block_type === 'table' && !isEditing ? (
            /* ── Table block ── */
            (() => {
              const content = block.content || '';
              const rows = content.split('\n').filter(Boolean);
              if (rows.length === 0) return <span className="cn-compose-block__text">{t('compose.type_here')}</span>;
              const cells = rows.map((r: string) => r.split('\t').length > 1 ? r.split('\t') : r.split(','));
              return (
                <table className="cn-compose-block__table">
                  <thead><tr>{cells[0].map((c: string, i: number) => <th key={i}>{c.trim()}</th>)}</tr></thead>
                  <tbody>{cells.slice(1).map((row: string[], ri: number) => <tr key={ri}>{row.map((c: string, ci: number) => <td key={ci}>{c.trim()}</td>)}</tr>)}</tbody>
                </table>
              );
            })()
          ) : block.block_type === 'equation' && !isEditing ? (
            /* ── Equation block (KaTeX) ── */
            (() => {
              try {
                const html = katex.renderToString(block.content || 'E = mc^2', { throwOnError: false, displayMode: true });
                return <div className="cn-compose-block__equation" dangerouslySetInnerHTML={{ __html: html }} />;
              } catch {
                return <span className="cn-compose-block__text">{block.content || 'E = mc^2'}</span>;
              }
            })()
          ) : block.block_type === 'chart' && !isEditing ? (
            /* ── Chart block (simple SVG) ── */
            (() => {
              let chartType = 'bar';
              let labels: string[] = [];
              let values: number[] = [];
              try {
                const meta = JSON.parse(block.meta || '{}');
                chartType = meta.chartType || 'bar';
                labels = meta.labels || [];
                values = meta.values || [];
              } catch { /* */ }
              if (values.length === 0) {
                // Parse from content: "Label,Value" per line
                const lines = (block.content || 'A,10\nB,20\nC,15').split('\n').filter(Boolean);
                lines.forEach((line) => {
                  const [l, v] = line.split(',');
                  if (l && v) { labels.push(l.trim()); values.push(parseFloat(v) || 0); }
                });
              }
              const max = Math.max(...values, 1);
              const colors = ['var(--accent-1)', 'var(--accent-2, var(--text-secondary))', 'var(--text-muted)', 'var(--border)'];
              if (chartType === 'pie') {
                // Simple pie chart
                const total = values.reduce((a, b) => a + b, 0) || 1;
                let acc = 0;
                const slices = values.map((v, i) => {
                  const start = acc / total * 360;
                  acc += v;
                  const end = acc / total * 360;
                  const largeArc = (end - start) > 180 ? 1 : 0;
                  const sr = start * Math.PI / 180; const er = end * Math.PI / 180;
                  const x1 = 50 + 40 * Math.cos(sr); const y1 = 50 + 40 * Math.sin(sr);
                  const x2 = 50 + 40 * Math.cos(er); const y2 = 50 + 40 * Math.sin(er);
                  return <path key={i} d={`M50,50 L${x1},${y1} A40,40 0 ${largeArc},1 ${x2},${y2} Z`} fill={colors[i % colors.length]} />;
                });
                return <svg viewBox="0 0 100 100" width="100%" height="100" className="cn-compose-block__chart">{slices}</svg>;
              }
              // Bar chart (default)
              const barW = Math.max(8, 150 / values.length);
              return (
                <svg viewBox={`0 0 ${values.length * (barW + 4)} 80`} width="100%" height="80" className="cn-compose-block__chart">
                  {values.map((v, i) => (
                    <g key={i}>
                      <rect x={i * (barW + 4)} y={80 - (v / max) * 70} width={barW} height={(v / max) * 70} fill={colors[i % colors.length]} rx={2} />
                      <text x={i * (barW + 4) + barW / 2} y={78} fontSize="6" textAnchor="middle" fill="var(--text-muted)">{labels[i] || ''}</text>
                    </g>
                  ))}
                </svg>
              );
            })()
          ) : isEditing ? (
            <textarea
              ref={editRef}
              className="cn-compose-block__editor"
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              onBlur={handleEditBlur}
              onKeyDown={handleEditKeyDown}
              placeholder={t('compose.type_here')}
            />
          ) : (
            <span className="cn-compose-block__text">
              {block.content
                ? (block.content.length > 300 ? block.content.slice(0, 300) + '...' : block.content)
                : t('compose.type_here')}
            </span>
          )}
        </div>
      </div>

      <div className="cn-compose-block__resize-handle cn-compose-block__resize-handle--list" onMouseDown={handleResizeStart} />
      {contextMenuEl}
    </div>
  );
}
