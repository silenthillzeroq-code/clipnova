import { useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { emit } from '@tauri-apps/api/event';
import { IconCopy, IconFolder, IconEye } from '../common/BrutalIcons';
import type { FileClipData } from '../../lib/types';

const FILE_TYPE_ICONS: Record<string, string> = {
    document: '📄', image: '🖼️', video: '🎬', audio: '🎵',
    archive: '📦', code: '💻', config: '⚙️', folder: '📁', other: '📎',
};



function formatSize(bytes: number): string {
    if (bytes === 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let size = bytes;
    let idx = 0;
    while (size >= 1024 && idx < units.length - 1) { size /= 1024; idx++; }
    return idx === 0 ? `${bytes} B` : `${size.toFixed(1)} ${units[idx]}`;
}

interface FileDetailViewProps {
    content: string;
    moveStatus?: string | null;
    onFileOpen?: (filePath: string) => void;
}

export function FileDetailView({ content, moveStatus, onFileOpen }: FileDetailViewProps) {
    const { t } = useTranslation();

    const data = useMemo(() => {
        try { return JSON.parse(content) as FileClipData; } catch { return null; }
    }, [content]);

    const handleReCopy = useCallback(async () => {
        if (!data) return;
        try {
            const paths = data.files.map((f) => f.path);
            await invoke('re_copy_files', { paths });
        } catch (e) {
            console.error('[FileDetailView] re_copy_files:', e);
        }
    }, [data]);

    const handleCopyPaths = useCallback(async () => {
        if (!data) return;
        try {
            const paths = data.files.map((f) => f.path).join('\n');
            await navigator.clipboard.writeText(paths);
        } catch (e) {
            console.error('[FileDetailView] copy paths:', e);
        }
    }, [data]);

    const handleReveal = useCallback(() => {
        if (!data) return;
        // Prefer file path so the file manager can focus on the specific file
        const target = data.files[0]?.path || data.source_dir;
        if (target) {
            void emit('app:open-target', `files:${target}`);
        }
    }, [data]);

    const handleCheckMove = useCallback(async () => {
        try {
            const result = await invoke<number>('check_file_move_status');
            console.log('[FileDetailView] move check:', result, 'updated');
        } catch (e) {
            console.error('[FileDetailView] check_move:', e);
        }
    }, []);

    if (!data || !data.files?.length) {
        return <div className="cn-file-detail cn-file-detail--empty">—</div>;
    }

    const opLabel = data.operation === 'cut' ? `✂ ${t('file_detail.op_cut', 'Cut')}` : `📋 ${t('file_detail.op_copied', 'Copied')}`;
    const totalSize = formatSize(data.total_size);
    const MOVE_STATUS_LABELS: Record<string, { label: string; cls: string }> = {
        original: { label: t('file_detail.status_original', 'ORIGINAL'), cls: 'cn-file-detail__status--original' },
        pending: { label: t('file_detail.status_pending', 'PENDING MOVE'), cls: 'cn-file-detail__status--pending' },
        source_deleted: { label: t('file_detail.status_deleted', 'SOURCE DELETED'), cls: 'cn-file-detail__status--deleted' },
        partial_move: { label: t('file_detail.status_partial', 'PARTIAL MOVE'), cls: 'cn-file-detail__status--partial' },
    };
    const statusInfo = moveStatus ? MOVE_STATUS_LABELS[moveStatus] : null;

    return (
        <div className="cn-file-detail">
            {/* Header */}
            <div className="cn-file-detail__header">
                <IconFolder size={16} />
                <span className="cn-file-detail__op">{opLabel}</span>
                <span className="cn-file-detail__meta">
                    {data.files.length} {data.files.length === 1 ? t('file_detail.file_singular', 'file') : t('file_detail.file_plural', 'files')} · {totalSize}
                </span>
                {statusInfo && moveStatus !== 'original' && (
                    <span className={`cn-file-detail__status-badge ${statusInfo.cls}`}>
                        {statusInfo.label}
                    </span>
                )}
            </div>

            {/* Source directory */}
            {data.source_dir && (
                <div className="cn-file-detail__source-dir">
                    <span className="cn-file-detail__source-label">{t('labels.dir', 'DIR:')}</span>
                    <span
                        className="cn-file-detail__source-path cn-file-detail__source-path--link"
                        onClick={() => void emit('app:open-target', `files:${data.source_dir}`)}
                        title={t('actions.open_in_files', 'Open in file manager')}
                    >
                        {data.source_dir}
                    </span>
                </div>
            )}

            {/* File list */}
            <div className="cn-file-detail__list">
                {data.files.map((f, i) => (
                    <div key={i} className="cn-file-detail__item">
                        <span className="cn-file-detail__item-icon">{FILE_TYPE_ICONS[f.file_type] || '📎'}</span>
                        <span className="cn-file-detail__item-name" title={f.path}>{f.name}</span>
                        <span className="cn-file-detail__item-size">{formatSize(f.size)}</span>
                        {f.is_directory && <span className="cn-file-detail__item-dir-badge">DIR</span>}
                        {onFileOpen && !f.is_directory && (
                            <button
                                className="cn-file-detail__item-open"
                                onClick={(e) => { e.stopPropagation(); onFileOpen(f.path); }}
                                title={t('actions.open_file', 'Open in viewer')}
                            >
                                <IconEye size={10} />
                            </button>
                        )}
                    </div>
                ))}
            </div>

            {/* Actions */}
            <div className="cn-file-detail__actions">
                <button className="cn-file-detail__action-btn" onClick={handleReCopy} title={t('actions.re_copy', 'Re-Copy to Clipboard')}>
                    <IconCopy size={12} />
                    <span>{t('actions.re_copy', 'RE-COPY')}</span>
                </button>
                <button className="cn-file-detail__action-btn" onClick={handleCopyPaths} title={t('actions.copy_paths', 'Copy all paths')}>
                    <IconCopy size={12} />
                    <span>{t('actions.copy_paths', 'COPY PATHS')}</span>
                </button>
                <button className="cn-file-detail__action-btn" onClick={handleReveal} title={t('actions.reveal_in_explorer', 'Reveal in Explorer')}>
                    <IconEye size={12} />
                    <span>{t('actions.reveal_files', 'REVEAL')}</span>
                </button>
                {moveStatus === 'pending' && (
                    <button className="cn-file-detail__action-btn" onClick={handleCheckMove} title={t('file_detail.check_move_title', 'Check if files were moved')}>
                        <span>🔄</span>
                        <span>{t('file_detail.check_now', 'CHECK NOW')}</span>
                    </button>
                )}
            </div>
        </div>
    );
}

