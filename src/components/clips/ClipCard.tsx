import { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { IconCopy, IconPin, IconDelete, IconGlobe } from '../common/BrutalIcons';
import type { Clip } from '../../lib/types';
import { getEstimatedHeight } from '../../lib/layout';
import { useClipStore } from '../../store/clipStore';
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
  isComposeMode?: boolean;
  /** Highlighted search snippet HTML (contains <mark> tags) */
  snippet?: string;
  onClick: (clip: Clip, e: React.MouseEvent) => void;
  onStartDrag?: (clip: Clip, e: React.MouseEvent) => void;
  onPin?: (clip: Clip) => void;
  onDelete?: (clip: Clip) => void;
  onCopy?: (clip: Clip) => void;
  onContextMenu?: (e: React.MouseEvent, clip: Clip) => void;
}

export function ClipCard({
  clip,
  isActive,
  isSelected = false,
  isComposeMode = false,
  snippet,
  onClick,
  onStartDrag,
  onPin,
  onDelete,
  onCopy,
  onContextMenu,
}: ClipCardProps) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [thumbSrc, setThumbSrc] = useState<string | null>(null);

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
    const map: Record<string, string> = {
      text: 'TEXT', code: 'CODE', link: 'LINK', image: 'IMG', file: 'FILE',
    };
    return map[clip.content_type] ?? 'TEXT';
  }, [clip.content_type]);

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
    const shortUrl = fullUrl.length > 60 ? fullUrl.slice(0, 57) + '...' : fullUrl;
    if (window.confirm(`Open in browser?\n\n${shortUrl}`)) {
      invoke('plugin:shell|open', { path: fullUrl }).catch(() => {
        window.open(fullUrl, '_blank');
      });
    }
  }, [fullUrl]);

  const contentClass = useMemo(() => {
    if (clip.content_type === 'image') return 'cn-clip-content cn-clip-content--image';
    if (clip.content_type === 'code') return 'cn-clip-content cn-clip-content--code';
    if (clip.content_type === 'text' && clip.content.length > 80) return 'cn-clip-content cn-clip-content--long-text';
    return 'cn-clip-content';
  }, [clip.content_type, clip.content.length]);

  // ── Build className ────────────────────────
  const wrapperClass = useMemo(() => {
    let cls = 'cn-clip-wrapper';
    if (isActive) cls += ' cn-clip-wrapper--active';
    if (isSelected) cls += ' cn-clip-wrapper--selected';
    return cls;
  }, [isActive, isSelected]);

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
          </div>
          <span className={`cn-clip-visual__status${statusClass}`} />
        </div>

        <div className={contentClass}>
          {clip.content_type === 'image' ? (
            thumbSrc ? (
              <img loading="lazy" src={thumbSrc} alt="" />
            ) : (
              <span className="cn-clip-content__loading">Loading...</span>
            )
          ) : snippet ? (
            <span
              className="cn-clip-content__highlighted"
              dangerouslySetInnerHTML={{ __html: snippet }}
            />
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
