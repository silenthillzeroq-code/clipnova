import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

export interface ProseMirrorTextMatch {
  from: number;
  to: number;
  text: string;
}

function normalizeQuery(query: string): string {
  return query.toLocaleLowerCase();
}

export function findTextMatches(doc: ProseMirrorNode, query: string): ProseMirrorTextMatch[] {
  const normalizedQuery = normalizeQuery(query);
  if (!normalizedQuery) return [];

  const matches: ProseMirrorTextMatch[] = [];

  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;

    const text = node.text;
    const normalizedText = normalizeQuery(text);
    let searchFrom = 0;

    while (searchFrom < normalizedText.length) {
      const matchIndex = normalizedText.indexOf(normalizedQuery, searchFrom);
      if (matchIndex === -1) break;

      matches.push({
        from: pos + matchIndex,
        to: pos + matchIndex + query.length,
        text: text.slice(matchIndex, matchIndex + query.length),
      });

      searchFrom = matchIndex + Math.max(1, normalizedQuery.length);
    }
  });

  return matches;
}

export function findNextTextMatch(
  doc: ProseMirrorNode,
  query: string,
  from: number,
): ProseMirrorTextMatch | null {
  const matches = findTextMatches(doc, query);
  if (matches.length === 0) return null;

  return matches.find((match) => match.from >= from) ?? matches[0];
}
