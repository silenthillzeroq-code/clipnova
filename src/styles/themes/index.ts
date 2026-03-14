import type { ThemeConfig } from './types';

export const themes: ThemeConfig[] = [
    // === Dark (7) ===
    { id: 'deep-space', name: 'Deep Space', category: 'dark', effect: 'particles', scanlines: true, previewColors: ['#0A0E1A', '#00D4FF', '#7C3AED'] },
    { id: 'obsidian', name: 'Obsidian', category: 'dark', effect: 'particles', scanlines: false, previewColors: ['#09090B', '#A1A1AA', '#52525B'] },
    { id: 'cyberpunk', name: 'Cyberpunk', category: 'dark', effect: 'grid', scanlines: true, previewColors: ['#0D0221', '#FF2E97', '#00FFD1'] },
    { id: 'tokyo-night', name: 'Tokyo Night', category: 'dark', effect: 'rain', scanlines: false, previewColors: ['#1A1B26', '#7AA2F7', '#BB9AF7'] },
    { id: 'dracula', name: 'Dracula', category: 'dark', effect: 'bubbles', scanlines: false, previewColors: ['#282A36', '#BD93F9', '#FF79C6'] },
    { id: 'aurora', name: 'Aurora', category: 'dark', effect: 'aurora', scanlines: false, previewColors: ['#0B1120', '#22D3EE', '#A78BFA'] },
    { id: 'monokai', name: 'Monokai', category: 'dark', effect: 'code-rain', scanlines: false, previewColors: ['#272822', '#F92672', '#A6E22E'] },

    // === Light (5) ===
    { id: 'cloud-nine', name: 'Cloud Nine', category: 'light', effect: 'clouds', scanlines: false, previewColors: ['#F8FAFC', '#3B82F6', '#8B5CF6'] },
    { id: 'snowfall', name: 'Snowfall', category: 'light', effect: 'snow', scanlines: false, previewColors: ['#FAFAFA', '#6366F1', '#A78BFA'] },
    { id: 'sakura', name: 'Sakura', category: 'light', effect: 'petals', scanlines: false, previewColors: ['#FFF5F7', '#EC4899', '#F472B6'] },
    { id: 'daylight', name: 'Daylight', category: 'light', effect: 'particles', scanlines: false, previewColors: ['#FFFFFF', '#0EA5E9', '#06B6D4'] },
    { id: 'cream', name: 'Cream', category: 'light', effect: 'none', scanlines: false, previewColors: ['#FFFBEB', '#D97706', '#B45309'] },

    // === Gradient (4) ===
    { id: 'sunset', name: 'Sunset', category: 'gradient', effect: 'waves', scanlines: false, previewColors: ['#1A0A2E', '#F97316', '#EC4899'] },
    { id: 'ocean', name: 'Ocean', category: 'gradient', effect: 'bubbles', scanlines: false, previewColors: ['#0C1222', '#06B6D4', '#3B82F6'] },
    { id: 'forest', name: 'Forest', category: 'gradient', effect: 'fireflies', scanlines: false, previewColors: ['#0A1A0A', '#22C55E', '#84CC16'] },
    { id: 'synthwave', name: 'Synthwave', category: 'gradient', effect: 'grid', scanlines: true, previewColors: ['#120024', '#FF00FF', '#00FFFF'] },

    // === Special (4) ===
    { id: 'matrix', name: 'Matrix', category: 'special', effect: 'matrix', scanlines: true, previewColors: ['#000000', '#00FF41', '#008F11'] },
    { id: 'hologram', name: 'Hologram', category: 'special', effect: 'hologram', scanlines: true, previewColors: ['#0A0A1F', '#A78BFA', '#67E8F9'] },
    { id: 'lava', name: 'Lava', category: 'special', effect: 'lava', scanlines: false, previewColors: ['#1A0A00', '#FF6B35', '#FF4500'] },
    { id: 'ice-crystal', name: 'Ice Crystal', category: 'special', effect: 'crystals', scanlines: false, previewColors: ['#0F172A', '#67E8F9', '#E0F2FE'] },

    // === Community (11) ===
    { id: 'catppuccin-latte', name: 'Catppuccin Latte', category: 'light', effect: 'particles', scanlines: false, previewColors: ['#EFF1F5', '#8839EF', '#EA76CB'] },
    { id: 'catppuccin-frappe', name: 'Catppuccin Frappé', category: 'dark', effect: 'particles', scanlines: false, previewColors: ['#303446', '#CA9EE6', '#F4B8E4'] },
    { id: 'catppuccin-macchiato', name: 'Catppuccin Macchiato', category: 'dark', effect: 'particles', scanlines: false, previewColors: ['#24273A', '#C6A0F6', '#F5BDE6'] },
    { id: 'catppuccin-mocha', name: 'Catppuccin Mocha', category: 'dark', effect: 'particles', scanlines: false, previewColors: ['#1E1E2E', '#CBA6F7', '#F5C2E7'] },
    { id: 'nord', name: 'Nord', category: 'dark', effect: 'snow', scanlines: false, previewColors: ['#2E3440', '#88C0D0', '#81A1C1'] },
    { id: 'gruvbox-dark', name: 'Gruvbox Dark', category: 'dark', effect: 'fireflies', scanlines: false, previewColors: ['#282828', '#FABD2F', '#D3869B'] },
    { id: 'gruvbox-light', name: 'Gruvbox Light', category: 'light', effect: 'none', scanlines: false, previewColors: ['#FBF1C7', '#B57614', '#8F3F71'] },
    { id: 'one-dark', name: 'One Dark', category: 'dark', effect: 'particles', scanlines: false, previewColors: ['#282C34', '#61AFEF', '#C678DD'] },
    { id: 'rose-pine', name: 'Rosé Pine', category: 'dark', effect: 'petals', scanlines: false, previewColors: ['#191724', '#C4A7E7', '#EBBCBA'] },
    { id: 'solarized-dark', name: 'Solarized Dark', category: 'dark', effect: 'particles', scanlines: false, previewColors: ['#002B36', '#268BD2', '#2AA198'] },
    { id: 'solarized-light', name: 'Solarized Light', category: 'light', effect: 'none', scanlines: false, previewColors: ['#FDF6E3', '#268BD2', '#2AA198'] },
    { id: 'everforest', name: 'Everforest', category: 'dark', effect: 'fireflies', scanlines: false, previewColors: ['#2D353B', '#A7C080', '#D699B6'] },
];

export const themeMap = new Map(themes.map(t => [t.id, t]));

export const getTheme = (id: string): ThemeConfig =>
    themeMap.get(id) ?? themes[0];

export const getThemesByCategory = (category: ThemeConfig['category']) =>
    themes.filter(t => t.category === category);

export const DEFAULT_THEME = 'deep-space';
