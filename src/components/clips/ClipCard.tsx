import { useRef, useCallback, useState, useEffect, memo } from 'react';
import { createPortal } from 'react-dom';
import { invoke } from '@tauri-apps/api/core';
import { Pin, Star, Shield, Clock, MoreHorizontal, Check, Trash2, Copy, EyeOff, Tag, Image as LucideImage, File as LucideFile, ExternalLink, Mail, Terminal, QrCode } from 'lucide-react';
import {
    TextTypeIcon, ImageTypeIcon, LinkTypeIcon, CodeTypeIcon, FileTypeIcon,
} from '../icons/TypeIcons';
import '../icons/icons.css';
import type { Clip } from '../../lib/types';
import { useClipStore } from '../../store/clipStore';
import { useThemeStore } from '../../store/themeStore';
import { useI18n } from '../../i18n';
import { TagEditor } from '../tags/TagEditor';
import { isMarkdown, renderMarkdown, highlightCode } from '../../lib/markdown';
import { generateQRDataUrl } from '../../lib/qrcode';
import { openUrl } from '../../lib/tauri';
import { LinkPreviewCard } from './LinkPreviewCard';
import './ClipCard.css';

interface ClipCardProps {
    clip: Clip;
    index?: number;
    searchQuery?: string;
}

const typeIcons: Record<string, React.ReactNode> = {
    text: <TextTypeIcon />,
    image: <ImageTypeIcon />,
    link: <LinkTypeIcon />,
    code: <CodeTypeIcon />,
    file: <FileTypeIcon />,
};

function formatTime(timestamp: number, t: (key: string, params?: Record<string, string>) => string): string {
    const diff = Date.now() - timestamp;
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return t('clips.justNow');
    if (mins < 60) return t('clips.minsAgo', { count: String(mins) });
    const hours = Math.floor(mins / 60);
    if (hours < 24) return t('clips.hoursAgo', { count: String(hours) });
    const days = Math.floor(hours / 24);
    return t('clips.daysAgo', { count: String(days) });
}

function truncate(text: string, maxLen: number): string {
    if (text.length <= maxLen) return text;
    return text.slice(0, maxLen).trimEnd() + '…';
}

function highlightText(text: string, query?: string): React.ReactNode {
    if (!query || query.length < 2) return text;
    const idx = text.toLowerCase().indexOf(query.toLowerCase());
    if (idx === -1) return text;
    return (
        <>
            {text.slice(0, idx)}
            <mark className="clip-card__highlight">{text.slice(idx, idx + query.length)}</mark>
            {text.slice(idx + query.length)}
        </>
    );
}

export const ClipCard = memo(function ClipCard({ clip, searchQuery }: ClipCardProps) {
    const cardRef = useRef<HTMLDivElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const [copied, setCopied] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [menuPos, setMenuPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [tagEditing, setTagEditing] = useState(false);
    const [qrOpen, setQrOpen] = useState(false);
    const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
    const [thumbSrc, setThumbSrc] = useState<string | null>(null);
    const { t } = useI18n();
    const { togglePin, toggleFavorite, deleteClip, togglePrivacy, toggleSelected, selectedIds } = useClipStore();
    const cardEffect = useThemeStore((s) => s.cardEffect);
    const isSelected = selectedIds.has(clip.id);

    // Load thumbnail for file:// images
    useEffect(() => {
        if (clip.content_type === 'image' && clip.content.startsWith('file://')) {
            const fileId = clip.content.replace('file://', '');
            invoke<string>('get_image_thumbnail', { id: fileId })
                .then(setThumbSrc)
                .catch(() => setThumbSrc(null));
        }
    }, [clip.content, clip.content_type]);

    // Clip age category for visual fading
    const ageCategory = (() => {
        const hoursOld = (Date.now() - clip.created_at) / 3600000;
        if (hoursOld < 1) return 'fresh';
        if (hoursOld < 24) return 'recent';
        if (hoursOld < 168) return 'old';
        return 'ancient';
    })();

    // Close menu on outside click
    useEffect(() => {
        if (!menuOpen) return;
        const handleClick = (e: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
                setMenuOpen(false);
                setConfirmDelete(false);
            }
        };
        const handleScroll = () => { setMenuOpen(false); setConfirmDelete(false); };
        document.addEventListener('mousedown', handleClick);
        window.addEventListener('scroll', handleScroll, true);
        return () => {
            document.removeEventListener('mousedown', handleClick);
            window.removeEventListener('scroll', handleScroll, true);
        };
    }, [menuOpen]);

    const openMenu = useCallback((x: number, y: number) => {
        const menuW = 180, menuH = 260;
        const vw = window.innerWidth, vh = window.innerHeight;
        const adjustedX = x + menuW > vw ? vw - menuW - 8 : x;
        const adjustedY = y + menuH > vh ? y - menuH : y;
        setMenuPos({ x: adjustedX, y: Math.max(8, adjustedY) });
        setMenuOpen(true);
    }, []);

    const handleContextMenu = useCallback((e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        openMenu(e.clientX, e.clientY);
    }, [openMenu]);

    const handleMouseMove = useCallback((e: React.MouseEvent) => {
        if (cardEffect !== 'glow') return;
        const card = cardRef.current;
        if (!card) return;
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--mouse-x', `${e.clientX - rect.left}px`);
        card.style.setProperty('--mouse-y', `${e.clientY - rect.top}px`);
    }, [cardEffect]);

    const handleClick = useCallback((e: React.MouseEvent) => {
        if (menuOpen) return;
        if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            toggleSelected(clip.id);
            return;
        }
        useClipStore.getState().clearSelection();
        useClipStore.getState().setSelectedClipId(clip.id);
    }, [clip.id, menuOpen, toggleSelected]);

    const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            if (clip.content_type === 'image') {
                invoke('copy_image_to_clipboard', { base64Data: clip.content }).catch(console.error);
            } else {
                navigator.clipboard.writeText(clip.content).catch(() => { });
            }
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
            e.preventDefault();
            deleteClip(clip.id);
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
            e.preventDefault();
            const next = cardRef.current?.nextElementSibling as HTMLElement;
            next?.focus();
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
            e.preventDefault();
            const prev = cardRef.current?.previousElementSibling as HTMLElement;
            prev?.focus();
        }
    }, [clip.id, clip.content, clip.content_type, deleteClip]);

    const handleCopyClick = useCallback(async (e: React.MouseEvent) => {
        e.stopPropagation();
        try {
            if (clip.content_type === 'image') {
                await invoke('copy_image_to_clipboard', { base64Data: clip.content });
            } else {
                await navigator.clipboard.writeText(clip.content);
            }
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch (err) {
            console.error('[Clipnova] Copy failed:', err);
        }
    }, [clip]);

    const handleMenuAction = useCallback((action: string) => {
        switch (action) {
            case 'pin': togglePin(clip.id); break;
            case 'favorite': toggleFavorite(clip.id); break;
            case 'copy':
                if (clip.content_type === 'image') {
                    invoke('copy_image_to_clipboard', { base64Data: clip.content }).catch(console.error);
                } else {
                    navigator.clipboard.writeText(clip.content).catch(() => { });
                }
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
                break;
            case 'privacy': togglePrivacy(clip.id); break;
            case 'edit':
                setTagEditing(true);
                break;
            case 'delete':
                if (!confirmDelete) {
                    setConfirmDelete(true);
                    return;
                }
                deleteClip(clip.id);
                break;
        }
        setMenuOpen(false);
        setConfirmDelete(false);
    }, [clip.id, clip.content, confirmDelete, togglePin, toggleFavorite, deleteClip, togglePrivacy]);

    const typeLabel = t(`types.${clip.content_type}`);

    // Smart Intent Actions
    const intents: { icon: React.ReactNode; label: string; action: () => void }[] = [];
    if (clip.content_type === 'link') {
        intents.push({
            icon: <ExternalLink size={12} />,
            label: t('intent.openUrl'),
            action: () => openUrl(clip.content),
        });
    }
    const emailMatch = clip.content.match(/[\w.-]+@[\w.-]+\.[a-z]{2,}/i);
    if (emailMatch) {
        intents.push({
            icon: <Mail size={12} />,
            label: t('intent.sendEmail'),
            action: () => window.open(`mailto:${emailMatch[0]}`),
        });
    }
    if (clip.content_type === 'code') {
        intents.push({
            icon: <Terminal size={12} />,
            label: t('intent.copyCode'),
            action: () => { navigator.clipboard.writeText(clip.content); setCopied(true); setTimeout(() => setCopied(false), 1500); },
        });
    }
    if (clip.content_type === 'link' || (clip.content_type === 'text' && clip.content.length < 200)) {
        intents.push({
            icon: <QrCode size={12} />,
            label: t('types.qr'),
            action: () => {
                setQrOpen(true);
                setQrDataUrl(null);
                generateQRDataUrl(clip.content, 280, 2).then(setQrDataUrl);
            },
        });
    }

    return (
        <div
            className={`clip-card clip-card--effect-${cardEffect} ${clip.privacy_flag ? 'clip-card--private' : ''} ${isSelected ? 'clip-card--selected' : ''}`}
            data-type={clip.content_type}
            data-age={ageCategory}
            ref={cardRef}
            tabIndex={0}
            onMouseMove={handleMouseMove}
            onContextMenu={handleContextMenu}
            onClick={handleClick}
            onKeyDown={handleKeyDown}
            draggable
            onDragStart={(e: any) => {
                e.dataTransfer?.setData('text/clip-id', clip.id);
                e.dataTransfer?.setData('text/plain', clip.content);
            }}
        >
            <div className="clip-card__reveal" />
            <div className="clip-card__glow" />

            {copied && (
                <div className="clip-card__copied">
                    <Check size={16} />
                    <span>{t('clips.copied')}</span>
                </div>
            )}

            {/* Header */}
            <div className="clip-card__header">
                <div className="clip-card__type">
                    <span className={`clip-card__type-icon clip-card__type-icon--${clip.content_type}`}>
                        {typeIcons[clip.content_type]}
                    </span>
                    <span className={`clip-card__badge clip-card__badge--${clip.content_type}`}>
                        {typeLabel}
                    </span>
                </div>
                <div className="clip-card__meta">
                    <button
                        className="clip-card__copy-btn"
                        onClick={handleCopyClick}
                        title={t('actions.copy')}
                    >
                        {copied ? <Check size={13} /> : <Copy size={13} />}
                    </button>
                    {clip.pinned && <Pin size={12} className="clip-card__pin" />}
                    {clip.favorited && <Star size={12} className="clip-card__star" />}
                    {clip.privacy_flag && <Shield size={12} className="clip-card__shield" />}
                    <span className="clip-card__time">
                        <Clock size={10} />
                        {formatTime(clip.created_at, t)}
                    </span>
                </div>
            </div>

            {/* Content */}
            <div className="clip-card__content">
                {clip.content_type === 'text' && (
                    isMarkdown(clip.content) ? (
                        <div
                            className="clip-card__markdown"
                            dangerouslySetInnerHTML={{ __html: renderMarkdown(truncate(clip.content, 300)) }}
                        />
                    ) : (
                        <p className="clip-card__text">{highlightText(truncate(clip.content, 140), searchQuery)}</p>
                    )
                )}
                {clip.content_type === 'image' && (
                    <div className="clip-card__image-preview">
                        {(clip.content.startsWith('data:image') || (clip.content.startsWith('file://') && thumbSrc)) ? (
                            <img
                                src={clip.content.startsWith('file://') ? (thumbSrc || '') : clip.content}
                                alt={clip.ai_summary || t('types.image')}
                                className="clip-card__image-render"
                                loading="lazy"
                                decoding="async"
                            />
                        ) : (
                            <div className="clip-card__image-placeholder">
                                <LucideImage size={32} />
                            </div>
                        )}
                        {clip.file_size && (
                            <span className="clip-card__image-size">{clip.file_size}</span>
                        )}
                    </div>
                )}
                {clip.content_type === 'link' && (
                    <div className="clip-card__link">
                        <LinkPreviewCard url={clip.content} />
                    </div>
                )}
                {clip.content_type === 'code' && (
                    <div className="clip-card__code">
                        {clip.code_language && (
                            <span className="clip-card__code-lang">{clip.code_language}</span>
                        )}
                        <pre className="clip-card__code-block">
                            <code dangerouslySetInnerHTML={{ __html: highlightCode(truncate(clip.content, 200), clip.code_language || undefined) }} />
                        </pre>
                    </div>
                )}
                {clip.content_type === 'file' && (
                    <div className="clip-card__file">
                        <LucideFile size={24} />
                        <div className="clip-card__file-info">
                            <div className="clip-card__file-name">{highlightText(clip.file_name || clip.content, searchQuery)}</div>
                            {clip.file_size && <div className="clip-card__file-size">{clip.file_size}</div>}
                        </div>
                    </div>
                )}
            </div>

            {/* Footer */}
            <div className="clip-card__footer">
                <div className="clip-card__source">
                    {clip.source_app && <span className="clip-card__source-name">{clip.source_app}</span>}
                    {clip.source_url && (
                        <span
                            className="clip-card__source-url"
                            title={clip.source_title || clip.source_url}
                            onClick={(e) => { e.stopPropagation(); openUrl(clip.source_url!); }}
                            role="link"
                            tabIndex={0}
                        >
                            {(() => { try { return new URL(clip.source_url).hostname; } catch { return clip.source_url; } })()}
                        </span>
                    )}
                </div>
                {clip.ai_category && (
                    <span className="clip-card__ai-badge">{t(`types.${clip.ai_category.toLowerCase()}`) || clip.ai_category}</span>
                )}
                <div className="clip-card__menu-anchor">
                    <button
                        className="clip-card__more"
                        aria-label={t('clips.moreActions')}
                        onClick={(e) => {
                            e.stopPropagation();
                            const rect = (e.target as HTMLElement).getBoundingClientRect();
                            openMenu(rect.left, rect.bottom + 4);
                        }}
                    >
                        <MoreHorizontal size={14} />
                    </button>
                </div>
            </div>

            {/* Context Menu Portal */}
            {menuOpen && createPortal(
                <div
                    ref={menuRef}
                    className="clip-card__context-menu"
                    style={{ left: menuPos.x, top: menuPos.y }}
                    onClick={(e) => e.stopPropagation()}
                >
                    <button className="clip-card__menu-item" onClick={() => handleMenuAction('pin')}>
                        <Pin size={13} />
                        {clip.pinned ? t('actions.unpin') : t('actions.pin')}
                    </button>
                    <button className="clip-card__menu-item" onClick={() => handleMenuAction('favorite')}>
                        <Star size={13} />
                        {clip.favorited ? t('actions.unfavorite') : t('actions.favorite')}
                    </button>
                    <button className="clip-card__menu-item" onClick={() => handleMenuAction('copy')}>
                        <Copy size={13} />
                        {t('actions.copy')}
                    </button>
                    <button className="clip-card__menu-item" onClick={() => handleMenuAction('privacy')}>
                        <EyeOff size={13} />
                        {t('actions.makePrivate')}
                    </button>
                    <button className="clip-card__menu-item" onClick={() => handleMenuAction('edit')}>
                        <Tag size={13} />
                        {t('actions.editTags')}
                    </button>
                    <div className="clip-card__menu-divider" />
                    <button
                        className="clip-card__menu-item clip-card__menu-item--danger"
                        onClick={() => handleMenuAction('delete')}
                    >
                        <Trash2 size={13} />
                        {confirmDelete ? t('confirm.delete') : t('actions.delete')}
                    </button>
                </div>,
                document.body
            )}

            {/* Smart Intent Actions */}
            {intents.length > 0 && (
                <div className="clip-card__intents">
                    {intents.map((intent, i) => (
                        <button
                            key={i}
                            className="clip-card__intent-btn"
                            onClick={(e) => { e.stopPropagation(); intent.action(); }}
                        >
                            {intent.icon}
                            {intent.label}
                        </button>
                    ))}
                </div>
            )}

            {/* QR Code Modal */}
            {qrOpen && createPortal(
                <div className="qr-modal-overlay" onClick={() => setQrOpen(false)}>
                    <div className="qr-modal" onClick={e => e.stopPropagation()}>
                        <div className="qr-modal__header">
                            <span>QR-код</span>
                            <button className="qr-modal__close" onClick={() => setQrOpen(false)}>✕</button>
                        </div>
                        <div className="qr-modal__body">
                            {qrDataUrl ? (
                                <img
                                    src={qrDataUrl}
                                    alt="QR Code"
                                    className="qr-modal__image"
                                    style={{ imageRendering: 'pixelated' }}
                                />
                            ) : (
                                <div style={{ width: 280, height: 280, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-muted)' }}>Генерация...</div>
                            )}
                            <p className="qr-modal__text">{truncate(clip.content, 100)}</p>
                        </div>
                    </div>
                </div>,
                document.body
            )}

            {/* Tags */}
            {clip.tags.length > 0 && !tagEditing && (
                <div className="clip-card__tags">
                    {clip.tags.slice(0, 3).map(tag => (
                        <span key={tag} className="clip-card__tag">#{tag}</span>
                    ))}
                </div>
            )}

            {/* Inline Tag Editor */}
            {tagEditing && (
                <TagEditor
                    clipId={clip.id}
                    tags={clip.tags}
                    onClose={() => setTagEditing(false)}
                />
            )}
        </div>
    );
});
