import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  blocksToHtml,
  blocksToMarkdown,
  blocksToPlainText,
  copyRichText,
  presentationSlidesToHtmlHandout,
  presentationSlidesToMarkdownHandout,
  presentationSlidesToPlainTextNotes,
} from '../../lib/composeExport';
import type { ComposeBlock } from '../../lib/types';

function makeBlock(overrides: Partial<ComposeBlock> = {}): ComposeBlock {
  return {
    id: 'b1',
    document_id: 'doc1',
    block_type: 'text',
    content: 'Hello world',
    meta: null,
    x: 0,
    y: 0,
    width: 220,
    height: 120,
    sort_order: 0,
    source_clip_id: null,
    pinned_clip_ids: null,
    created_at: '2025-01-01T00:00:00Z',
    updated_at: '2025-01-01T00:00:00Z',
    ...overrides,
  };
}

beforeEach(() => {
  vi.mocked(navigator.clipboard.write).mockClear();
});

describe('blocksToMarkdown', () => {
  it('returns an empty string for empty blocks', () => {
    expect(blocksToMarkdown([])).toBe('');
  });

  it('adds the title as a top heading when present', () => {
    expect(blocksToMarkdown([], 'My Doc')).toContain('# My Doc');
  });

  it('formats supported block types', () => {
    expect(blocksToMarkdown([makeBlock({ content: 'Hello' })])).toContain('Hello');
    expect(
      blocksToMarkdown([makeBlock({ block_type: 'heading', content: 'Title' })]),
    ).toContain('## Title');
    expect(
      blocksToMarkdown([makeBlock({ block_type: 'code', content: 'const x = 1;' })]),
    ).toContain('```');
    expect(
      blocksToMarkdown([makeBlock({ block_type: 'separator', content: null })]),
    ).toContain('---');
    expect(
      blocksToMarkdown([makeBlock({ block_type: 'link', content: 'https://example.com' })]),
    ).toContain('[https://example.com](https://example.com)');
    expect(
      blocksToMarkdown([makeBlock({ block_type: 'image', content: 'data:image/png;base64,abc' })]),
    ).toContain('![image]');
    expect(
      blocksToMarkdown([makeBlock({ block_type: 'callout', content: 'Important!' })]),
    ).toContain('> **Note:** Important!');
  });

  it('sorts content in visual list order', () => {
    const markdown = blocksToMarkdown([
      makeBlock({ id: 'b2', content: 'Later', x: 3200, y: 7000, sort_order: 7 }),
      makeBlock({ id: 'b1', content: 'Earlier', x: 100, y: 1000, sort_order: 2 }),
    ]);

    expect(markdown.indexOf('Earlier')).toBeLessThan(markdown.indexOf('Later'));
  });

  it('handles null content safely', () => {
    expect(blocksToMarkdown([makeBlock({ content: null })])).toBeDefined();
  });

  it('exports media blocks with image, caption, and note', () => {
    const markdown = blocksToMarkdown([
      makeBlock({
        block_type: 'media',
        content: '<p>Speaker notes</p>',
        meta: JSON.stringify({
          caption: 'Launch overview',
          imageContent: 'data:image/png;base64,preview-media',
        }),
      }),
    ]);

    expect(markdown).toContain('![image](data:image/png;base64,preview-media)');
    expect(markdown).toContain('_Launch overview_');
    expect(markdown).toContain('Speaker notes');
  });
});

describe('blocksToPlainText', () => {
  it('returns an empty string for empty content', () => {
    expect(blocksToPlainText([])).toBe('');
  });

  it('adds the title in uppercase with an underline', () => {
    const text = blocksToPlainText([], 'My Doc');
    expect(text).toContain('MY DOC');
    expect(text).toContain('======');
  });

  it('renders separators as ASCII dividers', () => {
    const text = blocksToPlainText([
      makeBlock({ block_type: 'separator', content: null }),
    ]);
    expect(text).toContain('----------------');
  });

  it('outputs just block content without markdown syntax', () => {
    const text = blocksToPlainText([
      makeBlock({ block_type: 'heading', content: 'Title' }),
      makeBlock({ block_type: 'text', content: 'Body', y: 100 }),
    ]);

    expect(text).toContain('Title');
    expect(text).toContain('Body');
    expect(text).not.toContain('##');
  });

  it('exports media blocks as readable plain text', () => {
    const text = blocksToPlainText([
      makeBlock({
        block_type: 'media',
        content: '<p>Speaker notes</p>',
        meta: JSON.stringify({
          caption: 'Launch overview',
          imageContent: 'data:image/png;base64,preview-media',
        }),
      }),
    ]);

    expect(text).toContain('[IMAGE]');
    expect(text).toContain('Launch overview');
    expect(text).toContain('Speaker notes');
  });
});

describe('blocksToHtml', () => {
  it('returns a valid HTML document shell', () => {
    const html = blocksToHtml([makeBlock()]);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<html>');
    expect(html).toContain('</html>');
    expect(html).toContain('<body>');
    expect(html).toContain('</body>');
  });

  it('formats HTML block variants', () => {
    expect(blocksToHtml([], 'My Doc')).toContain('<h1>My Doc</h1>');
    expect(
      blocksToHtml([makeBlock({ block_type: 'heading', content: 'Title' })]),
    ).toContain('<h2>Title</h2>');
    expect(
      blocksToHtml([makeBlock({ block_type: 'code', content: 'x = 1' })]),
    ).toContain('<pre><code>x = 1</code></pre>');
    expect(
      blocksToHtml([makeBlock({ block_type: 'separator' })]),
    ).toContain('<hr>');
    expect(
      blocksToHtml([makeBlock({ block_type: 'callout', content: 'Warning!' })]),
    ).toContain('<blockquote><strong>Note:</strong> Warning!</blockquote>');
    expect(
      blocksToHtml([makeBlock({ block_type: 'link', content: 'https://test.com' })]),
    ).toContain('href="https://test.com"');
  });

  it('escapes unsafe HTML content and titles', () => {
    const html = blocksToHtml([
      makeBlock({ content: '<script>alert("xss")</script>' }),
    ]);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');

    const titled = blocksToHtml([], '<script>alert(1)</script>');
    expect(titled).toContain('<title>&lt;script&gt;alert(1)&lt;/script&gt;</title>');
  });

  it('sanitizes dangerous link attributes', () => {
    const html = blocksToHtml([
      makeBlock({ block_type: 'link', content: 'https://test.com" onclick="alert(1)' }),
    ]);

    expect(html).toContain('href="https://test.com&quot; onclick=&quot;alert(1)"');
    expect(html).not.toContain('onclick="alert(1)"');
  });

  it('uses Document as the default title', () => {
    expect(blocksToHtml([])).toContain('<title>Document</title>');
  });

  it('exports media blocks as figure + note html', () => {
    const html = blocksToHtml([
      makeBlock({
        block_type: 'media',
        content: '<p>Speaker notes</p>',
        meta: JSON.stringify({
          caption: 'Launch overview',
          imageContent: 'data:image/png;base64,preview-media',
        }),
      }),
    ]);

    expect(html).toContain('<figure>');
    expect(html).toContain('<figcaption>Launch overview</figcaption>');
    expect(html).toContain('Speaker notes');
  });
});

describe('composeExport edge cases', () => {
  it('handles empty strings, unicode, and long content', () => {
    expect(blocksToMarkdown([makeBlock({ content: '' })])).toBeDefined();
    expect(blocksToPlainText([makeBlock({ content: '' })])).toBeDefined();
    expect(blocksToHtml([makeBlock({ content: '' })])).toBeDefined();

    const unicode = 'Привет мир';
    expect(blocksToMarkdown([makeBlock({ content: unicode })])).toContain(unicode);
    expect(blocksToPlainText([makeBlock({ content: unicode })])).toContain(unicode);
    expect(blocksToHtml([makeBlock({ content: unicode })])).toContain(unicode);

    const longText = 'a'.repeat(10000);
    expect(blocksToMarkdown([makeBlock({ content: longText })]).length).toBeGreaterThan(10000);
  });

  it('handles many blocks', () => {
    const blocks = Array.from({ length: 100 }, (_, index) =>
      makeBlock({ id: `b${index}`, content: `Block ${index}`, y: index * 50 }),
    );
    const markdown = blocksToMarkdown(blocks);
    expect(markdown).toContain('Block 0');
    expect(markdown).toContain('Block 99');
  });

  it('copyRichText escapes unsafe link attributes before writing to the clipboard', async () => {
    await copyRichText([
      makeBlock({ block_type: 'link', content: 'https://safe.test" onclick="alert(1)' }),
    ]);

    expect(navigator.clipboard.write).toHaveBeenCalledTimes(1);
    const payload = vi.mocked(navigator.clipboard.write).mock.calls[0][0] as unknown as Array<{
      items: Record<string, Blob>;
    }>;
    const html = await payload[0].items['text/html'].text();
    expect(html).toContain('href="https://safe.test&quot; onclick=&quot;alert(1)"');
    expect(html).not.toContain('onclick="alert(1)"');
  });
});

describe('presentation slide exports', () => {
  it('exports presenter notes as plain text by slide', () => {
    const text = presentationSlidesToPlainTextNotes([
      makeBlock({
        id: 'slide-1-heading',
        block_type: 'heading',
        content: 'Launch',
        meta: JSON.stringify({ presentationNotes: 'Mention the rollout order.' }),
        x: 0,
        y: 0,
      }),
      makeBlock({
        id: 'slide-1-body',
        block_type: 'text',
        content: 'Body copy',
        x: 1000,
        y: 0,
        sort_order: 1,
      }),
      makeBlock({
        id: 'slide-2-body',
        block_type: 'text',
        content: 'Second slide',
        x: 0,
        y: 1000,
        sort_order: 2,
      }),
    ], 'Deck');

    expect(text).toContain('DECK');
    expect(text).toContain('SLIDE 1');
    expect(text).toContain('Mention the rollout order.');
    expect(text).toContain('No presenter notes.');
  });

  it('exports a markdown handout with slide content and presenter notes', () => {
    const markdown = presentationSlidesToMarkdownHandout([
      makeBlock({
        id: 'slide-1-heading',
        block_type: 'heading',
        content: 'Launch',
        meta: JSON.stringify({ presentationNotes: 'Start with the customer pain.' }),
        x: 0,
        y: 0,
      }),
      makeBlock({
        id: 'slide-1-media',
        block_type: 'media',
        content: '<p>Visible caption note</p>',
        meta: JSON.stringify({
          caption: 'Workflow',
          imageContent: 'data:image/png;base64,slide-preview',
        }),
        x: 1000,
        y: 0,
        sort_order: 1,
      }),
    ], 'Deck');

    expect(markdown).toContain('## Slide 1');
    expect(markdown).toContain('### Slide Content');
    expect(markdown).toContain('![image](data:image/png;base64,slide-preview)');
    expect(markdown).toContain('### Presenter Notes');
    expect(markdown).toContain('Start with the customer pain.');
  });

  it('exports an html handout with dedicated presenter notes sections', () => {
    const html = presentationSlidesToHtmlHandout([
      makeBlock({
        id: 'slide-1-heading',
        block_type: 'heading',
        content: 'Launch',
        meta: JSON.stringify({ presentationNotes: 'Close with the adoption metric.' }),
        x: 0,
        y: 0,
      }),
    ], 'Deck');

    expect(html).toContain('compose-handout-slide');
    expect(html).toContain('<h3>Presenter Notes</h3>');
    expect(html).toContain('Close with the adoption metric.');
  });

  it('keeps themed slide layout in html handouts and excludes footnote-only blocks', () => {
    const html = presentationSlidesToHtmlHandout([
      makeBlock({
        id: 'slide-1-title',
        block_type: 'heading',
        content: 'Launch plan',
        x: 0,
        y: 0,
        width: 640,
      }),
      makeBlock({
        id: 'slide-1-body',
        block_type: 'text',
        content: 'Primary body copy',
        x: 1000,
        y: 0,
        width: 320,
      }),
      makeBlock({
        id: 'slide-1-footnote',
        block_type: 'text',
        content: 'Footnote details should stay out of slides',
        meta: JSON.stringify({ footnote: true }),
        x: 2000,
        y: 0,
        width: 220,
      }),
    ], 'Deck', undefined, { themeId: 'sepia' });

    expect(html).toContain('class="compose-handout"');
    expect(html).toContain('#F4ECD8');
    expect(html).toContain('flex-basis:66.67%');
    expect(html).not.toContain('Footnote details should stay out of slides');
  });
});
