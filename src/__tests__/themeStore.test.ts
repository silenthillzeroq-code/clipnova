import { describe, it, expect, beforeEach, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { themes } from '../styles/themes';

// themeStore depends on localStorage at module level, so we need dynamic import
async function getThemeStore() {
    const mod = await import('../store/themeStore');
    return mod.useThemeStore;
}

describe('themeStore — Theme Switching', () => {
    let useThemeStore: Awaited<ReturnType<typeof getThemeStore>>;

    beforeEach(async () => {
        vi.resetModules();
        vi.mocked(invoke).mockResolvedValue(undefined);
        localStorage.clear();
        useThemeStore = await getThemeStore();
    });

    it('initializes with saved theme or default', () => {
        const theme = useThemeStore.getState().currentTheme;
        expect(theme.id).toBeDefined();
    });

    it('setTheme changes current theme', () => {
        useThemeStore.getState().setTheme('nord');
        expect(useThemeStore.getState().currentTheme.id).toBe('nord');
    });

    it('setTheme persists to localStorage', () => {
        useThemeStore.getState().setTheme('one-dark');
        expect(localStorage.setItem).toHaveBeenCalledWith('clipnova-theme', 'one-dark');
    });

    it('setTheme sets data-theme on document element', () => {
        useThemeStore.getState().setTheme('rose-pine');
        expect(document.documentElement.getAttribute('data-theme')).toBe('rose-pine');
    });

    it('rapid theme switching doesn\'t crash', () => {
        const t0 = performance.now();
        for (const theme of themes) {
            useThemeStore.getState().setTheme(theme.id);
        }
        const ms = performance.now() - t0;

        expect(useThemeStore.getState().currentTheme.id).toBe(themes[themes.length - 1].id);
        expect(ms).toBeLessThan(1000);
        console.log(`  ⏱ ${themes.length} theme switches in ${ms.toFixed(0)}ms`);
    });

    it('setTheme with invalid ID falls back to default', () => {
        useThemeStore.getState().setTheme('totally-fake-theme');
        expect(useThemeStore.getState().currentTheme.id).toBe(themes[0].id);
    });

    it('setEffectIntensity updates intensity', () => {
        useThemeStore.getState().setEffectIntensity(50);
        expect(useThemeStore.getState().effectIntensity).toBe(50);
    });

    it('setEffectIntensity persists to localStorage', () => {
        useThemeStore.getState().setEffectIntensity(42);
        expect(localStorage.setItem).toHaveBeenCalledWith('clipnova-effect-intensity', '42');
    });

    it('setCardEffect changes effect', () => {
        useThemeStore.getState().setCardEffect('glow');
        expect(useThemeStore.getState().cardEffect).toBe('glow');
    });

    it('setCardEffect persists to localStorage', () => {
        useThemeStore.getState().setCardEffect('minimal');
        expect(localStorage.setItem).toHaveBeenCalledWith('clipnova-card-effect', 'minimal');
    });

    it('setAnimationsEnabled toggles', () => {
        useThemeStore.getState().setAnimationsEnabled(false);
        expect(useThemeStore.getState().animationsEnabled).toBe(false);
        useThemeStore.getState().setAnimationsEnabled(true);
        expect(useThemeStore.getState().animationsEnabled).toBe(true);
    });

    it('setScanlinesEnabled toggles', () => {
        useThemeStore.getState().setScanlinesEnabled(true);
        expect(useThemeStore.getState().scanlinesEnabled).toBe(true);
        useThemeStore.getState().setScanlinesEnabled(false);
        expect(useThemeStore.getState().scanlinesEnabled).toBe(false);
    });

    it('special themes set scanlines correctly', () => {
        // Hologram has scanlines: true
        useThemeStore.getState().setTheme('hologram');
        expect(useThemeStore.getState().scanlinesEnabled).toBe(true);
        // Nord has scanlines: false
        useThemeStore.getState().setTheme('nord');
        expect(useThemeStore.getState().scanlinesEnabled).toBe(false);
    });

    it('intensity boundary values: 0 and 100', () => {
        useThemeStore.getState().setEffectIntensity(0);
        expect(useThemeStore.getState().effectIntensity).toBe(0);
        useThemeStore.getState().setEffectIntensity(100);
        expect(useThemeStore.getState().effectIntensity).toBe(100);
    });
});

// =============================================================
// Theme Cycling Stress
// =============================================================
describe('themeStore — Stress', () => {
    let useThemeStore: Awaited<ReturnType<typeof getThemeStore>>;

    beforeEach(async () => {
        vi.resetModules();
        vi.mocked(invoke).mockResolvedValue(undefined);
        localStorage.clear();
        useThemeStore = await getThemeStore();
    });

    it('switching all themes 3 full cycles', () => {
        const t0 = performance.now();
        for (let cycle = 0; cycle < 3; cycle++) {
            for (const theme of themes) {
                useThemeStore.getState().setTheme(theme.id);
            }
        }
        const ms = performance.now() - t0;
        expect(ms).toBeLessThan(3000);
        console.log(`  ⏱ ${themes.length * 3} switches in ${ms.toFixed(0)}ms`);
    });

    it('switching effect intensity 1000 times', () => {
        const t0 = performance.now();
        for (let i = 0; i < 1000; i++) {
            useThemeStore.getState().setEffectIntensity(i % 101);
        }
        const ms = performance.now() - t0;
        expect(useThemeStore.getState().effectIntensity).toBe(999 % 101);
        expect(ms).toBeLessThan(2000);
        console.log(`  ⏱ 1000 intensity changes in ${ms.toFixed(0)}ms`);
    });
});
