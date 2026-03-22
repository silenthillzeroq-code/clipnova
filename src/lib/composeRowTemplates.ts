import { getDefaultComposeBlockWidth } from './composeListLayout';

export type ComposeRowTemplateId = 'comparison' | 'checklist' | 'notes_grid';

export interface ComposeRowTemplateSpec {
  blockType: string;
  content: string | null;
  width?: number;
}

interface ComposeRowTemplateLabels {
  pros: string;
  cons: string;
  checklist: string;
  notes: string;
  actions: string;
  followUp: string;
}

export function buildComposeRowTemplateSpecs(
  templateId: ComposeRowTemplateId,
  labels: ComposeRowTemplateLabels,
): ComposeRowTemplateSpec[] {
  switch (templateId) {
    case 'comparison':
      return [
        {
          blockType: 'callout',
          content: `${labels.pros}\n- \n- `,
          width: 460,
        },
        {
          blockType: 'callout',
          content: `${labels.cons}\n- \n- `,
          width: 460,
        },
      ];
    case 'checklist':
      return [
        {
          blockType: 'text',
          content: `${labels.checklist}\n[ ] \n[ ] \n[ ] `,
          width: 860,
        },
      ];
    case 'notes_grid':
      return [
        {
          blockType: 'text',
          content: `${labels.notes}\n\n`,
          width: 300,
        },
        {
          blockType: 'text',
          content: `${labels.actions}\n\n- `,
          width: 300,
        },
        {
          blockType: 'text',
          content: `${labels.followUp}\n\n`,
          width: 300,
        },
      ];
    default:
      return [
        {
          blockType: 'text',
          content: '',
          width: getDefaultComposeBlockWidth('text'),
        },
      ];
  }
}
