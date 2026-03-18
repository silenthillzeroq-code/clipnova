// WelcomeScreen.tsx — First-run onboarding overlay
import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import {
  IconBuffer,
  IconSearch,
  IconCollection,
  IconCompose,
  IconTools,
  IconThemes,
  IconChevronRight,
  IconChevronLeft,
  IconClose,
  IconGlobe,
  IconLight,
} from './BrutalIcons';
import './WelcomeScreen.css';

const STORAGE_KEY = 'clipnova_welcome_done';

interface Slide {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  titleKey: string;
  descKey: string;
  tipKey: string;
}

const SLIDE_DEFS: Slide[] = [
  {
    icon: IconBuffer,
    titleKey: 'welcome.slide1_title',
    descKey: 'welcome.slide1_desc',
    tipKey: 'welcome.slide1_tip',
  },
  {
    icon: IconSearch,
    titleKey: 'welcome.slide2_title',
    descKey: 'welcome.slide2_desc',
    tipKey: 'welcome.slide2_tip',
  },
  {
    icon: IconCollection,
    titleKey: 'welcome.slide3_title',
    descKey: 'welcome.slide3_desc',
    tipKey: 'welcome.slide3_tip',
  },
  {
    icon: IconCompose,
    titleKey: 'welcome.slide4_title',
    descKey: 'welcome.slide4_desc',
    tipKey: 'welcome.slide4_tip',
  },
  {
    icon: IconTools,
    titleKey: 'welcome.slide5_title',
    descKey: 'welcome.slide5_desc',
    tipKey: 'welcome.slide5_tip',
  },
  {
    icon: IconThemes,
    titleKey: 'welcome.slide6_title',
    descKey: 'welcome.slide6_desc',
    tipKey: 'welcome.slide6_tip',
  },
];

const LANGUAGES = [
  { code: 'en', label: 'English', flag: '🇬🇧' },
  { code: 'ru', label: 'Русский', flag: '🇷🇺' },
  { code: 'uk', label: 'Українська', flag: '🇺🇦' },
];

export function WelcomeScreen() {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(() => !localStorage.getItem(STORAGE_KEY));
  const [slideIndex, setSlideIndex] = useState(0);
  const [selectedLang, setSelectedLang] = useState(() => i18n.language || 'en');

  const handleClose = useCallback(() => {
    localStorage.setItem(STORAGE_KEY, 'true');
    setVisible(false);
  }, []);

  const handleNext = useCallback(() => {
    if (slideIndex < SLIDE_DEFS.length - 1) {
      setSlideIndex((i) => i + 1);
    } else {
      handleClose();
    }
  }, [slideIndex, handleClose]);

  const handlePrev = useCallback(() => {
    setSlideIndex((i) => Math.max(0, i - 1));
  }, []);

  const handleLanguageChange = useCallback((code: string) => {
    setSelectedLang(code);
    i18n.changeLanguage(code);
    localStorage.setItem('clipnova_locale', code);
  }, []);

  if (!visible) return null;

  const slide = SLIDE_DEFS[slideIndex];
  const SlideIcon = slide.icon;
  const isLast = slideIndex === SLIDE_DEFS.length - 1;

  return (
    <div className="cn-welcome__overlay">
      <div className="cn-welcome">
        {/* Close */}
        <button className="cn-welcome__close" onClick={handleClose}>
          <IconClose size={16} />
        </button>

        {/* Language selector */}
        <div className="cn-welcome__lang">
          <IconGlobe size={12} />
          {LANGUAGES.map((lang) => (
            <button
              key={lang.code}
              className={`cn-welcome__lang-btn${selectedLang === lang.code ? ' cn-welcome__lang-btn--active' : ''}`}
              onClick={() => handleLanguageChange(lang.code)}
            >
              {lang.flag} {lang.label}
            </button>
          ))}
        </div>

        {/* Brand */}
        <div className="cn-welcome__brand">CLIPNOVA</div>

        {/* Slide content */}
        <div className="cn-welcome__slide">
          <div className="cn-welcome__slide-icon">
            <SlideIcon size={56} />
          </div>
          <h2 className="cn-welcome__slide-title">{t(slide.titleKey)}</h2>
          <p className="cn-welcome__slide-desc">{t(slide.descKey)}</p>
          <div className="cn-welcome__slide-tip">
            <IconLight size={14} /> {t(slide.tipKey)}
          </div>
        </div>

        {/* Dots */}
        <div className="cn-welcome__dots">
          {SLIDE_DEFS.map((_s, i) => (
            <button
              key={i}
              className={`cn-welcome__dot${i === slideIndex ? ' cn-welcome__dot--active' : ''}`}
              onClick={() => setSlideIndex(i)}
            />
          ))}
        </div>

        {/* Navigation */}
        <div className="cn-welcome__nav">
          <button
            className="cn-welcome__nav-btn"
            onClick={handlePrev}
            disabled={slideIndex === 0}
          >
            <IconChevronLeft size={16} />
          </button>
          <button className="cn-welcome__nav-btn cn-welcome__nav-btn--primary" onClick={handleNext}>
            {isLast ? t('welcome.get_started') : t('welcome.next')}
            {!isLast && <IconChevronRight size={16} />}
          </button>
        </div>

        {/* Skip */}
        <button className="cn-welcome__skip" onClick={handleClose}>
          {t('welcome.skip', 'Skip intro')}
        </button>
      </div>
    </div>
  );
}
