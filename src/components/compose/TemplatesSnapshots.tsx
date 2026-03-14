import { useState, useEffect } from 'react';
import { useI18n } from '../../i18n';
import { invoke } from '@tauri-apps/api/core';
import { useComposeStore } from '../../store/composeStore';

interface Template {
    id: string;
    name: string;
    description: string;
    blocks: any[];
}

export function TemplatesSnapshots() {
    const { t } = useI18n();
    const { activeDocument } = useComposeStore();
    const [templates, setTemplates] = useState<Template[]>([]);
    const [tab, setTab] = useState<'templates' | 'snapshots'>('templates');

    useEffect(() => {
        invoke<Template[]>('get_compose_templates').then(setTemplates).catch(() => {});
    }, []);

    const applyTemplate = async (tpl: Template) => {
        if (!activeDocument) return;
        try {
            await invoke('apply_compose_template', { documentId: activeDocument.id, templateId: tpl.id });
        } catch (e) { console.error('Apply template:', e); }
    };

    const saveSnapshot = async () => {
        if (!activeDocument) return;
        try {
            await invoke('save_compose_snapshot', { documentId: activeDocument.id });
        } catch (e) { console.error('Save snapshot:', e); }
    };

    return (
        <div className="compose-templates">
            <div className="compose-templates__tabs">
                <button className={tab === 'templates' ? 'active' : ''} onClick={() => setTab('templates')}>
                    {t('compose.templates')}
                </button>
                <button className={tab === 'snapshots' ? 'active' : ''} onClick={() => setTab('snapshots')}>
                    {t('compose.snapshots')}
                </button>
            </div>
            {tab === 'templates' && (
                <div className="compose-templates__list">
                    {templates.length === 0 && <div className="compose-templates__empty">{t('compose.noTemplates')}</div>}
                    {templates.map(tpl => (
                        <div key={tpl.id} className="compose-templates__item" onClick={() => applyTemplate(tpl)}>
                            <div className="compose-templates__name">{tpl.name}</div>
                            <div className="compose-templates__desc">{tpl.description}</div>
                        </div>
                    ))}
                </div>
            )}
            {tab === 'snapshots' && (
                <div className="compose-templates__snapshots">
                    <button className="compose-templates__save-btn" onClick={saveSnapshot}>
                        {t('compose.saveSnapshot')}
                    </button>
                </div>
            )}
        </div>
    );
}
