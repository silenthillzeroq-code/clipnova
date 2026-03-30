import type { Clip, ComposeBlock, ComposeDraftBlockSpec } from './types';
import { getDefaultComposeBlockWidth } from './composeListLayout';

interface ComposeBlockMetaShape {
  clipSlot?: boolean;
  language?: string;
  [key: string]: unknown;
}

function parseComposeBlockMeta(meta: string | null): ComposeBlockMetaShape {
  if (!meta) {
    return {};
  }

  try {
    const parsed = JSON.parse(meta) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as ComposeBlockMetaShape;
    }
  } catch {
    // Ignore invalid legacy meta payloads and fall back to an empty object.
  }

  return {};
}

function serializeComposeBlockMeta(meta: ComposeBlockMetaShape): string | null {
  const entries = Object.entries(meta).filter(([, value]) => value !== undefined && value !== null && value !== false);
  if (entries.length === 0) {
    return null;
  }

  return JSON.stringify(Object.fromEntries(entries));
}

export function resolveComposeBlockTypeForClip(clip: Clip): string {
  switch (clip.content_type) {
    case 'code':
    case 'image':
    case 'link':
    case 'text':
      return clip.content_type;
    case 'file':
    case 'files':
    default:
      return 'text';
  }
}

export function createComposeClipSlotSpec(): ComposeDraftBlockSpec {
  return {
    blockType: 'text',
    content: '',
    meta: serializeComposeBlockMeta({ clipSlot: true }),
    width: getDefaultComposeBlockWidth('text'),
  };
}

export function isComposeClipSlot(
  block: Pick<ComposeBlock, 'block_type' | 'content' | 'meta' | 'source_clip_id'>,
): boolean {
  if (block.block_type !== 'text' || block.source_clip_id) {
    return false;
  }

  const meta = parseComposeBlockMeta(block.meta);
  return meta.clipSlot === true && (block.content ?? '').trim().length === 0;
}

export function clipToComposeDraftSpec(clip: Clip): ComposeDraftBlockSpec {
  const blockType = resolveComposeBlockTypeForClip(clip);
  const meta = parseComposeBlockMeta(null);

  if (blockType === 'code' && clip.code_language) {
    meta.language = clip.code_language;
  }

  const content =
    blockType === 'image'
      ? clip.content && clip.content.startsWith('data:image/')
        ? clip.content
        : null
      : clip.content ?? '';

  return {
    blockType,
    content,
    meta: serializeComposeBlockMeta(meta),
    sourceClipId: clip.id,
    width: getDefaultComposeBlockWidth(blockType),
  };
}

export function materializeClipIntoComposeBlock(block: ComposeBlock, clip: Clip): ComposeBlock {
  const spec = clipToComposeDraftSpec(clip);
  const nextMeta = parseComposeBlockMeta(spec.meta ?? null);
  delete nextMeta.clipSlot;

  return {
    ...block,
    block_type: spec.blockType,
    content: spec.content,
    meta: serializeComposeBlockMeta(nextMeta),
    source_clip_id: spec.sourceClipId ?? null,
    width: spec.width ?? block.width ?? getDefaultComposeBlockWidth(spec.blockType),
  };
}
