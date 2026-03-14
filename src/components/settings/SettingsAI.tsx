import { useState } from 'react';
import { useI18n } from '../../i18n';

export function SettingsAI() {
    const { t } = useI18n();
    const [provider, setProvider] = useState(() => localStorage.getItem('clipnova-ai-provider') ?? 'gemini');
    const [apiKey, setApiKey] = useState(() => localStorage.getItem('clipnova-ai-key') ?? '');
    const [model, setModel] = useState(() => localStorage.getItem('clipnova-ai-model') ?? '');

    const save = () => {
        localStorage.setItem('clipnova-ai-provider', provider);
        localStorage.setItem('clipnova-ai-key', apiKey);
        localStorage.setItem('clipnova-ai-model', model);
    };

    return (
        <div className="settings-section">
            <h3 className="settings-section__title">{t('settings.ai.title')}</h3>
            <div className="settings-field">
                <label>{t('settings.ai.provider')}</label>
                <select value={provider} onChange={e => setProvider(e.target.value)}>
                    <option value="gemini">Gemini Flash 2.0</option>
                    <option value="openai">OpenAI</option>
                    <option value="anthropic">Anthropic</option>
                    <option value="ollama">Ollama (Local)</option>
                </select>
            </div>
            <div className="settings-field">
                <label>{t('settings.ai.apiKey')}</label>
                <input type="password" value={apiKey} onChange={e => setApiKey(e.target.value)} placeholder="sk-..." />
            </div>
            <div className="settings-field">
                <label>{t('settings.ai.model')}</label>
                <input type="text" value={model} onChange={e => setModel(e.target.value)} placeholder="auto" />
            </div>
            <button className="settings-btn" onClick={save}>{t('settings.save')}</button>
        </div>
    );
}
