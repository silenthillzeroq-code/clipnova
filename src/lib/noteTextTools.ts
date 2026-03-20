import type { Editor } from '@tiptap/react';
import { Fragment, type Mark, type Node as ProseMirrorNode } from '@tiptap/pm/model';

export type NoteTextScopeKind = 'selection' | 'note' | 'none';

export interface NoteTextScope {
  scope: NoteTextScopeKind;
  text: string;
  range: { from: number; to: number } | null;
}

interface TextReplacement {
  from: number;
  to: number;
  content: Fragment | null;
}

function buildReplacementContent(
  schema: Editor['state']['schema'],
  marks: readonly Mark[],
  before: string,
  transformed: string,
  after: string,
): Fragment | null {
  const nodes: ProseMirrorNode[] = [];

  if (before) {
    nodes.push(schema.text(before, marks));
  }

  if (transformed) {
    nodes.push(schema.text(transformed, marks));
  }

  if (after) {
    nodes.push(schema.text(after, marks));
  }

  return nodes.length > 0 ? Fragment.fromArray(nodes) : null;
}

async function collectReplacements(
  editor: Editor,
  transform: (text: string) => string | Promise<string>,
  range: NoteTextScope['range'],
): Promise<TextReplacement[]> {
  const replacements: TextReplacement[] = [];
  const { doc, schema } = editor.state;

  const textNodes: Array<{
    from: number;
    to: number;
    text: string;
    marks: readonly Mark[];
  }> = [];

  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    const from = pos;
    const to = pos + node.nodeSize;

    if (range && (to <= range.from || from >= range.to)) {
      return;
    }

    textNodes.push({
      from,
      to,
      text: node.text,
      marks: node.marks,
    });
  });

  for (const node of textNodes) {
    const segmentStart = range ? Math.max(range.from, node.from) - node.from : 0;
    const segmentEnd = range ? Math.min(range.to, node.to) - node.from : node.text.length;

    if (segmentStart === segmentEnd) {
      continue;
    }

    const originalSegment = node.text.slice(segmentStart, segmentEnd);
    const transformedSegment = await transform(originalSegment);

    if (transformedSegment === originalSegment) {
      continue;
    }

    replacements.push({
      from: node.from,
      to: node.to,
      content: buildReplacementContent(
        schema,
        node.marks,
        node.text.slice(0, segmentStart),
        transformedSegment,
        node.text.slice(segmentEnd),
      ),
    });
  }

  return replacements;
}

async function applyCollectedReplacements(
  editor: Editor,
  replacements: TextReplacement[],
): Promise<boolean> {
  if (replacements.length === 0) {
    return false;
  }

  const tr = editor.state.tr;

  for (let index = replacements.length - 1; index >= 0; index -= 1) {
    const replacement = replacements[index];
    if (replacement.content) {
      tr.replaceWith(replacement.from, replacement.to, replacement.content);
    } else {
      tr.delete(replacement.from, replacement.to);
    }
  }

  if (!tr.docChanged) {
    return false;
  }

  editor.view.dispatch(tr);
  editor.commands.focus();
  return true;
}

export function getNoteTextScope(editor: Editor): NoteTextScope {
  const { selection, doc } = editor.state;

  if (!selection.empty) {
    const text = doc.textBetween(selection.from, selection.to, '\n\n', '\n\n');
    return {
      scope: text.trim() ? 'selection' : 'none',
      text,
      range: { from: selection.from, to: selection.to },
    };
  }

  const text = doc.textBetween(0, doc.content.size, '\n\n', '\n\n');
  return {
    scope: text.trim() ? 'note' : 'none',
    text,
    range: null,
  };
}

export async function applyNoteTextTransform(
  editor: Editor,
  transform: (text: string) => string | Promise<string>,
  range: NoteTextScope['range'],
): Promise<boolean> {
  const replacements = await collectReplacements(editor, transform, range);
  return applyCollectedReplacements(editor, replacements);
}

export function autoFormatNoteText(text: string): string {
  let result = text;
  result = result.replace(/\u00a0/g, ' ');
  result = result.replace(/([.,;:!?])([A-Za-zА-Яа-яЁёІіЇїЄєҐґ])/g, '$1 $2');
  result = result.replace(/ {2,}/g, ' ');
  result = result.replace(/([.!?]\s+)([a-zа-яёіїєґ])/g, (_, punct, letter: string) => punct + letter.toUpperCase());

  if (result.length > 0 && /[a-zа-яёіїєґ]/.test(result[0])) {
    result = result[0].toUpperCase() + result.slice(1);
  }

  result = result.replace(/[ \t]+$/gm, '');
  return result;
}

export function cleanNoteText(text: string): string {
  let result = text;
  result = result.replace(/[\u200B-\u200D\uFEFF]/g, '');
  result = result.replace(/\u00a0/g, ' ');
  result = result.replace(/[ \t]+\n/g, '\n');
  result = result.replace(/\n[ \t]+/g, '\n');
  result = result.replace(/\n{3,}/g, '\n\n');
  result = result.replace(/[ \t]{2,}/g, ' ');
  return result.trim();
}
