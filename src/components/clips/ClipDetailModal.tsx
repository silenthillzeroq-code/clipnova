import { useState, useEffect, useRef } from 'react';
import { X, Copy, Tag, Star, Pin, Trash2, Link as LinkIcon, FileText, Edit3, Check, Image as ImageIcon } from 'lucide-react';
import { useClipStore } from '../../store/clipStore';
import { useI18n } from '../../i18n';
import { renderMarkdown, highlightCode, isMarkdown } from '../../lib/markdown';
import { invoke } from '@tauri-apps/api/core';
import { ocrImage, openUrl } from '../../lib/tauri';
import { ImageEditor } from './ImageEditor';
import './ClipDetailModal.css';

export function ClipDetailModal() {
    const { clips, selectedClipId, setSelectedClipId, pendingEditImage, setPendingEditImage, togglePin, toggleFavorite, deleteClip, updateClipContent } = useClipStore();
    const { t } = useI18n();
    const [ocrText, setOcrText] = useState<string | null>(null);
    const [ocrLoading, setOcrLoading] = useState(false);
    const [imageSrc, setImageSrc] = useState<string | null>(null);
    const [editing, setEditing] = useState(false);
    const [editContent, setEditContent] = useState('');
    const [saving, setSaving] = useState(false);
    const [editingImage, setEditingImage] = useState(false);
    const textareaRef = useRef<HTMLTextAreaElement>(null);

    const clip = clips.find(c => c.id === selectedClipId);

    // Auto-open image editor when pendingEditImage flag is set
    useEffect(() => {
        if (pendingEditImage && clip?.content_type === 'image' && imageSrc) {
            setEditingImage(true);
            setPendingEditImage(false);
        }
    }, [pendingEditImage, clip, imageSrc, setPendingEditImage]);

    // Escape to close
    useEffect(() => {
        const handleKd = (e: KeyboardEvent) => {
            if (e.key === 'Escape') { setEditing(false); setSelectedClipId(null); }
        };
        window.addEventListener('keydown', handleKd);
        return () => window.removeEventListener('keydown', handleKd);
    }, [setSelectedClipId]);

    // Load image
    useEffect(() => {
        if (clip?.content_type === 'image' && clip.content) {
            if (clip.content.startsWith('file://')) {
                // File-based image: load full original via Rust command
                const fileId = clip.content.replace('file://', '');
                invoke<string>('get_image_original', { id: fileId })
                    .then(b64 => setImageSrc(b64.startsWith('data:') ? b64 : 'data:image/png;base64,' + b64))
                    .catch(() => {
                        // Fallback to thumbnail
                        invoke<string>('get_image_thumbnail', { id: fileId })
                            .then(setImageSrc)
                            .catch(() => setImageSrc(null));
                    });
            } else {
                const prefix = clip.content.startsWith('data:') ? '' : 'data:image/png;base64,';
                setImageSrc(prefix + clip.content);
            }
        } else {
            setImageSrc(null);
        }
    }, [clip?.id, clip?.content_type, clip?.content]);


    // Reset edit state when clip changes
    useEffect(() => {
        setEditing(false);
        setEditContent('');
    }, [selectedClipId]);

    const handleOcr = async () => {
        if (!clip || ocrLoading || !imageSrc) return;
        setOcrLoading(true);
        try {
            const text = await ocrImage(clip.id);
            setOcrText(text);
        } catch (e) {
            console.error('[Clipnova] OCR failed:', e);
            setOcrText(t('ocr.error') + ' OCR failed');
        } finally {
            setOcrLoading(false);
        }
    };

    const handleCopy = () => {
        if (!clip) return;
        if (clip.content_type === 'image') {
            // Use loaded imageSrc (base64) — clip.content may be file:// path
            const data = imageSrc || clip.content;
            invoke('copy_image_to_clipboard', { base64Data: data }).catch(console.error);
        } else {
            navigator.clipboard.writeText(clip.content).catch(console.error);
        }
    };

    const handleStartEdit = () => {
        if (!clip) return;
        setEditContent(clip.content);
        setEditing(true);
        setTimeout(() => textareaRef.current?.focus(), 50);
    };

    const handleSaveEdit = async () => {
        if (!clip || saving) return;
        setSaving(true);
        try {
            await updateClipContent(clip.id, editContent);
            setEditing(false);
        } catch (e) {
            console.error('[Clipnova] Save failed:', e);
        } finally {
            setSaving(false);
        }
    };

    const handleEditKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 's' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            handleSaveEdit();
        }
        if (e.key === 'Escape') {
            e.stopPropagation();
            setEditing(false);
        }
    };

    if (!clip) return null;

    const isImage = clip.content_type === 'image';
    const isLink = clip.content_type === 'link';
    const isCode = clip.content_type === 'code';
    const hasMarkdown = isMarkdown(clip.content);
    const canEdit = !isImage;

    if (editingImage && isImage) {
        return <ImageEditor clipId={clip.id} base64={imageSrc || clip.content} onClose={() => setEditingImage(false)} />;
    }

    return (
        <div className="cd-overlay" onClick={() => setSelectedClipId(null)}>
            <div className="cd-modal" onClick={e => e.stopPropagation()}>
                <header className="cd-header" data-type={clip.content_type}>
                    <div className="cd-header__left">
                        <span className="cd-type-badge">{t(`types.${clip.content_type}`) || clip.content_type.toUpperCase()}</span>
                        <span className="cd-title">{clip.source_app || t('clips.unknownSource')}</span>
                        {clip.source_url && (
                            <span
                                className="cd-source-link"
                                title={clip.source_title || clip.source_url}
                                onClick={(e) => { e.stopPropagation(); openUrl(clip.source_url!); }}
                                role="link"
                                tabIndex={0}
                            >
                                <LinkIcon size={12} />
                                {(() => { try { return new URL(clip.source_url).hostname; } catch { return clip.source_url; } })()}
                            </span>
                        )}
                        {editing && <span className="cd-edit-badge">✏️ {t('clipDetail.editing')}</span>}
                    </div>
                    <button className="cd-close-btn" onClick={() => setSelectedClipId(null)}>
                        <X size={18} />
                    </button>
                </header>

                <div className="cd-content">
                    {editing ? (
                        <div className="cd-editor">
                            <textarea
                                ref={textareaRef}
                                className="cd-editor__textarea"
                                value={editContent}
                                onChange={e => setEditContent(e.target.value)}
                                onKeyDown={handleEditKeyDown}
                                spellCheck={false}
                            />
                            <div className="cd-editor__hint">{t('clipDetail.saveHint')}</div>
                        </div>
                    ) : isImage ? (
                        <div className="cd-image-preview">
                            {imageSrc ? (
                                <img src={imageSrc} alt={clip.ai_summary || t('types.image')} decoding="async" />
                            ) : (
                                <div style={{ padding: 40, textAlign: 'center', color: 'var(--color-text-muted)' }}>…</div>
                            )}
                            <div className="cd-ocr-section">
                                {ocrText ? (
                                    <div className="cd-ocr-result">
                                        <div className="cd-ocr-header">
                                            <span>📝 {t('ocr.recognized')}</span>
                                            <button className="cd-action-btn cd-action-btn--small" onClick={() => { navigator.clipboard.writeText(ocrText); }}>
                                                <Copy size={12} /> {t('actions.copy')}
                                            </button>
                                        </div>
                                        <pre className="cd-ocr-text">{ocrText}</pre>
                                    </div>
                                ) : (
                                    <button className="cd-action-btn" onClick={handleOcr} disabled={ocrLoading}>
                                        <FileText size={16} /> {ocrLoading ? t('ocr.processing') : t('ocr.recognize')}
                                    </button>
                                )}
                            </div>
                        </div>
                    ) : isCode ? (
                        <pre className="cd-code-preview" dangerouslySetInnerHTML={{ __html: highlightCode(clip.content) }} />
                    ) : hasMarkdown ? (
                        <div
                            className="cd-markdown-preview"
                            dangerouslySetInnerHTML={{ __html: renderMarkdown(clip.content) }}
                            onClick={(e) => {
                                const target = e.target as HTMLElement;
                                const href = target.closest('[data-href]')?.getAttribute('data-href');
                                if (href) { e.preventDefault(); openUrl(href); }
                            }}
                        />
                    ) : (
                        <div className="cd-text-preview">
                            {isLink ? (
                                <span className="cd-link" onClick={() => openUrl(clip.content)} role="link" tabIndex={0}>
                                    <LinkIcon size={16} /> {clip.content}
                                </span>
                            ) : (
                                <p>{clip.content}</p>
                            )}
                        </div>
                    )}
                </div>

                <footer className="cd-footer">
                    <div className="cd-actions">
                        {editing ? (
                            <>
                                <button className="cd-action-btn cd-action-btn--save" onClick={handleSaveEdit} disabled={saving}>
                                    <Check size={16} /> {saving ? t('clipDetail.saving') : t('actions.save')}
                                </button>
                                <button className="cd-action-btn" onClick={() => setEditing(false)}>
                                    {t('actions.cancel')}
                                </button>
                            </>
                        ) : (
                            <>
                                <button className="cd-action-btn" onClick={handleCopy} title={t('actions.copy')}>
                                    <Copy size={16} /> {t('actions.copy')}
                                </button>
                                {canEdit && (
                                    <button className="cd-action-btn" onClick={handleStartEdit} title={t('actions.edit')}>
                                        <Edit3 size={16} /> {t('actions.edit')}
                                    </button>
                                )}
                                {isImage && (
                                    <button className="cd-action-btn" onClick={() => setEditingImage(true)} title={t('clipDetail.editImage')}>
                                        <ImageIcon size={16} /> {t('clipDetail.editImage')}
                                    </button>
                                )}
                            </>
                        )}
                        {clip.tags && clip.tags.length > 0 && (
                            <div className="cd-tags">
                                {clip.tags.map(tag => (
                                    <span key={tag} className="cd-tag"><Tag size={10} /> {tag}</span>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="cd-secondary-actions">
                        <button className={`cd-icon-btn ${clip.pinned ? 'active' : ''}`} onClick={() => togglePin(clip.id)}>
                            <Pin size={16} />
                        </button>
                        <button className={`cd-icon-btn ${clip.favorited ? 'active' : ''}`} onClick={() => toggleFavorite(clip.id)}>
                            <Star size={16} />
                        </button>
                        <button className="cd-icon-btn delete" onClick={() => { deleteClip(clip.id); setSelectedClipId(null); }}>
                            <Trash2 size={16} />
                        </button>
                    </div>
                </footer>
            </div>
        </div>
    );
}
