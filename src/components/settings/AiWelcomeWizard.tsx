// AiWelcomeWizard.tsx — 5-step AI setup wizard (spec §8)
import { useState, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { createPortal } from 'react-dom';
import type {
    LocalAiMode,
    SensitiveDataPolicy,
    LocalAiHardwareProbe,
    AiConfig,
    AiModelInfo,
    AiValidationResult,
} from '../../lib/types';
import { getAiProviderDefaultModelId, normalizeAiProvider } from '../../lib/aiCapabilities';
import { effectiveSensitivePolicy } from '../../lib/localAi';
import { notifyAiConfigChanged } from '../../lib/aiReadiness';
import './AiWelcomeWizard.css';

// ── Constants ──────────────────────────────────────

const MODES: { id: LocalAiMode; star?: boolean }[] = [
    { id: 'no_ai' },
    { id: 'local_only' },
    { id: 'hybrid', star: true },
    { id: 'cloud_only' },
];

const POLICIES: SensitiveDataPolicy[] = ['never_send', 'ask_every_time', 'allow_cloud'];

const PROVIDERS = ['openai', 'gemini', 'anthropic', 'groq', 'ollama'] as const;

interface ModeCapabilities {
    works: string[];
    noWorks: string[];
    privacy: string;
}

function getModeCaps(mode: LocalAiMode): ModeCapabilities {
    switch (mode) {
        case 'no_ai':
            return {
                works: [],
                noWorks: [
                    'ai.wizard.cap_semantic_search',
                    'ai.wizard.cap_quick_transforms',
                    'ai.wizard.cap_long_summaries',
                    'ai.wizard.cap_compose_ai',
                    'ai.wizard.cap_vault_suggest',
                    'ai.wizard.cap_translate',
                    'ai.wizard.cap_ocr',
                ],
                privacy: 'ai.wizard.privacy_no_ai',
            };
        case 'local_only':
            return {
                works: [
                    'ai.wizard.cap_semantic_search',
                    'ai.wizard.cap_quick_transforms',
                    'ai.wizard.cap_compose_ai',
                    'ai.wizard.cap_vault_suggest',
                    'ai.wizard.cap_translate',
                ],
                noWorks: [
                    'ai.wizard.cap_long_summaries',
                ],
                privacy: 'ai.wizard.privacy_local',
            };
        case 'hybrid':
            return {
                works: [
                    'ai.wizard.cap_semantic_search',
                    'ai.wizard.cap_quick_transforms',
                    'ai.wizard.cap_long_summaries',
                    'ai.wizard.cap_compose_ai',
                    'ai.wizard.cap_vault_suggest',
                    'ai.wizard.cap_translate',
                    'ai.wizard.cap_ocr',
                ],
                noWorks: [],
                privacy: 'ai.wizard.privacy_hybrid',
            };
        case 'cloud_only':
            return {
                works: [
                    'ai.wizard.cap_semantic_search',
                    'ai.wizard.cap_quick_transforms',
                    'ai.wizard.cap_long_summaries',
                    'ai.wizard.cap_compose_ai',
                    'ai.wizard.cap_translate',
                    'ai.wizard.cap_ocr',
                ],
                noWorks: [
                    'ai.wizard.cap_vault_suggest',
                ],
                privacy: 'ai.wizard.privacy_cloud',
            };
    }
}

// ── Component ──────────────────────────────────────

export interface AiWelcomeWizardProps {
    onComplete: () => void;
    onSkip: () => void;
}

export function AiWelcomeWizard({ onComplete, onSkip }: AiWelcomeWizardProps) {
    const { t } = useTranslation();

    // ── Wizard state ──
    const [step, setStep] = useState(1);
    const [selectedMode, setSelectedMode] = useState<LocalAiMode>('hybrid');
    const [selectedPolicy, setSelectedPolicy] = useState<SensitiveDataPolicy>('never_send');

    // ── Cloud setup state ──
    const [provider, setProvider] = useState('openai');
    const [apiKey, setApiKey] = useState('');
    const [model, setModel] = useState('');
    const [keyValid, setKeyValid] = useState<boolean | null>(null);
    const [validationMessage, setValidationMessage] = useState('');
    const [availableModels, setAvailableModels] = useState<AiModelInfo[]>([]);

    // ── Hardware probe state ──
    const [hwProbe, setHwProbe] = useState<LocalAiHardwareProbe | null>(null);

    // ── Saving state ──
    const [saving, setSaving] = useState(false);

    // Load existing AI config on mount
    useEffect(() => {
        invoke<AiConfig>('load_ai_config').then((config) => {
            if (config.provider) setProvider(normalizeAiProvider(config.provider));
            if (config.api_key) setApiKey(config.api_key);
            if (config.model) setModel(config.model);
        }).catch(() => { /* first launch — no config yet */ });
    }, []);

    // Probe hardware when user picks a mode that needs local AI
    useEffect(() => {
        if (selectedMode === 'local_only' || selectedMode === 'hybrid') {
            invoke<LocalAiHardwareProbe>('probe_local_ai_hardware')
                .then(setHwProbe)
                .catch(() => setHwProbe(null));
        }
    }, [selectedMode]);

    useEffect(() => {
        setKeyValid(null);
        setValidationMessage('');
        setAvailableModels([]);
    }, [provider, apiKey]);

    // ── Step count (dynamic) ──
    const needsSetup = selectedMode !== 'no_ai';
    const needsPolicyStep = selectedMode === 'hybrid' || selectedMode === 'cloud_only';
    const totalSteps = needsSetup ? (needsPolicyStep ? 5 : 4) : 2;

    // Map logical step to actual step based on mode
    const getStepTitle = (): string => {
        switch (step) {
            case 1: return t('ai.wizard.step1_title');
            case 2: return t('ai.wizard.step2_title');
            case 3: return t('ai.wizard.step3_title');
            case 4: return needsPolicyStep ? t('ai.wizard.step4_title') : t('ai.wizard.step5_title');
            case 5: return t('ai.wizard.step5_title');
            default: return '';
        }
    };

    // ── Navigation ──
    const canGoNext = (): boolean => {
        if (step === 1) return true;
        if (step === 2) return true;
        if (step === 3) {
            // Cloud setup requires at least a provider
            if (selectedMode === 'cloud_only') return provider.length > 0;
            return true; // local/hybrid can proceed without download now
        }
        return true;
    };

    const handleNext = useCallback(() => {
        if (step === 1 && selectedMode === 'no_ai') {
            // No AI → skip straight to step 2 (review) then finish
            setStep(2);
            return;
        }
        if (step === 2 && !needsSetup) {
            // No AI mode — step 2 is the last step (review)
            return;
        }
        if (step === 3 && !needsPolicyStep) {
            // Skip policy step for local_only
            setStep(4); // Goes to review
            return;
        }
        setStep((s) => Math.min(s + 1, totalSteps));
    }, [step, selectedMode, needsSetup, needsPolicyStep, totalSteps]);

    const handleBack = useCallback(() => {
        if (step === 4 && !needsPolicyStep) {
            setStep(3);
            return;
        }
        setStep((s) => Math.max(s - 1, 1));
    }, [step, needsPolicyStep]);

    // ── API key validation ──
    const handleValidateKey = useCallback(async () => {
        try {
            const result = await invoke<AiValidationResult>('validate_ai_key', {
                provider,
                apiKey,
                baseUrl: null,
            });
            setKeyValid(result.valid);
            setValidationMessage(result.message);
            setAvailableModels(result.models);
            if (result.valid && result.models.length > 0) {
                const matchingModel = result.models.find((entry) => entry.id === model);
                setModel(matchingModel?.id ?? result.models[0].id);
            }
        } catch (error) {
            setKeyValid(false);
            setValidationMessage(String(error));
            setAvailableModels([]);
        }
    }, [apiKey, model, provider]);

    // ── Finish wizard ──
    const handleFinish = useCallback(async () => {
        setSaving(true);
        try {
            // Save local AI config (mode + policy)
            const localConfig = {
                mode: selectedMode,
                sensitive_policy: selectedMode === 'local_only' ? 'never_send' as SensitiveDataPolicy : selectedPolicy,
                profile_mode: 'auto' as const,
                selected_profile: null,
                selected_generation_model_id: null,
                selected_embedding_model_id: null,
                keep_embedding_warm: true,
                keep_generation_warm: false,
                enable_vision_lane: false,
                safe_mode: false,
                crash_count_24h: 0,
            };

            await invoke('save_local_ai_config', {
                config: {
                    ...localConfig,
                    sensitive_policy: effectiveSensitivePolicy(localConfig),
                },
            });

            // Save cloud AI config (if applicable)
            if (selectedMode === 'hybrid' || selectedMode === 'cloud_only') {
                await invoke('save_ai_config', {
                    provider,
                    apiKey,
                    model: model || null,
                    baseUrl: null,
                    autoCategorize: true,
                    autoSummary: true,
                });
            }

            notifyAiConfigChanged();
            localStorage.setItem('clipnova_ai_wizard_completed', '1');
            onComplete();
        } catch (error) {
            console.error('[AiWelcomeWizard] finish failed:', error);
        } finally {
            setSaving(false);
        }
    }, [selectedMode, selectedPolicy, provider, apiKey, model, onComplete]);

    const handleSkip = useCallback(() => {
        localStorage.setItem('clipnova_ai_wizard_completed', '1');
        onSkip();
    }, [onSkip]);

    // ── Render step content ──

    const renderStep1 = () => (
        <div className="cn-ai-wizard__cards">
            {MODES.map((m) => (
                <div
                    key={m.id}
                    className={`cn-ai-wizard__card${selectedMode === m.id ? ' cn-ai-wizard__card--selected' : ''}`}
                    onClick={() => setSelectedMode(m.id)}
                >
                    <div className="cn-ai-wizard__card-radio" />
                    <div className="cn-ai-wizard__card-content">
                        <span className="cn-ai-wizard__card-title">
                            {t(`ai.mode_friendly.${m.id}`)}
                            {m.star ? <span className="cn-ai-wizard__card-star"> ⭐</span> : null}
                        </span>
                        <span className="cn-ai-wizard__card-desc">
                            {t(`settings.ai.local.mode_descriptions.${m.id}`)}
                        </span>
                    </div>
                </div>
            ))}
        </div>
    );

    const renderStep2 = () => {
        if (selectedMode === 'no_ai') {
            // No AI — show simple review
            return (
                <div className="cn-ai-wizard__cap-section">
                    <span className="cn-ai-wizard__hint">{t('ai.wizard.privacy_no_ai')}</span>
                </div>
            );
        }

        const caps = getModeCaps(selectedMode);
        return (
            <>
                {caps.works.length > 0 && (
                    <div className="cn-ai-wizard__cap-section">
                        <div className="cn-ai-wizard__cap-title">{t('ai.wizard.works')}</div>
                        {caps.works.map((key) => (
                            <div key={key} className="cn-ai-wizard__cap-item cn-ai-wizard__cap-item--ok">✅ {t(key)}</div>
                        ))}
                    </div>
                )}
                {caps.noWorks.length > 0 && (
                    <div className="cn-ai-wizard__cap-section">
                        <div className="cn-ai-wizard__cap-title">{t('ai.wizard.doesnt_work')}</div>
                        {caps.noWorks.map((key) => (
                            <div key={key} className="cn-ai-wizard__cap-item cn-ai-wizard__cap-item--no">❌ {t(key)}</div>
                        ))}
                    </div>
                )}
                <div className="cn-ai-wizard__cap-section">
                    <div className="cn-ai-wizard__cap-title">{t('ai.wizard.privacy_note')}</div>
                    <div className="cn-ai-wizard__cap-item">🔒 {t(caps.privacy)}</div>
                </div>
            </>
        );
    };

    const renderStep3 = () => {
        const needsLocal = selectedMode === 'local_only' || selectedMode === 'hybrid';
        const needsCloud = selectedMode === 'cloud_only' || selectedMode === 'hybrid';

        return (
            <>
                {needsLocal && (
                    <div className="cn-ai-wizard__cap-section">
                        <div className="cn-ai-wizard__cap-title">⚡ {t('ai.live_map.local_title')}</div>
                        {hwProbe ? (
                            <>
                                <div className="cn-ai-wizard__cap-item">
                                    {t('ai.wizard.hw_detected')}: {hwProbe.system_ram_mb >= 1024
                                        ? `${Math.round(hwProbe.system_ram_mb / 1024)} GB RAM`
                                        : `${hwProbe.system_ram_mb} MB RAM`}
                                    {hwProbe.gpu_adapters.length > 0 && `, ${hwProbe.gpu_adapters[0].name}`}
                                </div>
                                <div className="cn-ai-wizard__cap-item">
                                    {t('ai.wizard.recommended_profile')}: {hwProbe.recommended_profile.replace(/_/g, ' ').toUpperCase()}
                                </div>
                            </>
                        ) : (
                            <div className="cn-ai-wizard__cap-item">{t('ai.wizard.hw_detected')}…</div>
                        )}
                        <div className="cn-ai-wizard__actions-row">
                            <button
                                className="cn-ai-wizard__btn cn-ai-wizard__btn--primary"
                                onClick={() => {
                                    invoke('advance_local_ai_setup', {}).catch((err) =>
                                        console.error('[AiWelcomeWizard] setup_advance:', err),
                                    );
                                }}
                            >
                                {t('ai.wizard.download_now')}
                            </button>
                            <button className="cn-ai-wizard__btn" onClick={handleNext}>
                                {t('ai.wizard.later')}
                            </button>
                        </div>
                    </div>
                )}
                {needsCloud && (
                    <div className="cn-ai-wizard__cap-section">
                        <div className="cn-ai-wizard__cap-title">☁️ {t('ai.live_map.cloud_title')}</div>
                        <div className="cn-ai-wizard__field">
                            <span className="cn-ai-wizard__label">{t('ai.wizard.provider')}</span>
                            <select
                                className="cn-ai-wizard__select"
                                value={provider}
                                onChange={(e) => {
                                    setProvider(e.target.value);
                                    setModel('');
                                }}
                            >
                                {PROVIDERS.map((providerId) => (
                                    <option key={providerId} value={providerId}>
                                        {t(`settings.ai.providers.${providerId}`)}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div className="cn-ai-wizard__field">
                            <span className="cn-ai-wizard__label">{t('ai.wizard.api_key')}</span>
                            <input
                                className="cn-ai-wizard__input"
                                type="password"
                                value={apiKey}
                                placeholder="sk-..."
                                onChange={(e) => {
                                    setApiKey(e.target.value);
                                }}
                            />
                        </div>
                        <div className="cn-ai-wizard__field">
                            <span className="cn-ai-wizard__label">{t('ai.wizard.model')}</span>
                            <input
                                className="cn-ai-wizard__input"
                                type="text"
                                value={model}
                                list="clipnova-ai-wizard-model-list"
                                placeholder={getAiProviderDefaultModelId(provider)}
                                onChange={(e) => setModel(e.target.value)}
                            />
                            <datalist id="clipnova-ai-wizard-model-list">
                                {availableModels.map((entry) => (
                                    <option key={entry.id} value={entry.id} label={entry.name} />
                                ))}
                            </datalist>
                            {validationMessage ? (
                                <span className="cn-ai-wizard__hint">{validationMessage}</span>
                            ) : null}
                        </div>
                        <div className="cn-ai-wizard__actions-row">
                            <button
                                className="cn-ai-wizard__btn"
                                onClick={handleValidateKey}
                                disabled={!apiKey}
                            >
                                {t('ai.wizard.validate')}
                            </button>
                            {keyValid !== null && (
                                <span className={`cn-ai-wizard__badge${keyValid ? ' cn-ai-wizard__badge--ok' : ' cn-ai-wizard__badge--danger'}`}>
                                    {t(keyValid ? 'ai.wizard.key_valid' : 'ai.wizard.key_invalid')}
                                </span>
                            )}
                        </div>
                    </div>
                )}
            </>
        );
    };

    const renderStep4 = () => (
        <div className="cn-ai-wizard__cards">
            {POLICIES.map((p) => (
                <div
                    key={p}
                    className={`cn-ai-wizard__card${selectedPolicy === p ? ' cn-ai-wizard__card--selected' : ''}`}
                    onClick={() => setSelectedPolicy(p)}
                >
                    <div className="cn-ai-wizard__card-radio" />
                    <div className="cn-ai-wizard__card-content">
                        <span className="cn-ai-wizard__card-title">
                            {t(`settings.ai.local.policy_labels.${p}`)}
                        </span>
                        <span className="cn-ai-wizard__card-desc">
                            {t(`settings.ai.local.policy_descriptions.${p}`)}
                        </span>
                    </div>
                </div>
            ))}
        </div>
    );

    const renderStep5 = () => {
        const caps = getModeCaps(selectedMode);
        const localTasks = selectedMode === 'local_only' || selectedMode === 'hybrid'
            ? ['ai.wizard.cap_semantic_search', 'ai.wizard.cap_quick_transforms', 'ai.wizard.cap_vault_suggest']
            : [];
        const cloudTasks = selectedMode === 'cloud_only' || selectedMode === 'hybrid'
            ? ['ai.wizard.cap_long_summaries', 'ai.wizard.cap_compose_ai', 'ai.wizard.cap_translate']
            : [];
        const privateTasks = selectedMode !== 'no_ai'
            ? ['ai.wizard.cap_vault_suggest']
            : [];

        return (
            <>
                <div className="cn-ai-wizard__review-section">
                    <div className="cn-ai-wizard__review-title">
                        {t(`ai.mode_friendly.${selectedMode}`)}
                        {needsPolicyStep && ` · ${t(`settings.ai.local.policy_labels.${selectedPolicy}`)}`}
                    </div>
                </div>
                {localTasks.length > 0 && (
                    <div className="cn-ai-wizard__review-section">
                        <div className="cn-ai-wizard__review-title">{t('ai.wizard.review_local')}</div>
                        {localTasks.map((key) => (
                            <div key={key} className="cn-ai-wizard__review-item">⚡ {t(key)}</div>
                        ))}
                    </div>
                )}
                {cloudTasks.length > 0 && (
                    <div className="cn-ai-wizard__review-section">
                        <div className="cn-ai-wizard__review-title">{t('ai.wizard.review_cloud')}</div>
                        {cloudTasks.map((key) => (
                            <div key={key} className="cn-ai-wizard__review-item">☁️ {t(key)}</div>
                        ))}
                    </div>
                )}
                {privateTasks.length > 0 && (
                    <div className="cn-ai-wizard__review-section">
                        <div className="cn-ai-wizard__review-title">{t('ai.wizard.review_private')}</div>
                        {privateTasks.map((key) => (
                            <div key={key} className="cn-ai-wizard__review-item">🔒 {t(key)}</div>
                        ))}
                    </div>
                )}
                {caps.noWorks.length > 0 && (
                    <div className="cn-ai-wizard__review-section">
                        <div className="cn-ai-wizard__review-title">{t('ai.wizard.review_unavailable')}</div>
                        {caps.noWorks.map((key) => (
                            <div key={key} className="cn-ai-wizard__review-item">❌ {t(key)}</div>
                        ))}
                    </div>
                )}
            </>
        );
    };

    // ── Determine if current step is the final step ──
    const isLastStep = selectedMode === 'no_ai'
        ? step === 2
        : step === totalSteps;

    // ── Render ──
    const content = (() => {
        switch (step) {
            case 1: return renderStep1();
            case 2: return renderStep2();
            case 3: return renderStep3();
            case 4: return needsPolicyStep ? renderStep4() : renderStep5();
            case 5: return renderStep5();
            default: return null;
        }
    })();

    return createPortal(
        <div className="cn-ai-wizard">
            <div className="cn-ai-wizard__panel">
                <div className="cn-ai-wizard__header">
                    <span className="cn-ai-wizard__title">{t('ai.wizard.title')}</span>
                    <span className="cn-ai-wizard__step-indicator">
                        {t('ai.wizard.step', { current: step, total: totalSteps })}
                    </span>
                </div>
                <div className="cn-ai-wizard__body">
                    <div className="cn-ai-wizard__subtitle">{getStepTitle()}</div>
                    {content}
                </div>
                <div className="cn-ai-wizard__footer">
                    <div className="cn-ai-wizard__footer-left">
                        {step > 1 && (
                            <button className="cn-ai-wizard__btn" onClick={handleBack}>
                                {t('ai.wizard.back')}
                            </button>
                        )}
                    </div>
                    <div className="cn-ai-wizard__footer-right">
                        {step === 1 && (
                            <button className="cn-ai-wizard__btn" onClick={handleSkip}>
                                {t('ai.wizard.skip')}
                            </button>
                        )}
                        {isLastStep ? (
                            <button
                                className="cn-ai-wizard__btn cn-ai-wizard__btn--primary"
                                onClick={handleFinish}
                                disabled={saving}
                            >
                                {t('ai.wizard.finish')}
                            </button>
                        ) : (
                            <button
                                className="cn-ai-wizard__btn cn-ai-wizard__btn--primary"
                                onClick={handleNext}
                                disabled={!canGoNext()}
                            >
                                {t('ai.wizard.next')}
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>,
        document.body,
    );
}
