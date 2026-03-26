// ComposeBlock.tsx — Builder block with drag, resize, and inline edit
import { useCallback, useRef, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import {
  IconClose, IconGripVertical, IconInfo, IconHeading1, IconMinus, IconDelete,
  IconCode2, IconLink, IconImageIcon, IconType, IconWarning, IconTable, IconMaximize2,
  IconLight, IconBookOpen, IconAlertCircle, IconExternalLink, IconPin,
  IconSparkles, IconSplit, IconSigma, IconStats,
} from '../common/BrutalIcons';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { canUseAiTask, getFeatureStatus, navigateToAiSetup } from '../../lib/aiCapabilities';
import { useAiSessionStats } from '../../store/aiSessionStats';
import {
  buildComposeListRows,
  getDefaultComposeBlockWidth,
} from '../../lib/composeListLayout';
import { isComposeBlockPrivacySensitive } from '../../lib/privacySignals';
import type { ComposeBlock as ComposeBlockType } from '../../lib/types';
import { COMPOSE_BLOCK_AI_ACTIONS, TRANSLATE_LANGUAGES } from '../../lib/composeAiActions';
import { useComposeStore } from '../../store/composeStore';
import { useClipStore } from '../../store/clipStore';
import { BlockEditor } from './BlockEditor';
import { CodeHighlight } from './CodeHighlight';
import './ComposeBlock.css';
import './CodeHighlight.css';


interface ComposeBlockProps {
  block: ComposeBlockType;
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

  const blockRef = useRef<HTMLDivElement>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState(block.content || '');
  const [showContextMenu, setShowContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [showExpanded, setShowExpanded] = useState(false);
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [linkPreview, setLinkPreview] = useState<{ title?: string; description?: string; image?: string; favicon?: string } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [showSideCard, setShowSideCard] = useState(false);
  const [showPinnedCards, setShowPinnedCards] = useState(false);
  const editRef = useRef<HTMLTextAreaElement>(null);

  const isSelected = selectedBlockId === block.id;
  const TypeIcon = TYPE_ICONS[block.block_type] || IconType;
  const blockIsPrivacySensitive = isComposeBlockPrivacySensitive(
    block.source_clip_id,
    block.pinned_clip_ids,
    clips,
  );
  const canUseComposeAi = canUseAiTask(aiReadiness, 'compose', { sensitive: blockIsPrivacySensitive });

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

  const handleDelete = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      deleteBlock(block.id);
    },
    [block.id, deleteBlock],
  );

  // ── Right-click context menu ────────────────
  const handleContextMenu = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      selectBlock(block.id);
      setShowContextMenu({ x: e.clientX, y: e.clientY });
    },
    [block.id, selectBlock],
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
    setShowContextMenu(null);
  }, [block, insertGeneratedBlocks, pushUndo]);

  // Close context menu on outside click
  useEffect(() => {
    if (!showContextMenu) return;
    const handler = () => setShowContextMenu(null);
    window.addEventListener('mousedown', handler);
    return () => window.removeEventListener('mousedown', handler);
  }, [showContextMenu]);

  const typeLabel = t(`compose.block_types.${block.block_type}`, block.block_type.toUpperCase());

  let className = 'cn-compose-block cn-compose-block--list';
  if (isSelected) className += ' cn-compose-block--selected';
  if (block.block_type === 'heading') className += ' cn-compose-block--heading';
  if (block.block_type === 'separator') className += ' cn-compose-block--separator';

  // ── Context menu portal (rendered at body level to escape CSS transform) ──
  const contextMenuEl = showContextMenu
    ? createPortal(
      <div
        className="cn-compose-block-menu"
        style={{
          position: 'fixed',
          left: showContextMenu.x,
          top: showContextMenu.y,
          zIndex: 10000,
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <span className="cn-compose-block-menu__title">{typeLabel}</span>
        <div className="cn-compose-block-menu__divider" />
        <button className="cn-compose-block-menu__btn" onClick={handleDuplicate}>
          <span>{t("actions.duplicate", "DUPLICATE")}</span>
        </button>
        {aiReadiness.mode !== 'no_ai' ? (
          <>
            <div className="cn-compose-block-menu__divider" />
            <span
              className={`cn-compose-block-menu__section-label${!canUseComposeAi ? ' cn-compose-block-menu__section-label--actionable' : ''}`}
              title={!canUseComposeAi && getFeatureStatus(aiReadiness, 'compose').actionKey ? t(getFeatureStatus(aiReadiness, 'compose').actionKey!) : undefined}
              onClick={!canUseComposeAi ? navigateToAiSetup : undefined}
              style={!canUseComposeAi ? { cursor: 'pointer', textDecoration: 'underline' } : undefined}
            >
              <IconSparkles size={10} /> {getFeatureStatus(aiReadiness, 'compose').badge} {t('labels.ai', 'AI')}
            </span>
            {COMPOSE_BLOCK_AI_ACTIONS.map((action) => (
              <button
                key={action.id}
                className="cn-compose-block-menu__btn"
                disabled={aiLoading || !canUseComposeAi}
                onClick={async () => {
                  if (!block.content) return;
                  setAiLoading(true);
                  try {
                    const result = await invoke<string>('compose_ai_transform', {
                      action: action.id,
                      content: block.content,
                      privacySensitive: blockIsPrivacySensitive,
                    });
                    updateBlock({ ...block, content: result });
                    useAiSessionStats.getState().recordAction(aiReadiness.routeKind, blockIsPrivacySensitive);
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
            <div className="cn-compose-block-menu__divider" />
            <span className="cn-compose-block-menu__section-label">
              {t('compose.ai_actions.translate', 'TRANSLATE')}
            </span>
            {TRANSLATE_LANGUAGES.map((lang) => (
              <button
                key={lang.code}
                className="cn-compose-block-menu__btn"
                disabled={aiLoading || !canUseComposeAi}
                onClick={async () => {
                  if (!block.content) return;
                  setAiLoading(true);
                  try {
                    const result = await invoke<string>('compose_ai_transform', {
                      action: `translate:${lang.code}`,
                      content: block.content,
                      privacySensitive: blockIsPrivacySensitive,
                    });
                    updateBlock({ ...block, content: result });
                    useAiSessionStats.getState().recordAction(aiReadiness.routeKind, blockIsPrivacySensitive);
                  } catch (e) {
                    console.error('[ComposeBlock] AI translate failed:', e);
                  }
                  setAiLoading(false);
                  setShowContextMenu(null);
                }}
              >
                <span>{lang.flag} {t(lang.labelKey, lang.defaultLabel)}</span>
              </button>
            ))}
          </>
        ) : null}
        {/* Split */}
        {block.block_type === 'text' && block.content && block.content.includes('\n\n') && (
          <>
            <div className="cn-compose-block-menu__divider" />
            <button className="cn-compose-block-menu__btn" onClick={() => {
              if (!block.content) return;
              const paragraphs = block.content.split('\n\n').filter(Boolean);
              if (paragraphs.length < 2) return;
              pushUndo();
              updateBlock({ ...block, content: paragraphs[0] });
              void insertGeneratedBlocks(
                paragraphs.slice(1).map((paragraph) => ({
                  blockType: block.block_type,
                  content: paragraph,
                })),
              ).finally(() => {
                setShowContextMenu(null);
              });
            }}>
              <IconSplit size={12} />
              <span>{t("actions.split", "SPLIT")}</span>
            </button>
          </>
        )}
        {/* Script tools */}
        {block.content && (block.block_type === 'text' || block.block_type === 'code') && (
          <>
            <div className="cn-compose-block-menu__divider" />
            <span className="cn-compose-block-menu__section-label">
              {t('sections.tools', 'TOOLS')}
            </span>
            <button className="cn-compose-block-menu__btn" onClick={() => {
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
            <button className="cn-compose-block-menu__btn" onClick={() => {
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
            <button className="cn-compose-block-menu__btn" onClick={() => {
              const urls = (block.content || '').match(/https?:\/\/[^\s)]+/g);
              if (urls && urls.length > 0) {
                pushUndo();
                void insertGeneratedBlocks(
                  urls.map((url) => ({
                    blockType: 'link',
                    content: url,
                    width: getDefaultComposeBlockWidth('link'),
                  })),
                );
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
              <button className="cn-compose-block-menu__btn" onClick={() => {
                const regex = /```([\w-]*)\n([\s\S]*?)```/g;
                const codeBlocks: Array<{ blockType: string; content: string }> = [];
                let match;
                while ((match = regex.exec(block.content!)) !== null) {
                  const code = match[2].trim();
                  codeBlocks.push({
                    blockType: 'code',
                    content: code,
                  });
                }
                if (codeBlocks.length > 0) {
                  pushUndo();
                  void insertGeneratedBlocks(codeBlocks);
                }
                setShowContextMenu(null);
              }}>
                <span>{t("actions.extract_code", "EXTRACT CODE")}</span>
              </button>
            )}
            {/* Flatten */}
            {block.block_type === 'text' && (
              <button className="cn-compose-block-menu__btn" onClick={() => {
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
                <button className="cn-compose-block-menu__btn" onClick={() => {
                  const m = JSON.parse(block.meta || '{}');
                  m.showLineNumbers = m.showLineNumbers === false ? true : false;
                  updateBlock({ ...block, meta: JSON.stringify(m) });
                  setShowContextMenu(null);
                }}>
                  <span>{t("actions.toggle_line_numbers", "TOGGLE LINE NUMBERS")}</span>
                </button>
                <button className="cn-compose-block-menu__btn" onClick={() => {
                  const m = JSON.parse(block.meta || '{}');
                  m.wordWrap = !m.wordWrap;
                  updateBlock({ ...block, meta: JSON.stringify(m) });
                  setShowContextMenu(null);
                }}>
                  <span>{t("actions.toggle_word_wrap", "TOGGLE WORD WRAP")}</span>
                </button>
                <button className="cn-compose-block-menu__btn" onClick={() => {
                  try {
                    const parsed = JSON.parse(block.content || '');
                    updateBlock({ ...block, content: JSON.stringify(parsed, null, 2) });
                  } catch { /* ignore */ }
                  setShowContextMenu(null);
                }}>
                  <span>{t("actions.format_json", "FORMAT JSON")}</span>
                </button>
                <button className="cn-compose-block-menu__btn" onClick={() => {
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
          <button className="cn-compose-block-menu__btn" onClick={() => {
            useComposeStore.getState().pushUndo();
            updateBlock({ ...block, block_type: 'table' });
            setShowContextMenu(null);
          }}>
            <span>{t('compose.convert_to_table', 'AS TABLE')}</span>
          </button>
        )}
        {block.content && block.block_type === 'table' && (
          <>
            <button className="cn-compose-block-menu__btn" onClick={() => {
              useComposeStore.getState().pushUndo();
              updateBlock({ ...block, block_type: 'text' });
              setShowContextMenu(null);
            }}>
              <span>{t('compose.convert_to_csv_text', 'AS CSV TEXT')}</span>
            </button>
            <button className="cn-compose-block-menu__btn" onClick={() => {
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
            <button className="cn-compose-block-menu__btn" onClick={() => {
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
          <button className="cn-compose-block-menu__btn" onClick={() => {
            const meta = JSON.parse(block.meta || '{}');
            meta.footnote = true;
            delete meta.footnoteRef;
            updateBlock({ ...block, meta: JSON.stringify(meta) });
            setShowContextMenu(null);
          }}>
            <span>{t("actions.pin_as_footnote", "PIN AS FOOTNOTE")}</span>
          </button>
        )}
        {/* Text & Encode tools */}
        {block.content && (block.block_type === 'text' || block.block_type === 'code') && (
          <>
            <div className="cn-compose-block-menu__divider" />
            <span className="cn-compose-block-menu__section-label">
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
              <button key={label} className="cn-compose-block-menu__btn" onClick={() => {
                useComposeStore.getState().pushUndo();
                updateBlock({ ...block, content: fn(block.content || '') });
                setShowContextMenu(null);
              }}>
                <span>{label}</span>
              </button>
            ))}
          </>
        )}
        <div className="cn-compose-block-menu__divider" />
        <button className="cn-compose-block-menu__btn cn-compose-block-menu__btn--danger" onClick={handleDelete}>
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
            <button className="cn-compose-block__delete-btn" onClick={handleDelete} title={t('compose.delete_block')}>
              <IconClose size={12} />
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
