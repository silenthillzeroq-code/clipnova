export type ThemeCategory = 'dark' | 'light' | 'gradient' | 'special' | 'transparent';

export type EffectType =
    | 'particles'
    | 'aurora'
    | 'matrix'
    | 'rain'
    | 'bubbles'
    | 'fireflies'
    | 'grid'
    | 'lava'
    | 'crystals'
    | 'petals'
    | 'snow'
    | 'clouds'
    | 'hologram'
    | 'waves'
    | 'code-rain'
    | 'none';

export interface ThemeConfig {
    id: string;
    name: string;
    category: ThemeCategory;
    effect: EffectType;
    scanlines: boolean;
    previewColors: [string, string, string]; // 3 colors for preview swatch
}
