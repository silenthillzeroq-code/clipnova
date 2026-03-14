/**
 * Lightweight markdown renderer — converts markdown text to HTML string.
 * Supports: headings, bold, italic, inline code, code blocks, links, lists, blockquotes.
 * No dependencies, safe for clipboard content.
 */

function escapeHtml(text: string): string {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

export function isMarkdown(text: string): boolean {
    // Quick heuristic: contains markdown markers
    const markers = [
        /^#{1,6}\s/m,         // headings
        /\*\*[^*]+\*\*/,      // bold
        /\*[^*]+\*/,          // italic
        /`[^`]+`/,            // inline code
        /```[\s\S]*```/,      // code blocks
        /^\s*[-*+]\s/m,       // unordered list
        /^\s*\d+\.\s/m,       // ordered list
        /^\s*>/m,             // blockquote
        /\[.+\]\(.+\)/,       // links
    ];
    let score = 0;
    for (const m of markers) {
        if (m.test(text)) score++;
    }
    return score >= 2; // at least 2 markers to be considered markdown
}

export function renderMarkdown(text: string): string {
    let html = escapeHtml(text);

    // Code blocks (``` ... ```)
    html = html.replace(/```(\w*)\n?([\s\S]*?)```/g, (_m, lang, code) => {
        const cls = lang ? ` class="language-${lang}"` : '';
        return `<pre class="md-code-block"><code${cls}>${code.trim()}</code></pre>`;
    });

    // Inline code
    html = html.replace(/`([^`]+)`/g, '<code class="md-inline-code">$1</code>');

    // Headings
    html = html.replace(/^######\s+(.+)$/gm, '<h6 class="md-heading">$1</h6>');
    html = html.replace(/^#####\s+(.+)$/gm, '<h5 class="md-heading">$1</h5>');
    html = html.replace(/^####\s+(.+)$/gm, '<h4 class="md-heading">$1</h4>');
    html = html.replace(/^###\s+(.+)$/gm, '<h3 class="md-heading">$1</h3>');
    html = html.replace(/^##\s+(.+)$/gm, '<h2 class="md-heading">$1</h2>');
    html = html.replace(/^#\s+(.+)$/gm, '<h1 class="md-heading">$1</h1>');

    // Bold + Italic
    html = html.replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>');
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');

    // Links
    html = html.replace(/\[(.+?)\]\((.+?)\)/g, '<a href="javascript:void(0)" data-href="$2" class="md-link" rel="noopener">$1</a>');

    // Blockquotes
    html = html.replace(/^&gt;\s+(.+)$/gm, '<blockquote class="md-blockquote">$1</blockquote>');

    // Horizontal rules
    html = html.replace(/^---$/gm, '<hr class="md-hr" />');

    // Unordered lists
    html = html.replace(/^[-*+]\s+(.+)$/gm, '<li class="md-li">$1</li>');

    // Paragraphs (convert double newlines)
    html = html.replace(/\n\n/g, '</p><p class="md-p">');
    html = `<p class="md-p">${html}</p>`;

    // Clean up empty paragraphs around block elements
    html = html.replace(/<p class="md-p"><\/p>/g, '');
    html = html.replace(/<p class="md-p">(<(?:h[1-6]|pre|blockquote|hr|li))/g, '$1');
    html = html.replace(/(<\/(?:h[1-6]|pre|blockquote|li)>)<\/p>/g, '$1');

    return html;
}

/**
 * Simple language-aware keyword highlighter for code.
 * Returns HTML string with spans for keywords/strings/comments.
 */
export function highlightCode(code: string, _language?: string): string {
    let html = escapeHtml(code);

    // Comments (// and /* */ and <!-- -->)
    html = html.replace(/(\/\/.*)$/gm, '<span class="syntax-comment">$1</span>');
    html = html.replace(/(\/\*[\s\S]*?\*\/)/g, '<span class="syntax-comment">$1</span>');
    html = html.replace(/(&lt;!--[\s\S]*?--&gt;)/g, '<span class="syntax-comment">$1</span>');

    // Strings
    html = html.replace(/(&quot;.*?&quot;)/g, '<span class="syntax-string">$1</span>');
    html = html.replace(/('(?:[^'\\]|\\.)*')/g, '<span class="syntax-string">$1</span>');

    // Numbers
    html = html.replace(/\b(\d+\.?\d*)\b/g, '<span class="syntax-number">$1</span>');

    // HTML/XML tags (after escapeHtml, < becomes &lt; and > becomes &gt;)
    html = html.replace(/(&lt;\/?)([a-zA-Z][a-zA-Z0-9-]*)/g, '$1<span class="syntax-tag">$2</span>');

    // CSS properties (property-name: value)
    html = html.replace(/^(\s*)([a-z-]+)(\s*:)/gm, '$1<span class="syntax-attr">$2</span>$3');

    // Keywords — apply only to text outside existing <span> tags
    const keywords = [
        'function', 'const', 'let', 'var', 'class', 'return', 'if', 'else',
        'for', 'while', 'do', 'switch', 'case', 'break', 'continue',
        'import', 'export', 'from', 'default', 'async', 'await',
        'try', 'catch', 'throw', 'new', 'this', 'super',
        'true', 'false', 'null', 'undefined', 'void', 'typeof', 'instanceof',
        'pub', 'fn', 'impl', 'struct', 'enum', 'trait', 'use', 'mod', 'crate',
        'def', 'self', 'None', 'True', 'False', 'lambda', 'yield',
        'int', 'float', 'string', 'bool', 'type', 'interface',
    ];
    const kwRegex = new RegExp(`\\b(${keywords.join('|')})\\b`, 'g');
    // Split by existing <span...>...</span> segments, apply keywords only to non-tag text
    html = html.replace(/(<span[^>]*>.*?<\/span>)|([^<]+)/g, (match, tag, text) => {
        if (tag) return tag; // keep existing spans untouched
        if (text) return text.replace(kwRegex, '<span class="syntax-keyword">$1</span>');
        return match;
    });

    return html;
}
