import { clipToComposeDraftSpec } from './composeClipBlocks';
import { getDefaultComposeBlockWidth, type ComposeListDropTarget } from './composeListLayout';
import { createComposeMediaSpecFromClips } from './composeMedia';
import type { Clip, ComposeDraftBlockSpec } from './types';

export interface ComposeDropPlanItem {
  target: ComposeListDropTarget;
  specs: ComposeDraftBlockSpec[];
}

const NOTE_CLIP_TYPES = new Set(['text', 'code', 'link']);
const VISUAL_BLOCK_TYPES = new Set(['image', 'media']);
const TEXTUAL_BLOCK_TYPES = new Set(['heading', 'text', 'code', 'link', 'callout']);

function isNoteClip(clip: Clip): boolean {
  return NOTE_CLIP_TYPES.has(clip.content_type);
}

function isVisualSpec(spec: ComposeDraftBlockSpec): boolean {
  return VISUAL_BLOCK_TYPES.has(spec.blockType);
}

function isTextualSpec(spec: ComposeDraftBlockSpec): boolean {
  return TEXTUAL_BLOCK_TYPES.has(spec.blockType);
}

function normalizeRowSpecs(specs: ComposeDraftBlockSpec[]): ComposeDraftBlockSpec[] {
  if (specs.length <= 1) {
    return specs.map((spec) => ({
      ...spec,
      width: spec.width ?? getDefaultComposeBlockWidth(spec.blockType),
    }));
  }

  const width = Math.max(240, Math.floor(960 / specs.length));
  return specs.map((spec) => ({
    ...spec,
    width,
  }));
}

function buildSmartComposeSpecsFromClips(clips: Clip[]): ComposeDraftBlockSpec[] {
  const specs: ComposeDraftBlockSpec[] = [];

  for (let index = 0; index < clips.length; index += 1) {
    const current = clips[index];
    const next = clips[index + 1];

    if (
      next &&
      (
        (current.content_type === 'image' && isNoteClip(next)) ||
        (next.content_type === 'image' && isNoteClip(current))
      )
    ) {
      const media = createComposeMediaSpecFromClips([current, next]);
      if (media.spec) {
        specs.push(media.spec);
        index += 1;
        continue;
      }
    }

    specs.push(clipToComposeDraftSpec(current));
  }

  return specs;
}

function buildDocumentRowsFromSpecs(specs: ComposeDraftBlockSpec[]): ComposeDraftBlockSpec[][] {
  if (specs.length <= 3) {
    return [normalizeRowSpecs(specs)];
  }

  const rows: ComposeDraftBlockSpec[][] = [];
  const visualOnly = specs.every(isVisualSpec);
  const chunkSize = visualOnly && specs.length !== 4 ? 3 : 2;

  for (let index = 0; index < specs.length; index += chunkSize) {
    rows.push(normalizeRowSpecs(specs.slice(index, index + chunkSize)));
  }

  return rows;
}

function shouldPairIntoPresentationRow(
  current: ComposeDraftBlockSpec,
  next: ComposeDraftBlockSpec,
): boolean {
  if (current.blockType === 'image' && next.blockType === 'image') {
    return true;
  }

  if (current.blockType === 'heading' && isTextualSpec(next)) {
    return true;
  }

  if (current.blockType === 'text' && isTextualSpec(next)) {
    return true;
  }

  return false;
}

function buildPresentationRowsFromSpecs(specs: ComposeDraftBlockSpec[]): ComposeDraftBlockSpec[][] {
  const rows: ComposeDraftBlockSpec[][] = [];

  for (let index = 0; index < specs.length; index += 1) {
    const current = specs[index];
    const next = specs[index + 1];

    if (next && shouldPairIntoPresentationRow(current, next)) {
      rows.push(normalizeRowSpecs([current, next]));
      index += 1;
      continue;
    }

    rows.push(normalizeRowSpecs([current]));
  }

  return rows;
}

export function buildComposeDropInsertionPlan(
  target: ComposeListDropTarget,
  clips: Clip[],
  isPresentationDocument: boolean,
): ComposeDropPlanItem[] {
  if (clips.length === 0) {
    return [];
  }

  const specs = buildSmartComposeSpecsFromClips(clips);
  const rows = isPresentationDocument
    ? buildPresentationRowsFromSpecs(specs)
    : buildDocumentRowsFromSpecs(specs);

  if (rows.length === 0) {
    return [];
  }

  if (target.kind === 'row') {
    return rows.map((rowSpecs, index) => ({
      target: { kind: 'row' as const, rowIndex: target.rowIndex + index },
      specs: rowSpecs,
    }));
  }

  const [firstRow, ...restRows] = rows;
  return [
    {
      target,
      specs: firstRow,
    },
    ...restRows.map((rowSpecs, index) => ({
      target: { kind: 'row' as const, rowIndex: target.rowIndex + 1 + index },
      specs: rowSpecs,
    })),
  ];
}
