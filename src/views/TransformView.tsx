import { useState, useCallback } from 'react';
import { Play, Plus, X, ChevronDown, Clipboard, ArrowDown } from 'lucide-react';
import { useI18n } from '../i18n';
import { useClipStore } from '../store/clipStore';
import './TransformView.css';

/* ---------- step definitions ---------- */
interface StepDef {
    id: string;
    i18nKey: string;
    fn: (s: string, t: (k: string) => string) => string;
}

const STEPS: StepDef[] = [
    { id: 'upper',      i18nKey: 'transform.upper',      fn: s => s.toUpperCase() },
    { id: 'lower',      i18nKey: 'transform.lower',      fn: s => s.toLowerCase() },
    { id: 'capitalize', i18nKey: 'transform.capitalize',  fn: s => s.replace(/\b\w/g, c => c.toUpperCase()) },
    { id: 'trim',       i18nKey: 'transform.trim',       fn: s => s.trim() },
    { id: 'slug',       i18nKey: 'transform.slug',       fn: s => s.toLowerCase().replace(/[^a-zа-яё0-9]+/gi, '-').replace(/^-|-$/g, '') },
    { id: 'camel',      i18nKey: 'transform.camel',      fn: s => s.replace(/[-_\s]+(.)?/g, (_, c) => c ? c.toUpperCase() : '') },
    { id: 'snake',      i18nKey: 'transform.snake',      fn: s => s.replace(/[\s-]+/g, '_').toLowerCase() },
    { id: 'reverse',    i18nKey: 'transform.reverse',    fn: s => [...s].reverse().join('') },
    { id: 'base64enc',  i18nKey: 'transform.base64enc',  fn: s => btoa(unescape(encodeURIComponent(s))) },
    { id: 'base64dec',  i18nKey: 'transform.base64dec',  fn: (s, t) => { try { return decodeURIComponent(escape(atob(s))); } catch { return t('transform.decodeError'); } } },
    { id: 'urlenc',     i18nKey: 'transform.urlenc',     fn: s => encodeURIComponent(s) },
    { id: 'urldec',     i18nKey: 'transform.urldec',     fn: (s) => { try { return decodeURIComponent(s); } catch { return s; } } },
    { id: 'htmlesc',    i18nKey: 'transform.htmlesc',    fn: s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;') },
    { id: 'dedup',      i18nKey: 'transform.dedup',      fn: s => [...new Set(s.split('\n'))].join('\n') },
    { id: 'sort',       i18nKey: 'transform.sort',       fn: s => s.split('\n').sort().join('\n') },
    { id: 'jsonformat', i18nKey: 'transform.jsonformat', fn: (s, t) => { try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return t('transform.notJson'); } } },
    { id: 'removenl',   i18nKey: 'transform.removenl',   fn: s => s.replace(/\n+/g, ' ') },
    { id: 'translit',   i18nKey: 'transform.translit',   fn: s => transliterate(s) },
];

function transliterate(s: string): string {
    const map: Record<string,string> = {
        а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'yo',ж:'zh',з:'z',и:'i',й:'y',
        к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',
        х:'kh',ц:'ts',ч:'ch',ш:'sh',щ:'shch',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya',
    };
    return s.split('').map(c => {
        const lower = c.toLowerCase();
        const replacement = map[lower];
        if (replacement === undefined) return c;
        return c === lower ? replacement : replacement.charAt(0).toUpperCase() + replacement.slice(1);
    }).join('');
}

/* ---------- presets ---------- */
const PRESETS: { i18nKey: string; steps: string[] }[] = [
    { i18nKey: 'transform.presetCode',   steps: ['trim', 'removenl', 'snake'] },
    { i18nKey: 'transform.presetClean',  steps: ['trim', 'dedup', 'removenl'] },
    { i18nKey: 'transform.presetBase64', steps: ['base64enc'] },
    { i18nKey: 'transform.presetSlug',   steps: ['lower', 'trim', 'slug'] },
];

/* ---------- component ---------- */
export function TransformView() {
    const { t } = useI18n();
    const [input, setInput] = useState('');
    const [output, setOutput] = useState('');
    const [pipeline, setPipeline] = useState<string[]>([]);
    const [dropdownOpen, setDropdownOpen] = useState(false);

    const loadLastClip = useCallback(() => {
        const clips = useClipStore.getState().clips;
        const textClip = clips.find(c => c.content_type === 'text');
        if (textClip) setInput(textClip.content);
    }, []);

    const addStep = (stepId: string) => {
        setPipeline(prev => [...prev, stepId]);
        setDropdownOpen(false);
    };

    const removeStep = (idx: number) => {
        setPipeline(prev => prev.filter((_, i) => i !== idx));
    };

    const runPipeline = () => {
        let result = input;
        for (const stepId of pipeline) {
            const step = STEPS.find(s => s.id === stepId);
            if (step) result = step.fn(result, t);
        }
        setOutput(result);
    };

    const copyOutput = () => {
        navigator.clipboard.writeText(output);
    };

    return (
        <div className="transform-view">
            <h2 className="transform-view__title">
                <span className="transform-view__title-icon">⚡</span>
                {t('transform.title')}
            </h2>

            {/* Input */}
            <div className="transform-view__section">
                <div className="transform-view__section-header">
                    <span className="transform-view__section-label">{t('transform.input')}</span>
                    <button className="transform-view__load-btn" onClick={loadLastClip}>
                        <Clipboard size={12} />
                        {t('transform.loadClip')}
                    </button>
                </div>
                <textarea
                    className="transform-view__textarea"
                    placeholder={t('transform.placeholder')}
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    rows={5}
                />
            </div>

            {/* Pipeline */}
            <div className="transform-view__section">
                <div className="transform-view__section-header">
                    <span className="transform-view__section-label">
                        {t('transform.pipeline')}
                    </span>
                    <div className="transform-view__presets">
                        <span className="transform-view__presets-label">{t('transform.quick')}:</span>
                        {PRESETS.map(p => (
                            <button
                                key={p.i18nKey}
                                className="transform-view__preset-btn"
                                onClick={() => setPipeline(p.steps)}
                            >
                                ⚡ {t(p.i18nKey)}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="transform-view__hint">
                    ⚡ {t('transform.hint')}
                </div>

                {/* Pipeline steps */}
                {pipeline.length > 0 && (
                    <div className="transform-view__steps">
                        {pipeline.map((stepId, idx) => {
                            const step = STEPS.find(s => s.id === stepId);
                            return (
                                <div key={idx} className="transform-view__step">
                                    <span className="transform-view__step-num">{idx + 1}</span>
                                    <span className="transform-view__step-label">{step ? t(step.i18nKey) : stepId}</span>
                                    <button
                                        className="transform-view__step-remove"
                                        onClick={() => removeStep(idx)}
                                    >
                                        <X size={12} />
                                    </button>
                                    {idx < pipeline.length - 1 && (
                                        <ArrowDown size={12} className="transform-view__step-arrow" />
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}

                {/* Add step dropdown */}
                <div className="transform-view__add-wrap">
                    <button
                        className="transform-view__add-btn"
                        onClick={() => setDropdownOpen(p => !p)}
                    >
                        <Plus size={14} />
                        {t('transform.addStep')}
                        <ChevronDown size={12} className={dropdownOpen ? 'transform-view__arrow--open' : ''} />
                    </button>
                    {dropdownOpen && (
                        <div className="transform-view__step-dropdown">
                            {STEPS.map(s => (
                                <button
                                    key={s.id}
                                    className="transform-view__step-option"
                                    onClick={() => addStep(s.id)}
                                >
                                    {t(s.i18nKey)}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* Run button */}
            <button className="transform-view__run" onClick={runPipeline} disabled={pipeline.length === 0}>
                <Play size={16} />
                {t('transform.run')}
            </button>

            {/* Output */}
            {output && (
                <div className="transform-view__section transform-view__output-section">
                    <div className="transform-view__section-header">
                        <span className="transform-view__section-label">{t('transform.output')}</span>
                        <button className="transform-view__load-btn" onClick={copyOutput}>
                            <Clipboard size={12} />
                            {t('transform.copy')}
                        </button>
                    </div>
                    <pre className="transform-view__output">{output}</pre>
                </div>
            )}
        </div>
    );
}
