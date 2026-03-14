import { describe, it, expect } from 'vitest';
import { isMarkdown, renderMarkdown, highlightCode } from '../lib/markdown';

// =============================================================
// isMarkdown — detects markdown content
// =============================================================
describe('isMarkdown', () => {
    it('returns false for plain text', () => {
        expect(isMarkdown('Hello world, this is plain text.')).toBe(false);
    });

    it('returns false for single markdown marker', () => {
        // Needs at least 2 markers
        expect(isMarkdown('# Just a heading')).toBe(false);
    });

    it('returns true for text with heading + bold', () => {
        expect(isMarkdown('# Title\n**bold text**')).toBe(true);
    });

    it('returns true for text with list + code', () => {
        expect(isMarkdown('- item 1\n`const x = 1`')).toBe(true);
    });

    it('returns true for code block + link', () => {
        expect(isMarkdown('```js\nconsole.log("hi")\n```\n[link](http://test.com)')).toBe(true);
    });

    it('returns true for blockquote + italic', () => {
        expect(isMarkdown('> A quote\n*italic text*')).toBe(true);
    });

    it('returns false for empty string', () => {
        expect(isMarkdown('')).toBe(false);
    });

    it('returns true for ordered list + heading', () => {
        expect(isMarkdown('# Title\n1. First item\n2. Second item')).toBe(true);
    });
});

// =============================================================
// renderMarkdown — converts markdown to HTML
// =============================================================
describe('renderMarkdown', () => {
    it('renders headings h1-h6', () => {
        expect(renderMarkdown('# H1')).toContain('<h1 class="md-heading">H1</h1>');
        expect(renderMarkdown('## H2')).toContain('<h2 class="md-heading">H2</h2>');
        expect(renderMarkdown('### H3')).toContain('<h3 class="md-heading">H3</h3>');
        expect(renderMarkdown('#### H4')).toContain('<h4 class="md-heading">H4</h4>');
        expect(renderMarkdown('##### H5')).toContain('<h5 class="md-heading">H5</h5>');
        expect(renderMarkdown('###### H6')).toContain('<h6 class="md-heading">H6</h6>');
    });

    it('renders bold text', () => {
        expect(renderMarkdown('**bold**')).toContain('<strong>bold</strong>');
    });

    it('renders italic text', () => {
        expect(renderMarkdown('*italic*')).toContain('<em>italic</em>');
    });

    it('renders bold+italic', () => {
        const result = renderMarkdown('***both***');
        expect(result).toContain('<strong><em>both</em></strong>');
    });

    it('renders inline code', () => {
        expect(renderMarkdown('`const x = 1`')).toContain('<code class="md-inline-code">const x = 1</code>');
    });

    it('renders code blocks', () => {
        const md = '```js\nconsole.log("hello")\n```';
        const result = renderMarkdown(md);
        expect(result).toContain('<pre class="md-code-block">');
        expect(result).toContain('class="language-js"');
    });

    it('renders links with data-href', () => {
        const result = renderMarkdown('[Google](https://google.com)');
        expect(result).toContain('data-href="https://google.com"');
        expect(result).toContain('>Google</a>');
    });

    it('renders blockquotes', () => {
        const result = renderMarkdown('> A quote');
        expect(result).toContain('<blockquote class="md-blockquote">A quote</blockquote>');
    });

    it('renders horizontal rules', () => {
        expect(renderMarkdown('---')).toContain('<hr class="md-hr" />');
    });

    it('renders unordered list items', () => {
        expect(renderMarkdown('- Item 1')).toContain('<li class="md-li">Item 1</li>');
        expect(renderMarkdown('* Item 2')).toContain('<li class="md-li">Item 2</li>');
    });

    it('escapes HTML in content (XSS prevention)', () => {
        const result = renderMarkdown('<script>alert("xss")</script>');
        expect(result).not.toContain('<script>');
        expect(result).toContain('&lt;script&gt;');
    });

    it('handles empty string', () => {
        const result = renderMarkdown('');
        expect(result).toBeDefined();
    });
});

// =============================================================
// highlightCode — syntax highlighting
// =============================================================
describe('highlightCode', () => {
    it('wraps keywords with syntax-keyword span', () => {
        const result = highlightCode('const x = 1');
        expect(result).toContain('<span class="syntax-keyword">const</span>');
    });

    it('wraps numbers with syntax-number span', () => {
        const result = highlightCode('x = 42');
        expect(result).toContain('<span class="syntax-number">42</span>');
    });

    it('highlights single-line comments', () => {
        const result = highlightCode('// this is a comment');
        expect(result).toContain('<span class="syntax-comment">');
    });

    it('handles Rust keywords', () => {
        const result = highlightCode('pub fn main() {}');
        expect(result).toContain('<span class="syntax-keyword">pub</span>');
        expect(result).toContain('<span class="syntax-keyword">fn</span>');
    });

    it('handles Python keywords', () => {
        const result = highlightCode('def hello(self):');
        expect(result).toContain('<span class="syntax-keyword">def</span>');
        expect(result).toContain('<span class="syntax-keyword">self</span>');
    });

    it('escapes HTML in code', () => {
        const result = highlightCode('<div>test</div>');
        expect(result).toContain('&lt;');
        expect(result).not.toContain('<div>');
    });

    it('handles empty code', () => {
        const result = highlightCode('');
        expect(result).toBe('');
    });
});
