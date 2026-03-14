import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Type, Plus, X, Save, Trash2, Edit3, ToggleLeft, ToggleRight, Hash, ArrowRight, Info } from 'lucide-react';
import * as api from '../lib/tauri';
import type { TextExpander } from '../lib/tauri';
import { useI18n } from '../i18n';
import './TextExpanderView.css';

function expandVariables(text: string): string {
    const now = new Date();
    return text
        .replace(/\{date\}/gi, now.toLocaleDateString())
        .replace(/\{time\}/gi, now.toLocaleTimeString())
        .replace(/\{datetime\}/gi, now.toLocaleString())
        .replace(/\{timestamp\}/gi, String(now.getTime()))
        .replace(/\{random\}/gi, String(Math.floor(Math.random() * 10000)))
        .replace(/\{year\}/gi, String(now.getFullYear()))
        .replace(/\{month\}/gi, String(now.getMonth() + 1).padStart(2, '0'))
        .replace(/\{day\}/gi, String(now.getDate()).padStart(2, '0'));
}

const VARIABLE_LIST = [
    { var: '{date}', desc: 'Current date (locale format)' },
    { var: '{time}', desc: 'Current time (locale format)' },
    { var: '{datetime}', desc: 'Full date and time' },
    { var: '{year}', desc: 'Current year' },
    { var: '{month}', desc: 'Current month (01-12)' },
    { var: '{day}', desc: 'Current day (01-31)' },
    { var: '{timestamp}', desc: 'Unix timestamp' },
    { var: '{random}', desc: 'Random 4-digit number' },
    { var: '{clipboard}', desc: 'Current clipboard content' },
];

export function TextExpanderView() {
    const { t } = useI18n();
    const [expanders, setExpanders] = useState<TextExpander[]>([]);
    const [showCreate, setShowCreate] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [form, setForm] = useState({ trigger: '', expansion: '', description: '' });
    const [search, setSearch] = useState('');
    const [testInput, setTestInput] = useState('');
    const [testResult, setTestResult] = useState<string | null>(null);
    const [showVarsHint, setShowVarsHint] = useState(false);

    const fetchAll = useCallback(async () => {
        try { setExpanders(await api.listExpanders()); } catch { /* */ }
    }, []);

    useEffect(() => { fetchAll(); }, [fetchAll]);

    const handleCreate = async () => {
        if (!form.trigger.trim() || !form.expansion.trim()) return;
        await api.createExpander(form.trigger, form.expansion, form.description);
        setForm({ trigger: '', expansion: '', description: '' });
        setShowCreate(false);
        fetchAll();
    };

    const handleToggle = async (exp: TextExpander) => {
        await api.updateExpander({ ...exp, enabled: !exp.enabled });
        fetchAll();
    };

    const handleDelete = async (id: string) => {
        await api.deleteExpander(id);
        fetchAll();
    };

    const handleSaveEdit = async (exp: TextExpander) => {
        await api.updateExpander(exp);
        setEditingId(null);
        fetchAll();
    };

    const handleTest = async () => {
        if (!testInput.trim()) return;
        let result = await api.expandTrigger(testInput.trim());
        if (result) {
            // Also expand variables in the result
            result = expandVariables(result);
            // {clipboard} needs async — read from clipboard API
            try {
                const clipText = await navigator.clipboard.readText();
                result = result.replace(/\{clipboard\}/gi, clipText);
            } catch { /* clipboard access may fail */ }
        }
        setTestResult(result ?? t('textExpander.noMatch'));
    };

    const filtered = expanders.filter(e =>
        !search || e.trigger.toLowerCase().includes(search.toLowerCase()) ||
        e.expansion.toLowerCase().includes(search.toLowerCase()) ||
        e.description.toLowerCase().includes(search.toLowerCase())
    );

    return (
        <div className="text-expander-view">
            <div className="text-expander-view__header">
                <Type size={20} />
                <h2>{t('textExpander.title')}</h2>
                <span className="text-expander-view__count">{expanders.length}</span>
            </div>

            <div className="text-expander-view__toolbar">
                <input
                    className="text-expander-view__search"
                    placeholder={t('textExpander.search')}
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                />
                <button className="text-expander-view__add" onClick={() => setShowCreate(!showCreate)}>
                    <Plus size={12} /> {t('textExpander.newExpander')}
                </button>
            </div>

            {/* Variables hint */}
            <div className="text-expander-vars-hint">
                <button className="text-expander-vars-hint__toggle" onClick={() => setShowVarsHint(v => !v)}>
                    <Info size={11} /> {t('textExpander.variables')}
                </button>
                {showVarsHint && (
                    <div className="text-expander-vars-hint__list">
                        {VARIABLE_LIST.map(v => (
                            <div key={v.var} className="text-expander-vars-hint__item">
                                <code>{v.var}</code>
                                <span>{v.desc}</span>
                            </div>
                        ))}
                        <div className="text-expander-vars-hint__note">
                            {t('textExpander.variablesNote')}
                        </div>
                    </div>
                )}
            </div>

            {/* Test area */}
            <div className="text-expander-test">
                <div className="text-expander-test__row">
                    <input
                        placeholder={t('textExpander.testPlaceholder')}
                        value={testInput}
                        onChange={e => setTestInput(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && handleTest()}
                    />
                    <button onClick={handleTest}><ArrowRight size={12} /> {t('textExpander.test')}</button>
                </div>
                {testResult !== null && (
                    <div className="text-expander-test__result">
                        <span>{testResult}</span>
                    </div>
                )}
            </div>

            {/* Create form */}
            <AnimatePresence>
                {showCreate && (
                    <motion.div
                        className="text-expander-form"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                    >
                        <div className="text-expander-form__row">
                            <label>{t('textExpander.trigger')}</label>
                            <input
                                placeholder={t('textExpander.triggerPlaceholder')}
                                value={form.trigger}
                                onChange={e => setForm({ ...form, trigger: e.target.value })}
                            />
                        </div>
                        <div className="text-expander-form__row">
                            <label>{t('textExpander.expansion')}</label>
                            <textarea
                                placeholder={t('textExpander.expansionPlaceholder')}
                                value={form.expansion}
                                onChange={e => setForm({ ...form, expansion: e.target.value })}
                                rows={3}
                            />
                        </div>
                        <div className="text-expander-form__row">
                            <label>{t('textExpander.description')}</label>
                            <input
                                placeholder={t('textExpander.descriptionPlaceholder')}
                                value={form.description}
                                onChange={e => setForm({ ...form, description: e.target.value })}
                            />
                        </div>
                        <div className="text-expander-form__actions">
                            <button onClick={handleCreate}><Save size={12} /> {t('textExpander.save')}</button>
                            <button onClick={() => setShowCreate(false)}><X size={12} /> {t('textExpander.cancel')}</button>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* List */}
            <div className="text-expander-list">
                {filtered.length === 0 && (
                    <div className="text-expander-list__empty">
                        <Type size={18} />
                        <span>{search ? t('textExpander.noResults') : t('textExpander.empty')}</span>
                    </div>
                )}
                <AnimatePresence>
                    {filtered.map(exp => (
                        <motion.div
                            key={exp.id}
                            className={`text-expander-item${exp.enabled ? '' : ' text-expander-item--disabled'}`}
                            initial={{ opacity: 0, x: -10 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: 10 }}
                            layout
                        >
                            {editingId === exp.id ? (
                                <ExpanderEditor exp={exp} onSave={handleSaveEdit} onCancel={() => setEditingId(null)} />
                            ) : (
                                <>
                                    <div className="text-expander-item__header">
                                        <button className="text-expander-item__toggle" onClick={() => handleToggle(exp)}>
                                            {exp.enabled ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
                                        </button>
                                        <code className="text-expander-item__trigger">{exp.trigger}</code>
                                        <ArrowRight size={12} className="text-expander-item__arrow" />
                                        <span className="text-expander-item__expansion">{exp.expansion.length > 80 ? exp.expansion.slice(0, 80) + '…' : exp.expansion}</span>
                                        <div className="text-expander-item__actions">
                                            <span className="text-expander-item__uses"><Hash size={10} />{exp.use_count}</span>
                                            <button onClick={() => setEditingId(exp.id)}><Edit3 size={11} /></button>
                                            <button onClick={() => handleDelete(exp.id)}><Trash2 size={11} /></button>
                                        </div>
                                    </div>
                                    {exp.description && (
                                        <div className="text-expander-item__desc">{exp.description}</div>
                                    )}
                                </>
                            )}
                        </motion.div>
                    ))}
                </AnimatePresence>
            </div>
        </div>
    );
}

function ExpanderEditor({ exp, onSave, onCancel }: { exp: TextExpander; onSave: (e: TextExpander) => void; onCancel: () => void }) {
    const [local, setLocal] = useState({ ...exp });
    const { t } = useI18n();
    return (
        <div className="text-expander-form text-expander-form--inline">
            <div className="text-expander-form__row">
                <label>{t('textExpander.trigger')}</label>
                <input value={local.trigger} onChange={e => setLocal({ ...local, trigger: e.target.value })} />
            </div>
            <div className="text-expander-form__row">
                <label>{t('textExpander.expansion')}</label>
                <textarea value={local.expansion} onChange={e => setLocal({ ...local, expansion: e.target.value })} rows={3} />
            </div>
            <div className="text-expander-form__row">
                <label>{t('textExpander.description')}</label>
                <input value={local.description} onChange={e => setLocal({ ...local, description: e.target.value })} />
            </div>
            <div className="text-expander-form__actions">
                <button onClick={() => onSave(local)}><Save size={12} /> {t('textExpander.save')}</button>
                <button onClick={onCancel}><X size={12} /> {t('textExpander.cancel')}</button>
            </div>
        </div>
    );
}
