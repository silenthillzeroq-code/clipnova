// Unit tests for src/lib/composeExport.ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  blocksToMarkdown,
  blocksToPlainText,
  blocksToHtml,
  copyRichText,
} from '../../lib/composeExport';
import type { ComposeBlock } from '../../lib/types';

/** Minimal block factory */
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
    group_id: null,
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

// ==================== blocksToMarkdown ====================

describe('blocksToMarkdown', () => {
  it('empty blocks → empty string (or just title)', () => {
    expect(blocksToMarkdown([])).toBe('');
  });

  it('adds title as h1 when provided', () => {
    const md = blocksToMarkdown([], 'My Doc');
    expect(md).toContain('# My Doc');
  });

  it('text block → plain content', () => {
    const md = blocksToMarkdown([makeBlock({ content: 'Hello' })]);
    expect(md).toContain('Hello');
  });

  it('heading block → ## heading', () => {
    const md = blocksToMarkdown([
      makeBlock({ block_type: 'heading', content: 'Title' }),
    ]);
    expect(md).toContain('## Title');
  });

  it('code block → fenced code', () => {
    const md = blocksToMarkdown([
      makeBlock({ block_type: 'code', content: 'const x = 1;' }),
    ]);
    expect(md).toContain('```');
    expect(md).toContain('const x = 1;');
  });

  it('separator → ---', () => {
    const md = blocksToMarkdown([
      makeBlock({ block_type: 'separator', content: null }),
    ]);
    expect(md).toContain('---');
  });

  it('link block → markdown link', () => {
    const md = blocksToMarkdown([
      makeBlock({ block_type: 'link', content: 'https://example.com' }),
    ]);
    expect(md).toContain('[https://example.com](https://example.com)');
  });

  it('image block → markdown image', () => {
    const md = blocksToMarkdown([
      makeBlock({ block_type: 'image', content: 'data:image/png;base64,abc' }),
    ]);
    expect(md).toContain('![image]');
  });

  it('callout block → blockquote', () => {
    const md = blocksToMarkdown([
      makeBlock({ block_type: 'callout', content: 'Important!' }),
    ]);
    expect(md).toContain('> **Note:** Important!');
  });

  it('sorts blocks by Y position (rows), then X', () => {
    const blocks = [
      makeBlock({ id: 'b2', content: 'Second', y: 100, x: 0 }),
      makeBlock({ id: 'b1', content: 'First', y: 0, x: 0 }),
    ];
    const md = blocksToMarkdown(blocks);
    const firstIdx = md.indexOf('First');
    const secondIdx = md.indexOf('Second');
    expect(firstIdx).toBeLessThan(secondIdx);
  });

  it('null content → empty string', () => {
    const md = blocksToMarkdown([makeBlock({ content: null })]);
    // Should not throw, should produce something
    expect(md).toBeDefined();
  });
});

// ==================== blocksToPlainText ====================

describe('blocksToPlainText', () => {
  it('empty → empty', () => {
    expect(blocksToPlainText([])).toBe('');
  });

  it('adds title in UPPERCASE with underline', () => {
    const txt = blocksToPlainText([], 'My Doc');
    expect(txt).toContain('MY DOC');
    expect(txt).toContain('======');
  });

  it('separator → unicode line', () => {
    const txt = blocksToPlainText([
      makeBlock({ block_type: 'separator', content: null }),
    ]);
    expect(txt).toContain('────');
  });

  it('strips block types — outputs just content', () => {
    const txt = blocksToPlainText([
      makeBlock({ block_type: 'heading', content: 'Title' }),
      makeBlock({ block_type: 'text', content: 'Body', y: 100 }),
    ]);
    expect(txt).toContain('Title');
    expect(txt).toContain('Body');
    // Should NOT contain markdown syntax
    expect(txt).not.toContain('##');
  });
});

// ==================== blocksToHtml ====================

describe('blocksToHtml', () => {
  it('returns valid HTML document', () => {
    const html = blocksToHtml([makeBlock()]);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<html>');
    expect(html).toContain('</html>');
    expect(html).toContain('<body>');
    expect(html).toContain('</body>');
  });

  it('adds title as <h1>', () => {
    const html = blocksToHtml([], 'My Doc');
    expect(html).toContain('<h1>My Doc</h1>');
  });

  it('heading → <h2>', () => {
    const html = blocksToHtml([
      makeBlock({ block_type: 'heading', content: 'Title' }),
    ]);
    expect(html).toContain('<h2>Title</h2>');
  });

  it('code → <pre><code>', () => {
    const html = blocksToHtml([
      makeBlock({ block_type: 'code', content: 'x = 1' }),
    ]);
    expect(html).toContain('<pre><code>');
    expect(html).toContain('x = 1');
  });

  it('separator → <hr>', () => {
    const html = blocksToHtml([makeBlock({ block_type: 'separator' })]);
    expect(html).toContain('<hr>');
  });

  it('escapes HTML entities in content', () => {
    const html = blocksToHtml([
      makeBlock({ content: '<script>alert("xss")</script>' }),
    ]);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('callout → blockquote with Note', () => {
    const html = blocksToHtml([
      makeBlock({ block_type: 'callout', content: 'Warning!' }),
    ]);
    expect(html).toContain('<blockquote>');
    expect(html).toContain('<strong>Note:</strong>');
  });

  it('default title is "Document" when not provided', () => {
    const html = blocksToHtml([]);
    expect(html).toContain('<title>Document</title>');
  });

  it('link → <a> tag', () => {
    const html = blocksToHtml([
      makeBlock({ block_type: 'link', content: 'https://test.com' }),
    ]);
    expect(html).toContain('href="https://test.com"');
  });

  it('escapes title inside the <title> tag', () => {
    const html = blocksToHtml([], '<script>alert(1)</script>');
    expect(html).toContain('<title>&lt;script&gt;alert(1)&lt;/script&gt;</title>');
  });

  it('escapes quotes in link href attributes', () => {
    const html = blocksToHtml([
      makeBlock({ block_type: 'link', content: 'https://test.com" onclick="alert(1)' }),
    ]);
    expect(html).toContain('href="https://test.com&quot; onclick=&quot;alert(1)"');
    expect(html).not.toContain('onclick="alert(1)"');
  });
});

// ==================== Edge Cases ====================

describe('composeExport edge cases', () => {
  it('handles blocks with empty content strings', () => {
    const block = makeBlock({ content: '' });
    expect(blocksToMarkdown([block])).toBeDefined();
    expect(blocksToPlainText([block])).toBeDefined();
    expect(blocksToHtml([block])).toBeDefined();
  });

  it('handles unicode content (emoji + cyrillic)', () => {
    const content = '🎨 Привет мир! Їжак 🦔';
    const block = makeBlock({ content });
    expect(blocksToMarkdown([block])).toContain(content);
    expect(blocksToPlainText([block])).toContain(content);
    // HTML escaping doesn't affect unicode text
    expect(blocksToHtml([block])).toContain(content);
  });

  it('handles very long content (10000 chars)', () => {
    const content = 'a'.repeat(10000);
    const block = makeBlock({ content });
    const md = blocksToMarkdown([block]);
    expect(md.length).toBeGreaterThan(10000);
  });

  it('handles many blocks (100)', () => {
    const blocks = Array.from({ length: 100 }, (_, i) =>
      makeBlock({ id: `b${i}`, content: `Block ${i}`, y: i * 50 }),
    );
    const md = blocksToMarkdown(blocks);
    expect(md).toContain('Block 0');
    expect(md).toContain('Block 99');
  });

  it('copyRichText escapes unsafe link attributes before writing to clipboard', async () => {
    await copyRichText([
      makeBlock({ block_type: 'link', content: 'https://safe.test" onclick="alert(1)' }),
    ]);

    expect(navigator.clipboard.write).toHaveBeenCalledTimes(1);
    const payload = vi.mocked(navigator.clipboard.write).mock.calls[0][0] as unknown as Array<{ items: Record<string, Blob> }>;
    const html = await payload[0].items['text/html'].text();
    expect(html).toContain('href="https://safe.test&quot; onclick=&quot;alert(1)"');
    expect(html).not.toContain('onclick="alert(1)"');
  });
});
