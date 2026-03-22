import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  blocksToHtml,
  blocksToMarkdown,
  blocksToPlainText,
  copyRichText,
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
