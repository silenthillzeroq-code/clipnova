import { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import {
  Copy, Bot, Link2, Pin, Star, Trash2, Save, Eye,
  Info, Brain, Zap, X,
} from 'lucide-react';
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
  const sourceRef = useRef<HTMLDivElement>(null);
  const aiMetaRef = useRef<HTMLDivElement>(null);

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
    if (!showSource && !showAiMeta) return;
    const handler = (e: MouseEvent) => {
      if (showSource && sourceRef.current && !sourceRef.current.contains(e.target as Node)) setShowSource(false);
      if (showAiMeta && aiMetaRef.current && !aiMetaRef.current.contains(e.target as Node)) setShowAiMeta(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showSource, showAiMeta]);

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
              title="Source info"
            >
              <Info size={13} />
              <span>SRC</span>
            </button>
            {showSource && (
              <div className="cn-detail__popup">
                <div className="cn-detail__popup-header">
                  <span>SOURCE</span>
                  <button className="cn-detail__popup-close" onClick={() => setShowSource(false)}><X size={12} /></button>
                </div>
                {clip.source_app && (
                  <div className="cn-detail__source-row">
                    <span className="cn-detail__source-label">APP:</span>
                    <span className="cn-detail__source-value">{clip.source_app}</span>
                  </div>
                )}
                {clip.source_url && (
                  <div className="cn-detail__source-row">
                    <span className="cn-detail__source-label">URL:</span>
                    <span className="cn-detail__source-value">{clip.source_url}</span>
                  </div>
                )}
                <div className="cn-detail__source-row">
                  <span className="cn-detail__source-label">TIME:</span>
                  <span className="cn-detail__source-value">{timeStr}</span>
                </div>
              </div>
            )}
          </div>

          {/* AI META popup button */}
          {hasAiMeta && (
            <div ref={aiMetaRef} className="cn-detail__popup-anchor">
              <button
                className={`cn-detail__info-btn${showAiMeta ? ' cn-detail__info-btn--active' : ''}`}
                onClick={() => { setShowAiMeta(!showAiMeta); setShowSource(false); }}
                title="AI meta"
              >
                <Brain size={13} />
                <span>AI</span>
              </button>
              {showAiMeta && (
                <div className="cn-detail__popup">
                  <div className="cn-detail__popup-header">
                    <span>AI META</span>
                    <button className="cn-detail__popup-close" onClick={() => setShowAiMeta(false)}><X size={12} /></button>
                  </div>
                  {clip.ai_category && (
                    <div className="cn-detail__source-row">
                      <span className="cn-detail__source-label">CATEGORY:</span>
                      <span className="cn-detail__source-value">{clip.ai_category}</span>
                    </div>
                  )}
                  {clip.ai_summary && (
                    <div className="cn-detail__source-row">
                      <span className="cn-detail__source-label">SUMMARY:</span>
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
            <button className="cn-detail__save-btn" onClick={saveContent} title="Save (Ctrl+S)">
              <Save size={14} />
            </button>
          )}
          <button className="cn-detail__hdr-btn" onClick={handleCopy} title={t('actions.copy')}>
            <Copy size={14} />
          </button>
          {clip.content_type === 'image' && (
            <button className="cn-detail__hdr-btn" onClick={handleOcr} title="OCR">
              <Eye size={14} />
            </button>
          )}
          <button className="cn-detail__hdr-btn" title="AI"><Bot size={14} /></button>
          <button className="cn-detail__hdr-btn" title="Related"><Link2 size={14} /></button>
          <button
            className={`cn-detail__hdr-btn${clip.pinned ? ' cn-detail__hdr-btn--active' : ''}`}
            onClick={() => togglePin(clip.id)}
            title="Pin"
          >
            <Pin size={14} />
          </button>
          <button
            className={`cn-detail__hdr-btn${clip.favorited ? ' cn-detail__hdr-btn--active' : ''}`}
            onClick={() => toggleFavorite(clip.id)}
            title="Favorite"
          >
            <Star size={14} />
          </button>
          <button
            className="cn-detail__hdr-btn cn-detail__hdr-btn--danger"
            onClick={() => deleteClip(clip.id)}
            title="Delete"
          >
            <Trash2 size={14} />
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
                    {tr.requires_ai && <Zap size={10} />}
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
              <div className="cn-detail__loading">Loading image...</div>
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
