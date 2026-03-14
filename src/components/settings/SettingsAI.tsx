import { useState, useEffect } from 'react';
import { useI18n } from '../../i18n';
import { loadAiConfig, saveAiConfig, validateAiKey } from '../../lib/tauri';

const MODEL_HINTS: Record<string, string> = {
    gemini: 'gemini-2.0-flash',
    openai: 'gpt-4o-mini',
    anthropic: 'claude-3-haiku-20240307',
    ollama: 'llama3',
};

export function SettingsAI() {
    const { t } = useI18n();
    const [provider, setProvider] = useState('gemini');
    const [apiKey, setApiKey] = useState('');
    const [model, setModel] = useState('');
    const [baseUrl, setBaseUrl] = useState('');
    const [autoCategorize, setAutoCategorize] = useState(true);
    const [autoSummary, setAutoSummary] = useState(true);
    const [status, setStatus] = useState<'idle' | 'saving' | 'validating' | 'saved' | 'error'>('idle');
    const [validationMsg, setValidationMsg] = useState('');
    const [availableModels, setAvailableModels] = useState<{id: string; name: string}[]>([]);

    useEffect(() => {
        loadAiConfig().then(cfg => {
            setProvider(cfg.provider || 'gemini');
            setApiKey(cfg.api_key || '');
            setModel(cfg.model || '');
            setBaseUrl(cfg.base_url || '');
            setAutoCategorize(cfg.auto_categorize);
            setAutoSummary(cfg.auto_summary);
        }).catch(() => {});
    }, []);

    const handleValidate = async () => {
        setStatus('validating');
        setValidationMsg('');
        try {
            const result = await validateAiKey(provider, apiKey, baseUrl || undefined);
            if (result.valid) {
                setValidationMsg(`✓ ${t('settings.ai.keyValid')} ${result.models?.length ? `(${result.models.length} models)` : ''}`);
                if (result.models?.length) setAvailableModels(result.models.map(m => ({ id: m.id, name: m.name })));
            } else {
                setValidationMsg(`✗ ${result.message || t('settings.ai.keyInvalid')}`);
            }
            setStatus('idle');
        } catch (e: any) {
            setValidationMsg(`✗ ${e?.toString()}`);
            setStatus('idle');
        }
    };

    const handleSave = async () => {
        setStatus('saving');
        try {
            await saveAiConfig({
                provider,
                apiKey,
                model: model || undefined,
                baseUrl: baseUrl || undefined,
                autoCategorize,
                autoSummary,
            });
            setStatus('saved');
            setTimeout(() => setStatus('idle'), 2000);
        } catch (e: any) {
            setValidationMsg(`✗ ${e?.toString()}`);
            setStatus('error');
            setTimeout(() => setStatus('idle'), 3000);
        }
    };

    return (
        <div className="settings-section">
            <h3 className="settings-section__title">{t('settings.ai.title')}</h3>

            <div className="settings-field">
                <label>{t('settings.ai.provider')}</label>
                <select value={provider} onChange={e => { setProvider(e.target.value); setAvailableModels([]); }}>
                    <option value="gemini">Gemini</option>
                    <option value="openai">OpenAI</option>
                    <option value="anthropic">Anthropic</option>
                    <option value="ollama">Ollama (Local)</option>
                </select>
            </div>

            {provider !== 'ollama' ? (
                <div className="settings-field">
                    <label>{t('settings.ai.apiKey')}</label>
                    <div style={{ display: 'flex', gap: '8px' }}>
                        <input
                            type="password"
                            value={apiKey}
                            onChange={e => setApiKey(e.target.value)}
                            placeholder={provider === 'gemini' ? 'AIza...' : 'sk-...'}
                            style={{ flex: 1 }}
                        />
                        <button
                            className="settings-btn"
                            onClick={handleValidate}
                            disabled={status === 'validating' || !apiKey}
                            style={{ whiteSpace: 'nowrap' }}
                        >
                            {status === 'validating' ? '...' : t('settings.ai.validate')}
                        </button>
                    </div>
                    {validationMsg && (
                        <div style={{ fontSize: '11px', marginTop: '4px', color: validationMsg.startsWith('✓') ? 'var(--color-success, #22c55e)' : 'var(--danger, #ef4444)' }}>
                            {validationMsg}
                        </div>
                    )}
                </div>
            ) : (
                <div className="settings-field">
                    <label>Base URL</label>
                    <input
                        type="text"
                        value={baseUrl}
                        onChange={e => setBaseUrl(e.target.value)}
                        placeholder="http://localhost:11434"
                    />
                </div>
            )}

            <div className="settings-field">
                <label>{t('settings.ai.model')}</label>
                {availableModels.length > 0 ? (
                    <select value={model} onChange={e => setModel(e.target.value)}>
                        <option value="">Auto ({MODEL_HINTS[provider] || 'default'})</option>
                        {availableModels.map(m => <option key={m.id} value={m.id}>{m.name || m.id}</option>)}
                    </select>
                ) : (
                    <input
                        type="text"
                        value={model}
                        onChange={e => setModel(e.target.value)}
                        placeholder={MODEL_HINTS[provider] || 'auto'}
                    />
                )}
            </div>

            <div className="settings-field" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                    <input type="checkbox" checked={autoCategorize} onChange={e => setAutoCategorize(e.target.checked)} />
                    {t('settings.ai.autoCategory')}
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                    <input type="checkbox" checked={autoSummary} onChange={e => setAutoSummary(e.target.checked)} />
                    {t('settings.ai.autoSummary')}
                </label>
            </div>

            <button
                className="settings-btn"
                onClick={handleSave}
                disabled={status === 'saving'}
            >
                {status === 'saving' ? '...' : status === 'saved' ? '✓ ' + t('settings.saved') : t('settings.save')}
            </button>
        </div>
    );
}
