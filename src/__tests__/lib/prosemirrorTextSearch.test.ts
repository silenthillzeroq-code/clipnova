import { describe, expect, it } from 'vitest';
import { Schema } from '@tiptap/pm/model';

import { findNextTextMatch, findTextMatches } from '../../lib/prosemirrorTextSearch';

const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: {
      content: 'text*',
      group: 'block',
      toDOM: () => ['p', 0],
    },
    text: { group: 'inline' },
  },
});

function createDoc(...paragraphs: string[]) {
  return schema.node(
    'doc',
    null,
    paragraphs.map((text) => schema.node('paragraph', null, text ? [schema.text(text)] : [])),
  );
}

describe('prosemirrorTextSearch', () => {
  it('finds text matches case-insensitively across paragraphs', () => {
    const doc = createDoc('Hello world', 'second hello');
    const matches = findTextMatches(doc, 'hello');

    expect(matches).toHaveLength(2);
    expect(doc.textBetween(matches[0].from, matches[0].to)).toBe('Hello');
    expect(doc.textBetween(matches[1].from, matches[1].to)).toBe('hello');
  });

  it('findNextTextMatch advances from the current selection and wraps', () => {
    const doc = createDoc('alpha beta alpha');
    const matches = findTextMatches(doc, 'alpha');

    const next = findNextTextMatch(doc, 'alpha', matches[0].to);
    const wrapped = findNextTextMatch(doc, 'alpha', matches[1].to + 1);

    expect(next).not.toBeNull();
    expect(wrapped).not.toBeNull();
    expect(next?.from).toBe(matches[1].from);
    expect(wrapped?.from).toBe(matches[0].from);
  });

  it('returns no matches for an empty query', () => {
    const doc = createDoc('anything');
    expect(findTextMatches(doc, '')).toEqual([]);
    expect(findNextTextMatch(doc, '', 1)).toBeNull();
  });
});
