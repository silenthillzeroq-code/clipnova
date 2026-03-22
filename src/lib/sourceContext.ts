import { invoke } from '@tauri-apps/api/core';

import type { Clip, SourceFileActionProbe } from './types';

export type SourceConfidence = 'high' | 'medium' | 'low';
export type SourceMethod = 'title_parse' | 'clipboard_meta' | 'uia';

export interface SourceFileMeta {
  confidence: SourceConfidence | null;
  method: SourceMethod | null;
}

export interface SourceFileContext {
  key: string;
  fileName: string;
  filePath: string | null;
  kind: string | null;
  meta: SourceFileMeta;
}

export function parseSourceFileMeta(raw: string | null): SourceFileMeta {
  if (!raw) {
    return { confidence: null, method: null };
  }

  try {
    const parsed = JSON.parse(raw) as Partial<SourceFileMeta>;
    return {
      confidence: parsed.confidence ?? null,
      method: parsed.method ?? null,
    };
  } catch {
    return { confidence: null, method: null };
  }
}

export function buildSourceFileContext(clip: Clip): SourceFileContext | null {
  if (!clip.source_file_name) {
    return null;
  }

  const key = clip.source_file_path
    ? `path:${clip.source_file_path}`
    : `name:${clip.source_file_name}`;

  return {
    key,
    fileName: clip.source_file_name,
    filePath: clip.source_file_path,
    kind: clip.source_file_kind,
    meta: parseSourceFileMeta(clip.source_file_meta),
  };
}

export function canShowSourceFileChip(clip: Clip): boolean {
  const context = buildSourceFileContext(clip);
  return Boolean(context && context.kind !== 'unsaved' && context.meta.confidence !== 'low');
}

export function buildFallbackSourceFileActions(
  context: SourceFileContext | null,
): SourceFileActionProbe {
  return {
    has_path: Boolean(context?.filePath),
    exists: false,
    can_copy_path: Boolean(context?.filePath),
    can_reveal_in_explorer: false,
    can_open_file: false,
  };
}

export async function probeSourceFileActions(
  context: SourceFileContext | null,
): Promise<SourceFileActionProbe> {
  return invoke<SourceFileActionProbe>('probe_source_file_actions', {
    filePath: context?.filePath ?? null,
    kind: context?.kind ?? null,
  });
}
