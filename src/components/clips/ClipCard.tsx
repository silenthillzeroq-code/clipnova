import { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { IconCopy, IconPin, IconDelete, IconGlobe, IconEye } from '../common/BrutalIcons';
import { highlightToHtml } from '../../lib/syntaxHighlight';
import type { Clip, FileClipData } from '../../lib/types';
import { getEstimatedHeight } from '../../lib/layout';
import { buildHighlightedSnippet } from '../../lib/highlightSnippet';
import { canShowSourceFileChip } from '../../lib/sourceContext';
import { openExternalUrl } from '../../lib/openExternal';
import { useClipStore } from '../../store/clipStore';
import { useAppDialogs } from '../common/AppDialogs';
import './ClipCard.css';

/* ── Color detection regex ── */
const HEX_RE = /^#([0-9a-fA-F]{3,8})$/;
const RGB_RE = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/;
const HSL_RE = /^hsla?\(\s*(\d{1,3})\s*,\s*(\d{1,3})%?\s*,\s*(\d{1,3})%?/;

function detectColor(content: string): string | null {
  const trimmed = content.trim();
  if (HEX_RE.test(trimmed)) return trimmed;
  if (RGB_RE.test(trimmed)) return trimmed;
  if (HSL_RE.test(trimmed)) return trimmed;
  return null;
}

interface ClipCardProps {
  clip: Clip;
  isActive: boolean;
  isSelected?: boolean;
  isFocused?: boolean;
  isComposeMode?: boolean;
  canUseOcr?: boolean;
  focusIndex?: number;
  /** Query used to build a safe highlighted preview from clip.content */
  highlightQuery?: string;
  onClick: (clip: Clip, e: React.MouseEvent) => void;
  onStartDrag?: (clip: Clip, e: React.MouseEvent) => void;
  onPin?: (clip: Clip) => void;
  onDelete?: (clip: Clip) => void;
  onCopy?: (clip: Clip) => void;
  onSourceFileClick?: (clip: Clip) => void;
  onContextMenu?: (e: React.MouseEvent, clip: Clip) => void;
}

/* ── File type → emoji icon mapping ── */
const FILE_TYPE_ICONS: Record<string, string> = {
  document: '📄', image: '🖼️', video: '🎬', audio: '🎵',
  archive: '📦', code: '💻', config: '⚙️', folder: '📁', other: '📎',
};

function formatSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = bytes;
  let idx = 0;
  while (size >= 1024 && idx < units.length - 1) { size /= 1024; idx++; }
  return idx === 0 ? `${bytes} B` : `${size.toFixed(1)} ${units[idx]}`;
}

/** Compact file clip preview for card view */
function FileClipPreview({ content }: { content: string }) {
  const data = useMemo(() => {
    try { return JSON.parse(content) as FileClipData; } catch { return null; }
  }, [content]);

  if (!data || !data.files?.length) return <span className="cn-clip-content__loading">—</span>;

  const opLabel = data.operation === 'cut' ? '✂ Cut' : '📋 Copied';
  const totalSize = formatSize(data.total_size);
  const shown = data.files.slice(0, 4);
  const more = data.files.length - shown.length;

  return (
    <div className="cn-file-preview">
      <div className="cn-file-preview__header">
        <span className="cn-file-preview__op">{opLabel}</span>
        <span className="cn-file-preview__meta">{data.files.length} {data.files.length === 1 ? 'file' : 'files'} · {totalSize}</span>
      </div>
      <div className="cn-file-preview__list">
        {shown.map((f, i) => (
          <div key={i} className="cn-file-preview__item">
            <span className="cn-file-preview__icon">{FILE_TYPE_ICONS[f.file_type] || '📎'}</span>
            <span className="cn-file-preview__name" title={f.path}>{f.name}</span>
            <span className="cn-file-preview__size">{formatSize(f.size)}</span>
          </div>
        ))}
        {more > 0 && <div className="cn-file-preview__more">+{more} more</div>}
      </div>
    </div>
  );
}

export function ClipCard({
  clip,
  isActive,
  isSelected = false,
  isFocused = false,
  isComposeMode = false,
  canUseOcr = true,
  focusIndex,
  highlightQuery,
  onClick,
  onStartDrag,
  onPin,
  onDelete,
  onCopy,
  onSourceFileClick,
  onContextMenu,
}: ClipCardProps) {
  const { t } = useTranslation();
  const { showAlert, showConfirm } = useAppDialogs();
  const ref = useRef<HTMLDivElement>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [thumbSrc, setThumbSrc] = useState<string | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) setIsVisible(true); },
      { rootMargin: '200px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Load thumbnail for image clips when visible
  useEffect(() => {
    if (!isVisible || clip.content_type !== 'image') return;
    if (thumbSrc) return;

    let cancelled = false;
    (async () => {
      try {
        const src = await invoke<string>('get_image_thumbnail', { id: clip.id });
        if (!cancelled) setThumbSrc(src);
      } catch (e) {
        console.error('[ClipCard] thumbnail load failed:', e);
      }
    })();
    return () => { cancelled = true; };
  }, [isVisible, clip.content_type, clip.id, thumbSrc]);

  // Detect color value in text clips
  const detectedColor = useMemo(() => {
    if (clip.content_type !== 'text' && clip.content_type !== 'code') return null;
    return detectColor(clip.content);
  }, [clip.content, clip.content_type]);

  // Lazy fetch link preview for link clips without OG data
  const updateClipInList = useClipStore((s) => s.updateClipInList);
  useEffect(() => {
    if (!isVisible || clip.content_type !== 'link') return;
    if (clip.og_description || clip.og_image || clip.favicon) return;
    let cancelled = false;
    (async () => {
      try {
        const preview = await invoke<{ title?: string; description?: string; image?: string; favicon?: string }>(
          'fetch_link_preview', { url: clip.content.trim() }
        );
        if (cancelled) return;
        // Update clip in store if we got new data
        if (preview.description || preview.image || preview.favicon) {
          const updated: Clip = {
            ...clip,
            og_description: preview.description || clip.og_description,
            og_image: preview.image || clip.og_image,
            favicon: preview.favicon || clip.favicon,
          };
          updateClipInList(updated);
        }
      } catch { /* link preview fetch failed — non-critical */ }
    })();
    return () => { cancelled = true; };
  }, [isVisible, clip.content_type, clip.id, clip.og_description, clip.og_image, clip.favicon]);

  const timeStr = useMemo(() => {
    try {
      const d = new Date(clip.created_at);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  }, [clip.created_at]);

  const shortId = useMemo(() => {
    return clip.id.length > 6 ? clip.id.slice(0, 2).toUpperCase() + '-' + clip.id.slice(-4).toUpperCase() : clip.id;
  }, [clip.id]);

  const statusClass = useMemo(() => {
    if (clip.privacy_flag) return ' cn-clip-visual__status--private';
    if (clip.pinned) return ' cn-clip-visual__status--pinned';
    if (clip.favorited) return ' cn-clip-visual__status--favorite';
    return '';
  }, [clip.privacy_flag, clip.pinned, clip.favorited]);

  const badgeLabel = useMemo(() => {
    switch (clip.content_type) {
      case 'text':
        return t('clip_types.text', 'TEXT');
      case 'code':
        return t('clip_types.code', 'CODE');
      case 'link':
        return t('clip_types.link', 'LINK');
      case 'image':
        return t('clip_types.image', 'IMG');
      case 'file':
        return t('clip_types.file', 'FILE');
      case 'files':
        return t('clip_types.files', 'FILES');
      default:
        return t('clip_types.text', 'TEXT');
    }
  }, [clip.content_type, t]);

  // Extract hostname and full URL for browser clips
  const { hostname, fullUrl } = useMemo(() => {
    if (clip.source_url) {
      try {
        const h = new URL(clip.source_url).hostname.replace(/^www\./, '');
        return { hostname: h, fullUrl: clip.source_url };
      } catch { /* fallthrough */ }
    }
    if (clip.content_type === 'link' && clip.content) {
      try {
        const h = new URL(clip.content.trim()).hostname.replace(/^www\./, '');
        return { hostname: h, fullUrl: clip.content.trim() };
      } catch { /* fallthrough */ }
    }
    return { hostname: null, fullUrl: null };
  }, [clip.source_url, clip.content_type, clip.content]);

  // Handle clicking on hostname → confirm → open in browser
  const handleOpenUrl = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    if (!fullUrl) return;
    void (async () => {
      const shortUrl = fullUrl.length > 60 ? fullUrl.slice(0, 57) + '...' : fullUrl;
      const shouldOpen = await showConfirm({
        title: t('actions.open', 'OPEN'),
        message: t('dialogs.open_in_browser', {
          url: shortUrl,
          defaultValue: `Open in browser?\n\n${shortUrl}`,
        }),
        confirmLabel: t('actions.open', 'OPEN'),
        cancelLabel: t('actions.cancel', 'CANCEL'),
      });
      if (!shouldOpen) return;

      const opened = await openExternalUrl(fullUrl);
      if (!opened) {
        await showAlert({
          title: t('actions.open', 'OPEN'),
          message: t('messages.could_not_open_url', {
            url: shortUrl,
            defaultValue: `Could not open:\n\n${shortUrl}`,
          }),
        });
      }
    })();
  }, [fullUrl, showAlert, showConfirm, t]);

  const contentClass = useMemo(() => {
    if (clip.content_type === 'image') return 'cn-clip-content cn-clip-content--image';
    if (clip.content_type === 'code') return 'cn-clip-content cn-clip-content--code';
    if (clip.content_type === 'files') return 'cn-clip-content cn-clip-content--files';
    if (clip.content_type === 'text' && clip.content.length > 80) return 'cn-clip-content cn-clip-content--long-text';
    return 'cn-clip-content';
  }, [clip.content_type, clip.content.length]);

  const highlightedSnippet = useMemo(
    () => (highlightQuery ? buildHighlightedSnippet(clip.content, highlightQuery) : null),
    [clip.content, highlightQuery],
  );

  // Syntax highlighting for code clips
  const syntaxHtml = useMemo(() => {
    if (clip.content_type !== 'code' || highlightQuery) return null;
    return highlightToHtml(clip.content, 500);
  }, [clip.content, clip.content_type, highlightQuery]);

  // OCR handler for image clips
  const handleOcr = useCallback(async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (ocrBusy || !canUseOcr) return;
    setOcrBusy(true);
    try {
      const text = await invoke<string>('ocr_image', { id: clip.id });
      if (text) {
        await navigator.clipboard.writeText(text);
        await showAlert({
          title: t('actions.ocr', 'OCR'),
          message: t('messages.ocr_copied', {
            chars: text.length,
            defaultValue: `Extracted ${text.length} characters and copied to clipboard.`,
          }),
        });
      }
    } catch (err) {
      console.error('[ClipCard] OCR failed:', err);
    }
    setOcrBusy(false);
  }, [canUseOcr, clip.id, ocrBusy, showAlert, t]);

  // ── Build className ────────────────────────
  const wrapperClass = useMemo(() => {
    let cls = 'cn-clip-wrapper';
    if (isActive) cls += ' cn-clip-wrapper--active';
    if (isSelected) cls += ' cn-clip-wrapper--selected';
    if (isFocused) cls += ' cn-clip-wrapper--focused';
    return cls;
  }, [isActive, isFocused, isSelected]);

  if (!isVisible) {
    return (
      <div
        ref={ref}
        className="cn-clip-wrapper cn-clip-skeleton"
        style={{ minHeight: getEstimatedHeight(clip) }}
      />
    );
  }

  return (
    <div
      ref={ref}
      className={wrapperClass}
      data-focus-idx={focusIndex}
      onClick={(e) => onClick(clip, e)}
      onMouseDown={(e) => {
        // Left button + compose mode → start drag immediately
        if (e.button === 0 && isComposeMode && onStartDrag) {
          onStartDrag(clip, e);
        }
      }}
      onContextMenu={(e) => { if (onContextMenu) { e.preventDefault(); onContextMenu(e, clip); } }}
    >

      <div className="cn-clip-visual">
        {/* Color swatch strip for detected color values */}
        {detectedColor && (
          <div
            className="cn-card__color-swatch"
            style={{ backgroundColor: detectedColor }}
            title={detectedColor}
          />
        )}

        <div className="cn-clip-visual__header">
          <div className="cn-clip-visual__header-left">
            <span className="cn-clip-badge">{badgeLabel}</span>
            {hostname ? (
              <span
                className="cn-clip-visual__web-source"
                onClick={handleOpenUrl}
                title={fullUrl || ''}
              >
                {clip.favicon ? (
                  <img
                    src={clip.favicon}
                    alt=""
                    className="cn-clip-visual__favicon"
                    onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                  />
                ) : (
                  <IconGlobe size={10} className="cn-clip-visual__favicon-icon" />
                )}
                <span className="cn-clip-visual__hostname">{hostname}</span>
              </span>
            ) : clip.source_app && (
              <span className="cn-clip-visual__source">{clip.source_app}</span>
            )}
            {canShowSourceFileChip(clip) && (
              <button
                type="button"
                className="cn-clip-visual__file-chip"
                title={clip.source_file_path || clip.source_file_name || ''}
                onClick={(e) => {
                  e.stopPropagation();
                  onSourceFileClick?.(clip);
                }}
              >
                {t('labels.file', 'FILE:')} {clip.source_file_name}
              </button>
            )}
          </div>
          <span className={`cn-clip-visual__status${statusClass}`} />
        </div>

        <div className={contentClass}>
          {clip.content_type === 'files' ? (
            <FileClipPreview content={clip.content} />
          ) : clip.content_type === 'image' ? (
            thumbSrc ? (
              <img loading="lazy" src={thumbSrc} alt="" />
            ) : (
              <span className="cn-clip-content__loading">{t('status.loading', 'LOADING...')}</span>
            )
          ) : syntaxHtml ? (
            <pre
              className="cn-clip-content__syntax"
              dangerouslySetInnerHTML={{ __html: syntaxHtml }}
            />
          ) : highlightedSnippet ? (
            <span className="cn-clip-content__highlighted">
              {highlightedSnippet.map((part, index) =>
                part.highlighted ? <mark key={index}>{part.text}</mark> : <span key={index}>{part.text}</span>)}
            </span>
          ) : (
            clip.content.slice(0, 500)
          )}
        </div>

        {/* Link preview: OG description + image */}
        {clip.content_type === 'link' && (clip.og_description || clip.og_image) && (
          <div className="cn-card__link-preview">
            {clip.og_image && (
              <img
                src={clip.og_image}
                alt=""
                className="cn-card__link-og-image"
                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
              />
            )}
            {clip.og_description && (
              <span className="cn-card__link-desc">{clip.og_description}</span>
            )}
          </div>
        )}

        <div className="cn-clip-visual__footer">
          <span>{timeStr}</span>

          {/* ── Quick actions (inline in footer) ── */}
          <div className="cn-clip-actions">
            {clip.content_type === 'image' && canUseOcr && (
              <button
                className={`cn-clip-actions__btn${ocrBusy ? ' cn-clip-actions__btn--busy' : ''}`}
                onClick={handleOcr}
                title={t('actions.ocr', 'OCR')}
                disabled={ocrBusy}
              >
                <IconEye size={10} />
              </button>
            )}
            {onCopy && (
              <button
                className="cn-clip-actions__btn"
                onClick={(e) => { e.stopPropagation(); onCopy(clip); }}
                title={t('actions.copy')}
              >
                <IconCopy size={10} />
              </button>
            )}
            {onPin && (
              <button
                className={`cn-clip-actions__btn${clip.pinned ? ' cn-clip-actions__btn--active' : ''}`}
                onClick={(e) => { e.stopPropagation(); onPin(clip); }}
                title={clip.pinned ? t('actions.unpin') : t('actions.pin')}
              >
                <IconPin size={10} />
              </button>
            )}
            {onDelete && (
              <button
                className="cn-clip-actions__btn cn-clip-actions__btn--danger"
                onClick={(e) => { e.stopPropagation(); onDelete(clip); }}
                title={t('actions.delete')}
              >
                <IconDelete size={10} />
              </button>
            )}
          </div>

          <span>{shortId}</span>
        </div>
      </div>
    </div>
  );
}
