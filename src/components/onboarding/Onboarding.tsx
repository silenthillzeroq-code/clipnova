import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Clipboard, Zap, Palette, Shield, Globe, ArrowRight, Check } from 'lucide-react';
import { useI18n, LOCALES } from '../../i18n';
import type { Locale } from '../../i18n';
import './Onboarding.css';

const STEPS = [
    { icon: <Clipboard size={28} />, titleKey: 'onboarding.step1Title', descKey: 'onboarding.step1Desc' },
    { icon: <Zap size={28} />, titleKey: 'onboarding.step2Title', descKey: 'onboarding.step2Desc' },
    { icon: <Palette size={28} />, titleKey: 'onboarding.step3Title', descKey: 'onboarding.step3Desc' },
    { icon: <Shield size={28} />, titleKey: 'onboarding.step4Title', descKey: 'onboarding.step4Desc' },
    { icon: <Globe size={28} />, titleKey: 'onboarding.step5Title', descKey: 'onboarding.step5Desc' },
];

interface OnboardingProps {
    onComplete: () => void;
}

export function Onboarding({ onComplete }: OnboardingProps) {
    const { t, locale, setLocale } = useI18n();
    const [step, setStep] = useState(0);

    const handleNext = useCallback(() => {
        if (step < STEPS.length - 1) {
            setStep(step + 1);
        } else {
            localStorage.setItem('clipnova-onboarding-done', '1');
            onComplete();
        }
    }, [step, onComplete]);

    const handleBack = useCallback(() => {
        if (step > 0) setStep(step - 1);
    }, [step]);

    const handleSkip = useCallback(() => {
        localStorage.setItem('clipnova-onboarding-done', '1');
        onComplete();
    }, [onComplete]);

    // Keyboard navigation
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === 'ArrowRight') handleNext();
            else if (e.key === 'ArrowLeft') handleBack();
            else if (e.key === 'Escape') handleSkip();
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [handleNext, handleBack, handleSkip]);

    const current = STEPS[step];

    return (
        <div className="onboarding-overlay">
            <motion.div
                className="onboarding-card"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ type: 'spring', damping: 20 }}
            >
                <div className="onboarding-progress">
                    {STEPS.map((_, i) => (
                        <span key={i} className={`onboarding-progress__dot${i === step ? ' active' : ''}${i < step ? ' done' : ''}`} />
                    ))}
                </div>

                <AnimatePresence mode="wait">
                    <motion.div
                        key={step}
                        className="onboarding-step"
                        initial={{ opacity: 0, x: 30 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -30 }}
                        transition={{ duration: 0.2 }}
                    >
                        <span className="onboarding-step__icon">{current.icon}</span>
                        <h2 className="onboarding-step__title">{t(current.titleKey)}</h2>
                        <p className="onboarding-step__desc">{t(current.descKey)}</p>
                        {step === 0 && (
                            <div className="onboarding-lang" role="radiogroup" aria-label="Language">
                                {LOCALES.map(l => (
                                    <button
                                        key={l.code}
                                        className={`onboarding-lang__btn${locale === l.code ? ' active' : ''}`}
                                        onClick={() => setLocale(l.code as Locale)}
                                        role="radio"
                                        aria-checked={locale === l.code}
                                    >
                                        {l.name}
                                    </button>
                                ))}
                            </div>
                        )}
                    </motion.div>
                </AnimatePresence>

                <div className="onboarding-actions">
                    {step > 0 ? (
                        <button className="onboarding-actions__skip" onClick={handleBack} aria-label={t('onboarding.back')}>
                            ← {t('onboarding.back')}
                        </button>
                    ) : (
                        <button className="onboarding-actions__skip" onClick={handleSkip} aria-label={t('onboarding.skip')}>
                            {t('onboarding.skip')}
                        </button>
                    )}
                    <button className="onboarding-actions__next" onClick={handleNext} aria-label={step < STEPS.length - 1 ? t('onboarding.next') : t('onboarding.done')}>
                        {step < STEPS.length - 1 ? (
                            <><ArrowRight size={14} /> {t('onboarding.next')}</>
                        ) : (
                            <><Check size={14} /> {t('onboarding.done')}</>
                        )}
                    </button>
                </div>
            </motion.div>
        </div>
    );
}
