import { create } from 'zustand';

// Supported locales
export type Locale = 'en' | 'ru' | 'uk' | 'de' | 'fr' | 'es' | 'ja' | 'zh';

export interface LocaleInfo {
    code: Locale;
    name: string;       // Native name
    nameEn: string;     // English name
}

export const LOCALES: LocaleInfo[] = [
    { code: 'en', name: 'English', nameEn: 'English' },
    { code: 'ru', name: 'Русский', nameEn: 'Russian' },
    { code: 'uk', name: 'Українська', nameEn: 'Ukrainian' },
    { code: 'de', name: 'Deutsch', nameEn: 'German' },
    { code: 'fr', name: 'Français', nameEn: 'French' },
    { code: 'es', name: 'Español', nameEn: 'Spanish' },
    { code: 'ja', name: '日本語', nameEn: 'Japanese' },
    { code: 'zh', name: '中文', nameEn: 'Chinese' },
];

// Translation map type — flat keys with dot notation
type TranslationMap = Record<string, string>;

// Lazy-loaded locale modules
const localeModules: Record<Locale, () => Promise<{ default: TranslationMap }>> = {
    en: () => import('./locales/en.json'),
    ru: () => import('./locales/ru.json'),
    uk: () => import('./locales/uk.json'),
    de: () => import('./locales/de.json'),
    fr: () => import('./locales/fr.json'),
    es: () => import('./locales/es.json'),
    ja: () => import('./locales/ja.json'),
    zh: () => import('./locales/zh.json'),
};

// Cache already loaded translations
const cache: Partial<Record<Locale, TranslationMap>> = {};

interface I18nState {
    locale: Locale;
    translations: TranslationMap;
    ready: boolean;
    setLocale: (locale: Locale) => Promise<void>;
}

// Detect initial locale from localStorage or browser
function detectLocale(): Locale {
    const saved = localStorage.getItem('clipnova-locale');
    if (saved && LOCALES.some(l => l.code === saved)) return saved as Locale;

    const browser = navigator.language.slice(0, 2).toLowerCase();
    const match = LOCALES.find(l => l.code === browser);
    return match ? match.code : 'en';
}

// Load translations for a locale
async function loadTranslations(locale: Locale): Promise<TranslationMap> {
    if (cache[locale]) return cache[locale]!;
    try {
        const mod = await localeModules[locale]();
        cache[locale] = mod.default;
        return mod.default;
    } catch {
        // Fallback to English
        if (locale !== 'en') return loadTranslations('en');
        return {};
    }
}

// Load English synchronously for SSR / initial render
import enFallback from './locales/en.json';
cache.en = enFallback as TranslationMap;

const initialLocale = detectLocale();

export const useI18nStore = create<I18nState>((set) => ({
    locale: initialLocale,
    translations: cache.en || {},
    ready: initialLocale === 'en',

    setLocale: async (locale) => {
        const translations = await loadTranslations(locale);
        localStorage.setItem('clipnova-locale', locale);
        // Sync to extension bridge
        try {
            const { invoke } = await import('@tauri-apps/api/core');
            const themeId = localStorage.getItem('clipnova-theme') ?? 'deep-space';
            invoke('sync_extension_prefs', { themeId, locale }).catch(() => { });
        } catch { }
        set({ locale, translations, ready: true });
    },
}));

// Init: load the detected locale on app start
if (initialLocale !== 'en') {
    useI18nStore.getState().setLocale(initialLocale);
}

/**
 * Translation function. Usage: t('sidebar.missionControl')
 * Supports interpolation: t('clips.count', { count: '5' })
 */
export function t(key: string, params?: Record<string, string>): string {
    const { translations } = useI18nStore.getState();
    let result = translations[key];
    if (!result) {
        // Fallback to English
        result = (cache.en || {})[key] || key;
    }
    if (params) {
        for (const [k, v] of Object.entries(params)) {
            result = result.replace(`{${k}}`, v);
        }
    }
    return result;
}

/**
 * React hook that re-renders on locale change.
 * Returns { t, locale, setLocale }
 */
export function useI18n() {
    const { locale, translations, setLocale } = useI18nStore();

    const translate = (key: string, params?: Record<string, string>): string => {
        let result = translations[key];
        if (!result) {
            result = (cache.en || {})[key] || key;
        }
        if (params) {
            for (const [k, v] of Object.entries(params)) {
                result = result.replace(`{${k}}`, v);
            }
        }
        return result;
    };

    return { t: translate, locale, setLocale };
}
