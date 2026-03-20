// PreviewPanel.tsx — Real-time document preview with side-by-side rows,
// formatting toolbar, and markdown rendering
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import {
  IconEye, IconList, IconLink, IconWarning, IconPresentation, IconSettings,
  IconBold, IconItalic, IconUnderline, IconStrikethrough, IconHeading1, IconHeading2, IconHeading3,
  IconListOrdered, IconListIcon, IconCheckSquare, IconQuote,
} from '../common/BrutalIcons';
import type { ComposeBlock } from '../../lib/types';
import { useComposeStore } from '../../store/composeStore';
import { CodeHighlight } from './CodeHighlight';
import './PreviewPanel.css';
import './CodeHighlight.css';

type PreviewMode = 'document' | 'outline' | 'presentation';

// ── Row grouping: blocks at similar Y → side-by-side ──
interface BlockRow {
  blocks: ComposeBlock[];
}

function groupBlocksIntoRows(blocks: ComposeBlock[], threshold = 50): BlockRow[] {
  if (blocks.length === 0) return [];

  // Sort by Y then X
  const sorted = [...blocks].sort((a, b) => {
    const rowA = Math.round(a.y / threshold);
    const rowB = Math.round(b.y / threshold);
    if (rowA !== rowB) return rowA - rowB;
    return a.x - b.x;
  });

  const rows: BlockRow[] = [];
  let currentRow: ComposeBlock[] = [sorted[0]];
  let currentRowY = sorted[0].y;

  for (let i = 1; i < sorted.length; i++) {
    const block = sorted[i];
    // If block Y is within threshold of current row Y → same row
    if (Math.abs(block.y - currentRowY) <= threshold) {
      currentRow.push(block);
    } else {
      rows.push({ blocks: currentRow });
      currentRow = [block];
      currentRowY = block.y;
    }
  }
  rows.push({ blocks: currentRow });

  return rows;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizePreviewUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed || /^(javascript|data|vbscript):/i.test(trimmed)) {
    return '#';
  }
  return trimmed;
}



/** Resolves file:// clip image references via Tauri get_image_thumbnail */
function ComposePreviewImage({ content }: { content: string }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    const trimmed = (content || '').trim();
    if (!trimmed) return;

    // Already a displayable URL
    if (/^data:image\//i.test(trimmed) || /^https?:\/\//i.test(trimmed) || /^blob:/i.test(trimmed)) {
      setSrc(trimmed);
      return;
    }

    // file:// reference — load via Tauri
    if (trimmed.startsWith('file://')) {
      const clipId = trimmed.replace('file://', '');
      let cancelled = false;
      invoke<string>('get_image_thumbnail', { id: clipId })
        .then((data) => { if (!cancelled) setSrc(data); })
        .catch(() => { if (!cancelled) setSrc(null); });
      return () => { cancelled = true; };
    }

    setSrc(null);
  }, [content]);

  if (!src) {
    return (
      <div className="cn-preview-block__image-placeholder">
        <span>{content}</span>
      </div>
    );
  }

  return <img className="cn-preview-block__image" src={src} alt="" />;
}

// ── Simple markdown-to-HTML renderer for text blocks ──
function renderMarkdownInline(text: string): string {
  if (!text) return '';

  let html = text
    // Escape HTML
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // Bold: **text** or __text__
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/__(.+?)__/g, '<strong>$1</strong>');

  // Italic: *text* or _text_ (but not inside words with underscores)
  html = html.replace(/(?<!\w)\*(?!\s)(.+?)(?<!\s)\*(?!\w)/g, '<em>$1</em>');
  html = html.replace(/(?<!\w)_(?!\s)(.+?)(?<!\s)_(?!\w)/g, '<em>$1</em>');

  // Strikethrough: ~~text~~
  html = html.replace(/~~(.+?)~~/g, '<del>$1</del>');

  // Underline: ++text++ (custom syntax)
  html = html.replace(/\+\+(.+?)\+\+/g, '<u>$1</u>');

  // Inline code: `code`
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

  // Links: [text](url)
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_match, label, url) => {
    const safeUrl = sanitizePreviewUrl(url);
    return `<a href="${escapeHtmlAttr(safeUrl)}" target="_blank" rel="noopener">${label}</a>`;
  });

  // Checklist: - [x] or - [ ]
  html = html.replace(/^- \[x\] (.+)$/gm, '<span class="cn-preview-check cn-preview-check--done">☑ $1</span>');
  html = html.replace(/^- \[ \] (.+)$/gm, '<span class="cn-preview-check">☐ $1</span>');

  // Bullet lists: - item
  html = html.replace(/^- (.+)$/gm, '<span class="cn-preview-list-item">• $1</span>');

  // Numbered lists: 1. item
  html = html.replace(/^(\d+)\. (.+)$/gm, '<span class="cn-preview-list-item">$1. $2</span>');

  // Line breaks
  html = html.replace(/\n/g, '<br/>');

  return html;
}

export function PreviewPanel() {
  const { t } = useTranslation();

  const blocks = useComposeStore((s) => s.blocks);
  const selectedBlockId = useComposeStore((s) => s.selectedBlockId);
  const selectBlock = useComposeStore((s) => s.selectBlock);
  const updateBlock = useComposeStore((s) => s.updateBlock);

  const [mode, setMode] = useState<PreviewMode>('document');
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [fontSize, setFontSize] = useState(1.0);
  const [maxWidth, setMaxWidth] = useState(700);
  const [previewTheme, setPreviewTheme] = useState<'default' | 'light' | 'dark' | 'sepia'>('default');
  const [printPreview, setPrintPreview] = useState(false);

  const editorRef = useRef<HTMLTextAreaElement>(null);

  // ── Row-grouped blocks for document mode ────
  const blockRows = useMemo(() => groupBlocksIntoRows(blocks), [blocks]);

  // Sort blocks for non-row modes
  const sortedBlocks = useMemo(() => {
    return [...blocks].sort((a, b) => {
      const rowA = Math.round(a.y / 50);
      const rowB = Math.round(b.y / 50);
      if (rowA !== rowB) return rowA - rowB;
      return a.x - b.x;
    });
  }, [blocks]);

  // ── Footnote map for tooltip mode ────────────
  const footnoteMap = useMemo(() => {
    const map: Record<number, string> = {};
    let idx = 1;
    for (const b of sortedBlocks) {
      try {
        if (JSON.parse(b.meta || '{}').footnote) {
          map[idx] = (b.content || '').slice(0, 200);
          idx++;
        }
      } catch { /* skip */ }
    }
    return map;
  }, [sortedBlocks]);

  // ── Inline editing ──────────────────────────
  const handleBlockClick = useCallback(
    (block: ComposeBlock) => {
      selectBlock(block.id);
    },
    [selectBlock],
  );

  const handleBlockDoubleClick = useCallback(
    (block: ComposeBlock) => {
      if (block.block_type === 'separator') return;
      setEditingBlockId(block.id);
      setEditContent(block.content || '');
    },
    [],
  );

  const handleEditBlur = useCallback(
    (block: ComposeBlock) => {
      setEditingBlockId(null);
      if (editContent !== (block.content || '')) {
        updateBlock({ ...block, content: editContent });
      }
    },
    [editContent, updateBlock],
  );

  const handleEditKeyDown = useCallback(
    (e: React.KeyboardEvent, block: ComposeBlock) => {
      if (e.key === 'Escape') {
        setEditingBlockId(null);
        setEditContent(block.content || '');
      }
    },
    [],
  );

  // ── Formatting toolbar helpers ──────────────
  const wrapSelection = useCallback((prefix: string, suffix: string) => {
    const ta = editorRef.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const text = editContent;

    if (start === end) {
      // No selection — insert placeholder
      const newText = text.slice(0, start) + prefix + 'text' + suffix + text.slice(end);
      setEditContent(newText);
      setTimeout(() => {
        ta.focus();
        ta.setSelectionRange(start + prefix.length, start + prefix.length + 4);
      }, 0);
    } else {
      // Wrap selected text
      const selected = text.slice(start, end);

      // Check if already wrapped — toggle off
      const before = text.slice(Math.max(0, start - prefix.length), start);
      const after = text.slice(end, end + suffix.length);
      if (before === prefix && after === suffix) {
        const newText = text.slice(0, start - prefix.length) + selected + text.slice(end + suffix.length);
        setEditContent(newText);
        setTimeout(() => {
          ta.focus();
          ta.setSelectionRange(start - prefix.length, end - prefix.length);
        }, 0);
      } else {
        const newText = text.slice(0, start) + prefix + selected + suffix + text.slice(end);
        setEditContent(newText);
        setTimeout(() => {
          ta.focus();
          ta.setSelectionRange(start + prefix.length, end + prefix.length);
        }, 0);
      }
    }
  }, [editContent]);

  const insertPrefix = useCallback((prefix: string) => {
    const ta = editorRef.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const text = editContent;

    // Find start of current line
    const lineStart = text.lastIndexOf('\n', start - 1) + 1;
    const line = text.slice(lineStart, text.indexOf('\n', start) === -1 ? undefined : text.indexOf('\n', start));

    // If line already has this prefix, remove it
    if (line.startsWith(prefix)) {
      const newText = text.slice(0, lineStart) + line.slice(prefix.length) + text.slice(lineStart + line.length);
      setEditContent(newText);
    } else {
      // Remove other heading prefixes if applying heading
      let cleanLine = line;
      if (prefix.startsWith('#')) {
        cleanLine = line.replace(/^#{1,3}\s/, '');
      }
      const newText = text.slice(0, lineStart) + prefix + cleanLine + text.slice(lineStart + line.length);
      setEditContent(newText);
    }
    setTimeout(() => ta.focus(), 0);
  }, [editContent]);

  // ── Outline: click scrolls to block ─────────
  const handleOutlineClick = useCallback(
    (blockId: string) => {
      selectBlock(blockId);
    },
    [selectBlock],
  );

  // ── Render a single block in document mode ──
  const renderBlock = (block: ComposeBlock) => {
    const isSelected = selectedBlockId === block.id;
    const isEditing = editingBlockId === block.id;

    const baseClass = `cn-preview-block${isSelected ? ' cn-preview-block--selected' : ''}`;

    // Editing mode with formatting toolbar
    if (isEditing) {
      let editorClass = 'cn-preview-block__editor';
      if (block.block_type === 'code') editorClass += ' cn-preview-block__editor--code';
      if (block.block_type === 'heading') editorClass += ' cn-preview-block__editor--heading';

      return (
        <div key={block.id} className={baseClass}>
          {/* Formatting toolbar */}
          {block.block_type !== 'code' && (
            <div className="cn-preview-toolbar">
              <button
                className="cn-preview-toolbar__btn"
                title={t('tooltips.bold_markdown')}
                onMouseDown={(e) => { e.preventDefault(); wrapSelection('**', '**'); }}
              >
                <IconBold size={13} />
              </button>
              <button
                className="cn-preview-toolbar__btn"
                title={t('tooltips.italic_markdown')}
                onMouseDown={(e) => { e.preventDefault(); wrapSelection('*', '*'); }}
              >
                <IconItalic size={13} />
              </button>
              <button
                className="cn-preview-toolbar__btn"
                title={t('tooltips.underline_markdown')}
                onMouseDown={(e) => { e.preventDefault(); wrapSelection('++', '++'); }}
              >
                <IconUnderline size={13} />
              </button>
              <button
                className="cn-preview-toolbar__btn"
                title={t('tooltips.strikethrough_markdown')}
                onMouseDown={(e) => { e.preventDefault(); wrapSelection('~~', '~~'); }}
              >
                <IconStrikethrough size={13} />
              </button>

              <div className="cn-preview-toolbar__sep" />

              <button
                className="cn-preview-toolbar__btn"
                title={t('tooltips.heading_1')}
                onMouseDown={(e) => { e.preventDefault(); insertPrefix('# '); }}
              >
                <IconHeading1 size={13} />
              </button>
              <button
                className="cn-preview-toolbar__btn"
                title={t('tooltips.heading_2')}
                onMouseDown={(e) => { e.preventDefault(); insertPrefix('## '); }}
              >
                <IconHeading2 size={13} />
              </button>
              <button
                className="cn-preview-toolbar__btn"
                title={t('tooltips.heading_3')}
                onMouseDown={(e) => { e.preventDefault(); insertPrefix('### '); }}
              >
                <IconHeading3 size={13} />
              </button>

              <div className="cn-preview-toolbar__sep" />

              <button
                className="cn-preview-toolbar__btn"
                title={t('tooltips.bullet_list')}
                onMouseDown={(e) => { e.preventDefault(); insertPrefix('- '); }}
              >
                <IconListIcon size={13} />
              </button>
              <button
                className="cn-preview-toolbar__btn"
                title={t('tooltips.numbered_list')}
                onMouseDown={(e) => { e.preventDefault(); insertPrefix('1. '); }}
              >
                <IconListOrdered size={13} />
              </button>
              <button
                className="cn-preview-toolbar__btn"
                title={t('tooltips.checklist')}
                onMouseDown={(e) => { e.preventDefault(); insertPrefix('- [ ] '); }}
              >
                <IconCheckSquare size={13} />
              </button>
              <button
                className="cn-preview-toolbar__btn"
                title={t('tooltips.blockquote')}
                onMouseDown={(e) => { e.preventDefault(); insertPrefix('> '); }}
              >
                <IconQuote size={13} />
              </button>

              <div className="cn-preview-toolbar__sep" />

              <button
                className="cn-preview-toolbar__btn"
                title={t('tooltips.inline_code')}
                onMouseDown={(e) => { e.preventDefault(); wrapSelection('`', '`'); }}
              >
                <span style={{ fontFamily: 'var(--font-data)', fontSize: '11px', fontWeight: 800 }}>{'</>'}</span>
              </button>
              <button
                className="cn-preview-toolbar__btn"
                title={t('tooltips.link_markdown')}
                onMouseDown={(e) => {
                  e.preventDefault();
                  const ta = editorRef.current;
                  if (!ta) return;
                  const start = ta.selectionStart;
                  const end = ta.selectionEnd;
                  const selected = editContent.slice(start, end) || 'link text';
                  const newText = editContent.slice(0, start) + `[${selected}](url)` + editContent.slice(end);
                  setEditContent(newText);
                  setTimeout(() => {
                    ta.focus();
                    const urlStart = start + selected.length + 3;
                    ta.setSelectionRange(urlStart, urlStart + 3);
                  }, 0);
                }}
              >
                <IconLink size={13} />
              </button>
            </div>
          )}

          <textarea
            ref={editorRef}
            className={editorClass}
            value={editContent}
            onChange={(e) => setEditContent(e.target.value)}
            onBlur={() => handleEditBlur(block)}
            onKeyDown={(e) => {
              handleEditKeyDown(e, block);
              // Ctrl+B = bold
              if ((e.ctrlKey || e.metaKey) && e.key === 'b') {
                e.preventDefault();
                wrapSelection('**', '**');
              }
              // Ctrl+I = italic
              if ((e.ctrlKey || e.metaKey) && e.key === 'i') {
                e.preventDefault();
                wrapSelection('*', '*');
              }
              // Ctrl+U = underline
              if ((e.ctrlKey || e.metaKey) && e.key === 'u') {
                e.preventDefault();
                wrapSelection('++', '++');
              }
            }}
            autoFocus
            rows={Math.max(3, (editContent || '').split('\n').length + 1)}
          />
        </div>
      );
    }

    // Display mode by type
    return (
      <div
        key={block.id}
        className={baseClass}
        onClick={() => handleBlockClick(block)}
        onDoubleClick={() => handleBlockDoubleClick(block)}
      >
        {renderBlockContent(block)}
      </div>
    );
  };

  const renderBlockContent = (block: ComposeBlock) => {
    const content = block.content || '';

    switch (block.block_type) {
      case 'heading':
        return (
          <div className="cn-preview-block__heading">
            {content || t('compose.type_here')}
          </div>
        );

      case 'code': {
        let lang = '';
        try { lang = block.meta ? JSON.parse(block.meta).language || '' : ''; } catch { /* */ }
        return (
          <CodeHighlight
            code={content || t('compose.type_here')}
            language={lang}
            showLineNumbers={true}
          />
        );
      }

      case 'link':
        return (
          <a
            className="cn-preview-block__link"
            href={sanitizePreviewUrl(content)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
          >
            <IconLink size={14} className="cn-preview-block__link-icon" />
            {content || t('compose.type_here')}
          </a>
        );

      case 'image':
        return <ComposePreviewImage content={content} />;

      case 'separator':
        return <hr className="cn-preview-block__separator" />;

      case 'callout':
        return (
          <div className="cn-preview-block__callout">
            <IconWarning size={16} className="cn-preview-block__callout-icon" />
            <span dangerouslySetInnerHTML={{ __html: renderMarkdownInline(content) || t('compose.type_here') }} />
          </div>
        );

      case 'table':
        return renderTable(content);

      default: // text — render with markdown
        if (!content) {
          return (
            <div className="cn-preview-block__text cn-preview-block__text--empty">
              {t('compose.type_here')}
            </div>
          );
        }
        // Inject footnote tooltips: [^n] → hoverable span
        let html = renderMarkdownInline(content);
        html = html.replace(/\[\^(\d+)\]/g, (_match, num) => {
          const fnContent = footnoteMap[parseInt(num)] || '';
          const escaped = escapeHtmlAttr(fnContent);
          return `<span class="cn-preview-footnote-ref" title="${escaped}">[^${num}]</span>`;
        });
        return (
          <div
            className="cn-preview-block__text"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
    }
  };

  const renderTable = (content: string) => {
    if (!content.trim()) {
      return (
        <div className="cn-preview-block__text cn-preview-block__text--empty">
          {t('compose.type_here')}
        </div>
      );
    }

    // Try to parse CSV-like content
    const rows = content.split('\n').filter(Boolean);
    if (rows.length === 0) return null;

    const cells = rows.map((r) => r.split('\t').length > 1 ? r.split('\t') : r.split(','));

    return (
      <table className="cn-preview-block__table">
        <thead>
          <tr>
            {cells[0].map((cell, i) => (
              <th key={i}>{cell.trim()}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cells.slice(1).map((row, ri) => (
            <tr key={ri}>
              {row.map((cell, ci) => (
                <td key={ci}>{cell.trim()}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  };

  // ── Render a row of blocks (side-by-side) ───
  const renderRow = (row: BlockRow, rowIdx: number) => {
    if (row.blocks.length === 1) {
      // Single block — full width, no row wrapper
      return renderBlock(row.blocks[0]);
    }

    // Multiple blocks — side-by-side with equal widths
    return (
      <div key={`row-${rowIdx}`} className="cn-preview-row">
        {row.blocks.map((block) => (
          <div
            key={block.id}
            className="cn-preview-row__cell"
            style={{ flex: `1 1 ${100 / row.blocks.length}%` }}
          >
            {renderBlock(block)}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="cn-preview-panel" style={{ position: 'relative' }}>
      {/* Header */}
      <div className="cn-preview-panel__header">
        <span className="cn-preview-panel__title">{t('compose.preview', 'PREVIEW')}</span>
        <div className="cn-preview-panel__spacer" />
        <button
          className={`cn-preview-panel__mode-btn${mode === 'document' ? ' cn-preview-panel__mode-btn--active' : ''}`}
          onClick={() => setMode('document')}
          title={t('tooltips.document')}
        >
          <IconEye size={13} />
        </button>
        <button
          className={`cn-preview-panel__mode-btn${mode === 'outline' ? ' cn-preview-panel__mode-btn--active' : ''}`}
          onClick={() => setMode('outline')}
          title={t('tooltips.outline')}
        >
          <IconList size={13} />
        </button>
        <button
          className={`cn-preview-panel__mode-btn${mode === 'presentation' ? ' cn-preview-panel__mode-btn--active' : ''}`}
          onClick={() => setMode('presentation')}
          title={t('tooltips.presentation')}
        >
          <IconPresentation size={13} />
        </button>
        <button
          className={`cn-preview-panel__mode-btn${showSettings ? ' cn-preview-panel__mode-btn--active' : ''}`}
          onClick={() => setShowSettings(!showSettings)}
          title={t('tooltips.visual_settings')}
        >
          <IconSettings size={13} />
        </button>
      </div>

      {/* Visual settings bar */}
      {showSettings && (
        <div className="cn-preview-panel__settings">
          {/* Theme selector */}
          <div className="cn-preview-panel__settings-group">
            <span className="cn-preview-panel__settings-label-text">{t('compose.settings_theme', 'THEME')}</span>
            {(['default', 'light', 'dark', 'sepia'] as const).map((th) => (
              <button
                key={th}
                className={`cn-preview-panel__theme-btn${previewTheme === th ? ' cn-preview-panel__theme-btn--active' : ''} cn-preview-panel__theme-btn--${th}`}
                onClick={() => setPreviewTheme(th)}
                title={t(`compose.themes.${th}_full`, th.charAt(0).toUpperCase() + th.slice(1))}
              >
                {t(`compose.themes.${th}`, th === 'default' ? 'APP' : th.slice(0, 3).toUpperCase())}
              </button>
            ))}
          </div>

          <div className="cn-preview-panel__settings-sep" />

          {/* Font size */}
          <label className="cn-preview-panel__settings-label">
            {t('compose.settings_font', 'FONT')} {Math.round(fontSize * 100)}%
            <input
              type="range"
              min="0.7"
              max="1.6"
              step="0.1"
              value={fontSize}
              onChange={(e) => setFontSize(parseFloat(e.target.value))}
              className="cn-preview-panel__settings-range"
            />
          </label>

          {/* Width */}
          <label className="cn-preview-panel__settings-label">
            {t('compose.settings_width', 'WIDTH')} {maxWidth}px
            <input
              type="range"
              min="300"
              max="1200"
              step="50"
              value={maxWidth}
              onChange={(e) => setMaxWidth(parseInt(e.target.value))}
              className="cn-preview-panel__settings-range"
            />
          </label>

          <div className="cn-preview-panel__settings-sep" />

          {/* Print preview toggle */}
          <button
            className={`cn-preview-panel__theme-btn${printPreview ? ' cn-preview-panel__theme-btn--active' : ''}`}
            onClick={() => setPrintPreview((p) => !p)}
            title={t('tooltips.print_preview')}
          >
            A4
          </button>
        </div>
      )}

      {/* Content */}
      <div
        className={`cn-preview-panel__content cn-preview-panel__content--${previewTheme}${printPreview ? ' cn-preview-panel__content--a4' : ''}`}
        style={{ fontSize: `${fontSize}em`, maxWidth: printPreview ? 794 : maxWidth }}
      >
        {blocks.length === 0 ? (
          <div className="cn-preview-panel__empty">
            <IconEye size={28} strokeWidth={1} />
            <span>{t('compose.no_blocks')}</span>
          </div>
        ) : mode === 'document' ? (
          <div className="cn-preview-panel__document">
            {blockRows.map((row, idx) => renderRow(row, idx))}
            {/* Footnotes section */}
            {(() => {
              const footnotes = sortedBlocks.filter((b) => {
                try { return JSON.parse(b.meta || '{}').footnote; } catch { return false; }
              });
              if (footnotes.length === 0) return null;
              return (
                <div className="cn-preview-panel__footnotes">
                  <hr className="cn-preview-panel__footnotes-sep" />
                  <span className="cn-preview-panel__footnotes-title">{t('compose.footnotes', 'FOOTNOTES')}</span>
                  {footnotes.map((fn, i) => (
                    <div key={fn.id} className="cn-preview-panel__footnote-item" onClick={() => selectBlock(fn.id)}>
                      <span className="cn-preview-panel__footnote-num">[{i + 1}]</span>
                      <span>{(fn.content || '').slice(0, 120)}{(fn.content || '').length > 120 ? '…' : ''}</span>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        ) : mode === 'presentation' ? (
          <div className="cn-preview-panel__presentation">
            {sortedBlocks.filter((b) => b.block_type !== 'separator').map((block, idx) => (
              <div
                key={block.id}
                className={`cn-preview-panel__slide${selectedBlockId === block.id ? ' cn-preview-panel__slide--active' : ''}`}
                onClick={() => selectBlock(block.id)}
              >
                <span className="cn-preview-panel__slide-num">{idx + 1}</span>
                <div className="cn-preview-panel__slide-content">
                  {renderBlockContent(block)}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="cn-preview-panel__outline">
            {sortedBlocks.map((block) => (
              <button
                key={block.id}
                className={`cn-preview-panel__outline-item${selectedBlockId === block.id ? ' cn-preview-panel__outline-item--active' : ''}`}
                onClick={() => handleOutlineClick(block.id)}
              >
                <span className="cn-preview-panel__outline-type">
                  {t(`compose.block_types.${block.block_type}`).toUpperCase()}
                </span>
                <span>
                  {(block.content || t('compose.type_here')).slice(0, 50)}
                  {(block.content || '').length > 50 ? '…' : ''}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Global Reading Time Footer */}
      <div className="cn-preview-panel__footer">
        {(() => {
          const words = blocks.reduce((acc, b) => {
            if (b.block_type !== 'text' && b.block_type !== 'heading' && b.block_type !== 'callout') return acc;
            return acc + (b.content || '').trim().split(/\s+/).filter(Boolean).length;
          }, 0);
          const readMins = Math.max(1, Math.ceil(words / 200));
          return (
            <span className="cn-preview-panel__footer-text">
              <span style={{ opacity: 0.5 }}>{t('compose.words', 'WORDS:')}</span> {words}
              <span style={{ margin: '0 8px', opacity: 0.2 }}>|</span>
              <span style={{ opacity: 0.5 }}>{t('compose.read_time', 'READ TIME:')}</span> ~{readMins}{t('compose.minutes_short', 'm')}
            </span>
          );
        })()}
      </div>
    </div>
  );
}
