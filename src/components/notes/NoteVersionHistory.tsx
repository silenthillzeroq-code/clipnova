import { useState, useEffect } from 'react';
import { useI18n } from '../../i18n';
import { listNoteVersions, restoreNoteVersion, type NoteVersion } from '../../lib/tauri';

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
        listNoteVersions(noteId).then(setVersions).catch(() => {});
    }, [noteId]);

    const handleRestore = async () => {
        if (!selected) return;
        try {
            const note = await restoreNoteVersion(noteId, selected.id);
            onRestore?.(note.content);
        } catch {
            onRestore?.(selected.content);
        }
    };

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
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span className="note-version-history__date">
                                {new Date(v.created_at).toLocaleString()}
                            </span>
                            {v.is_auto && (
                                <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}>
                                    auto
                                </span>
                            )}
                        </div>
                        <span className="note-version-history__title" style={{ fontWeight: 600, fontSize: '12px' }}>
                            {v.title || 'Untitled'}
                        </span>
                        <span className="note-version-history__preview">
                            {v.content.slice(0, 80)}...
                        </span>
                    </div>
                ))}
            </div>
            {selected && (
                <div className="note-version-history__preview-panel">
                    <pre style={{ whiteSpace: 'pre-wrap', fontSize: '12px', maxHeight: '200px', overflow: 'auto' }}>{selected.content}</pre>
                    <button className="settings-btn" onClick={handleRestore} style={{ marginTop: '8px' }}>
                        {t('notes.restoreVersion')}
                    </button>
                </div>
            )}
        </div>
    );
}
