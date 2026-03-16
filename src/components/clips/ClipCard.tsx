import { useRef, useState, useEffect, useMemo } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Copy, Pin, Trash2 } from 'lucide-react';
import type { Clip } from '../../lib/types';
import { getEstimatedHeight } from '../../lib/layout';
import './ClipCard.css';

interface ClipCardProps {
  clip: Clip;
  isActive: boolean;
  isSelected?: boolean;
  isComposeMode?: boolean;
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
  onClick,
  onStartDrag,
  onPin,
  onDelete,
  onCopy,
  onContextMenu,
}: ClipCardProps) {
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
        <div className="cn-clip-visual__header">
          <div className="cn-clip-visual__header-left">
            <span className="cn-clip-badge">{badgeLabel}</span>
            {clip.source_app && (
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
          ) : (
            clip.content.slice(0, 500)
          )}
        </div>

        <div className="cn-clip-visual__footer">
          <span>{timeStr}</span>

          {/* ── Quick actions (inline in footer) ── */}
          <div className="cn-clip-actions">
            {onCopy && (
              <button
                className="cn-clip-actions__btn"
                onClick={(e) => { e.stopPropagation(); onCopy(clip); }}
                title="Copy"
              >
                <Copy size={10} />
              </button>
            )}
            {onPin && (
              <button
                className={`cn-clip-actions__btn${clip.pinned ? ' cn-clip-actions__btn--active' : ''}`}
                onClick={(e) => { e.stopPropagation(); onPin(clip); }}
                title={clip.pinned ? 'Unpin' : 'Pin'}
              >
                <Pin size={10} />
              </button>
            )}
            {onDelete && (
              <button
                className="cn-clip-actions__btn cn-clip-actions__btn--danger"
                onClick={(e) => { e.stopPropagation(); onDelete(clip); }}
                title="Delete"
              >
                <Trash2 size={10} />
              </button>
            )}
          </div>

          <span>{shortId}</span>
        </div>
      </div>
    </div>
  );
}
