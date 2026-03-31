import type { Clip } from './types';

export interface HighlightSnippetPart {
  text: string;
  highlighted: boolean;
}

export interface ClipHighlightedSnippetResult {
  parts: HighlightSnippetPart[] | null;
  fromOcr: boolean;
}

export function buildHighlightedSnippet(
  content: string,
  query: string,
  contextChars = 40,
): HighlightSnippetPart[] | null {
  const normalizedQuery = query.trim();
  if (!normalizedQuery) return null;

  const lowerContent = content.toLocaleLowerCase();
  const lowerQuery = normalizedQuery.toLocaleLowerCase();
  const matchIndex = lowerContent.indexOf(lowerQuery);

  if (matchIndex === -1) return null;

  const matchEnd = matchIndex + normalizedQuery.length;
  const start = Math.max(0, matchIndex - contextChars);
  const end = Math.min(content.length, matchEnd + contextChars);
  const parts: HighlightSnippetPart[] = [];

  if (start > 0) {
    parts.push({ text: '…', highlighted: false });
  }

  const before = content.slice(start, matchIndex);
  const matched = content.slice(matchIndex, matchEnd);
  const after = content.slice(matchEnd, end);

  if (before) {
    parts.push({ text: before, highlighted: false });
  }

  if (matched) {
    parts.push({ text: matched, highlighted: true });
  }

  if (after) {
    parts.push({ text: after, highlighted: false });
  }

  if (end < content.length) {
    parts.push({ text: '…', highlighted: false });
  }

  return parts;
}

export function buildClipHighlightedSnippet(
  clip: Pick<Clip, 'content' | 'ocr_text'>,
  query: string,
  contextChars = 40,
): ClipHighlightedSnippetResult {
  const contentMatch = buildHighlightedSnippet(clip.content, query, contextChars);
  if (contentMatch) {
    return { parts: contentMatch, fromOcr: false };
  }

  const ocrMatch = clip.ocr_text
    ? buildHighlightedSnippet(clip.ocr_text, query, contextChars)
    : null;

  return {
    parts: ocrMatch,
    fromOcr: ocrMatch !== null,
  };
}
