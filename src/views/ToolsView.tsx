import { useState, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useI18n } from '../i18n';
import './ToolsView.css';

interface ToolDef {
    id: string;
    labelKey: string;
    descKey: string;
    icon: string;
    needsInput: boolean;
    placeholder?: string;
    category: string;
}

const TOOLS: ToolDef[] = [
    // Generators
    { id: 'uuid', labelKey: 'tools.uuid', descKey: 'tools.uuid.desc', icon: '🔑', needsInput: false, category: 'generate' },
    { id: 'password', labelKey: 'tools.password', descKey: 'tools.password.desc', icon: '🔐', needsInput: true, placeholder: '16', category: 'generate' },
    { id: 'lorem', labelKey: 'tools.lorem', descKey: 'tools.lorem.desc', icon: '📝', needsInput: true, placeholder: '3', category: 'generate' },
    // Converters
    { id: 'units', labelKey: 'tools.units', descKey: 'tools.units.desc', icon: '📐', needsInput: true, placeholder: '5km', category: 'convert' },
    { id: 'color', labelKey: 'tools.color', descKey: 'tools.color.desc', icon: '🎨', needsInput: true, placeholder: '#ff5733', category: 'convert' },
    { id: 'base64', labelKey: 'tools.base64', descKey: 'tools.base64.desc', icon: '🔤', needsInput: true, placeholder: 'hello world', category: 'convert' },
    { id: 'url_encode', labelKey: 'tools.urlEncode', descKey: 'tools.urlEncode.desc', icon: '🔗', needsInput: true, placeholder: 'text with spaces', category: 'convert' },
    { id: 'timestamp', labelKey: 'tools.timestamp', descKey: 'tools.timestamp.desc', icon: '⏱️', needsInput: true, placeholder: '1700000000', category: 'convert' },
    { id: 'case', labelKey: 'tools.case', descKey: 'tools.case.desc', icon: '🔡', needsInput: true, placeholder: 'Hello World', category: 'convert' },
    { id: 'translit', labelKey: 'tools.translit', descKey: 'tools.translit.desc', icon: '🔠', needsInput: true, placeholder: 'Привет мир', category: 'convert' },
    // Dev Tools
    { id: 'hash', labelKey: 'tools.hash', descKey: 'tools.hash.desc', icon: '#️⃣', needsInput: true, placeholder: 'text to hash', category: 'dev' },
    { id: 'json_fmt', labelKey: 'tools.jsonFmt', descKey: 'tools.jsonFmt.desc', icon: '🧩', needsInput: true, placeholder: '{"key":"val"}', category: 'dev' },
    { id: 'regex_test', labelKey: 'tools.regexTest', descKey: 'tools.regexTest.desc', icon: '🔍', needsInput: true, placeholder: '/hello/ hello world', category: 'dev' },
    { id: 'calc', labelKey: 'tools.calc', descKey: 'tools.calc.desc', icon: '🧮', needsInput: true, placeholder: '2*(3+4)^2', category: 'dev' },
    // Info
    { id: 'date', labelKey: 'tools.date', descKey: 'tools.date.desc', icon: '🕐', needsInput: false, category: 'info' },
    { id: 'date_calc', labelKey: 'tools.dateCalc', descKey: 'tools.dateCalc.desc', icon: '📅', needsInput: true, placeholder: '+30', category: 'info' },
    { id: 'counter', labelKey: 'tools.counter', descKey: 'tools.counter.desc', icon: '🔢', needsInput: true, placeholder: 'paste text here', category: 'info' },
    // Visual
    { id: 'eyedropper', labelKey: 'tools.eyedropper', descKey: 'tools.eyedropper.desc', icon: '💉', needsInput: false, category: 'visual' },
];

const CATEGORIES = [
    { id: 'all', labelKey: 'tools.allTools', icon: '🔧' },
    { id: 'generate', labelKey: 'tools.generators', icon: '⚡' },
    { id: 'convert', labelKey: 'tools.converters', icon: '🔄' },
    { id: 'dev', labelKey: 'tools.devTools', icon: '🛠️' },
    { id: 'info', labelKey: 'tools.info', icon: '📊' },
    { id: 'visual', labelKey: 'tools.visual', icon: '🎨' },
];

export function ToolsView() {
    const { t } = useI18n();
    const [activeTool, setActiveTool] = useState<ToolDef | null>(null);
    const [input, setInput] = useState('');
    const [result, setResult] = useState('');
    const [loading, setLoading] = useState(false);
    const [category, setCategory] = useState('all');

    const runTool = useCallback(async (tool: ToolDef, inp: string) => {
        setLoading(true);
        try {
            const res = await invoke<string>('run_quick_tool', { toolId: tool.id, input: inp });
            setResult(res);
        } catch (e) {
            setResult(`Error: ${e}`);
        } finally {
            setLoading(false);
        }
    }, []);

    const handleToolClick = useCallback((tool: ToolDef) => {
        setActiveTool(tool);
        setInput('');
        setResult('');
        if (!tool.needsInput) {
            runTool(tool, '');
        }
    }, [runTool]);

    const handleSubmit = useCallback(() => {
        if (activeTool) runTool(activeTool, input);
    }, [activeTool, input, runTool]);

    const filtered = category === 'all' ? TOOLS : TOOLS.filter(tl => tl.category === category);

    // Color swatch extraction for color/eyedropper results
    const hexMatch = result.match(/#[0-9a-fA-F]{6}/);

    return (
        <div className="tools-view">
            {/* Category tabs */}
            <div className="tools-view__cats">
                {CATEGORIES.map(c => (
                    <button
                        key={c.id}
                        className={`tools-view__cat ${category === c.id ? 'tools-view__cat--active' : ''}`}
                        onClick={() => { setCategory(c.id); setActiveTool(null); setResult(''); }}
                    >
                        <span>{c.icon}</span>
                        <span>{t(c.labelKey)}</span>
                    </button>
                ))}
            </div>

            <div className="tools-view__body">
                {/* Tools grid */}
                <div className="tools-view__grid">
                    {filtered.map(tool => (
                        <button
                            key={tool.id}
                            className={`tools-view__card ${activeTool?.id === tool.id ? 'tools-view__card--active' : ''}`}
                            onClick={() => handleToolClick(tool)}
                        >
                            <span className="tools-view__card-icon">{tool.icon}</span>
                            <div className="tools-view__card-info">
                                <span className="tools-view__card-name">{t(tool.labelKey)}</span>
                                <span className="tools-view__card-desc">{t(tool.descKey)}</span>
                            </div>
                        </button>
                    ))}
                </div>

                {/* Result panel */}
                {activeTool && (
                    <div className="tools-view__panel">
                        <div className="tools-view__panel-header">
                            <span className="tools-view__panel-icon">{activeTool.icon}</span>
                            <span className="tools-view__panel-title">{t(activeTool.labelKey)}</span>
                            <button className="tools-view__panel-close" onClick={() => { setActiveTool(null); setResult(''); }}>✕</button>
                        </div>

                        {activeTool.needsInput && (
                            <div className="tools-view__panel-input">
                                <input
                                    type="text"
                                    value={input}
                                    onChange={e => setInput(e.target.value)}
                                    onKeyDown={e => e.key === 'Enter' && handleSubmit()}
                                    placeholder={activeTool.placeholder}
                                    autoFocus
                                />
                                <button onClick={handleSubmit} disabled={loading}>
                                    {loading ? '...' : '▶'}
                                </button>
                            </div>
                        )}

                        {result && (
                            <div className="tools-view__panel-result">
                                {hexMatch && (
                                    <div
                                        className="tools-view__color-swatch"
                                        style={{ background: hexMatch[0] }}
                                    >
                                        <span>{hexMatch[0]}</span>
                                    </div>
                                )}
                                <pre>{result}</pre>
                                <button
                                    className="tools-view__copy-btn"
                                    onClick={() => navigator.clipboard.writeText(result)}
                                >
                                    📋 {t('tools.copy')}
                                </button>
                            </div>
                        )}

                        {!result && !activeTool.needsInput && (
                            <div className="tools-view__panel-loading">{t('tools.running')}</div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
