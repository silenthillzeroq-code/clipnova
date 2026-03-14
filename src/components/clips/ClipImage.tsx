import { useState, useEffect } from 'react';
import { resolveImageSrc } from '../../lib/tauri';

interface ClipImageProps {
    clip?: { id: string; content: string; content_type?: string };
    content?: string;
    thumb?: boolean;
    className?: string;
    alt?: string;
    onClick?: () => void;
}

export function ClipImage({ clip, content: contentProp, thumb, className, alt, onClick }: ClipImageProps) {
    const [src, setSrc] = useState<string | null>(null);
    const content = clip?.content ?? contentProp ?? '';

    useEffect(() => {
        let cancelled = false;
        if (content.startsWith('file://')) {
            const id = clip?.id ?? content.replace('file://', '');
            resolveImageSrc({ id, content }, thumb).then(s => {
                if (!cancelled) setSrc(s);
            }).catch(() => {});
        } else if (content.startsWith('data:')) {
            setSrc(content);
        } else {
            setSrc(`data:image/png;base64,${content}`);
        }
        return () => { cancelled = true; };
    }, [content]);

    if (!src) return <div className={`clip-image clip-image--loading ${className || ''}`} />;

    return (
        <img
            className={`clip-image ${className || ''}`}
            src={src}
            alt={alt || 'Clip image'}
            onClick={onClick}
            loading="lazy"
        />
    );
}
