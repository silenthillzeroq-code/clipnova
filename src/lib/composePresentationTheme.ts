import type { ComposePresentationThemeId } from './types';

export interface ComposePresentationThemeSpec {
  id: ComposePresentationThemeId;
  background: string;
  surface: string;
  codeBackground: string;
  text: string;
  muted: string;
  accent: string;
  accentText: string;
  border: string;
  link: string;
}

export const DEFAULT_COMPOSE_PRESENTATION_THEME: ComposePresentationThemeId = 'default';

export const COMPOSE_PRESENTATION_THEME_IDS: ComposePresentationThemeId[] = [
  'default',
  'light',
  'dark',
  'sepia',
];

const COMPOSE_PRESENTATION_THEME_SPECS: Record<
  ComposePresentationThemeId,
  ComposePresentationThemeSpec
> = {
  default: {
    id: 'default',
    background: '252C38',
    surface: '313A49',
    codeBackground: '1D2430',
    text: 'EEF2F7',
    muted: '9EADBE',
    accent: '8DB7FF',
    accentText: '132033',
    border: 'D9E5F5',
    link: '9CC2FF',
  },
  light: {
    id: 'light',
    background: 'FAFAFA',
    surface: 'FFFFFF',
    codeBackground: 'F1F3F7',
    text: '1A1A1A',
    muted: '66707A',
    accent: '2F62FF',
    accentText: 'FFFFFF',
    border: 'CDD6E0',
    link: '2F62FF',
  },
  dark: {
    id: 'dark',
    background: '0D0D1A',
    surface: '16161E',
    codeBackground: '11111A',
    text: 'E4E4E7',
    muted: '9D9DA7',
    accent: '7D97FF',
    accentText: 'F7F8FF',
    border: '2A2A3A',
    link: '92ABFF',
  },
  sepia: {
    id: 'sepia',
    background: 'F4ECD8',
    surface: 'EDE5D0',
    codeBackground: 'E4D8BE',
    text: '3E3426',
    muted: '7A6955',
    accent: '8A5A2B',
    accentText: 'FFF6E8',
    border: 'D0C1A1',
    link: '8A5A2B',
  },
};

export function normalizeComposePresentationThemeId(
  value: string | null | undefined,
): ComposePresentationThemeId {
  if (value && COMPOSE_PRESENTATION_THEME_IDS.includes(value as ComposePresentationThemeId)) {
    return value as ComposePresentationThemeId;
  }

  return DEFAULT_COMPOSE_PRESENTATION_THEME;
}

export function getComposePresentationThemeSpec(
  themeId: ComposePresentationThemeId | string | null | undefined,
): ComposePresentationThemeSpec {
  return COMPOSE_PRESENTATION_THEME_SPECS[normalizeComposePresentationThemeId(themeId)];
}
