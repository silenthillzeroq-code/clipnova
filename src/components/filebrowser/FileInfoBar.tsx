// FileInfoBar.tsx — Bottom panel: selected file info + action buttons
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { FileIcon, getFileCategory, formatFileSize } from './fileIcons';

interface FileInfo {
    name: string;
    path: string;
    size: number;
    modified: number;
    created: number;
    extension: string;
    is_dir: boolean;
    is_symlink: boolean;
    is_readonly: boolean;
}

interface FileInfoBarProps {
    fileInfo: FileInfo | null;
    entryCount: number;
}

export function FileInfoBar({ fileInfo, entryCount }: FileInfoBarProps) {
    const { t } = useTranslation();

    // AI summary state
    const [aiSummary, setAiSummary] = useState<string | null>(null);

    useEffect(() => {
        setAiSummary(null);
        if (!fileInfo || fileInfo.is_dir) return;

        invoke<string | null>('get_file_ai_summary', { filePath: fileInfo.path })
            .then((summary) => setAiSummary(summary || null))
            .catch(() => setAiSummary(null));
    }, [fileInfo]);

    const handleOpen = async () => {
        if (!fileInfo) return;
        try {
            await invoke('open_file_default', { path: fileInfo.path });
        } catch (e) {
            console.error('open_file_default failed:', e);
        }
    };

    const handleOpenWith = async () => {
        if (!fileInfo) return;
        try {
            await invoke('open_file_with', { path: fileInfo.path });
        } catch (e) {
            console.error('open_file_with failed:', e);
        }
    };

    const handleCopyPath = () => {
        if (!fileInfo) return;
        navigator.clipboard.writeText(fileInfo.path).catch(() => { });
    };

    const handleReCopy = async () => {
        if (!fileInfo) return;
        try {
            await invoke('re_copy_files', { paths: [fileInfo.path] });
        } catch (e) {
            console.error('re_copy_files failed:', e);
        }
    };

    const handleReveal = async () => {
        if (!fileInfo) return;
        try {
            await invoke('reveal_in_explorer', { filePath: fileInfo.path });
        } catch (e) {
            console.error('reveal_in_explorer failed:', e);
        }
    };

    if (!fileInfo) {
        return (
            <div className="cn-fb-info">
                <span className="cn-fb-info__summary">
                    {t('filebrowser.items_count', '{{count}} items', { count: entryCount })}
                </span>
            </div>
        );
    }

    const category = getFileCategory(fileInfo.extension, fileInfo.is_dir);
    const modifiedDate = fileInfo.modified > 0
        ? new Date(fileInfo.modified).toLocaleString()
        : '—';

    return (
        <div className="cn-fb-info cn-fb-info--selected">
            <div className="cn-fb-info__icon">
                <FileIcon category={category} size={24} />
            </div>

            <div className="cn-fb-info__details">
                <span className="cn-fb-info__name">{fileInfo.name}</span>
                <span className="cn-fb-info__meta">
                    {fileInfo.is_dir
                        ? t('filebrowser.folder', 'Folder')
                        : `${formatFileSize(fileInfo.size)} · ${fileInfo.extension.toUpperCase() || '—'}`}
                    {' · '}
                    {modifiedDate}
                    {fileInfo.is_readonly && ` · ${t('filebrowser.readonly', 'Read-only')}`}
                    {fileInfo.is_symlink && ` · ${t('filebrowser.symlink', 'Symlink')}`}
                </span>
                {aiSummary && (
                    <span className="cn-fb-info__ai">
                        {t('filebrowser.ai_summary', 'AI')}: {aiSummary}
                    </span>
                )}
            </div>

            <div className="cn-fb-info__actions">
                <button className="cn-fb-info__btn" onClick={handleOpen} title={t('filebrowser.open', 'Open')}>
                    {t('filebrowser.open', 'Open')}
                </button>
                <button className="cn-fb-info__btn" onClick={handleOpenWith} title={t('filebrowser.open_with', 'Open With...')}>
                    ⋯
                </button>
                <button className="cn-fb-info__btn" onClick={handleCopyPath} title={t('filebrowser.copy_path', 'Copy Path')}>
                    {t('filebrowser.copy_path', 'Copy Path')}
                </button>
                <button className="cn-fb-info__btn" onClick={handleReCopy} title={t('filebrowser.recopy', 'Re-Copy')}>
                    {t('filebrowser.recopy', 'Re-Copy')}
                </button>
                <button className="cn-fb-info__btn" onClick={handleReveal} title={t('filebrowser.reveal', 'Reveal')}>
                    {t('filebrowser.reveal', 'Reveal')}
                </button>
            </div>
        </div>
    );
}
