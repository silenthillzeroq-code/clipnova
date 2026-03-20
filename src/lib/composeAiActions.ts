export interface ComposeAiActionOption {
  id:
    | 'structure'
    | 'fix_grammar'
    | 'to_table'
    | 'summary'
    | 'readme'
    | 'report'
    | 'translate_en'
    | 'translate_ru'
    | 'explain'
    | 'expand'
    | 'tone_formal'
    | 'tone_casual'
    | 'tone_technical'
    | 'merge';
  labelKey: string;
  defaultLabel: string;
}

export const COMPOSE_BLOCK_AI_ACTIONS: ComposeAiActionOption[] = [
  { id: 'structure', labelKey: 'compose.ai_actions.structure', defaultLabel: 'STRUCTURE' },
  { id: 'summary', labelKey: 'compose.ai_actions.summary', defaultLabel: 'SUMMARY' },
  { id: 'readme', labelKey: 'compose.ai_actions.readme', defaultLabel: 'README' },
  { id: 'report', labelKey: 'compose.ai_actions.report', defaultLabel: 'REPORT' },
  { id: 'to_table', labelKey: 'compose.ai_actions.to_table', defaultLabel: 'TABLE' },
  { id: 'fix_grammar', labelKey: 'compose.ai_actions.fix_grammar', defaultLabel: 'FIX GRAMMAR' },
  { id: 'explain', labelKey: 'compose.ai_actions.explain', defaultLabel: 'EXPLAIN' },
  { id: 'expand', labelKey: 'compose.ai_actions.expand', defaultLabel: 'EXPAND' },
  { id: 'translate_en', labelKey: 'compose.ai_actions.translate_en', defaultLabel: 'TO ENGLISH' },
  { id: 'translate_ru', labelKey: 'compose.ai_actions.translate_ru', defaultLabel: 'TO RUSSIAN' },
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
  { id: 'translate_en', labelKey: 'compose.ai_actions.translate_en', defaultLabel: 'TO ENGLISH' },
  { id: 'translate_ru', labelKey: 'compose.ai_actions.translate_ru', defaultLabel: 'TO RUSSIAN' },
  { id: 'tone_formal', labelKey: 'compose.ai_actions.tone_formal', defaultLabel: 'FORMAL TONE' },
  { id: 'tone_casual', labelKey: 'compose.ai_actions.tone_casual', defaultLabel: 'CASUAL TONE' },
];
