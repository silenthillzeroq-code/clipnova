import { create } from 'zustand';
import { DEFAULT_THEME, getTheme } from '../styles/themes';
import type { ThemeConfig } from '../styles/themes/types';
import { invoke } from '@tauri-apps/api/core';

interface ThemeState {
    currentTheme: ThemeConfig;
    effectIntensity: number; // 0-100
    scanlinesEnabled: boolean;
    animationsEnabled: boolean;
    cardEffect: 'rainbow' | 'glow' | 'minimal';
    setTheme: (id: string) => void;
    setEffectIntensity: (intensity: number) => void;
    setCardEffect: (effect: 'rainbow' | 'glow' | 'minimal') => void;
    setScanlinesEnabled: (enabled: boolean) => void;
    setAnimationsEnabled: (enabled: boolean) => void;
}

const savedTheme = localStorage.getItem('clipnova-theme') ?? DEFAULT_THEME;
const savedIntensity = parseInt(localStorage.getItem('clipnova-effect-intensity') ?? '80');
const savedCardEffect = (localStorage.getItem('clipnova-card-effect') ?? 'rainbow') as 'rainbow' | 'glow' | 'minimal';
const savedAnimations = localStorage.getItem('clipnova-animations') !== 'false';

// Sync prefs to extension bridge
function syncExtensionPrefs(themeId: string) {
    const locale = localStorage.getItem('clipnova-locale') ?? 'ru';
    invoke('sync_extension_prefs', { themeId, locale }).catch(() => { });
}

export const useThemeStore = create<ThemeState>((set) => ({
    currentTheme: getTheme(savedTheme),
    effectIntensity: savedIntensity,
    cardEffect: savedCardEffect,
    scanlinesEnabled: getTheme(savedTheme).scanlines,
    animationsEnabled: savedAnimations,

    setTheme: (id) => {
        const theme = getTheme(id);
        document.documentElement.setAttribute('data-theme', theme.id);
        localStorage.setItem('clipnova-theme', theme.id);
        syncExtensionPrefs(theme.id);
        set({ currentTheme: theme, scanlinesEnabled: theme.scanlines });
    },

    setEffectIntensity: (intensity) => {
        localStorage.setItem('clipnova-effect-intensity', String(intensity));
        set({ effectIntensity: intensity });
    },

    setCardEffect: (effect) => {
        localStorage.setItem('clipnova-card-effect', effect);
        set({ cardEffect: effect });
    },

    setScanlinesEnabled: (enabled) => {
        set({ scanlinesEnabled: enabled });
    },

    setAnimationsEnabled: (enabled) => {
        localStorage.setItem('clipnova-animations', String(enabled));
        set({ animationsEnabled: enabled });
    },
}));
