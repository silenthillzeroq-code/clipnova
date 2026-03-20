// ComposeBlock.tsx — Block on canvas with drag, resize, inline edit
import { useCallback, useRef, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import {
  IconClose, IconGripVertical, IconInfo, IconHeading1, IconMinus, IconDelete,
  IconCode2, IconLink, IconImageIcon, IconType, IconWarning, IconTable, IconMaximize2,
  IconLight, IconBookOpen, IconAlertCircle, IconExternalLink,
  IconSparkles, IconSplit, IconSigma, IconStats,
} from '../common/BrutalIcons';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { getAiReadiness } from '../../lib/aiCapabilities';
import type { AiConfig, ComposeBlock as ComposeBlockType } from '../../lib/types';
import { COMPOSE_BLOCK_AI_ACTIONS } from '../../lib/composeAiActions';
import { useComposeStore } from '../../store/composeStore';
import { BlockEditor } from './BlockEditor';
import { CodeHighlight } from './CodeHighlight';
import './ComposeBlock.css';
import './CodeHighlight.css';


interface ComposeBlockProps {
  block: ComposeBlockType;
  listMode?: boolean;
}

const TYPE_ICONS: Record<string, typeof IconType> = {
  text: IconType,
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

export function ComposeBlock({ block, listMode }: ComposeBlockProps) {
  const { t } = useTranslation();

  const selectedBlockId = useComposeStore((s) => s.selectedBlockId);
  const connectMode = useComposeStore((s) => s.connectMode);
  const connectFromId = useComposeStore((s) => s.connectFromId);
  const snapToGrid = useComposeStore((s) => s.snapToGrid);
  const selectBlock = useComposeStore((s) => s.selectBlock);
  const updateBlock = useComposeStore((s) => s.updateBlock);
  const updateBlockPosition = useComposeStore((s) => s.updateBlockPosition);
  const deleteBlock = useComposeStore((s) => s.deleteBlock);
  const handleBlockClickForConnect = useComposeStore((s) => s.handleBlockClickForConnect);

  const blockRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ startX: number; startY: number; blockX: number; blockY: number } | null>(null);
  const groupInitRef = useRef<{ id: string; x: number; y: number }[] | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState(block.content || '');
  const [showContextMenu, setShowContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [showExpanded, setShowExpanded] = useState(false);
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [linkPreview, setLinkPreview] = useState<{ title?: string; description?: string; image?: string; favicon?: string } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiConfig, setAiConfig] = useState<AiConfig | null>(null);
  const [showSideCard, setShowSideCard] = useState(false);
  const [showPinnedCards, setShowPinnedCards] = useState(false);
  const editRef = useRef<HTMLTextAreaElement>(null);

  const isSelected = selectedBlockId === block.id;
  const isConnectFrom = connectFromId === block.id;
  const TypeIcon = TYPE_ICONS[block.block_type] || IconType;
  const aiReadiness = getAiReadiness(aiConfig);

  // Listen for expand trigger from keyboard shortcut (Enter key)
  const expandBlockId = useComposeStore((s) => s.expandBlockId);
  const setExpandBlockId = useComposeStore((s) => s.setExpandBlockId);
  useEffect(() => {
    if (expandBlockId === block.id) {
      setShowExpanded(true);
      setExpandBlockId(null);
    }
  }, [expandBlockId, block.id, setExpandBlockId]);

  // Get current zoom from store for drag compensation
  const zoom = useComposeStore((s) => s.zoom);

  // ── Sync edit content when block changes ────
  useEffect(() => {
    if (!isEditing) {
      setEditContent(block.content || '');
    }
  }, [block.content, isEditing]);

  // ── Load image thumbnail for image blocks ───
  useEffect(() => {
    if (block.block_type !== 'image') return;
    const clipId = block.source_clip_id;
    if (!clipId) return;
    let cancelled = false;
    (async () => {
      try {
        const src = await invoke<string>('get_image_thumbnail', { id: clipId });
        if (!cancelled) setImageSrc(src);
      } catch (e) {
        console.error('[ComposeBlock] image load failed:', e);
      }
    })();
    return () => { cancelled = true; };
  }, [block.block_type, block.source_clip_id]);

  useEffect(() => {
    let cancelled = false;
    invoke<AiConfig>('load_ai_config', {})
      .then((config) => {
        if (!cancelled) {
          setAiConfig(config);
        }
      })
      .catch((error) => {
        console.error('[ComposeBlock] load_ai_config failed:', error);
        if (!cancelled) {
          setAiConfig(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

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

  // ── Snap helper ─────────────────────────────
  const snap = useCallback(
    (val: number) => (snapToGrid ? Math.round(val / 24) * 24 : val),
    [snapToGrid],
  );

  // ── Drag (zoom-aware) ───────────────────────
  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (listMode) return;
      if (connectMode) {
        handleBlockClickForConnect(block.id);
        e.stopPropagation();
        return;
      }
      if (isEditing) return;

      e.preventDefault();
      e.stopPropagation();
      selectBlock(block.id);

      dragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        blockX: block.x,
        blockY: block.y,
      };

      const handleMouseMove = (me: MouseEvent) => {
        if (!dragRef.current) return;
        // Divide by zoom to compensate for the CSS transform scale
        const dx = (me.clientX - dragRef.current.startX) / zoom;
        const dy = (me.clientY - dragRef.current.startY) / zoom;
        const newX = snap(dragRef.current.blockX + dx);
        const newY = snap(dragRef.current.blockY + dy);

        updateBlockPosition(block.id, newX, newY);

        // Move all group siblings by the same delta
        if (block.group_id) {
          const actualDx = newX - dragRef.current.blockX;
          const actualDy = newY - dragRef.current.blockY;
          const siblings = useComposeStore.getState().blocks.filter(
            (b) => b.group_id === block.group_id && b.id !== block.id,
          );
          // Store initial positions of all siblings on first move
          if (!groupInitRef.current && siblings.length > 0) {
            groupInitRef.current = siblings.map((s) => ({ id: s.id, x: s.x, y: s.y }));
          }
          if (groupInitRef.current) {
            for (const init of groupInitRef.current) {
              updateBlockPosition(init.id, init.x + actualDx, init.y + actualDy);
            }
          }
        }
      };

      const handleMouseUp = (me: MouseEvent) => {
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);

        if (dragRef.current) {
          const store = useComposeStore.getState();
          const current = store.blocks.find((b) => b.id === block.id);

          if (current) {
            // Check for merge if Shift is held
            if (me.shiftKey) {
              const target = store.blocks.find((b) => {
                if (b.id === block.id) return false;
                const bW = b.width || 220;
                const bH = b.height || 120;
                const cW = current.width || 220;
                const cH = current.height || 120;

                return (
                  current.x < b.x + bW &&
                  current.x + cW > b.x &&
                  current.y < b.y + bH &&
                  current.y + cH > b.y
                );
              });

              if (target) {
                store.mergeBlocks(block.id, target.id);
                dragRef.current = null;
                return;
              }
            }

            // Check for group if Alt is held
            if (me.altKey) {
              const target = store.blocks.find((b) => {
                if (b.id === block.id) return false;
                const bW = b.width || 220;
                const bH = b.height || 120;
                const cW = current.width || 220;
                const cH = current.height || 120;

                return (
                  current.x < b.x + bW &&
                  current.x + cW > b.x &&
                  current.y < b.y + bH &&
                  current.y + cH > b.y
                );
              });

              if (target) {
                const groupId = target.group_id || current.group_id || `group-${Date.now()}`;
                store.groupBlocks([block.id, target.id], groupId);
                dragRef.current = null;
                return;
              }
            }

            // Normal drop — persist position
            if (current.x !== dragRef.current.blockX || current.y !== dragRef.current.blockY) {
              updateBlock({ ...current });
            }
          }
          dragRef.current = null;
          groupInitRef.current = null;
        }
      };

      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    },
    [block, connectMode, handleBlockClickForConnect, selectBlock, updateBlock, updateBlockPosition, snap, isEditing, listMode],
  );

  // ── Resize ──────────────────────────────────
  const handleResizeStart = useCallback(
    (e: React.MouseEvent) => {
      if (listMode) return;
      e.preventDefault();
      e.stopPropagation();

      const startX = e.clientX;
      const startY = e.clientY;
      const startW = block.width || 220;
      const startH = block.height || 120;

      const handleMove = (me: MouseEvent) => {
        const newW = Math.max(160, startW + (me.clientX - startX));
        const newH = Math.max(60, startH + (me.clientY - startY));
        updateBlock({ ...block, width: Math.round(newW), height: Math.round(newH) });
      };

      const handleUp = () => {
        window.removeEventListener('mousemove', handleMove);
        window.removeEventListener('mouseup', handleUp);
      };

      window.addEventListener('mousemove', handleMove);
      window.addEventListener('mouseup', handleUp);
    },
    [block, updateBlock, listMode],
  );

  // ── Inline editing ──────────────────────────
  const handleDoubleClick = useCallback(
    (e: React.MouseEvent) => {
      if (block.block_type === 'separator') return;
      e.stopPropagation();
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
  const handleDelete = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      deleteBlock(block.id);
    },
    [block.id, deleteBlock],
  );

  // ── Right-click context menu ────────────────
  const addBlock = useComposeStore((s) => s.addBlock);
  const activeDocument = useComposeStore((s) => s.activeDocument);

  const handleContextMenu = useCallback(
    (e: React.MouseEvent) => {
      if (listMode) return;
      e.preventDefault();
      e.stopPropagation();
      selectBlock(block.id);
      setShowContextMenu({ x: e.clientX, y: e.clientY });
    },
    [block.id, selectBlock, listMode],
  );

  const handleDuplicate = useCallback(() => {
    if (!activeDocument) return;
    addBlock(
      activeDocument.id,
      block.block_type,
      block.content,
      block.x + 30,
      block.y + 30,
      block.source_clip_id || undefined,
    );
    setShowContextMenu(null);
  }, [activeDocument, addBlock, block]);

  // Close context menu on outside click
  useEffect(() => {
    if (!showContextMenu) return;
    const handler = () => setShowContextMenu(null);
    window.addEventListener('mousedown', handler);
    return () => window.removeEventListener('mousedown', handler);
  }, [showContextMenu]);

  const typeLabel = t(`compose.block_types.${block.block_type}`, block.block_type.toUpperCase());

  let className = 'cn-compose-block';
  if (isSelected) className += ' cn-compose-block--selected';
  if (isConnectFrom) className += ' cn-compose-block--connect-from';
  if (listMode) className += ' cn-compose-block--list';
  if (block.block_type === 'heading') className += ' cn-compose-block--heading';
  if (block.block_type === 'separator') className += ' cn-compose-block--separator';

  // ── Context menu portal (rendered at body level to escape CSS transform) ──
  const contextMenuEl = showContextMenu
    ? createPortal(
      <div
        className="cn-conn-popup"
        style={{
          position: 'fixed',
          left: showContextMenu.x,
          top: showContextMenu.y,
          zIndex: 10000,
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <span className="cn-conn-popup__title">{typeLabel}</span>
        <div className="cn-conn-popup__divider" />
        <button className="cn-conn-popup__btn" onClick={handleDuplicate}>
          <span>{t("actions.duplicate", "DUPLICATE")}</span>
        </button>
        {/* AI Transform */}
        <div className="cn-conn-popup__divider" />
        <span className="cn-conn-popup__title" style={{ fontSize: '9px', opacity: 0.5 }}>
          <IconSparkles size={10} /> {t('labels.ai', 'AI')}
        </span>
        {COMPOSE_BLOCK_AI_ACTIONS.map((action) => (
          <button
            key={action.id}
            className="cn-conn-popup__btn"
            disabled={aiLoading || !aiReadiness.canUseComposeAi}
            onClick={async () => {
              if (!block.content) return;
              setAiLoading(true);
              try {
                const result = await invoke<string>('compose_ai_transform', { action: action.id, content: block.content });
                updateBlock({ ...block, content: result });
              } catch (e) {
                console.error('[ComposeBlock] AI transform failed:', e);
              }
              setAiLoading(false);
              setShowContextMenu(null);
            }}
          >
            <span>{t(action.labelKey, action.defaultLabel)}</span>
          </button>
        ))}
        {/* Split */}
        {block.block_type === 'text' && block.content && block.content.includes('\n\n') && (
          <>
            <div className="cn-conn-popup__divider" />
            <button className="cn-conn-popup__btn" onClick={() => {
              if (!activeDocument || !block.content) return;
              const paragraphs = block.content.split('\n\n').filter(Boolean);
              if (paragraphs.length < 2) return;
              // First paragraph stays in current block
              updateBlock({ ...block, content: paragraphs[0] });
              // Remaining paragraphs create new blocks
              for (let i = 1; i < paragraphs.length; i++) {
                addBlock(
                  activeDocument.id,
                  block.block_type,
                  paragraphs[i],
                  block.x,
                  block.y + (block.height || 120) * i + 20 * i,
                );
              }
              setShowContextMenu(null);
            }}>
              <IconSplit size={12} />
              <span>{t("actions.split", "SPLIT")}</span>
            </button>
          </>
        )}
        {/* Script tools */}
        {block.content && (block.block_type === 'text' || block.block_type === 'code') && (
          <>
            <div className="cn-conn-popup__divider" />
            <span className="cn-conn-popup__title" style={{ fontSize: '9px', opacity: 0.5 }}>
              {t('sections.tools', 'TOOLS')}
            </span>
            <button className="cn-conn-popup__btn" onClick={() => {
              const words = (block.content || '').trim().split(/\s+/).filter(Boolean).length;
              const readMins = Math.max(1, Math.ceil(words / 200));
              const chars = (block.content || '').length;
              updateBlock({ ...block, meta: JSON.stringify({ words, readMins, chars }) });
              setShowContextMenu(null);
            }}>
              <span>
                {t('compose.word_count_summary', {
                  count: (block.content || '').trim().split(/\s+/).filter(Boolean).length,
                  defaultValue: `WORD COUNT: ${(block.content || '').trim().split(/\s+/).filter(Boolean).length}w`,
                })}
              </span>
            </button>
            <button className="cn-conn-popup__btn" onClick={() => {
              const words = (block.content || '').trim().split(/\s+/).filter(Boolean).length;
              const readMins = Math.max(1, Math.ceil(words / 200));
              updateBlock({ ...block, meta: JSON.stringify({ ...JSON.parse(block.meta || '{}'), readingTime: `${readMins}m` }) });
              setShowContextMenu(null);
            }}>
              <span>
                {t('compose.reading_time_summary', {
                  count: Math.max(1, Math.ceil((block.content || '').trim().split(/\s+/).filter(Boolean).length / 200)),
                  defaultValue: `READING TIME: ~${Math.max(1, Math.ceil((block.content || '').trim().split(/\s+/).filter(Boolean).length / 200))}m`,
                })}
              </span>
            </button>
            <button className="cn-conn-popup__btn" onClick={() => {
              const urls = (block.content || '').match(/https?:\/\/[^\s)]+/g);
              if (urls && urls.length > 0 && activeDocument) {
                for (const url of urls) {
                  addBlock(activeDocument.id, 'link', url, block.x + 250, block.y);
                }
              }
              setShowContextMenu(null);
            }}>
              <span>
                {t('compose.extract_links_summary', {
                  count: ((block.content || '').match(/https?:\/\/[^\s)]+/g) || []).length,
                  defaultValue: `EXTRACT LINKS (${((block.content || '').match(/https?:\/\/[^\s)]+/g) || []).length})`,
                })}
              </span>
            </button>
            {/* Extract Code */}
            {block.content && block.content.includes('```') && (
              <button className="cn-conn-popup__btn" onClick={() => {
                if (!activeDocument) return;
                const regex = /```([\w-]*)\n([\s\S]*?)```/g;
                let match;
                let count = 0;
                while ((match = regex.exec(block.content!)) !== null) {
                  const code = match[2].trim();
                  count++;
                  addBlock(
                    activeDocument.id,
                    'code',
                    code,
                    block.x + 250,
                    block.y + (140 * count),
                  );
                }
                setShowContextMenu(null);
              }}>
                <span>{t("actions.extract_code", "EXTRACT CODE")}</span>
              </button>
            )}
            {/* Flatten */}
            {block.block_type === 'text' && (
              <button className="cn-conn-popup__btn" onClick={() => {
                const flat = (block.content || '')
                  .replace(/(\*\*|__)(.*?)\1/g, '$2')
                  .replace(/(\*|_)(.*?)\1/g, '$2')
                  .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
                  .replace(/^#{1,6}\s+/gm, '')
                  .replace(/^>\s+/gm, '')
                  .replace(/~~(.*?)~~/g, '$1')
                  .trim();
                updateBlock({ ...block, content: flat });
                setShowContextMenu(null);
              }}>
                <span>{t('compose.flatten_markdown', 'FLATTEN (STRIP MD)')}</span>
              </button>
            )}
            {/* Code formatters */}
            {block.block_type === 'code' && (
              <>
                <button className="cn-conn-popup__btn" onClick={() => {
                  const m = JSON.parse(block.meta || '{}');
                  m.showLineNumbers = m.showLineNumbers === false ? true : false;
                  updateBlock({ ...block, meta: JSON.stringify(m) });
                  setShowContextMenu(null);
                }}>
                  <span>{t("actions.toggle_line_numbers", "TOGGLE LINE NUMBERS")}</span>
                </button>
                <button className="cn-conn-popup__btn" onClick={() => {
                  const m = JSON.parse(block.meta || '{}');
                  m.wordWrap = !m.wordWrap;
                  updateBlock({ ...block, meta: JSON.stringify(m) });
                  setShowContextMenu(null);
                }}>
                  <span>{t("actions.toggle_word_wrap", "TOGGLE WORD WRAP")}</span>
                </button>
                <button className="cn-conn-popup__btn" onClick={() => {
                  try {
                    const parsed = JSON.parse(block.content || '');
                    updateBlock({ ...block, content: JSON.stringify(parsed, null, 2) });
                  } catch { /* ignore */ }
                  setShowContextMenu(null);
                }}>
                  <span>{t("actions.format_json", "FORMAT JSON")}</span>
                </button>
                <button className="cn-conn-popup__btn" onClick={() => {
                  try {
                    const parsed = JSON.parse(block.content || '');
                    updateBlock({ ...block, content: JSON.stringify(parsed) });
                  } catch { /* ignore */ }
                  setShowContextMenu(null);
                }}>
                  <span>{t("actions.minify_json", "MINIFY JSON")}</span>
                </button>
              </>
            )}
          </>
        )}
        {/* Table CSV conversion */}
        {block.content && block.block_type === 'text' && /[,\t]/.test(block.content) && (
          <button className="cn-conn-popup__btn" onClick={() => {
            useComposeStore.getState().pushUndo();
            updateBlock({ ...block, block_type: 'table' });
            setShowContextMenu(null);
          }}>
            <span>{t('compose.convert_to_table', '→ TABLE')}</span>
          </button>
        )}
        {block.content && block.block_type === 'table' && (
          <>
            <button className="cn-conn-popup__btn" onClick={() => {
              useComposeStore.getState().pushUndo();
              updateBlock({ ...block, block_type: 'text' });
              setShowContextMenu(null);
            }}>
              <span>{t('compose.convert_to_csv_text', '→ CSV TEXT')}</span>
            </button>
            <button className="cn-conn-popup__btn" onClick={() => {
              // Export: download as .csv file
              const blob = new Blob([block.content || ''], { type: 'text/csv;charset=utf-8;' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `table-${block.id.slice(0, 6)}.csv`;
              a.click();
              URL.revokeObjectURL(url);
              setShowContextMenu(null);
            }}>
              <span>{t("actions.export_csv", "EXPORT CSV")}</span>
            </button>
            <button className="cn-conn-popup__btn" onClick={() => {
              // Import: file picker → replace table content
              const input = document.createElement('input');
              input.type = 'file';
              input.accept = '.csv,.tsv,.txt';
              input.onchange = () => {
                const file = input.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                  const csv = reader.result as string;
                  if (csv.trim()) {
                    useComposeStore.getState().pushUndo();
                    updateBlock({ ...block, content: csv.trim() });
                  }
                };
                reader.readAsText(file);
              };
              input.click();
              setShowContextMenu(null);
            }}>
              <span>{t("actions.import_csv", "IMPORT CSV")}</span>
            </button>
          </>
        )}
        {/* Pin as Footnote */}
        {block.content && block.source_clip_id && (
          <button className="cn-conn-popup__btn" onClick={() => {
            const meta = JSON.parse(block.meta || '{}');
            meta.footnote = true;
            meta.footnoteRef = `[${block.sort_order + 1}]`;
            updateBlock({ ...block, meta: JSON.stringify(meta) });
            setShowContextMenu(null);
          }}>
            <span>{t("actions.pin_as_footnote", "PIN AS FOOTNOTE")}</span>
          </button>
        )}
        {/* Text & Encode tools */}
        {block.content && (block.block_type === 'text' || block.block_type === 'code') && (
          <>
            <div className="cn-conn-popup__divider" />
            <span className="cn-conn-popup__title" style={{ fontSize: '9px', opacity: 0.5 }}>
              {t('compose.text_encode_tools', 'TEXT / ENCODE')}
            </span>
            {([
              [t('compose.text_tools.uppercase', 'UPPERCASE'), (s: string) => s.toUpperCase()],
              [t('compose.text_tools.lowercase', 'lowercase'), (s: string) => s.toLowerCase()],
              [t('compose.text_tools.title_case', 'Title Case'), (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase())],
              [t('compose.text_tools.trim', 'Trim'), (s: string) => s.split('\n').map((l) => l.trim()).join('\n')],
              [t('compose.text_tools.sort_lines', 'Sort Lines'), (s: string) => s.split('\n').sort().join('\n')],
              [t('compose.text_tools.dedup_lines', 'Dedup Lines'), (s: string) => [...new Set(s.split('\n'))].join('\n')],
              [t('compose.text_tools.base64_encode', 'Base64 Enc'), (s: string) => btoa(unescape(encodeURIComponent(s)))],
              [t('compose.text_tools.base64_decode', 'Base64 Dec'), (s: string) => { try { return decodeURIComponent(escape(atob(s))); } catch { return s; } }],
              [t('compose.text_tools.url_encode', 'URL Encode'), (s: string) => encodeURIComponent(s)],
              [t('compose.text_tools.url_decode', 'URL Decode'), (s: string) => { try { return decodeURIComponent(s); } catch { return s; } }],
            ] as [string, (s: string) => string][]).map(([label, fn]) => (
              <button key={label} className="cn-conn-popup__btn" onClick={() => {
                useComposeStore.getState().pushUndo();
                updateBlock({ ...block, content: fn(block.content || '') });
                setShowContextMenu(null);
              }}>
                <span>{label}</span>
              </button>
            ))}
          </>
        )}
        <div className="cn-conn-popup__divider" />
        <button className="cn-conn-popup__btn cn-conn-popup__btn--danger" onClick={handleDelete}>
          <IconDelete size={12} />
          <span>{t('compose.delete_block')}</span>
        </button>
      </div>,
      document.body,
    )
    : null;

  // ── Render: separator ───────────────────────
  if (block.block_type === 'separator') {
    return (
      <div
        ref={blockRef}
        className={className}
        style={listMode ? undefined : { left: block.x, top: block.y, width: block.width || 220 }}
        onMouseDown={handleMouseDown}
        onContextMenu={handleContextMenu}
        onClick={(e) => { e.stopPropagation(); selectBlock(block.id); }}
      >
        <div className="cn-compose-block-visual">
          <div className="cn-compose-block__separator-line" />
          {isSelected && (
            <button className="cn-compose-block__delete-btn" onClick={handleDelete} title={t('compose.delete_block')}>
              <IconClose size={12} />
            </button>
          )}
        </div>
        {!listMode && <div className="cn-compose-block__resize-handle" onMouseDown={handleResizeStart} />}
        {contextMenuEl}
      </div>
    );
  }

  // ── Render: normal block ────────────────────
  return (
    <div
      ref={blockRef}
      className={className}
      style={listMode ? undefined : {
        left: block.x,
        top: block.y,
        width: block.width || 220,
        minHeight: block.height || 120,
      }}
      onMouseDown={handleMouseDown}
      onDoubleClick={handleDoubleClick}
      onContextMenu={handleContextMenu}
    >
      <div className="cn-compose-block-visual">
        {/* Header */}
        <div className="cn-compose-block__header">
          {!listMode && <IconGripVertical size={12} className="cn-compose-block__grip" />}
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
                  <span className="cn-compose-block__side-card-id">{block.source_clip_id.slice(0, 12)}…</span>
                  <span className="cn-compose-block__side-card-content">{(block.content || '').slice(0, 80)}{(block.content || '').length > 80 ? '…' : ''}</span>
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
                <span>📌</span>
                <span>{pinnedIds.length}</span>
                {showPinnedCards && (
                  <div className="cn-compose-block__side-card cn-compose-block__side-card--pinned">
                    <span className="cn-compose-block__side-card-title">{t("labels.pinned_clips", "PINNED CLIPS")}</span>
                    {pinnedIds.map((cid) => (
                      <div key={cid} className="cn-compose-block__pinned-item">
                        <span className="cn-compose-block__side-card-id">{cid.slice(0, 12)}…</span>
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
          >
            <IconMaximize2 size={11} />
          </button>
          <button className="cn-compose-block__delete-btn" onClick={handleDelete} title={t('compose.delete_block')}>
            <IconClose size={12} />
          </button>
        </div>

        {/* Block Expander */}
        {showExpanded && (
          <BlockEditor block={block} onClose={() => setShowExpanded(false)} />
        )}

        {/* Content */}
        <div className={`cn-compose-block__content${block.block_type === 'code' ? ' cn-compose-block__content--code' : ''}${block.block_type === 'heading' ? ' cn-compose-block__content--heading' : ''}${block.block_type === 'image' ? ' cn-compose-block__content--image' : ''}${block.block_type === 'callout' ? ' cn-compose-block__content--callout' : ''}${block.block_type === 'link' ? ' cn-compose-block__content--link' : ''}${block.block_type === 'table' ? ' cn-compose-block__content--table' : ''}`}>
          {block.block_type === 'image' ? (
            imageSrc ? (
              <img className="cn-compose-block__image" src={imageSrc} alt="" />
            ) : (
              <span className="cn-compose-block__text">{t('status.loading', 'LOADING...')}</span>
            )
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
                  <div className="cn-compose-block__link-IconInfo">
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
                ? (block.content.length > 300 ? block.content.slice(0, 300) + '…' : block.content)
                : t('compose.type_here')}
            </span>
          )}
        </div>
      </div>

      {/* Resize handle (canvas mode only) */}
      {!listMode && <div className="cn-compose-block__resize-handle" onMouseDown={handleResizeStart} />}
      {contextMenuEl}
    </div>
  );
}
