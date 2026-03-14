import { useState, useEffect } from 'react';
import { useI18n } from '../../i18n';
import { invoke } from '@tauri-apps/api/core';

interface NoteVersion {
    id: string;
    note_id: string;
    content: string;
    created_at: number;
}

interface NoteVersionHistoryProps {
    noteId: string;
    onRestore?: (content: string) => void;
    onClose: () => void;
}

export function NoteVersionHistory({ noteId, onRestore, onClose }: NoteVersionHistoryProps) {
    const { t } = useI18n();
    const [versions, setVersions] = useState<NoteVersion[]>([]);
    const [selected, setSelected] = useState<NoteVersion | null>(null);

    useEffect(() => {
        invoke<NoteVersion[]>('get_note_versions', { noteId })
            .then(setVersions)
            .catch(() => {});
    }, [noteId]);

    return (
        <div className="note-version-history">
            <div className="note-version-history__header">
                <h3>{t('notes.versionHistory')}</h3>
                <button onClick={onClose}>✕</button>
            </div>
            <div className="note-version-history__list">
                {versions.length === 0 && <div className="note-version-history__empty">{t('notes.noVersions')}</div>}
                {versions.map(v => (
                    <div
                        key={v.id}
                        className={`note-version-history__item ${selected?.id === v.id ? 'active' : ''}`}
                        onClick={() => setSelected(v)}
                    >
                        <span className="note-version-history__date">
                            {new Date(v.created_at).toLocaleString()}
                        </span>
                        <span className="note-version-history__preview">
                            {v.content.slice(0, 100)}...
                        </span>
                    </div>
                ))}
            </div>
            {selected && (
                <div className="note-version-history__preview-panel">
                    <pre>{selected.content}</pre>
                    <button onClick={() => onRestore?.(selected.content)}>
                        {t('notes.restoreVersion')}
                    </button>
                </div>
            )}
        </div>
    );
}
