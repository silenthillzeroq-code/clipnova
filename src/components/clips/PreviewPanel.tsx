import { useState, useCallback, useEffect, useRef } from 'react';
import type { Clip } from '../../lib/types';
import { useI18n } from '../../i18n';
import { useClipStore } from '../../store/clipStore';
import { resolveImageSrc } from '../../lib/tauri';
import { ImageEditor } from './ImageEditor';
import { Copy, Pin, Heart, Trash2, Bold, Italic, AlignLeft, WrapText, Scissors, ClipboardPaste } from 'lucide-react';
import './PreviewPanel.css';

interface PreviewPanelProps {
    clip: Clip | null;
}

function getTypeBadge(type: string): string {
    const map: Record<string, string> = {
        text: 'ARTICLE', image: 'VISUAL', link: 'LINK',
        code: 'SYNTAX', color: 'METRIC', file: 'FILE', email: 'MAIL',
    };
    return map[type] || type.toUpperCase();
}

function formatSize(content: string): string {
    const bytes = new TextEncoder().encode(content).length;
    if (bytes < 1024) return `${bytes} B`;
    return `${(bytes / 1024).toFixed(1)} KB`;
}

function getTitle(clip: Clip): string {
    if (clip.content_type === 'image') return 'IMAGE';
    if (clip.content_type === 'link') return clip.content.slice(0, 60);
    const firstLine = clip.content.split('\n')[0].trim();
    return firstLine.length > 60 ? firstLine.slice(0, 60) + '…' : firstLine || 'UNTITLED';
}

export function PreviewPanel({ clip }: PreviewPanelProps) {
    const { t } = useI18n();
    const { togglePin, toggleFavorite, deleteClip, updateClipContent } = useClipStore();
    const [editContent, setEditContent] = useState('');
    const [resolvedImageSrc, setResolvedImageSrc] = useState<string>('');
    const [wordWrap, setWordWrap] = useState(true);
    const textareaRef = useRef<HTMLTextAreaElement>(null);

    // Sync edit content when clip changes
    useEffect(() => {
        if (clip && clip.content_type !== 'image') {
            setEditContent(clip.content);
        }
    }, [clip?.id]);

    // Resolve image source (file:// paths → data URLs)
    useEffect(() => {
        if (clip && clip.content_type === 'image') {
            setResolvedImageSrc('');
            resolveImageSrc(clip, false).then(src => setResolvedImageSrc(src));
        }
    }, [clip?.id, clip?.content]);

    // Save edited text on blur
    const handleBlur = useCallback(() => {
        if (clip && editContent !== clip.content) {
            updateClipContent(clip.id, editContent);
        }
    }, [clip, editContent, updateClipContent]);

    // Copy
    const handleCopy = useCallback(() => {
        if (clip) navigator.clipboard.writeText(clip.content).catch(() => {});
    }, [clip]);

    // Delete
    const handleDelete = useCallback(() => {
        if (clip) deleteClip(clip.id);
    }, [clip, deleteClip]);

    // Editor toolbar actions
    const insertWrap = useCallback((before: string, after: string) => {
        const ta = textareaRef.current;
        if (!ta) return;
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        const selected = editContent.slice(start, end);
        const newContent = editContent.slice(0, start) + before + selected + after + editContent.slice(end);
        setEditContent(newContent);
        setTimeout(() => {
            ta.focus();
            ta.setSelectionRange(start + before.length, end + before.length);
        }, 0);
    }, [editContent]);

    const handleSelectAll = useCallback(() => {
        const ta = textareaRef.current;
        if (ta) { ta.focus(); ta.select(); }
    }, []);

    const handleCut = useCallback(() => {
        const ta = textareaRef.current;
        if (!ta) return;
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        if (start === end) return;
        const selected = editContent.slice(start, end);
        navigator.clipboard.writeText(selected).catch(() => {});
        setEditContent(editContent.slice(0, start) + editContent.slice(end));
        setTimeout(() => { ta.focus(); ta.setSelectionRange(start, start); }, 0);
    }, [editContent]);

    const handlePaste = useCallback(async () => {
        const ta = textareaRef.current;
        if (!ta) return;
        try {
            const text = await navigator.clipboard.readText();
            const start = ta.selectionStart;
            const end = ta.selectionEnd;
            setEditContent(editContent.slice(0, start) + text + editContent.slice(end));
            setTimeout(() => { ta.focus(); ta.setSelectionRange(start + text.length, start + text.length); }, 0);
        } catch {}
    }, [editContent]);

    const handleToUpper = useCallback(() => {
        const ta = textareaRef.current;
        if (!ta) return;
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        if (start === end) { setEditContent(editContent.toUpperCase()); return; }
        const newContent = editContent.slice(0, start) + editContent.slice(start, end).toUpperCase() + editContent.slice(end);
        setEditContent(newContent);
        setTimeout(() => { ta.focus(); ta.setSelectionRange(start, end); }, 0);
    }, [editContent]);

    const handleToLower = useCallback(() => {
        const ta = textareaRef.current;
        if (!ta) return;
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        if (start === end) { setEditContent(editContent.toLowerCase()); return; }
        const newContent = editContent.slice(0, start) + editContent.slice(start, end).toLowerCase() + editContent.slice(end);
        setEditContent(newContent);
        setTimeout(() => { ta.focus(); ta.setSelectionRange(start, end); }, 0);
    }, [editContent]);

    const handleTrimWhitespace = useCallback(() => {
        setEditContent(prev => prev.split('\n').map(l => l.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim());
    }, []);

    if (!clip) {
        return (
            <div className="preview-panel preview-panel--empty">
                <div className="preview-panel__empty-state">
                    <span className="preview-panel__empty-icon">⊏</span>
                    <span className="preview-panel__empty-text">{t('preview.empty')}</span>
                    <span className="preview-panel__empty-hint">↑↓ navigate • Enter to select</span>
                </div>
            </div>
        );
    }

    const badge = getTypeBadge(clip.content_type);
    const source = clip.source_app || 'UNKNOWN';
    const clipId = `CX-${clip.id.slice(0, 4).toUpperCase()}`;
    const size = formatSize(clip.content);
    const isImage = clip.content_type === 'image';
    const isLink = clip.content_type === 'link';
    const title = getTitle(clip);
    const lineCount = editContent.split('\n').length;
    const charCount = editContent.length;

    return (
        <div className="preview-panel">
            {/* Header bar: [TYPE] > SOURCE  |  ID  SIZE  |  actions */}
            <header className="pp-header">
                <div className="pp-header__left">
                    <span className="pp-header__badge">[{badge}]</span>
                    <span className="pp-header__sep">&gt;</span>
                    <span className="pp-header__source" title={source}>{source}</span>
                </div>
                <div className="pp-header__right">
                    <div className="pp-header__meta">
                        <span>ID: {clipId}</span>
                        <span>{size}</span>
                    </div>
                    <div className="pp-header__actions">
                        <button className="pp-action-btn" onClick={handleCopy} title={t('context.copy')}>
                            <Copy size={14} strokeWidth={2.5} />
                        </button>
                        <button
                            className={`pp-action-btn ${clip.pinned ? 'pp-action-btn--active' : ''}`}
                            onClick={() => togglePin(clip.id)}
                            title={clip.pinned ? t('context.unpin') : t('context.pin')}
                        >
                            <Pin size={14} strokeWidth={2.5} />
                        </button>
                        <button
                            className={`pp-action-btn ${clip.favorited ? 'pp-action-btn--active' : ''}`}
                            onClick={() => toggleFavorite(clip.id)}
                            title={t('context.favorite')}
                        >
                            <Heart size={14} strokeWidth={2.5} />
                        </button>
                        <button className="pp-action-btn pp-action-btn--danger" onClick={handleDelete} title={t('context.delete')}>
                            <Trash2 size={14} strokeWidth={2.5} />
                        </button>
                    </div>
                </div>
            </header>

            {/* Content area */}
            <div className="pp-body">
                {isImage ? (
                    <div className="preview-panel__image-editor-inline">
                        {resolvedImageSrc ? (
                            <ImageEditor clipId={clip.id} base64={resolvedImageSrc} onClose={() => {}} />
                        ) : (
                            <div className="preview-panel__image-loading">⊏ {t('preview.loading') || 'LOADING...'}</div>
                        )}
                    </div>
                ) : isLink ? (
                    <div className="pp-link-section">
                        <a href={clip.content} target="_blank" rel="noopener noreferrer" className="pp-link">
                            {clip.content}
                        </a>
                    </div>
                ) : (
                    <>
                        {/* Title box */}
                        <div className="pp-title-box">
                            <span className="pp-title-text">{title}</span>
                        </div>

                        {/* Editor container */}
                        <div className="pp-editor">
                            {/* Toolbar */}
                            <div className="pp-toolbar">
                                <div className="pp-toolbar__group">
                                    <button className="pp-toolbar__btn" onClick={() => insertWrap('**', '**')} title="Bold">
                                        <Bold size={13} strokeWidth={2.5} />
                                    </button>
                                    <button className="pp-toolbar__btn" onClick={() => insertWrap('_', '_')} title="Italic">
                                        <Italic size={13} strokeWidth={2.5} />
                                    </button>
                                </div>
                                <div className="pp-toolbar__sep" />
                                <div className="pp-toolbar__group">
                                    <button className="pp-toolbar__btn" onClick={handleCut} title="Cut">
                                        <Scissors size={13} strokeWidth={2.5} />
                                    </button>
                                    <button className="pp-toolbar__btn" onClick={handlePaste} title="Paste">
                                        <ClipboardPaste size={13} strokeWidth={2.5} />
                                    </button>
                                    <button className="pp-toolbar__btn" onClick={handleSelectAll} title="Select All">
                                        <AlignLeft size={13} strokeWidth={2.5} />
                                    </button>
                                </div>
                                <div className="pp-toolbar__sep" />
                                <div className="pp-toolbar__group">
                                    <button className="pp-toolbar__btn" onClick={handleToUpper} title="UPPERCASE">
                                        <span className="pp-toolbar__text-btn">A↑</span>
                                    </button>
                                    <button className="pp-toolbar__btn" onClick={handleToLower} title="lowercase">
                                        <span className="pp-toolbar__text-btn">a↓</span>
                                    </button>
                                    <button className="pp-toolbar__btn" onClick={handleTrimWhitespace} title="Trim whitespace">
                                        <span className="pp-toolbar__text-btn">⌧</span>
                                    </button>
                                </div>
                                <div className="pp-toolbar__sep" />
                                <button className={`pp-toolbar__btn ${wordWrap ? 'pp-toolbar__btn--active' : ''}`} onClick={() => setWordWrap(w => !w)} title="Word Wrap">
                                    <WrapText size={13} strokeWidth={2.5} />
                                </button>
                                <div className="pp-toolbar__spacer" />
                                <span className="pp-toolbar__stats">{lineCount}L · {charCount}C</span>
                            </div>

                            {/* Textarea */}
                            <div className="pp-editor__body">
                                <textarea
                                    ref={textareaRef}
                                    className="pp-textarea"
                                    value={editContent}
                                    onChange={(e) => setEditContent(e.target.value)}
                                    onBlur={handleBlur}
                                    spellCheck={false}
                                    style={{ whiteSpace: wordWrap ? 'pre-wrap' : 'pre', overflowWrap: wordWrap ? 'break-word' : 'normal' }}
                                />
                            </div>
                        </div>
                    </>
                )}
            </div>

            {/* Tags */}
            {clip.tags && clip.tags.length > 0 && (
                <div className="pp-tags">
                    {clip.tags.map((tag, i) => (
                        <span key={i} className="pp-tag">#{tag}</span>
                    ))}
                </div>
            )}

            {/* КОПИРОВАТЬ / EXTRACT PAYLOAD */}
            <div className="pp-footer">
                <button className="pp-copy-btn" onClick={handleCopy}>
                    <svg width="14" height="18" viewBox="0 0 14 18" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <path d="M7 0L0 10H6L5 18L14 7H8L7 0Z" fill="currentColor"/>
                    </svg>
                    {t('preview.extractPayload') || 'КОПИРОВАТЬ'}
                </button>
            </div>
        </div>
    );
}

