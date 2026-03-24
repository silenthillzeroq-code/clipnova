// FilePreview.tsx — Preview popup for text files, images, and PDFs
// Uses read_file_content backend command to fetch file data

import { useState, useEffect, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useTranslation } from 'react-i18next';
import { IconClose, IconCopy, IconEye } from '../common/BrutalIcons';

interface FilePreviewProps {
    filePath: string;
    fileName: string;
    onClose: () => void;
}

interface FileContent {
    mode: 'text' | 'image' | 'pdf' | 'unsupported' | 'too_large';
    content?: string;
    language?: string;
    extension?: string;
    data?: string;       // base64 data URI for images
    mime?: string;
    size?: number;
    path?: string;       // for PDF
}

export function FilePreview({ filePath, fileName, onClose }: FilePreviewProps) {
    const { t } = useTranslation();
    const [fileContent, setFileContent] = useState<FileContent | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        setLoading(true);
        setError(null);
        invoke<FileContent>('read_file_content', { filePath })
            .then((result) => {
                setFileContent(result);
            })
            .catch((e) => {
                setError(typeof e === 'string' ? e : 'Failed to read file');
            })
            .finally(() => setLoading(false));
    }, [filePath]);

    const handleCopyContent = useCallback(() => {
        if (fileContent?.content) {
            navigator.clipboard.writeText(fileContent.content).catch(() => { });
        }
    }, [fileContent]);

    const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
        if (e.key === 'Escape') onClose();
    }, [onClose]);

    return (
        <div className="cn-fb-preview__overlay" onClick={onClose} onKeyDown={handleKeyDown}>
            <div className="cn-fb-preview" onClick={(e) => e.stopPropagation()}>
                {/* Header */}
                <div className="cn-fb-preview__header">
                    <div className="cn-fb-preview__title">
                        <IconEye size={14} />
                        <span>{fileName}</span>
                        {fileContent?.language && fileContent.language !== 'plaintext' && (
                            <span className="cn-fb-preview__lang">{fileContent.language}</span>
                        )}
                    </div>
                    <div className="cn-fb-preview__actions">
                        {fileContent?.mode === 'text' && (
                            <button
                                className="cn-fb-preview__btn"
                                onClick={handleCopyContent}
                                title={t('filebrowser.copy_path', 'Copy')}
                            >
                                <IconCopy size={14} />
                            </button>
                        )}
                        <button className="cn-fb-preview__btn" onClick={onClose}>
                            <IconClose size={14} />
                        </button>
                    </div>
                </div>

                {/* Body */}
                <div className="cn-fb-preview__body">
                    {loading && (
                        <div className="cn-fb-preview__status">
                            {t('filebrowser.loading', 'Loading...')}
                        </div>
                    )}

                    {error && (
                        <div className="cn-fb-preview__status cn-fb-preview__status--error">
                            {error}
                        </div>
                    )}

                    {fileContent?.mode === 'text' && (
                        <pre className="cn-fb-preview__code">
                            <code>{fileContent.content}</code>
                        </pre>
                    )}

                    {fileContent?.mode === 'image' && fileContent.data && (
                        <div className="cn-fb-preview__image-wrap">
                            <img
                                src={fileContent.data}
                                alt={fileName}
                                className="cn-fb-preview__image"
                            />
                        </div>
                    )}

                    {fileContent?.mode === 'pdf' && (
                        <div className="cn-fb-preview__status">
                            PDF — {t('filebrowser.open', 'Open')}
                        </div>
                    )}

                    {fileContent?.mode === 'unsupported' && (
                        <div className="cn-fb-preview__status">
                            {t('filebrowser.preview_unsupported', 'Preview not available for this file type')}
                            {fileContent.extension && (
                                <span className="cn-fb-preview__ext">.{fileContent.extension}</span>
                            )}
                        </div>
                    )}

                    {fileContent?.mode === 'too_large' && (
                        <div className="cn-fb-preview__status">
                            {t('filebrowser.preview_too_large', 'File too large for preview')}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
