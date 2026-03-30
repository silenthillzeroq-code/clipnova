import type { ComposeDraftBlockSpec } from './types';
import { createComposeClipSlotSpec } from './composeClipBlocks';

export type ComposeSlideTemplateId =
  | 'title_body'
  | 'media_left'
  | 'media_right'
  | 'compare'
  | 'quote';

interface ComposeSlideTemplateLabels {
  title: string;
  keyPoints: string;
  caption: string;
  notes: string;
  quote: string;
  credit: string;
}

function createSizedClipSlot(width: number): ComposeDraftBlockSpec {
  return {
    ...createComposeClipSlotSpec(),
    width,
  };
}

export function buildComposeSlideTemplateSpecs(
  templateId: ComposeSlideTemplateId,
  labels: ComposeSlideTemplateLabels,
): ComposeDraftBlockSpec[] {
  switch (templateId) {
    case 'title_body':
      return [
        {
          blockType: 'heading',
          content: `# ${labels.title}`,
          width: 340,
        },
        {
          blockType: 'text',
          content: `- ${labels.keyPoints}\n- \n- `,
          width: 600,
        },
      ];
    case 'media_left':
      return [
        createSizedClipSlot(520),
        {
          blockType: 'text',
          content: `## ${labels.caption}\n\n${labels.notes}\n- `,
          width: 420,
        },
      ];
    case 'media_right':
      return [
        {
          blockType: 'text',
          content: `## ${labels.caption}\n\n${labels.notes}\n- `,
          width: 420,
        },
        createSizedClipSlot(520),
      ];
    case 'compare':
      return [
        createSizedClipSlot(460),
        createSizedClipSlot(460),
      ];
    case 'quote':
      return [
        {
          blockType: 'callout',
          content: `"${labels.quote}"`,
          width: 640,
        },
        {
          blockType: 'text',
          content: labels.credit,
          width: 300,
        },
      ];
    default:
      return buildComposeSlideTemplateSpecs('title_body', labels);
  }
}
