import { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { X, Plus, Image, FileText } from 'lucide-react';
import { useI18n } from '../../i18n';
import { resolveImageSrc } from '../../lib/tauri';
import type { Clip } from '../../lib/types';
import './ClipInsertPreview.css';

interface ClipInsertPreviewProps {
    clip: Clip;
    onInsert: (text: string) => void;
    onClose: () => void;
}

export function ClipInsertPreview({ clip, onInsert, onClose }: ClipInsertPreviewProps) {
    const { t } = useI18n();
    const [selection, setSelection] = useState('');
    const [resolvedSrc, setResolvedSrc] = useState<string>('');
    const contentRef = useRef<HTMLDivElement>(null);

    // Resolve image src through backend for file:// clip IDs
    useEffect(() => {
        if (clip.content_type === 'image') {
            resolveImageSrc(clip, false).then(src => setResolvedSrc(src));
        }
    }, [clip.id, clip.content, clip.content_type]);

    // Track text selection within the preview
    useEffect(() => {
        const handler = () => {
            const sel = window.getSelection();
            if (sel && contentRef.current?.contains(sel.anchorNode)) {
                setSelection(sel.toString());
            } else {
                setSelection('');
            }
        };
        document.addEventListener('selectionchange', handler);
        return () => document.removeEventListener('selectionchange', handler);
    }, []);

    const handleInsert = () => {
        if (clip.content_type === 'image') {
            // Insert as markdown image with resolved base64 data URL
            const imgSrc = resolvedSrc || `data:image/png;base64,${clip.content}`;
            onInsert(`![image](${imgSrc})\n`);
        } else if (selection) {
            // Insert only selected text
            onInsert(selection);
        } else {
            // Insert full content
            const isCode = clip.content_type === 'code' || clip.code_language;
            if (isCode) {
                const lang = clip.code_language || '';
                onInsert(`\`\`\`${lang}\n${clip.content}\n\`\`\`\n`);
            } else {
                onInsert(clip.content);
            }
        }
        // onClose is NOT called here — onInsert already clears pendingInsertClip
        // and restores focus to the editor textarea
    };

    const isImage = clip.content_type === 'image';

    return (
        <motion.div
            className="clip-insert-preview"
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.15 }}
        >
            <div className="clip-insert-preview__header">
                <span className="clip-insert-preview__type">
                    {isImage ? <Image size={12} /> : <FileText size={12} />}
                    {clip.content_type.toUpperCase()}
                </span>
                <button className="clip-insert-preview__close" onClick={onClose}>
                    <X size={14} />
                </button>
            </div>

            <div className="clip-insert-preview__content" ref={contentRef}>
                {isImage ? (
                    resolvedSrc ? (
                        <img
                            src={resolvedSrc}
                            alt="clip"
                            className="clip-insert-preview__image"
                        />
                    ) : (
                        <div className="clip-insert-preview__loading">Loading image...</div>
                    )
                ) : (
                    <pre className="clip-insert-preview__text">{clip.content}</pre>
                )}
            </div>

            {selection && (
                <div className="clip-insert-preview__selection-hint">
                    {t('notes.insertSelection')} ({selection.length} {t('notes.chars')})
                </div>
            )}

            <div className="clip-insert-preview__footer">
                <button className="clip-insert-preview__insert" onClick={handleInsert}>
                    <Plus size={14} />
                    {selection
                        ? t('notes.insertSelected')
                        : isImage
                            ? t('notes.insertImage')
                            : t('notes.insertClip')
                    }
                </button>
            </div>
        </motion.div>
    );
}
