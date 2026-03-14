import { useState, useEffect } from 'react';
import { useI18n } from '../../i18n';
import { createComposeSnapshot, listComposeSnapshots, deleteComposeSnapshot, type ComposeSnapshot } from '../../lib/tauri';
import { useComposeStore } from '../../store/composeStore';

interface Template {
    id: string;
    name: string;
    icon: string;
    content: string;
}

const TEMPLATES: Template[] = [
    { id: 'readme', name: 'README', icon: '📄', content: '# Project Name\n\n## Description\n\n## Installation\n\n```bash\nnpm install\n```\n\n## Usage\n\n## License\n\nMIT © {{date}}' },
    { id: 'report', name: 'Report', icon: '📊', content: '# Report — {{date}}\n\n## Executive Summary\n\n## Key Findings\n\n## Recommendations\n\n## Conclusion' },
    { id: 'meeting', name: 'Meeting Notes', icon: '📝', content: '# Meeting Notes — {{date}}\n\n## Attendees\n-\n\n## Agenda\n1.\n\n## Discussion\n\n## Action Items\n- [ ]\n\n## Next Meeting' },
    { id: 'blog', name: 'Blog Post', icon: '✍️', content: '# Title\n\n*Published: {{date}}*\n\n## Introduction\n\n## Main Content\n\n## Conclusion\n\n---\n*Tags:*' },
    { id: 'tech_spec', name: 'Tech Spec', icon: '⚙️', content: '# Technical Specification\n\n## Overview\n\n## Requirements\n\n### Functional\n-\n\n### Non-Functional\n-\n\n## Architecture\n\n## API Design\n\n## Testing Strategy\n\n## Timeline' },
    { id: 'changelog', name: 'Changelog', icon: '📋', content: '# Changelog\n\n## [Unreleased]\n\n### Added\n-\n\n### Changed\n-\n\n### Fixed\n-\n\n## [1.0.0] — {{date}}\n\n### Added\n- Initial release' },
];

export function TemplatesSnapshots() {
    const { t } = useI18n();
    const { activeDocument, blocks, connections, addBlock } = useComposeStore();
    const [tab, setTab] = useState<'templates' | 'snapshots'>('templates');
    const [snapshots, setSnapshots] = useState<ComposeSnapshot[]>([]);
    const [snapshotName, setSnapshotName] = useState('');

    useEffect(() => {
        if (activeDocument && tab === 'snapshots') {
            listComposeSnapshots(activeDocument.id).then(setSnapshots).catch(() => {});
        }
    }, [activeDocument, tab]);

    const applyTemplate = async (tpl: Template) => {
        if (!activeDocument) return;
        const content = tpl.content.replace(/\{\{date\}\}/g, new Date().toISOString().split('T')[0]);
        try {
            await addBlock({ block_type: 'text', content, sort_order: blocks.length });
        } catch (e) { console.error('Apply template:', e); }
    };

    const handleSaveSnapshot = async () => {
        if (!activeDocument) return;
        const name = snapshotName.trim() || `Snapshot ${new Date().toLocaleString()}`;
        try {
            const blocksJson = JSON.stringify(blocks);
            const connectionsJson = JSON.stringify(connections);
            const snap = await createComposeSnapshot(activeDocument.id, name, blocksJson, connectionsJson);
            setSnapshots(prev => [snap, ...prev]);
            setSnapshotName('');
        } catch (e) { console.error('Save snapshot:', e); }
    };

    const handleDeleteSnapshot = async (id: string) => {
        try {
            await deleteComposeSnapshot(id);
            setSnapshots(prev => prev.filter(s => s.id !== id));
        } catch (e) { console.error('Delete snapshot:', e); }
    };

    return (
        <div className="compose-templates">
            <div className="compose-templates__tabs" style={{ display: 'flex', gap: '4px', marginBottom: '8px' }}>
                <button
                    style={{ flex: 1, padding: '4px 8px', fontSize: '11px', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', background: tab === 'templates' ? 'var(--accent)' : 'var(--surface)', color: tab === 'templates' ? 'var(--accent-text)' : 'var(--text)', cursor: 'pointer' }}
                    onClick={() => setTab('templates')}>
                    {t('compose.templates')}
                </button>
                <button
                    style={{ flex: 1, padding: '4px 8px', fontSize: '11px', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', background: tab === 'snapshots' ? 'var(--accent)' : 'var(--surface)', color: tab === 'snapshots' ? 'var(--accent-text)' : 'var(--text)', cursor: 'pointer' }}
                    onClick={() => setTab('snapshots')}>
                    {t('compose.snapshots')}
                </button>
            </div>
            {tab === 'templates' && (
                <div className="compose-templates__list" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    {TEMPLATES.map(tpl => (
                        <div key={tpl.id} onClick={() => applyTemplate(tpl)}
                            style={{ padding: '6px 8px', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', background: 'var(--surface)', cursor: 'pointer', fontSize: '12px' }}>
                            <span>{tpl.icon} {tpl.name}</span>
                        </div>
                    ))}
                </div>
            )}
            {tab === 'snapshots' && (
                <div className="compose-templates__snapshots" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div style={{ display: 'flex', gap: '4px' }}>
                        <input type="text" value={snapshotName} onChange={e => setSnapshotName(e.target.value)} placeholder={t('compose.snapshotName')}
                            style={{ flex: 1, padding: '3px 6px', fontSize: '11px', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', background: 'var(--surface)', color: 'var(--text)' }} />
                        <button onClick={handleSaveSnapshot}
                            style={{ padding: '3px 8px', fontSize: '11px', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', background: 'var(--accent)', color: 'var(--accent-text)', cursor: 'pointer' }}>
                            {t('compose.saveSnapshot')}
                        </button>
                    </div>
                    {snapshots.length === 0 && <div style={{ color: 'var(--text-muted)', fontSize: '11px', textAlign: 'center', padding: '12px 0' }}>{t('compose.noSnapshots')}</div>}
                    {snapshots.map(snap => (
                        <div key={snap.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 8px', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', background: 'var(--surface)', fontSize: '11px' }}>
                            <div>
                                <div style={{ fontWeight: 600 }}>{snap.name}</div>
                                <div style={{ color: 'var(--text-muted)', fontSize: '10px' }}>{new Date(snap.created_at).toLocaleString()}</div>
                            </div>
                            <button onClick={() => handleDeleteSnapshot(snap.id)} title="Delete"
                                style={{ border: 'none', background: 'none', color: 'var(--danger)', cursor: 'pointer', fontSize: '14px' }}>✕</button>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
