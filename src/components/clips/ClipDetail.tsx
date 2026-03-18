import { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import {
  IconCopy, IconBot, IconLink, IconPin, IconStar, IconDelete, IconSave, IconEye,
  IconInfo, IconBrain, IconZap, IconClose, IconGlobe,
} from '../common/BrutalIcons';
import type { Clip } from '../../lib/types';
import { useClipStore } from '../../store/clipStore';
import { ImageEditor } from './ImageEditor';
import { CodeEditor } from './CodeEditor';
import { TextEditor } from './TextEditor';
import './ClipDetail.css';

interface TransformInfo {
  id: string;
  name: string;
  icon: string;
  requires_ai: boolean;
}

export type PaperBg = 'plain' | 'lined' | 'grid' | 'dark';
export type FontSize = 'S' | 'M' | 'L' | 'XL';
export type FontFamily = 'sans' | 'serif' | 'mono';

interface ClipDetailProps {
  clip: Clip | null;
}

export function ClipDetail({ clip }: ClipDetailProps) {
  const { t } = useTranslation();

  // — Image state
  const [imageSrc, setImageSrc] = useState<string | null>(null);

  // — Text editor state
  const [editContent, setEditContent] = useState('');
  const [isDirty, setIsDirty] = useState(false);

  // — Transforms
  const [transforms, setTransforms] = useState<TransformInfo[]>([]);

  // — Popups
  const [showSource, setShowSource] = useState(false);
  const [showAiMeta, setShowAiMeta] = useState(false);
  const [showRelated, setShowRelated] = useState(false);
  const [relatedClips, setRelatedClips] = useState<Clip[]>([]);
  const [relatedLoading, setRelatedLoading] = useState(false);
  const sourceRef = useRef<HTMLDivElement>(null);
  const aiMetaRef = useRef<HTMLDivElement>(null);
  const relatedRef = useRef<HTMLDivElement>(null);

  // — Visual presets
  const [paperBg, setPaperBg] = useState<PaperBg>('plain');
  const [fontSize, setFontSize] = useState<FontSize>('M');
  const [fontFamily, setFontFamily] = useState<FontFamily>('sans');

  // — Store actions
  const togglePin = useClipStore((s) => s.togglePin);
  const toggleFavorite = useClipStore((s) => s.toggleFavorite);
  const deleteClip = useClipStore((s) => s.deleteClip);
  const updateClipInList = useClipStore((s) => s.updateClipInList);

  // Load full-resolution image
  useEffect(() => {
    if (!clip || clip.content_type !== 'image') { setImageSrc(null); return; }
    let cancelled = false;
    (async () => {
      try {
        const src = await invoke<string>('get_image_original', { id: clip.id });
        if (!cancelled) setImageSrc(src);
      } catch {
        try {
          const thumb = await invoke<string>('get_image_thumbnail', { id: clip.id });
          if (!cancelled) setImageSrc(thumb);
        } catch { if (!cancelled) setImageSrc(null); }
      }
    })();
    return () => { cancelled = true; };
  }, [clip?.id, clip?.content_type]);

  // Sync text content
  useEffect(() => {
    if (clip && clip.content_type !== 'image') {
      setEditContent(clip.content);
      setIsDirty(false);
    }
  }, [clip?.id, clip?.content, clip?.content_type]);

  // Load transforms
  useEffect(() => {
    if (!clip || clip.content_type === 'image') { setTransforms([]); return; }
    let cancelled = false;
    (async () => {
      try {
        const result = await invoke<TransformInfo[]>('get_transforms', {
          content: clip.content, contentType: clip.content_type,
        });
        if (!cancelled) setTransforms(result);
      } catch (e) { console.error('[ClipDetail] get_transforms:', e); }
    })();
    return () => { cancelled = true; };
  }, [clip?.id, clip?.content_type, clip?.content]);

  // Close popups on outside click
  useEffect(() => {
    if (!showSource && !showAiMeta && !showRelated) return;
    const handler = (e: MouseEvent) => {
      if (showSource && sourceRef.current && !sourceRef.current.contains(e.target as Node)) setShowSource(false);
      if (showAiMeta && aiMetaRef.current && !aiMetaRef.current.contains(e.target as Node)) setShowAiMeta(false);
      if (showRelated && relatedRef.current && !relatedRef.current.contains(e.target as Node)) setShowRelated(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showSource, showAiMeta, showRelated]);

  const shortId = useMemo(() => {
    if (!clip) return '';
    return clip.id.length > 6
      ? clip.id.slice(0, 2).toUpperCase() + '-' + clip.id.slice(-4).toUpperCase()
      : clip.id;
  }, [clip]);

  const timeStr = useMemo(() => {
    if (!clip) return '';
    try { return new Date(clip.created_at).toLocaleString(); }
    catch { return clip.created_at; }
  }, [clip]);

  const saveContent = useCallback(async () => {
    if (!clip || !isDirty) return;
    try {
      const updated = await invoke<Clip>('update_clip_content', { id: clip.id, content: editContent });
      updateClipInList(updated);
      setIsDirty(false);
    } catch (e) { console.error('[ClipDetail] save:', e); }
  }, [clip, editContent, isDirty, updateClipInList]);

  const handleEditorChange = useCallback((value: string) => {
    setEditContent(value);
    setIsDirty(true);
  }, []);

  const handleCopy = useCallback(async () => {
    if (!clip) return;
    try {
      if (clip.content_type === 'image') {
        const base64 = await invoke<string>('get_image_original', { id: clip.id });
        await invoke('copy_image_to_clipboard', { base64Data: base64 });
      } else {
        await navigator.clipboard.writeText(editContent);
      }
    } catch (e) { console.error('[ClipDetail] copy:', e); }
  }, [clip, editContent]);

  const handleTransform = useCallback(async (transformId: string) => {
    if (!clip) return;
    try {
      const result = await invoke<string>('apply_transform', { content: editContent, transformId });
      setEditContent(result);
      setIsDirty(true);
    } catch (e) { console.error('[ClipDetail] transform:', e); }
  }, [clip, editContent]);

  const handleOcr = useCallback(async () => {
    if (!clip) return;
    try {
      const text = await invoke<string>('ocr_image', { id: clip.id });
      await navigator.clipboard.writeText(text);
    } catch (e) { console.error('[ClipDetail] OCR:', e); }
  }, [clip]);

  const handleToggleRelated = useCallback(async () => {
    if (!clip) return;
    if (showRelated) { setShowRelated(false); return; }
    setShowRelated(true);
    setShowSource(false);
    setShowAiMeta(false);
    setRelatedLoading(true);
    try {
      const results = await invoke<Clip[]>('find_related_clips', { clipId: clip.id });
      setRelatedClips(results);
    } catch (e) {
      console.error('[ClipDetail] find_related_clips:', e);
      setRelatedClips([]);
    }
    setRelatedLoading(false);
  }, [clip, showRelated]);

  const handleSelectRelated = useCallback(async (relatedClip: Clip) => {
    try {
      await navigator.clipboard.writeText(relatedClip.content);
    } catch { /* fallback */ }
    setShowRelated(false);
  }, []);

  const hasAiMeta = clip && (clip.ai_category || clip.ai_summary || clip.tags.length > 0);

  // Empty state
  if (!clip) {
    return (
      <div className="cn-detail">
        <div className="cn-detail__header">
          <div className="cn-detail__header-left">
            <span className="cn-detail__title">{t('panels.focus')}</span>
          </div>
        </div>
        <div className="cn-detail__empty">
          <span>{t('empty_state.select_clip')}</span>
          <span>{t('empty_state.hint')}</span>
        </div>
      </div>
    );
  }

  // Editor CSS vars for visual presets
  const editorVars = {
    '--editor-font-size': fontSize === 'S' ? '12px' : fontSize === 'M' ? '14px' : fontSize === 'L' ? '17px' : '21px',
    '--editor-font-family': fontFamily === 'serif' ? "'Georgia', 'Times New Roman', serif"
      : fontFamily === 'mono' ? 'var(--font-data)'
      : "'Inter', 'Segoe UI', sans-serif",
  } as React.CSSProperties;

  return (
    <div className="cn-detail">
      {/* ── ROW 1: FOCUS_AREA  ···  [SOURCE] [AI] [actions] ── */}
      <div className="cn-detail__header">
        <div className="cn-detail__header-left">
          <span className="cn-detail__title">{t('panels.focus')}</span>
          <span className="cn-detail__clip-id">{shortId}</span>
          {isDirty && <span className="cn-detail__dirty">●</span>}

          {/* SOURCE popup button */}
          <div ref={sourceRef} className="cn-detail__popup-anchor">
            <button
              className={`cn-detail__info-btn${showSource ? ' cn-detail__info-btn--active' : ''}`}
              onClick={() => { setShowSource(!showSource); setShowAiMeta(false); }}
              title={t('tooltips.source_info')}
            >
              <IconInfo size={13} />
              <span>{t('labels.src', 'SRC')}</span>
            </button>
            {showSource && (
              <div className="cn-detail__popup">
                <div className="cn-detail__popup-header">
                  <span>{t('labels.source', 'SOURCE')}</span>
                  <button className="cn-detail__popup-close" onClick={() => setShowSource(false)}><IconClose size={12} /></button>
                </div>

                {/* Web source with favicon */}
                {clip.source_url && (
                  <div
                    className="cn-detail__web-source-header cn-detail__web-source-header--clickable"
                    onClick={() => {
                      const url = clip.source_url || (clip.content_type === 'link' ? clip.content.trim() : '');
                      if (!url) return;
                      const shortUrl = url.length > 60 ? url.slice(0, 57) + '...' : url;
                      if (window.confirm(`Open in browser?\n\n${shortUrl}`)) {
                        invoke('plugin:shell|open', { path: url }).catch(() => window.open(url, '_blank'));
                      }
                    }}
                    title={clip.source_url || ''}
                  >
                    {clip.favicon ? (
                      <img
                        src={clip.favicon}
                        alt=""
                        className="cn-detail__web-favicon"
                        onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                      />
                    ) : (
                      <IconGlobe size={12} className="cn-detail__web-favicon-icon" />
                    )}
                    <span className="cn-detail__web-hostname">
                      {(() => { try { return new URL(clip.source_url!).hostname.replace(/^www\./, ''); } catch { return clip.source_url; } })()}
                    </span>
                    {clip.via_extension && (
                      <span className="cn-detail__via-ext-badge">{t("labels.ext", "EXT")}</span>
                    )}
                  </div>
                )}

                {clip.source_app && (
                  <div className="cn-detail__source-row">
                    <span className="cn-detail__source-label">{t('labels.app', 'APP:')}</span>
                    <span className="cn-detail__source-value">{clip.source_app}</span>
                  </div>
                )}
                {clip.source_url && (
                  <div className="cn-detail__source-row">
                    <span className="cn-detail__source-label">{t('labels.url', 'URL:')}</span>
                    <span
                      className="cn-detail__source-value cn-detail__source-value--link"
                      onClick={() => {
                        const url = clip.source_url!;
                        const shortUrl = url.length > 60 ? url.slice(0, 57) + '...' : url;
                        if (window.confirm(`${t('actions.open_in_browser', 'Open in browser?')}\n\n${shortUrl}`)) {
                          invoke('plugin:shell|open', { path: url }).catch(() => window.open(url, '_blank'));
                        }
                      }}
                      title={clip.source_url}
                    >{clip.source_url}</span>
                  </div>
                )}
                {clip.og_description && (
                  <div className="cn-detail__source-row">
                    <span className="cn-detail__source-label">{t('labels.desc', 'DESC:')}</span>
                    <span className="cn-detail__source-value">{clip.og_description}</span>
                  </div>
                )}
                {clip.page_language && (
                  <div className="cn-detail__source-row">
                    <span className="cn-detail__source-label">{t('labels.lang', 'LANG:')}</span>
                    <span className="cn-detail__source-value">{clip.page_language.toUpperCase()}</span>
                  </div>
                )}
                <div className="cn-detail__source-row">
                  <span className="cn-detail__source-label">{t('labels.time', 'TIME:')}</span>
                  <span className="cn-detail__source-value">{timeStr}</span>
                </div>

                {/* OG image preview */}
                {clip.og_image && (
                  <div className="cn-detail__og-preview">
                    <img
                      src={clip.og_image}
                      alt=""
                      className="cn-detail__og-image"
                      onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* AI META popup button */}
          {hasAiMeta && (
            <div ref={aiMetaRef} className="cn-detail__popup-anchor">
              <button
                className={`cn-detail__info-btn${showAiMeta ? ' cn-detail__info-btn--active' : ''}`}
                onClick={() => { setShowAiMeta(!showAiMeta); setShowSource(false); }}
                title={t('tooltips.ai_meta')}
              >
                <IconBrain size={13} />
                <span>{t('labels.ai', 'AI')}</span>
              </button>
              {showAiMeta && (
                <div className="cn-detail__popup">
                  <div className="cn-detail__popup-header">
                    <span>{t('labels.ai_meta', 'AI META')}</span>
                    <button className="cn-detail__popup-close" onClick={() => setShowAiMeta(false)}><IconClose size={12} /></button>
                  </div>
                  {clip.ai_category && (
                    <div className="cn-detail__source-row">
                      <span className="cn-detail__source-label">{t('labels.category', 'CATEGORY:')}</span>
                      <span className="cn-detail__source-value">{clip.ai_category}</span>
                    </div>
                  )}
                  {clip.ai_summary && (
                    <div className="cn-detail__source-row">
                      <span className="cn-detail__source-label">{t('labels.summary', 'SUMMARY:')}</span>
                      <span className="cn-detail__source-value">{clip.ai_summary}</span>
                    </div>
                  )}
                  {clip.tags.length > 0 && (
                    <div className="cn-detail__tags">
                      {clip.tags.map((tag) => (
                        <span key={tag} className="cn-detail__tag">{tag}</span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Action buttons (was ACTIONS section) */}
        <div className="cn-detail__header-right">
          {isDirty && (
            <button className="cn-detail__save-btn" onClick={saveContent} title={t('tooltips.save_ctrl_s')}>
              <IconSave size={14} />
            </button>
          )}
          <button className="cn-detail__hdr-btn" onClick={handleCopy} title={t('actions.copy')}>
            <IconCopy size={14} />
          </button>
          {clip.content_type === 'image' && (
            <button className="cn-detail__hdr-btn" onClick={handleOcr} title={t('tooltips.ocr')}>
              <IconEye size={14} />
            </button>
          )}
          <button className="cn-detail__hdr-btn" title={t('tooltips.ai')}><IconBot size={14} /></button>

          {/* Related clips button + popup */}
          <div ref={relatedRef} className="cn-detail__popup-anchor">
            <button
              className={`cn-detail__hdr-btn${showRelated ? ' cn-detail__hdr-btn--active' : ''}`}
              onClick={handleToggleRelated}
              title={t('tooltips.related')}
            >
              <IconLink size={14} />
            </button>
            {showRelated && (
              <div className="cn-detail__popup cn-detail__popup--related">
                <div className="cn-detail__popup-header">
                  <span>{t('labels.related', 'RELATED')}</span>
                  <button className="cn-detail__popup-close" onClick={() => setShowRelated(false)}><IconClose size={12} /></button>
                </div>
                {relatedLoading ? (
                  <div className="cn-detail__related-loading">{t('status.loading', 'LOADING...')}</div>
                ) : relatedClips.length === 0 ? (
                  <div className="cn-detail__related-empty">{t('labels.no_related', 'NO RELATED CLIPS')}</div>
                ) : (
                  <div className="cn-detail__related-list">
                    {relatedClips.map((rc) => (
                      <button
                        key={rc.id}
                        className="cn-detail__related-item"
                        onClick={() => handleSelectRelated(rc)}
                      >
                        <span className="cn-detail__related-badge">
                          {rc.content_type === 'text' ? 'TXT' : rc.content_type === 'code' ? 'CODE' : rc.content_type === 'link' ? 'LINK' : rc.content_type === 'image' ? 'IMG' : 'FILE'}
                        </span>
                        <span className="cn-detail__related-content">{rc.content.slice(0, 80)}{rc.content.length > 80 ? '…' : ''}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          <button
            className={`cn-detail__hdr-btn${clip.pinned ? ' cn-detail__hdr-btn--active' : ''}`}
            onClick={() => togglePin(clip.id)}
            title={t('tooltips.pin')}
          >
            <IconPin size={14} />
          </button>
          <button
            className={`cn-detail__hdr-btn${clip.favorited ? ' cn-detail__hdr-btn--active' : ''}`}
            onClick={() => toggleFavorite(clip.id)}
            title={t('tooltips.favorite')}
          >
            <IconStar size={14} />
          </button>
          <button
            className="cn-detail__hdr-btn cn-detail__hdr-btn--danger"
            onClick={() => deleteClip(clip.id)}
            title={t('tooltips.delete')}
          >
            <IconDelete size={14} />
          </button>
        </div>
      </div>

      {/* ── EDITOR (takes all remaining space) ── */}
      <div className="cn-detail__editor-area" style={editorVars}>
        {/* Visual presets bar (only for text clips) */}
        {clip.content_type !== 'image' && clip.content_type !== 'code' && (
          <div className="cn-detail__presets-bar">
            {/* Paper background */}
            <div className="cn-detail__preset-group">
              {(['plain', 'lined', 'grid', 'dark'] as PaperBg[]).map((bg) => (
                <button
                  key={bg}
                  className={`cn-detail__preset-btn${paperBg === bg ? ' cn-detail__preset-btn--active' : ''}`}
                  onClick={() => setPaperBg(bg)}
                  title={bg}
                >
                  {bg === 'plain' ? '▫' : bg === 'lined' ? '☰' : bg === 'grid' ? '▦' : '◼'}
                </button>
              ))}
              <span className="cn-detail__preset-divider" />
              {/* Font size */}
              {(['S', 'M', 'L', 'XL'] as FontSize[]).map((size) => (
                <button
                  key={size}
                  className={`cn-detail__preset-btn${fontSize === size ? ' cn-detail__preset-btn--active' : ''}`}
                  onClick={() => setFontSize(size)}
                >
                  {size}
                </button>
              ))}
              <span className="cn-detail__preset-divider" />
              {/* Font family */}
              {(['sans', 'serif', 'mono'] as FontFamily[]).map((ff) => (
                <button
                  key={ff}
                  className={`cn-detail__preset-btn${fontFamily === ff ? ' cn-detail__preset-btn--active' : ''}`}
                  onClick={() => setFontFamily(ff)}
                >
                  {ff === 'sans' ? 'Aa' : ff === 'serif' ? 'Tt' : '</>'}
                </button>
              ))}
            </div>

            {/* Transforms */}
            {transforms.length > 0 && (
              <div className="cn-detail__preset-group">
                <span className="cn-detail__preset-divider" />
                {transforms.map((tr) => (
                  <button
                    key={tr.id}
                    className={`cn-detail__preset-btn cn-detail__preset-btn--transform${tr.requires_ai ? ' cn-detail__preset-btn--ai' : ''}`}
                    onClick={() => handleTransform(tr.id)}
                    title={tr.requires_ai ? '⚡ AI' : tr.name}
                  >
                    {tr.requires_ai && <IconZap size={10} />}
                    <span>{tr.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className={`cn-detail__editor-wrap cn-detail__paper--${paperBg}`}>
          {clip.content_type === 'image' ? (
            imageSrc ? (
              <ImageEditor imageSrc={imageSrc} clipId={clip.id} onOcr={handleOcr} />
            ) : (
              <div className="cn-detail__loading">{t('status.loading', 'Loading image...')}</div>
            )
          ) : clip.content_type === 'code' ? (
            <CodeEditor
              value={editContent}
              language={clip.code_language}
              onChange={handleEditorChange}
              onSave={saveContent}
            />
          ) : (
            <TextEditor
              value={editContent}
              onChange={handleEditorChange}
              onSave={saveContent}
            />
          )}
        </div>
      </div>
    </div>
  );
}
