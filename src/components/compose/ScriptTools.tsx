import { useState } from 'react';
import { useI18n } from '../../i18n';
import type { ComposeBlock } from '../../lib/tauri';

interface ScriptToolsProps {
    blocks?: ComposeBlock[];
    onUpdateBlock?: (block: ComposeBlock, updates?: Partial<ComposeBlock>) => Promise<void>;
    onAddBlock?: (opts: Partial<ComposeBlock>) => Promise<any>;
    documentId?: string;
    onInsert?: (content: string) => void;
}

interface ToolAction {
    id: string;
    label: string;
    icon: string;
    run: (allText: string) => string;
}

export function ScriptTools({ blocks, onAddBlock, onInsert }: ScriptToolsProps) {
    const { t } = useI18n();
    const [output, setOutput] = useState('');
    const [findText, setFindText] = useState('');
    const [replaceText, setReplaceText] = useState('');

    const allText = (blocks || [])
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
        .map(b => b.content)
        .join('\n\n');

    const tools: ToolAction[] = [
        {
            id: 'extract_links', label: t('compose.tools.extractLinks'), icon: '🔗',
            run: (text) => {
                const urls = text.match(/https?:\/\/[^\s)>"]+/g) || [];
                return urls.length ? urls.join('\n') : '(no links found)';
            },
        },
        {
            id: 'extract_code', label: t('compose.tools.extractCode'), icon: '💻',
            run: (text) => {
                const codeBlocks = text.match(/```[\s\S]*?```/g) || [];
                return codeBlocks.length ? codeBlocks.map(b => b.replace(/```\w*\n?/g, '').trim()).join('\n---\n') : '(no code blocks found)';
            },
        },
        {
            id: 'csv_to_table', label: t('compose.tools.csvToTable'), icon: '📊',
            run: (text) => {
                const lines = text.trim().split('\n').filter(l => l.includes(','));
                if (!lines.length) return '(no CSV data found)';
                const rows = lines.map(l => l.split(',').map(c => c.trim()));
                const header = `| ${rows[0].join(' | ')} |`;
                const sep = `| ${rows[0].map(() => '---').join(' | ')} |`;
                const body = rows.slice(1).map(r => `| ${r.join(' | ')} |`).join('\n');
                return [header, sep, body].join('\n');
            },
        },
        {
            id: 'number_lines', label: t('compose.tools.numberLines'), icon: '🔢',
            run: (text) => text.split('\n').map((l, i) => `${i + 1}. ${l}`).join('\n'),
        },
        {
            id: 'flatten', label: t('compose.tools.flatten'), icon: '📋',
            run: (text) => text.replace(/\n{2,}/g, '\n').trim(),
        },
        {
            id: 'reading_time', label: t('compose.tools.readingTime'), icon: '⏱️',
            run: (text) => {
                const words = text.split(/\s+/).filter(Boolean).length;
                const minutes = Math.ceil(words / 200);
                return `${words} words — ~${minutes} min read`;
            },
        },
    ];

    const runTool = (tool: ToolAction) => {
        setOutput(tool.run(allText));
    };

    const insertOutput = () => {
        if (!output) return;
        if (onInsert) onInsert(output);
        else if (onAddBlock) onAddBlock({ block_type: 'text', content: output, sort_order: (blocks?.length ?? 0) });
    };

    return (
        <div className="compose-script-tools">
            <h4>{t('compose.scriptTools')}</h4>
            <div className="compose-script-tools__grid" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '8px' }}>
                {tools.map(tool => (
                    <button key={tool.id} onClick={() => runTool(tool)} title={tool.label}
                        style={{ padding: '4px 8px', fontSize: '11px', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', background: 'var(--surface)', color: 'var(--text)', cursor: 'pointer' }}>
                        {tool.icon} {tool.label}
                    </button>
                ))}
            </div>
            <div style={{ display: 'flex', gap: '4px', marginBottom: '6px' }}>
                <input type="text" value={findText} onChange={e => setFindText(e.target.value)} placeholder={t('compose.tools.find')}
                    style={{ flex: 1, padding: '3px 6px', fontSize: '11px', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', background: 'var(--surface)', color: 'var(--text)' }} />
                <input type="text" value={replaceText} onChange={e => setReplaceText(e.target.value)} placeholder={t('compose.tools.replace')}
                    style={{ flex: 1, padding: '3px 6px', fontSize: '11px', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', background: 'var(--surface)', color: 'var(--text)' }} />
                <button onClick={() => findText && setOutput(allText.split(findText).join(replaceText))}
                    style={{ padding: '3px 8px', fontSize: '11px', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', background: 'var(--accent)', color: 'var(--accent-text)', cursor: 'pointer' }}>
                    {t('compose.tools.replaceAll')}
                </button>
            </div>
            {output && (
                <>
                    <pre className="compose-script-tools__output" style={{ maxHeight: '120px', overflow: 'auto', fontSize: '11px', padding: '6px', background: 'var(--surface)', borderRadius: 'var(--radius-sm)', whiteSpace: 'pre-wrap' }}>{output}</pre>
                    <button onClick={insertOutput} style={{ marginTop: '4px', padding: '3px 8px', fontSize: '11px', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', background: 'var(--accent)', color: 'var(--accent-text)', cursor: 'pointer' }}>
                        {t('compose.insert')}
                    </button>
                </>
            )}
        </div>
    );
}
