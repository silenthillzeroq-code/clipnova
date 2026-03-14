import { useState, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Zap, Plus, X, Play, Copy, ArrowRight, ChevronDown, ToggleLeft, ToggleRight, Trash2, Edit3, Save } from 'lucide-react';
import * as api from '../lib/tauri';
import type { ClipboardWorkflow } from '../lib/tauri';
import { useI18n } from '../i18n';
import './WorkflowView.css';

const ACTION_IDS = [
    'uppercase', 'lowercase', 'capitalize', 'trim', 'slugify', 'snake_case', 'reverse',
    'base64_encode', 'base64_decode', 'remove_spaces', 'remove_extra_spaces', 'count_words', 'extract_urls',
];

interface Preset {
    id: string;
    labelKey: string;
    steps: string[];
}

const PRESETS: Preset[] = [
    { id: 'code', labelKey: 'workflow.preset.code', steps: ['trim', 'lowercase', 'snake_case'] },
    { id: 'clean', labelKey: 'workflow.preset.clean', steps: ['trim', 'remove_extra_spaces', 'capitalize'] },
    { id: 'encode', labelKey: 'workflow.preset.encode', steps: ['trim', 'base64_encode'] },
    { id: 'slug', labelKey: 'workflow.preset.slug', steps: ['trim', 'lowercase', 'slugify'] },
];

const TRIGGER_TYPES = [
    { value: 'content_type', label: 'Content type equals' },
    { value: 'content_contains', label: 'Content contains' },
    { value: 'source_app', label: 'Source app equals' },
    { value: 'source_url_contains', label: 'URL contains' },
    { value: 'content_length_gt', label: 'Length greater than' },
    { value: 'content_length_lt', label: 'Length less than' },
    { value: 'regex', label: 'Regex matches' },
];

const ACTION_TYPES = [
    { value: 'add_tag', label: 'Add tag' },
    { value: 'set_favorite', label: 'Set as favorite' },
    { value: 'set_pin', label: 'Pin clip' },
    { value: 'delete', label: 'Delete clip' },
    { value: 'auto_category', label: 'Set category' },
];

// ── Automation Rules Panel ──
function AutomationRules() {
    const { t } = useI18n();
    const [workflows, setWorkflows] = useState<ClipboardWorkflow[]>([]);
    const [showCreate, setShowCreate] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [form, setForm] = useState({ name: '', trigger_type: 'content_type', trigger_value: '', action_type: 'add_tag', action_value: '', priority: 0 });

    const fetchAll = useCallback(async () => {
        try { setWorkflows(await api.listWorkflows()); } catch { /* */ }
    }, []);

    useEffect(() => { fetchAll(); }, [fetchAll]);

    const handleCreate = async () => {
        if (!form.name.trim()) return;
        await api.createWorkflow(form.name, form.trigger_type, form.trigger_value, form.action_type, form.action_value, form.priority);
        setForm({ name: '', trigger_type: 'content_type', trigger_value: '', action_type: 'add_tag', action_value: '', priority: 0 });
        setShowCreate(false);
        fetchAll();
    };

    const handleToggle = async (wf: ClipboardWorkflow) => {
        await api.updateWorkflow({ ...wf, enabled: !wf.enabled });
        fetchAll();
    };

    const handleDelete = async (id: string) => {
        await api.deleteWorkflow(id);
        fetchAll();
    };

    const handleSaveEdit = async (wf: ClipboardWorkflow) => {
        await api.updateWorkflow(wf);
        setEditingId(null);
        fetchAll();
    };

    return (
        <div className="workflow-automation">
            <div className="workflow-automation__header">
                <h3>{t('workflow.automationRules')}</h3>
                <button className="workflow-automation__add" onClick={() => setShowCreate(!showCreate)}>
                    <Plus size={12} /> {t('workflow.newRule')}
                </button>
            </div>

            {showCreate && (
                <motion.div className="workflow-rule-form" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                    <input placeholder={t('workflow.ruleName')} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
                    <div className="workflow-rule-form__row">
                        <label>IF</label>
                        <select value={form.trigger_type} onChange={e => setForm({ ...form, trigger_type: e.target.value })}>
                            {TRIGGER_TYPES.map(tt => <option key={tt.value} value={tt.value}>{tt.label}</option>)}
                        </select>
                        <input placeholder="value" value={form.trigger_value} onChange={e => setForm({ ...form, trigger_value: e.target.value })} />
                    </div>
                    <div className="workflow-rule-form__row">
                        <label>THEN</label>
                        <select value={form.action_type} onChange={e => setForm({ ...form, action_type: e.target.value })}>
                            {ACTION_TYPES.map(at => <option key={at.value} value={at.value}>{at.label}</option>)}
                        </select>
                        {!['set_favorite', 'set_pin', 'delete'].includes(form.action_type) && (
                            <input placeholder="value" value={form.action_value} onChange={e => setForm({ ...form, action_value: e.target.value })} />
                        )}
                    </div>
                    <div className="workflow-rule-form__actions">
                        <button onClick={handleCreate}><Save size={12} /> {t('workflow.saveRule')}</button>
                        <button onClick={() => setShowCreate(false)}><X size={12} /> {t('workflow.cancel')}</button>
                    </div>
                </motion.div>
            )}

            <div className="workflow-rules-list">
                {workflows.length === 0 && (
                    <div className="workflow-rules-list__empty">
                        <Zap size={18} />
                        <span>{t('workflow.noRules')}</span>
                    </div>
                )}
                <AnimatePresence>
                    {workflows.map(wf => (
                        <motion.div
                            key={wf.id}
                            className={`workflow-rule${wf.enabled ? '' : ' workflow-rule--disabled'}`}
                            initial={{ opacity: 0, x: -10 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: 10 }}
                        >
                            {editingId === wf.id ? (
                                <WorkflowRuleEditor wf={wf} onSave={handleSaveEdit} onCancel={() => setEditingId(null)} />
                            ) : (
                                <>
                                    <div className="workflow-rule__header">
                                        <button className="workflow-rule__toggle" onClick={() => handleToggle(wf)}>
                                            {wf.enabled ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
                                        </button>
                                        <span className="workflow-rule__name">{wf.name}</span>
                                        <div className="workflow-rule__actions">
                                            <button onClick={() => setEditingId(wf.id)}><Edit3 size={11} /></button>
                                            <button onClick={() => handleDelete(wf.id)}><Trash2 size={11} /></button>
                                        </div>
                                    </div>
                                    <div className="workflow-rule__logic">
                                        <span className="workflow-rule__tag">IF</span>
                                        <span>{TRIGGER_TYPES.find(t => t.value === wf.trigger_type)?.label || wf.trigger_type}</span>
                                        <code>{wf.trigger_value}</code>
                                        <span className="workflow-rule__tag">THEN</span>
                                        <span>{ACTION_TYPES.find(a => a.value === wf.action_type)?.label || wf.action_type}</span>
                                        {wf.action_value && <code>{wf.action_value}</code>}
                                    </div>
                                </>
                            )}
                        </motion.div>
                    ))}
                </AnimatePresence>
            </div>
        </div>
    );
}

function WorkflowRuleEditor({ wf, onSave, onCancel }: { wf: ClipboardWorkflow; onSave: (w: ClipboardWorkflow) => void; onCancel: () => void }) {
    const [local, setLocal] = useState({ ...wf });
    return (
        <div className="workflow-rule-form workflow-rule-form--inline">
            <input value={local.name} onChange={e => setLocal({ ...local, name: e.target.value })} />
            <div className="workflow-rule-form__row">
                <label>IF</label>
                <select value={local.trigger_type} onChange={e => setLocal({ ...local, trigger_type: e.target.value })}>
                    {TRIGGER_TYPES.map(tt => <option key={tt.value} value={tt.value}>{tt.label}</option>)}
                </select>
                <input value={local.trigger_value} onChange={e => setLocal({ ...local, trigger_value: e.target.value })} />
            </div>
            <div className="workflow-rule-form__row">
                <label>THEN</label>
                <select value={local.action_type} onChange={e => setLocal({ ...local, action_type: e.target.value })}>
                    {ACTION_TYPES.map(at => <option key={at.value} value={at.value}>{at.label}</option>)}
                </select>
                {!['set_favorite', 'set_pin', 'delete'].includes(local.action_type) && (
                    <input value={local.action_value} onChange={e => setLocal({ ...local, action_value: e.target.value })} />
                )}
            </div>
            <div className="workflow-rule-form__actions">
                <button onClick={() => onSave(local)}><Save size={12} /> Save</button>
                <button onClick={onCancel}><X size={12} /> Cancel</button>
            </div>
        </div>
    );
}

export function WorkflowView() {
    const { t } = useI18n();
    const [activeTab, setActiveTab] = useState<'pipeline' | 'automation'>('pipeline');
    const [input, setInput] = useState('');
    const [pipeline, setPipeline] = useState<string[]>([]);
    const [output, setOutput] = useState('');
    const [showActions, setShowActions] = useState(false);

    const addAction = (id: string) => {
        setPipeline(prev => [...prev, id]);
        setShowActions(false);
    };

    const removeAction = (index: number) => {
        setPipeline(prev => prev.filter((_, i) => i !== index));
    };

    const runPipeline = useCallback(async () => {
        if (!input.trim() || pipeline.length === 0) return;
        try {
            const result = await api.runWorkflow(input, pipeline);
            setOutput(result);
        } catch (e) {
            setOutput(`Error: ${e}`);
        }
    }, [input, pipeline]);

    // Load from most recent clip
    const loadFromClipboard = async () => {
        try {
            const text = await navigator.clipboard.readText();
            if (text) setInput(text);
        } catch (e) { console.error(e); }
    };

    return (
        <div className="workflow-view">
            <div className="workflow-view__header">
                <Zap size={20} />
                <h2>{t('workflow.title')}</h2>
            </div>

            <div className="workflow-view__tabs">
                <button className={activeTab === 'pipeline' ? 'active' : ''} onClick={() => setActiveTab('pipeline')}>
                    {t('workflow.tabPipeline')}
                </button>
                <button className={activeTab === 'automation' ? 'active' : ''} onClick={() => setActiveTab('automation')}>
                    {t('workflow.tabAutomation')}
                </button>
            </div>

            {activeTab === 'automation' && <AutomationRules />}

            {activeTab === 'pipeline' && <div className="workflow-view__body">
                {/* Input */}
                <div className="workflow-section">
                    <div className="workflow-section__header">
                        <h3>{t('workflow.input')}</h3>
                        <button className="workflow-btn--small" onClick={loadFromClipboard}>
                            📋 {t('workflow.loadClip')}
                        </button>
                    </div>
                    <textarea
                        className="workflow-textarea"
                        value={input}
                        onChange={e => setInput(e.target.value)}
                        placeholder={t('workflow.placeholder')}
                        rows={4}
                    />
                </div>

                {/* Pipeline */}
                <div className="workflow-section">
                    <h3>{t('workflow.pipeline')}</h3>

                    {/* Presets */}
                    <div className="workflow-presets">
                        <span className="workflow-presets__label">{t('workflow.presets')}</span>
                        {PRESETS.map(p => (
                            <button
                                key={p.id}
                                className="workflow-preset-btn"
                                onClick={() => { setPipeline(p.steps); setOutput(''); }}
                            >
                                ⚡ {t(p.labelKey)}
                            </button>
                        ))}
                    </div>

                    <div className="workflow-pipeline">
                        {pipeline.length === 0 && (
                            <div className="workflow-pipeline__hint">
                                <Zap size={16} />
                                <span>{t('workflow.hint')}</span>
                            </div>
                        )}
                        <AnimatePresence>
                            {pipeline.map((actionId, i) => (
                                <motion.div
                                    key={`${actionId}-${i}`}
                                    className="workflow-step"
                                    initial={{ opacity: 0, scale: 0.8 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    exit={{ opacity: 0, scale: 0.8 }}
                                >
                                    <span className="workflow-step__label">{t(`workflow.${actionId}`)}</span>
                                    <button className="workflow-step__remove" onClick={() => removeAction(i)}>
                                        <X size={12} />
                                    </button>
                                    {i < pipeline.length - 1 && <ArrowRight size={14} className="workflow-step__arrow" />}
                                </motion.div>
                            ))}
                        </AnimatePresence>

                        <div className="workflow-add-wrapper">
                            <button className="workflow-add-btn" onClick={() => setShowActions(!showActions)}>
                                <Plus size={14} />
                                {t('workflow.addStep')}
                                <ChevronDown size={12} />
                            </button>
                            <AnimatePresence>
                                {showActions && (
                                    <motion.div
                                        className="workflow-actions-dropdown"
                                        initial={{ opacity: 0, y: -5 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -5 }}
                                    >
                                        {ACTION_IDS.map(id => (
                                            <button key={id} className="workflow-action-item" onClick={() => addAction(id)}>
                                                <span className="workflow-action-item__label">{t(`workflow.${id}`)}</span>
                                                <span className="workflow-action-item__desc">{t(`workflow.${id}.desc`)}</span>
                                            </button>
                                        ))}
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>
                    </div>
                </div>

                {/* Run */}
                <button
                    className="workflow-run-btn"
                    onClick={runPipeline}
                    disabled={!input.trim() || pipeline.length === 0}
                >
                    <Play size={14} /> {t('workflow.run')}
                </button>

                {/* Output */}
                {output && (
                    <motion.div
                        className="workflow-section"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                    >
                        <div className="workflow-section__header">
                            <h3>{t('workflow.output')}</h3>
                            <button className="workflow-btn--small" onClick={() => {
                                navigator.clipboard.writeText(output);
                            }}>
                                <Copy size={12} /> {t('workflow.copy')}
                            </button>
                        </div>
                        <pre className="workflow-output">{output}</pre>
                    </motion.div>
                )}
            </div>}
        </div>
    );
}
