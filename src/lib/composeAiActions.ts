export interface ComposeAiActionOption {
  id: string;
  labelKey: string;
  defaultLabel: string;
}

export interface TranslateLanguage {
  code: string;
  labelKey: string;
  defaultLabel: string;
  flag: string;
}

export const TRANSLATE_LANGUAGES: TranslateLanguage[] = [
  { code: 'en', labelKey: 'translate.lang.en', defaultLabel: 'English', flag: '🇬🇧' },
  { code: 'ru', labelKey: 'translate.lang.ru', defaultLabel: 'Русский', flag: '🇷🇺' },
  { code: 'uk', labelKey: 'translate.lang.uk', defaultLabel: 'Українська', flag: '🇺🇦' },
  { code: 'de', labelKey: 'translate.lang.de', defaultLabel: 'Deutsch', flag: '🇩🇪' },
  { code: 'es', labelKey: 'translate.lang.es', defaultLabel: 'Español', flag: '🇪🇸' },
  { code: 'fr', labelKey: 'translate.lang.fr', defaultLabel: 'Français', flag: '🇫🇷' },
  { code: 'pl', labelKey: 'translate.lang.pl', defaultLabel: 'Polski', flag: '🇵🇱' },
  { code: 'zh', labelKey: 'translate.lang.zh', defaultLabel: '中文', flag: '🇨🇳' },
  { code: 'ja', labelKey: 'translate.lang.ja', defaultLabel: '日本語', flag: '🇯🇵' },
  { code: 'ko', labelKey: 'translate.lang.ko', defaultLabel: '한국어', flag: '🇰🇷' },
  { code: 'pt', labelKey: 'translate.lang.pt', defaultLabel: 'Português', flag: '🇵🇹' },
  { code: 'it', labelKey: 'translate.lang.it', defaultLabel: 'Italiano', flag: '🇮🇹' },
  { code: 'ar', labelKey: 'translate.lang.ar', defaultLabel: 'العربية', flag: '🇸🇦' },
  { code: 'tr', labelKey: 'translate.lang.tr', defaultLabel: 'Türkçe', flag: '🇹🇷' },
];

export const COMPOSE_BLOCK_AI_ACTIONS: ComposeAiActionOption[] = [
  { id: 'structure', labelKey: 'compose.ai_actions.structure', defaultLabel: 'STRUCTURE' },
  { id: 'summary', labelKey: 'compose.ai_actions.summary', defaultLabel: 'SUMMARY' },
  { id: 'readme', labelKey: 'compose.ai_actions.readme', defaultLabel: 'README' },
  { id: 'report', labelKey: 'compose.ai_actions.report', defaultLabel: 'REPORT' },
  { id: 'to_table', labelKey: 'compose.ai_actions.to_table', defaultLabel: 'TABLE' },
  { id: 'fix_grammar', labelKey: 'compose.ai_actions.fix_grammar', defaultLabel: 'FIX GRAMMAR' },
  { id: 'explain', labelKey: 'compose.ai_actions.explain', defaultLabel: 'EXPLAIN' },
  { id: 'expand', labelKey: 'compose.ai_actions.expand', defaultLabel: 'EXPAND' },
  { id: 'tone_formal', labelKey: 'compose.ai_actions.tone_formal', defaultLabel: 'FORMAL TONE' },
  { id: 'tone_casual', labelKey: 'compose.ai_actions.tone_casual', defaultLabel: 'CASUAL TONE' },
  { id: 'tone_technical', labelKey: 'compose.ai_actions.tone_technical', defaultLabel: 'TECHNICAL TONE' },
];

export const NOTE_AI_ACTIONS: ComposeAiActionOption[] = [
  { id: 'summary', labelKey: 'compose.ai_actions.summary', defaultLabel: 'SUMMARY' },
  { id: 'structure', labelKey: 'compose.ai_actions.structure', defaultLabel: 'STRUCTURE' },
  { id: 'report', labelKey: 'compose.ai_actions.report', defaultLabel: 'REPORT' },
  { id: 'fix_grammar', labelKey: 'compose.ai_actions.fix_grammar', defaultLabel: 'FIX GRAMMAR' },
  { id: 'explain', labelKey: 'compose.ai_actions.explain', defaultLabel: 'EXPLAIN' },
  { id: 'expand', labelKey: 'compose.ai_actions.expand', defaultLabel: 'EXPAND' },
  { id: 'tone_formal', labelKey: 'compose.ai_actions.tone_formal', defaultLabel: 'FORMAL TONE' },
  { id: 'tone_casual', labelKey: 'compose.ai_actions.tone_casual', defaultLabel: 'CASUAL TONE' },
];
