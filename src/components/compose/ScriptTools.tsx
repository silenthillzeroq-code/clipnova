import { useState } from 'react';
import { useI18n } from '../../i18n';
import { invoke } from '@tauri-apps/api/core';

interface ScriptToolsProps {
    blocks?: any[];
    onUpdateBlock?: (block: any, updates?: any) => Promise<void>;
    onAddBlock?: (opts: any) => Promise<any>;
    documentId?: string;
    onInsert?: (content: string) => void;
}

export function ScriptTools({ blocks, onUpdateBlock: _onUpdateBlock, onAddBlock, documentId, onInsert }: ScriptToolsProps) {
    const { t } = useI18n();
    const [script, setScript] = useState('');
    const [output, setOutput] = useState('');
    const [running, setRunning] = useState(false);

    const runScript = async () => {
        if (!script.trim() || running) return;
        setRunning(true);
        try {
            const result = await invoke<string>('run_compose_script', { script, documentId: documentId ?? '' });
            setOutput(result);
        } catch (e: any) {
            setOutput(`Error: ${e}`);
        } finally {
            setRunning(false);
        }
    };

    return (
        <div className="compose-script-tools">
            <h4>{t('compose.scriptTools')}</h4>
            <textarea
                className="compose-script-tools__input"
                value={script}
                onChange={e => setScript(e.target.value)}
                placeholder={t('compose.scriptPlaceholder')}
                rows={4}
            />
            <div className="compose-script-tools__actions">
                <button onClick={runScript} disabled={running}>
                    {running ? '...' : t('compose.run')}
                </button>
                {output && onInsert && (
                    <button onClick={() => onInsert(output)}>{t('compose.insert')}</button>
                )}
                {output && onAddBlock && (
                    <button onClick={() => onAddBlock({ blockType: 'text', content: output, sortOrder: (blocks?.length ?? 0), meta: '{}' })}>
                        {t('compose.insert')}
                    </button>
                )}
            </div>
            {output && <pre className="compose-script-tools__output">{output}</pre>}
        </div>
    );
}
