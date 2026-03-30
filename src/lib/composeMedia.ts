import { isImagePayloadUsable } from './clipImage';
import { getDefaultComposeBlockWidth } from './composeListLayout';
import type { Clip, ComposeBlock, ComposeDraftBlockSpec } from './types';

export interface ComposeMediaMetaShape extends Record<string, unknown> {
  caption?: string;
  imageContent?: string;
  imageEditedAt?: string;
}

export function parseComposeMediaMeta(meta: string | null): ComposeMediaMetaShape {
  if (!meta) {
    return {};
  }

  try {
    const parsed = JSON.parse(meta) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as ComposeMediaMetaShape;
    }
  } catch {
    return {};
  }

  return {};
}

export function serializeComposeMediaMeta(meta: ComposeMediaMetaShape): string | null {
  const entries = Object.entries(meta).filter(([, value]) => value !== undefined && value !== null && value !== '');
  if (entries.length === 0) {
    return null;
  }

  return JSON.stringify(Object.fromEntries(entries));
}

export function createComposeMediaBlockSpec(): ComposeDraftBlockSpec {
  return {
    blockType: 'media',
    content: '',
    meta: serializeComposeMediaMeta({ caption: '' }),
    width: getDefaultComposeBlockWidth('media'),
  };
}

export function resolveComposeMediaCaption(meta: string | null): string {
  const parsed = parseComposeMediaMeta(meta);
  return typeof parsed.caption === 'string' ? parsed.caption : '';
}

export function resolveComposeMediaInlineImage(meta: string | null): string | null {
  const parsed = parseComposeMediaMeta(meta);
  return isImagePayloadUsable(parsed.imageContent) ? parsed.imageContent : null;
}

export function stripComposeMediaText(value: string | null | undefined): string {
  if (!value) {
    return '';
  }

  return value
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function deriveComposeMediaCaption(clip: Clip): string {
  return clip.source_title || clip.file_name || clip.source_app || '';
}

export function createComposeMediaSpecFromClips(
  clips: Clip[],
): { spec: ComposeDraftBlockSpec | null; consumedClipIds: string[] } {
  const imageClip = clips.find((clip) => clip.content_type === 'image');
  if (!imageClip) {
    return { spec: null, consumedClipIds: [] };
  }

  const noteClip = clips.find((clip) =>
    clip.id !== imageClip.id &&
    (clip.content_type === 'text' || clip.content_type === 'code' || clip.content_type === 'link'),
  );

  const meta = parseComposeMediaMeta(null);
  const derivedCaption = deriveComposeMediaCaption(imageClip);
  if (derivedCaption) {
    meta.caption = derivedCaption;
  }

  if (isImagePayloadUsable(imageClip.content)) {
    meta.imageContent = imageClip.content;
  }

  return {
    spec: {
      blockType: 'media',
      content: noteClip?.content ?? '',
      meta: serializeComposeMediaMeta(meta),
      sourceClipId: imageClip.id,
      width: getDefaultComposeBlockWidth('media'),
    },
    consumedClipIds: noteClip ? [imageClip.id, noteClip.id] : [imageClip.id],
  };
}

export function materializeClipsIntoComposeMediaBlock(
  block: ComposeBlock,
  clips: Clip[],
): { block: ComposeBlock; consumedClipIds: string[] } {
  const nextMeta = parseComposeMediaMeta(block.meta);
  const consumedClipIds: string[] = [];
  const nextBlock: ComposeBlock = { ...block };

  const imageClip = clips.find((clip) => clip.content_type === 'image');
  if (imageClip) {
    nextBlock.source_clip_id = imageClip.id;
    if (isImagePayloadUsable(imageClip.content)) {
      nextMeta.imageContent = imageClip.content;
    } else {
      delete nextMeta.imageContent;
    }

    if (!resolveComposeMediaCaption(block.meta)) {
      const derivedCaption = deriveComposeMediaCaption(imageClip);
      if (derivedCaption) {
        nextMeta.caption = derivedCaption;
      }
    }

    consumedClipIds.push(imageClip.id);
  }

  if (!(nextBlock.content ?? '').trim()) {
    const noteClip = clips.find((clip) => {
      if (consumedClipIds.includes(clip.id)) {
        return false;
      }

      return clip.content_type === 'text' || clip.content_type === 'code' || clip.content_type === 'link';
    });

    if (noteClip) {
      nextBlock.content = noteClip.content ?? '';
      consumedClipIds.push(noteClip.id);
    }
  }

  nextBlock.meta = serializeComposeMediaMeta(nextMeta);
  nextBlock.width = nextBlock.width || getDefaultComposeBlockWidth('media');

  return {
    block: nextBlock,
    consumedClipIds,
  };
}
