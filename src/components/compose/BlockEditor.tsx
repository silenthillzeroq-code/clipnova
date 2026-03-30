import { useState, useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { invoke } from '@tauri-apps/api/core';
import {
  IconClose, IconSave, IconCaseSensitive, IconCaseUpper, IconCaseLower, IconScissors,
  IconArrowUpDown, IconCopy, IconRotate, IconCode2, IconLink, IconHash,
  IconSortAsc, IconSortDesc, IconEraser,
} from '../common/BrutalIcons';
import { useTranslation } from 'react-i18next';
import { useComposeStore } from '../../store/composeStore';
import type { ComposeBlock } from '../../lib/types';
import { resolveClipImageSource } from '../../lib/clipImage';
import {
  parseComposeMediaMeta,
  resolveComposeMediaCaption,
  resolveComposeMediaInlineImage,
  serializeComposeMediaMeta,
} from '../../lib/composeMedia';
import { TipTapEditor } from './TipTapEditor';
import { ImageEditor } from '../clips/ImageEditor';
import { useAppDialogs } from '../common/AppDialogs';
import './BlockEditor.css';

interface BlockEditorProps {
  block: ComposeBlock;
  onClose: () => void;
}

function toTitleCase(str: string): string {
  return str.replace(/\w\S*/g, (txt) => txt.charAt(0).toUpperCase() + txt.slice(1).toLowerCase());
}

function deduplicateLines(text: string): string {
  const lines = text.split('\n');
  const seen = new Set<string>();
  return lines.filter((line) => {
    if (seen.has(line)) return false;
    seen.add(line);
    return true;
  }).join('\n');
}

function sortLines(text: string, desc = false): string {
  const lines = text.split('\n');
  lines.sort((a, b) => (desc ? b.localeCompare(a) : a.localeCompare(b)));
  return lines.join('\n');
}

function reverseLines(text: string): string {
  return text.split('\n').reverse().join('\n');
}

function trimLines(text: string): string {
  return text.split('\n').map((line) => line.trim()).join('\n');
}

function htmlToPlainText(value: string): string {
  const temp = document.createElement('div');
  temp.innerHTML = value;
  return temp.textContent || temp.innerText || '';
}

function isImageDataUrl(value: string | null | undefined): value is string {
  return typeof value === 'string' && value.startsWith('data:image/');
}

function shouldStoreImageContent(block: ComposeBlock): boolean {
  return !block.source_clip_id || isImageDataUrl(block.content);
}

function buildImageBlockMeta(meta: string | null, editedAt: string): string {
  let parsed: Record<string, unknown> = {};
  if (meta) {
    try {
      const value = JSON.parse(meta) as unknown;
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        parsed = value as Record<string, unknown>;
      }
    } catch {
      parsed = {};
    }
  }

  return JSON.stringify({
    ...parsed,
    imageEditedAt: editedAt,
  });
}

function buildMediaBlockMeta(
  meta: string | null,
  options: {
    caption: string;
    imageData?: string | null;
    editedAt?: string | null;
  },
): string | null {
  const nextMeta = parseComposeMediaMeta(meta);

  if (options.caption.trim()) {
    nextMeta.caption = options.caption.trim();
  } else {
    delete nextMeta.caption;
  }

  if (options.imageData && isImageDataUrl(options.imageData)) {
    nextMeta.imageContent = options.imageData;
  }

  if (options.editedAt) {
    nextMeta.imageEditedAt = options.editedAt;
  }

  return serializeComposeMediaMeta(nextMeta);
}

export function BlockEditor({ block, onClose }: BlockEditorProps) {
  const { t } = useTranslation();
  const { showConfirm } = useAppDialogs();
  const [content, setContent] = useState(block.content ?? '');
  const [imageSrc, setImageSrc] = useState<string | null>(
    isImageDataUrl(block.content) ? block.content : resolveComposeMediaInlineImage(block.meta),
  );
  const [mediaCaption, setMediaCaption] = useState(resolveComposeMediaCaption(block.meta));
  const [imageDirty, setImageDirty] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const imageExportRef = useRef<(() => string | null) | null>(null);
  const updateBlock = useComposeStore((state) => state.updateBlock);

  const isCode = block.block_type === 'code';
  const isImage = block.block_type === 'image';
  const isMedia = block.block_type === 'media';
  const hasUnsavedChanges = isImage
    ? imageDirty
    : isMedia
      ? imageDirty || content !== (block.content ?? '') || mediaCaption !== resolveComposeMediaCaption(block.meta)
      : content !== (block.content ?? '');

  useEffect(() => {
    if (isImage || isMedia) {
      return;
    }

    const timer = window.setTimeout(() => textareaRef.current?.focus(), 50);
    return () => window.clearTimeout(timer);
  }, [isImage, isMedia]);

  useEffect(() => {
    if (!isImage && !isMedia) {
      return;
    }

    let cancelled = false;
    const inlineImage = isImage
      ? (isImageDataUrl(block.content) ? block.content : null)
      : resolveComposeMediaInlineImage(block.meta);

    if (inlineImage) {
      setImageSrc(inlineImage);
      setImageDirty(false);
      return;
    }

    if (!block.source_clip_id) {
      setImageSrc(isImage ? (block.content ?? null) : null);
      setImageDirty(false);
      return;
    }

    const sourceClipId = block.source_clip_id;
    setImageSrc(null);
    setImageDirty(false);

    (async () => {
      if (cancelled) {
        return;
      }

      const resolved = await resolveClipImageSource(sourceClipId, 'auto');
      if (!cancelled) {
        setImageSrc(resolved.src);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [block.content, block.meta, block.source_clip_id, isImage, isMedia]);

  useEffect(() => {
    if (!isMedia) {
      return;
    }

    setMediaCaption(resolveComposeMediaCaption(block.meta));
  }, [block.meta, isMedia]);

  const persistImageChanges = useCallback(async (
    liveImageData: string | null,
    options?: { saveToClip?: boolean; closeAfterSave?: boolean },
  ) => {
    const saveToClip = options?.saveToClip ?? false;
    const closeAfterSave = options?.closeAfterSave ?? false;
    const editedAt = new Date().toISOString();
    const nextContent = liveImageData && shouldStoreImageContent(block)
      ? liveImageData
      : block.content;

    if (saveToClip && liveImageData && block.source_clip_id) {
      await invoke('save_edited_image', {
        clipId: block.source_clip_id,
        base64Data: liveImageData,
      });
    }

    await updateBlock({
      ...block,
      content: nextContent,
      meta: buildImageBlockMeta(block.meta, editedAt),
    });

    if (typeof nextContent === 'string') {
      setContent(nextContent);
    }

    if (isImageDataUrl(nextContent)) {
      setImageSrc(nextContent);
    } else if (liveImageData) {
      setImageSrc(liveImageData);
    }

    setImageDirty(false);

    if (closeAfterSave) {
      onClose();
    }
  }, [block, onClose, updateBlock]);

  const persistMediaChanges = useCallback(async (
    liveImageData: string | null,
    options?: { saveToClip?: boolean; closeAfterSave?: boolean },
  ) => {
    const saveToClip = options?.saveToClip ?? false;
    const closeAfterSave = options?.closeAfterSave ?? false;
    const editedAt = new Date().toISOString();

    if (saveToClip && liveImageData && block.source_clip_id) {
      await invoke('save_edited_image', {
        clipId: block.source_clip_id,
        base64Data: liveImageData,
      });
    }

    const nextMeta = buildMediaBlockMeta(block.meta, {
      caption: mediaCaption,
      imageData: isImageDataUrl(liveImageData) ? liveImageData : null,
      editedAt: imageDirty ? editedAt : null,
    });

    await updateBlock({
      ...block,
      content,
      meta: nextMeta,
    });

    if (isImageDataUrl(liveImageData)) {
      setImageSrc(liveImageData);
    }

    setImageDirty(false);

    if (closeAfterSave) {
      onClose();
    }
  }, [block, content, imageDirty, mediaCaption, onClose, updateBlock]);

  const handleImageEditorSaved = useCallback(async () => {
    const liveImageData = imageExportRef.current?.() ?? null;
    if (!isImageDataUrl(liveImageData)) {
      return;
    }

    if (isMedia) {
      await persistMediaChanges(liveImageData, { saveToClip: false });
      return;
    }

    await persistImageChanges(liveImageData, { saveToClip: false });
  }, [isMedia, persistImageChanges, persistMediaChanges]);

  const handleSave = useCallback(async () => {
    if (isImage) {
      const liveImageData = imageExportRef.current?.() ?? null;
      if (imageDirty && isImageDataUrl(liveImageData)) {
        await persistImageChanges(liveImageData, {
          saveToClip: true,
          closeAfterSave: true,
        });
        return;
      }

      onClose();
      return;
    }

    if (isMedia) {
      const liveImageData = imageExportRef.current?.() ?? null;
      await persistMediaChanges(liveImageData, {
        saveToClip: imageDirty && isImageDataUrl(liveImageData),
        closeAfterSave: true,
      });
      return;
    }

    await updateBlock({ ...block, content });
    onClose();
  }, [block, content, imageDirty, isImage, isMedia, onClose, persistImageChanges, persistMediaChanges, updateBlock]);

  const requestClose = useCallback(async () => {
    if (!hasUnsavedChanges) {
      onClose();
      return;
    }

    const confirmed = await showConfirm({
      title: t('image_editor.unsaved_title', 'UNSAVED CHANGES'),
      message: t('image_editor.unsaved_message', 'Discard unsaved editor changes?'),
      confirmLabel: t('image_editor.discard_changes', 'DISCARD'),
      dangerous: true,
    });

    if (confirmed) {
      onClose();
    }
  }, [hasUnsavedChanges, onClose, showConfirm, t]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        void requestClose();
      }
      if ((event.ctrlKey || event.metaKey) && event.key === 's') {
        event.preventDefault();
        void handleSave();
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [handleSave, requestClose]);

  const applyTransform = useCallback((fn: (text: string) => string) => {
    if (isCode) {
      setContent((prev) => fn(prev));
      return;
    }

    const plainText = htmlToPlainText(content);
    const transformed = fn(plainText);
    const html = transformed.split('\n').map((line) => `<p>${line || '<br>'}</p>`).join('');
    setContent(html);
  }, [content, isCode]);

  const typeLabel = (block.block_type ?? 'text').toUpperCase();
  const notePlainText = isCode ? content : htmlToPlainText(content);
  const noteWordCount = notePlainText.split(/\s+/).filter(Boolean).length;
  const noteLineCount = notePlainText ? notePlainText.split('\n').length : 0;

  const ToolBtn = ({ icon: Icon, label, action }: { icon: typeof IconClose; label: string; action: () => void }) => (
    <button className="cn-block-editor__tool-btn" onClick={action} title={label}>
      <Icon size={13} />
      <span>{label}</span>
    </button>
  );

  return createPortal(
    <div className="cn-block-editor">
      <div className="cn-block-editor__backdrop" onClick={() => { void requestClose(); }} />
      <div className="cn-block-editor__modal">
        <div className="cn-block-editor__header">
          <div className="cn-block-editor__header-left">
            <span className="cn-block-editor__type-badge">{typeLabel}</span>
            {!isImage && !isMedia && (
              <button
                className={`cn-block-editor__tools-toggle${showTools ? ' is-active' : ''}`}
                onClick={() => setShowTools(!showTools)}
                title={t('tooltips.text_transform_tools', 'Text transform tools')}
              >
                <IconCode2 size={13} />
                <span>{t('sections.tools', 'TOOLS')}</span>
              </button>
            )}
            <span className="cn-block-editor__hint">ESC to close · Ctrl+S to save</span>
          </div>
          <div className="cn-block-editor__header-right">
            <button className="cn-block-editor__btn" onClick={() => { void handleSave(); }} title={t('tooltips.save')}>
              <IconSave size={14} />
              <span>{t('actions.save')}</span>
            </button>
            <button className="cn-block-editor__btn cn-block-editor__btn--close" onClick={() => { void requestClose(); }} title={t('tooltips.close')}>
              <IconClose size={14} />
            </button>
          </div>
        </div>

        {showTools && (
          <div className="cn-block-editor__tools-strip">
            <div className="cn-block-editor__tools-group">
              <span className="cn-block-editor__tools-label">{t('tools.case', 'CASE')}</span>
              <ToolBtn icon={IconCaseUpper} label="UPPER" action={() => applyTransform((value) => value.toUpperCase())} />
              <ToolBtn icon={IconCaseLower} label="lower" action={() => applyTransform((value) => value.toLowerCase())} />
              <ToolBtn icon={IconCaseSensitive} label="Title" action={() => applyTransform(toTitleCase)} />
            </div>
            <div className="cn-block-editor__tools-divider" />
            <div className="cn-block-editor__tools-group">
              <span className="cn-block-editor__tools-label">{t('tools.lines', 'LINES')}</span>
              <ToolBtn icon={IconScissors} label="Trim" action={() => applyTransform(trimLines)} />
              <ToolBtn icon={IconSortAsc} label="Sort ↑" action={() => applyTransform((value) => sortLines(value, false))} />
              <ToolBtn icon={IconSortDesc} label="Sort ↓" action={() => applyTransform((value) => sortLines(value, true))} />
              <ToolBtn icon={IconCopy} label="Dedup" action={() => applyTransform(deduplicateLines)} />
              <ToolBtn icon={IconRotate} label="Reverse" action={() => applyTransform(reverseLines)} />
              <ToolBtn icon={IconEraser} label="Empty ×" action={() => applyTransform((value) => value.split('\n').filter((line) => line.trim()).join('\n'))} />
            </div>
            <div className="cn-block-editor__tools-divider" />
            <div className="cn-block-editor__tools-group">
              <span className="cn-block-editor__tools-label">{t('tools.encode', 'ENCODE')}</span>
              <ToolBtn icon={IconLink} label="URL Enc" action={() => applyTransform(encodeURIComponent)} />
              <ToolBtn icon={IconLink} label="URL Dec" action={() => applyTransform((value) => {
                try {
                  return decodeURIComponent(value);
                } catch {
                  return value;
                }
              })} />
              <ToolBtn icon={IconHash} label="Base64 Enc" action={() => applyTransform((value) => {
                try {
                  return btoa(value);
                } catch {
                  return value;
                }
              })} />
              <ToolBtn icon={IconHash} label="Base64 Dec" action={() => applyTransform((value) => {
                try {
                  return atob(value);
                } catch {
                  return value;
                }
              })} />
            </div>
            <div className="cn-block-editor__tools-divider" />
            <div className="cn-block-editor__tools-group">
              <span className="cn-block-editor__tools-label">{t('tools.other', 'OTHER')}</span>
              <ToolBtn icon={IconArrowUpDown} label="Flip ⇄" action={() => applyTransform((value) => value.split('').reverse().join(''))} />
            </div>
          </div>
        )}

        <div className="cn-block-editor__body">
          {isImage ? (
            <div className="cn-block-editor__image-wrapper">
              {imageSrc ? (
                <ImageEditor
                  imageSrc={imageSrc}
                  clipId={block.source_clip_id ?? block.id}
                  onSaved={() => { void handleImageEditorSaved(); }}
                  onDirtyChange={setImageDirty}
                  registerExportImage={(exportImage) => {
                    imageExportRef.current = exportImage;
                  }}
                />
              ) : (
                <div className="cn-block-editor__image-wrapper">
                  <span className="cn-block-editor__hint">{t('status.loading', 'LOADING...')}</span>
                </div>
              )}
            </div>
          ) : isMedia ? (
            <div className="cn-block-editor__media-layout">
              <div className="cn-block-editor__media-stage">
                {imageSrc ? (
                  <div className="cn-block-editor__image-wrapper">
                    <ImageEditor
                      imageSrc={imageSrc}
                      clipId={block.source_clip_id ?? block.id}
                      onSaved={() => { void handleImageEditorSaved(); }}
                      onDirtyChange={setImageDirty}
                      registerExportImage={(exportImage) => {
                        imageExportRef.current = exportImage;
                      }}
                    />
                  </div>
                ) : (
                  <div className="cn-block-editor__media-placeholder">
                    <span className="cn-block-editor__media-placeholder-label">
                      {t('compose.block_types.image')}
                    </span>
                    <span className="cn-block-editor__media-placeholder-hint">
                      {t('compose.drop_clip_here')}
                    </span>
                  </div>
                )}
              </div>

              <div className="cn-block-editor__media-sidebar">
                <label className="cn-block-editor__media-field">
                  <span className="cn-block-editor__media-field-label">
                    {t('compose.slide_template_content.caption')}
                  </span>
                  <input
                    className="cn-block-editor__media-input"
                    value={mediaCaption}
                    onChange={(event) => setMediaCaption(event.target.value)}
                    placeholder={t('compose.slide_template_content.caption')}
                  />
                </label>

                <div className="cn-block-editor__media-field cn-block-editor__media-field--notes">
                  <span className="cn-block-editor__media-field-label">
                    {t('compose.slide_template_content.notes')}
                  </span>
                  <div className="cn-block-editor__tiptap-wrapper cn-block-editor__tiptap-wrapper--media">
                    <TipTapEditor
                      initialContent={content}
                      onChange={setContent}
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : isCode ? (
            <textarea
              ref={textareaRef}
              className={`cn-block-editor__textarea${isCode ? ' cn-block-editor__textarea--code' : ''}`}
              value={content}
              onChange={(event) => setContent(event.target.value)}
              spellCheck={false}
            />
          ) : (
            <div className="cn-block-editor__tiptap-wrapper">
              <TipTapEditor
                initialContent={content}
                onChange={setContent}
                autofocus
              />
            </div>
          )}
        </div>

        {!isImage && (
          <div className="cn-block-editor__footer">
            {isMedia && <span>{mediaCaption.length} caption chars</span>}
            <span>{notePlainText.length} chars</span>
            <span>{noteLineCount} lines</span>
            <span>{noteWordCount} words</span>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
