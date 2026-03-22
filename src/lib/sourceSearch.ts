import type { Clip } from './types';
import { buildSourceFileContext, canShowSourceFileChip, type SourceFileContext } from './sourceContext';

export interface ParsedSourceSearchQuery {
  sourceTerm: string | null;
  textTerm: string;
  isSourceSearch: boolean;
}

export interface SourceFileGroup {
  key: string;
  label: string;
  path: string | null;
  context: SourceFileContext | null;
  clips: Clip[];
  isFallback: boolean;
}

const SOURCE_SEARCH_RE = /\bfile:(?:"([^"]+)"|(\S+))/i;

export function parseSourceSearchQuery(query: string): ParsedSourceSearchQuery {
  const trimmed = query.trim();
  if (!trimmed) {
    return { sourceTerm: null, textTerm: '', isSourceSearch: false };
  }

  const match = SOURCE_SEARCH_RE.exec(trimmed);
  if (!match) {
    return { sourceTerm: null, textTerm: trimmed, isSourceSearch: false };
  }

  const sourceTerm = (match[1] ?? match[2] ?? '').trim();
  const withoutSource = `${trimmed.slice(0, match.index)} ${trimmed.slice(match.index + match[0].length)}`
    .trim()
    .replace(/\s+/g, ' ');

  return {
    sourceTerm: sourceTerm || null,
    textTerm: withoutSource,
    isSourceSearch: Boolean(sourceTerm),
  };
}

export function getSourceSortValue(clip: Clip): string {
  if (!canShowSourceFileChip(clip)) {
    return '\uffff';
  }

  const context = buildSourceFileContext(clip);
  if (!context) {
    return '\uffff';
  }

  const fileName = context.fileName.trim().toLowerCase();
  const filePath = context.filePath?.trim().toLowerCase() ?? '';
  return `${fileName}\u0000${filePath}`;
}

export function buildSourceFileGroups(
  clips: Clip[],
  fallbackLabel: string,
): SourceFileGroup[] {
  const groups: SourceFileGroup[] = [];
  const byKey = new Map<string, SourceFileGroup>();

  for (const clip of clips) {
    const context = canShowSourceFileChip(clip) ? buildSourceFileContext(clip) : null;
    const key = context?.key ?? '__no_source_file__';

    if (!byKey.has(key)) {
      const group: SourceFileGroup = {
        key,
        label: context?.fileName ?? fallbackLabel,
        path: context?.filePath ?? null,
        context,
        clips: [],
        isFallback: !context,
      };
      byKey.set(key, group);
      groups.push(group);
    }

    byKey.get(key)?.clips.push(clip);
  }

  return groups;
}
