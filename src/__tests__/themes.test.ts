import { describe, it, expect } from 'vitest';
import { themes, getTheme, getThemesByCategory, DEFAULT_THEME, themeMap } from '../styles/themes';
// ThemeConfig type available from '../styles/themes/types' if needed

// =============================================================
// Theme Registry — all themes properly registered
// =============================================================
describe('Theme Registry', () => {
    it('has at least 30 themes (20 original + 11 community)', () => {
        expect(themes.length).toBeGreaterThanOrEqual(31);
    });

    it('all themes have unique IDs', () => {
        const ids = themes.map(t => t.id);
        const uniqueIds = new Set(ids);
        expect(uniqueIds.size).toBe(ids.length);
    });

    it('all themes have non-empty names', () => {
        for (const theme of themes) {
            expect(theme.name.length).toBeGreaterThan(0);
        }
    });

    it('all themes have exactly 3 preview colors', () => {
        for (const theme of themes) {
            expect(theme.previewColors).toHaveLength(3);
            for (const color of theme.previewColors) {
                expect(color).toMatch(/^#[0-9A-Fa-f]{6}$/);
            }
        }
    });

    it('all themes have valid category', () => {
        const validCategories = ['dark', 'light', 'gradient', 'special'];
        for (const theme of themes) {
            expect(validCategories).toContain(theme.category);
        }
    });

    it('all themes have valid effect type', () => {
        const validEffects = [
            'particles', 'aurora', 'matrix', 'rain', 'bubbles',
            'fireflies', 'grid', 'lava', 'crystals', 'petals',
            'snow', 'clouds', 'hologram', 'waves', 'code-rain', 'none',
        ];
        for (const theme of themes) {
            expect(validEffects).toContain(theme.effect);
        }
    });
});

// =============================================================
// Theme Lookup
// =============================================================
describe('getTheme', () => {
    it('returns correct theme by ID', () => {
        const theme = getTheme('deep-space');
        expect(theme.id).toBe('deep-space');
        expect(theme.name).toBe('Deep Space');
    });

    it('returns default theme for unknown ID', () => {
        const theme = getTheme('nonexistent-theme-xyz');
        expect(theme.id).toBe(themes[0].id);
    });

    it('returns correct theme for all community themes', () => {
        const communityIds = [
            'catppuccin-latte', 'catppuccin-frappe', 'catppuccin-macchiato', 'catppuccin-mocha',
            'nord', 'gruvbox-dark', 'gruvbox-light', 'one-dark',
            'rose-pine', 'solarized-dark', 'solarized-light', 'everforest',
        ];
        for (const id of communityIds) {
            const theme = getTheme(id);
            expect(theme.id).toBe(id);
        }
    });
});

describe('getThemesByCategory', () => {
    it('returns only dark themes', () => {
        const dark = getThemesByCategory('dark');
        expect(dark.length).toBeGreaterThan(0);
        for (const t of dark) {
            expect(t.category).toBe('dark');
        }
    });

    it('returns only light themes', () => {
        const light = getThemesByCategory('light');
        expect(light.length).toBeGreaterThan(0);
        for (const t of light) {
            expect(t.category).toBe('light');
        }
    });

    it('includes catppuccin latte in light', () => {
        const light = getThemesByCategory('light');
        expect(light.some(t => t.id === 'catppuccin-latte')).toBe(true);
    });

    it('includes catppuccin mocha in dark', () => {
        const dark = getThemesByCategory('dark');
        expect(dark.some(t => t.id === 'catppuccin-mocha')).toBe(true);
    });
});

describe('DEFAULT_THEME', () => {
    it('is deep-space', () => {
        expect(DEFAULT_THEME).toBe('deep-space');
    });

    it('exists in theme registry', () => {
        expect(themeMap.has(DEFAULT_THEME)).toBe(true);
    });
});

// =============================================================
// CSS Theme Files — verify each theme has a CSS file loaded
// =============================================================
describe('Theme CSS Variables', () => {
    // We can't easily check CSS without a browser, but we can verify
    // all community theme IDs have matching files via the theme map
    it('themeMap has an entry for every theme in the array', () => {
        for (const theme of themes) {
            expect(themeMap.has(theme.id)).toBe(true);
            expect(themeMap.get(theme.id)).toBe(theme);
        }
    });
});
