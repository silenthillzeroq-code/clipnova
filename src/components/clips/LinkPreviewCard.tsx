import { useEffect, useState } from 'react';
import { Image as ImageIcon, Link as LinkIcon } from 'lucide-react';
import { fetchLinkPreview, type LinkPreview, openUrl } from '../../lib/tauri';
import './LinkPreviewCard.css';

interface Props {
    url: string;
}

export function LinkPreviewCard({ url }: Props) {
    const [preview, setPreview] = useState<LinkPreview | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);

    useEffect(() => {
        let mounted = true;
        setLoading(true);
        setError(false);

        fetchLinkPreview(url)
            .then(data => {
                if (mounted) {
                    setPreview(data);
                    setLoading(false);
                }
            })
            .catch(() => {
                if (mounted) {
                    setError(true);
                    setLoading(false);
                }
            });

        return () => { mounted = false; };
    }, [url]);

    if (loading) {
        return (
            <div className="lpc-skeleton">
                <div className="lpc-skeleton-img" />
                <div className="lpc-skeleton-content">
                    <div className="lpc-skeleton-title" />
                    <div className="lpc-skeleton-desc" />
                </div>
            </div>
        );
    }

    if (error || (!preview?.title && !preview?.description && !preview?.image)) {
        return (
            <div className="lpc-fallback" onClick={e => { e.stopPropagation(); openUrl(url); }} role="link" tabIndex={0}>
                <LinkIcon size={14} />
                <span className="lpc-fallback-text">{url}</span>
            </div>
        );
    }

    return (
        <div className="lpc-card" onClick={e => { e.stopPropagation(); openUrl(url); }} role="link" tabIndex={0}>
            {preview.image ? (
                <div className="lpc-image-wrapper">
                    <img src={preview.image} alt={preview.title || 'Link preview'} className="lpc-image" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                </div>
            ) : (
                <div className="lpc-image-placeholder">
                    <ImageIcon size={24} />
                </div>
            )}
            <div className="lpc-content">
                <h4 className="lpc-title">{preview.title || new URL(url).hostname}</h4>
                {preview.description && <p className="lpc-description">{preview.description}</p>}
                <span className="lpc-url">{new URL(url).hostname}</span>
            </div>
        </div>
    );
}
