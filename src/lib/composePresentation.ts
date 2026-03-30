import { buildComposeListRows, getDefaultComposeBlockWidth } from './composeListLayout';
import {
  resolveComposeMediaCaption,
  stripComposeMediaText,
} from './composeMedia';
import type { ComposeBlock } from './types';

export interface ComposePresentationSlide {
  key: string;
  rowIndex: number;
  blocks: ComposeBlock[];
  totalWidth: number;
  label: string;
  summary: string;
  presenterNotes: string;
}

const COMPOSE_PRESENTATION_NOTES_META_KEY = 'presentationNotes';
const COMPOSE_FOOTNOTE_META_KEY = 'footnote';

function parseComposeBlockMeta(meta: string | null): Record<string, unknown> {
  if (!meta) {
    return {};
  }

  try {
    const parsed = JSON.parse(meta) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return {};
  }

  return {};
}

function serializeComposeBlockMeta(meta: Record<string, unknown>): string | null {
  const entries = Object.entries(meta).filter(([, value]) => value !== null && value !== undefined && value !== '');
  if (entries.length === 0) {
    return null;
  }

  return JSON.stringify(Object.fromEntries(entries));
}

function isComposeFootnoteBlock(block: ComposeBlock): boolean {
  const meta = parseComposeBlockMeta(block.meta);
  return meta[COMPOSE_FOOTNOTE_META_KEY] === true;
}

function getComposePresentationSnippet(block: ComposeBlock): string {
  switch (block.block_type) {
    case 'heading':
      return stripComposeMarkdown(block.content || '');
    case 'media':
      return resolveComposeMediaCaption(block.meta) || stripComposeMediaText(block.content);
    case 'image':
      return 'Image';
    case 'link':
      return (block.content || '').trim();
    case 'code':
      return stripComposeMarkdown((block.content || '').split('\n').slice(0, 3).join(' '));
    default:
      return stripComposeMarkdown(block.content || '');
  }
}

export function getComposePresentationBlockNotes(block: ComposeBlock): string {
  const meta = parseComposeBlockMeta(block.meta);
  const value = meta[COMPOSE_PRESENTATION_NOTES_META_KEY];
  return typeof value === 'string' ? value.trim() : '';
}

export function setComposePresentationBlockNotes(
  meta: string | null,
  notes: string,
): string | null {
  const nextMeta = parseComposeBlockMeta(meta);
  const trimmedNotes = notes.trim();

  if (trimmedNotes) {
    nextMeta[COMPOSE_PRESENTATION_NOTES_META_KEY] = trimmedNotes;
  } else {
    delete nextMeta[COMPOSE_PRESENTATION_NOTES_META_KEY];
  }

  return serializeComposeBlockMeta(nextMeta);
}

export function getComposePresentationSlideLabel(
  blocks: ComposeBlock[],
  rowIndex?: number,
): string {
  for (const block of blocks) {
    const snippet = getComposePresentationSnippet(block);
    if (snippet) {
      return snippet.slice(0, 64);
    }
  }

  if (typeof rowIndex === 'number') {
    return `Slide ${rowIndex + 1}`;
  }

  return 'Slide';
}

export function getComposePresentationSlideSummary(blocks: ComposeBlock[]): string {
  const summary = blocks
    .map((block) => getComposePresentationSnippet(block))
    .filter(Boolean)
    .join(' • ')
    .trim();

  return summary.slice(0, 180);
}

export function getComposePresentationSlideNotes(blocks: ComposeBlock[]): string {
  return blocks
    .map((block) => getComposePresentationBlockNotes(block))
    .filter(Boolean)
    .join('\n\n')
    .trim();
}

export function applyComposePresentationSlideNotes(
  blocks: ComposeBlock[],
  notes: string,
): ComposeBlock[] {
  const trimmedNotes = notes.trim();

  return blocks.map((block, index) => {
    const nextMeta = setComposePresentationBlockNotes(block.meta, index === 0 ? trimmedNotes : '');
    if (nextMeta === block.meta) {
      return block;
    }

    return {
      ...block,
      meta: nextMeta,
    };
  });
}

export function getComposePresentationBlockWidth(block: ComposeBlock): number {
  return Math.max(180, block.width || getDefaultComposeBlockWidth(block.block_type));
}

export function buildComposePresentationSlides(
  blocks: ComposeBlock[],
): ComposePresentationSlide[] {
  return buildComposeListRows(blocks)
    .map((row, rowIndex) => {
      const slideBlocks = row.blocks.filter(
        (block) => block.block_type !== 'separator' && !isComposeFootnoteBlock(block),
      );
      return {
        key: String(row.key),
        rowIndex,
        blocks: slideBlocks,
        totalWidth: slideBlocks.reduce(
          (sum, block) => sum + getComposePresentationBlockWidth(block),
          0,
        ),
        label: getComposePresentationSlideLabel(slideBlocks, rowIndex),
        summary: getComposePresentationSlideSummary(slideBlocks),
        presenterNotes: getComposePresentationSlideNotes(slideBlocks),
      };
    })
    .filter((slide) => slide.blocks.length > 0);
}

export function stripComposeMarkdown(value: string): string {
  return value
    .replace(/^\[\^\d+\]:\s+.*$/gm, '')
    .replace(/\[\^\d+\]/g, '')
    .replace(/```[\w-]*\n([\s\S]*?)```/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/\+\+(.*?)\+\+/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^- \[[xX ]\]\s+/gm, '- ')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
