import { describe, it, expect } from 'vitest';
import { isMarkdown, renderMarkdown, highlightCode } from '../lib/markdown';

// =============================================================
// Markdown Edge Cases & Stress
// =============================================================
describe('renderMarkdown — Edge Cases', () => {
    it('handles nested bold and italic', () => {
        const result = renderMarkdown('***bold italic***');
        expect(result).toContain('<strong><em>bold italic</em></strong>');
    });

    it('handles multiple paragraphs', () => {
        const result = renderMarkdown('Paragraph 1\n\nParagraph 2');
        expect(result).toContain('Paragraph 1');
        expect(result).toContain('Paragraph 2');
    });

    it('handles code block with language', () => {
        const md = '```python\ndef hello():\n    print("hi")\n```';
        const result = renderMarkdown(md);
        expect(result).toContain('language-python');
    });

    it('handles code block without language', () => {
        const md = '```\nplain code\n```';
        const result = renderMarkdown(md);
        expect(result).toContain('<pre class="md-code-block">');
    });

    it('handles multiple inline code', () => {
        const result = renderMarkdown('Use `foo` and `bar`');
        const matches = result.match(/md-inline-code/g);
        expect(matches).toHaveLength(2);
    });

    it('handles mixed content correctly', () => {
        const md = `# Title
**Bold** and *italic*
- List item
> Quote
\`code\``;
        const result = renderMarkdown(md);
        expect(result).toContain('<h1');
        expect(result).toContain('<strong>');
        expect(result).toContain('<em>');
        expect(result).toContain('<li');
        expect(result).toContain('<blockquote');
        expect(result).toContain('<code');
    });
});

describe('renderMarkdown — Stress', () => {
    it('handles 10KB markdown document', () => {
        const lines = Array.from({ length: 200 }, (_, i) =>
            `## Heading ${i}\n**Bold ${i}** and *italic ${i}*\n- Item ${i}\n\`code ${i}\``
        );
        const bigDoc = lines.join('\n\n');
        const t0 = performance.now();
        const result = renderMarkdown(bigDoc);
        const ms = performance.now() - t0;

        expect(result).toContain('Heading 199');
        expect(ms).toBeLessThan(1000);
        console.log(`  ⏱ 200-section markdown rendered in ${ms.toFixed(0)}ms`);
    });

    it('handles 100KB plain text (no markdown)', () => {
        const big = 'x'.repeat(100_000);
        const t0 = performance.now();
        const result = renderMarkdown(big);
        const ms = performance.now() - t0;

        expect(result.length).toBeGreaterThan(100_000);
        expect(ms).toBeLessThan(500);
        console.log(`  ⏱ 100KB plain text rendered in ${ms.toFixed(0)}ms`);
    });
});

describe('highlightCode — Stress & Edge Cases', () => {
    it('handles 50KB code', () => {
        const code = Array.from({ length: 1000 }, (_, i) =>
            `const x${i} = ${i}; // comment ${i}`
        ).join('\n');
        const t0 = performance.now();
        const result = highlightCode(code);
        const ms = performance.now() - t0;

        expect(result).toContain('syntax-keyword');
        expect(result).toContain('syntax-number');
        expect(ms).toBeLessThan(2000);
        console.log(`  ⏱ 1000-line code highlighted in ${ms.toFixed(0)}ms`);
    });

    it('does not double-wrap keywords inside existing spans', () => {
        const code = 'const class = "test"';
        const result = highlightCode(code);
        // class should only appear once as a keyword span, not inside other spans' attributes
        expect(result).not.toContain('<span <span');
    });

    it('handles code with HTML entities', () => {
        const code = 'if (a < b && c > d) { return true; }';
        const result = highlightCode(code);
        // Original < and > should be escaped
        expect(result).toContain('&lt;');
        expect(result).toContain('&gt;');
        expect(result).toContain('syntax-keyword');
    });

    it('handles multiline comments', () => {
        const code = '/* this is\na multiline\ncomment */\nconst x = 1;';
        const result = highlightCode(code);
        expect(result).toContain('syntax-comment');
        expect(result).toContain('syntax-keyword');
    });

    it('handles CSS code', () => {
        const code = 'background-color: red;\nfont-size: 16px;';
        const result = highlightCode(code);
        expect(result).toContain('syntax-attr');
    });

    it('handles mixed strings and keywords', () => {
        const result = highlightCode(`const name = "hello world";`);
        expect(result).toContain('syntax-keyword'); // const
        expect(result).toContain('syntax-string');  // "hello world"
    });
});

describe('isMarkdown — Stress', () => {
    it('handles 100KB of text quickly', () => {
        const bigText = Array.from({ length: 10000 }, (_, i) =>
            `Line ${i}: some regular text without markdown`
        ).join('\n');
        const t0 = performance.now();
        const result = isMarkdown(bigText);
        const ms = performance.now() - t0;

        expect(result).toBe(false);
        expect(ms).toBeLessThan(500);
        console.log(`  ⏱ isMarkdown on 100KB text in ${ms.toFixed(1)}ms`);
    });
});
