import { describe, expect, it } from 'vitest';

import {
  buildPlainSelectionNoteHtml,
  buildSelectionSourceText,
  parseAiDocumentToComposeBlocks,
  renderAiTextToNoteHtml,
} from '../../lib/selectionWorkflow';
import type { Clip } from '../../lib/types';

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'clip-1',
    content: 'Hello world',
    content_type: 'text',
    content_hash: 'hash-1',
    created_at: '2025-01-01T12:00:00Z',
    updated_at: '2025-01-01T12:00:00Z',
    pinned: false,
    favorited: false,
    privacy_flag: false,
    deleted: false,
    source_app: null,
    source_url: null,
    source_title: null,
    ai_category: null,
    ai_summary: null,
    code_language: null,
    file_name: null,
    file_size: null,
    favicon: null,
    og_image: null,
    og_description: null,
    page_language: null,
    via_extension: false,
    tags: [],
    source_file_name: null,
    source_file_path: null,
    source_file_kind: null,
    source_file_meta: null,
    source_project_name: null,
    source_project_path: null,
    ...overrides,
  };
}

describe('selectionWorkflow helpers', () => {
  it('builds safe plain note HTML from mixed clips', () => {
    const html = buildPlainSelectionNoteHtml([
      makeClip({ content: '<script>alert(1)</script>' }),
      makeClip({ id: 'clip-2', content_type: 'link', content: 'javascript:alert(1)' }),
      makeClip({ id: 'clip-3', content_type: 'image' }),
    ], {
      imagePlaceholder: (clip) => `Image ${clip.id}`,
    });

    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('href="javascript:alert(1)"');
    expect(html).toContain('<p>javascript:alert(1)</p>');
    expect(html).toContain('<p>Image clip-3</p>');
  });

  it('renders AI text into safe note HTML with headings, lists, links, and code', () => {
    const html = renderAiTextToNoteHtml([
      '# Title',
      '',
      '- First item',
      '- Second item',
      '',
      '[Docs](https://example.com)',
      '',
      '```ts',
      'const value = "<unsafe>";',
      '```',
    ].join('\n'));

    expect(html).toContain('<h1>Title</h1>');
    expect(html).toContain('<ul><li>First item</li><li>Second item</li></ul>');
    expect(html).toContain('<a href="https://example.com">Docs</a>');
    expect(html).toContain('&lt;unsafe&gt;');
    expect(html).not.toContain('<unsafe>');
  });

  it('parses AI document text into compose-friendly draft blocks', () => {
    const blocks = parseAiDocumentToComposeBlocks([
      '# Title',
      '',
      'Paragraph text',
      '',
      '| Name | Value |',
      '| --- | --- |',
      '| A | 1 |',
      '',
      '```json',
      '{\"ok\": true}',
      '```',
      '',
      '---',
    ].join('\n'));

    expect(blocks).toEqual([
      { blockType: 'heading', content: '# Title' },
      { blockType: 'text', content: 'Paragraph text' },
      { blockType: 'table', content: 'Name\tValue\nA\t1' },
      { blockType: 'code', content: '{"ok": true}' },
      { blockType: 'separator', content: '' },
    ]);
  });

  it('builds AI selection source text with clip metadata', () => {
    const text = buildSelectionSourceText([
      makeClip({
        id: 'clip-1',
        content: 'First',
        source_app: 'VS Code',
        source_url: 'https://example.com',
        ai_summary: 'Summary one',
      }),
      makeClip({
        id: 'clip-2',
        content_type: 'image',
        content: '',
      }),
    ]);

    expect(text).toContain('Clip 1');
    expect(text).toContain('App: VS Code');
    expect(text).toContain('URL: https://example.com');
    expect(text).toContain('AI Summary: Summary one');
    expect(text).toContain('[Image clip clip-2]');
  });
});
