/**
 * syntaxHighlight.ts — Lightweight regex-based syntax tokenizer
 * Produces HTML spans with classes for CSS-based coloring.
 * Covers JSON, JavaScript/TypeScript, Python, HTML, CSS, shell, SQL.
 * NOT a full parser — just enough for a card preview.
 */

interface Token {
    type: 'keyword' | 'string' | 'number' | 'comment' | 'operator' | 'bracket' | 'property' | 'tag' | 'attr' | 'func' | 'plain';
    text: string;
}

// Combined regex for multi-language tokens (order matters!)
const TOKEN_REGEX = /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|(\/\/.*$|\/\*[\s\S]*?\*\/|#(?![\da-fA-F]{3,8}\b).*$|--.*$)|((?<![.\w])\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|(\b(?:function|const|let|var|return|if|else|for|while|class|import|export|from|async|await|try|catch|throw|new|this|typeof|instanceof|in|of|switch|case|break|default|continue|yield|void|delete|null|undefined|true|false|None|True|False|def|elif|pass|raise|with|as|lambda|not|and|or|is|self|print|SELECT|FROM|WHERE|JOIN|INSERT|UPDATE|DELETE|CREATE|TABLE|INTO|VALUES|AND|OR|ORDER|BY|GROUP|HAVING|LIMIT|SET|ALTER|DROP|INDEX|ON|LEFT|RIGHT|INNER|OUTER|UNION|DISTINCT|AS|IN|LIKE|BETWEEN|IS|NULL|NOT|EXISTS|DESC|ASC|COUNT|SUM|AVG|MIN|MAX|CASE|WHEN|THEN|ELSE|END|BEGIN|COMMIT|ROLLBACK)\b)|([{}()\[\]])|([+\-*/%=<>!&|^~?:;,.])|(<\/?[a-zA-Z][a-zA-Z0-9]*)|(\b[a-zA-Z_]\w*(?=\s*\())|([a-zA-Z_]\w*(?=\s*[:=]))/gm;

export function tokenize(code: string): Token[] {
    const tokens: Token[] = [];
    let lastIndex = 0;

    TOKEN_REGEX.lastIndex = 0;
    let match;

    while ((match = TOKEN_REGEX.exec(code)) !== null) {
        // Push plain text before this match
        if (match.index > lastIndex) {
            tokens.push({ type: 'plain', text: code.slice(lastIndex, match.index) });
        }

        const [full, str, comment, num, keyword, bracket, operator, tag, func, prop] = match;

        if (str) tokens.push({ type: 'string', text: full });
        else if (comment) tokens.push({ type: 'comment', text: full });
        else if (num) tokens.push({ type: 'number', text: full });
        else if (keyword) tokens.push({ type: 'keyword', text: full });
        else if (bracket) tokens.push({ type: 'bracket', text: full });
        else if (operator) tokens.push({ type: 'operator', text: full });
        else if (tag) tokens.push({ type: 'tag', text: full });
        else if (func) tokens.push({ type: 'func', text: full });
        else if (prop) tokens.push({ type: 'property', text: full });
        else tokens.push({ type: 'plain', text: full });

        lastIndex = match.index + full.length;
    }

    // Remaining text
    if (lastIndex < code.length) {
        tokens.push({ type: 'plain', text: code.slice(lastIndex) });
    }

    return tokens;
}

/**
 * Convert tokens to an HTML string with <span class="syn-XXX"> wrappers
 */
export function highlightToHtml(code: string, maxLength = 500): string {
    const trimmed = code.slice(0, maxLength);
    const tokens = tokenize(trimmed);

    return tokens
        .map(t => {
            const escaped = t.text
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;');
            if (t.type === 'plain') return escaped;
            return `<span class="syn-${t.type}">${escaped}</span>`;
        })
        .join('');
}

/**
 * Quick check: does this content look like code?
 */
export function looksLikeCode(content: string): boolean {
    // Already typed as 'code'? Use it.
    // Otherwise heuristic: check for common patterns
    const indicators = [
        /^[\s]*[{}\[\]]/m,              // JSON-like
        /\bfunction\b|\bconst\b|\blet\b|\bvar\b/,  // JS
        /\bdef\b.*:/,                   // Python
        /\bimport\b.*\bfrom\b/,        // ES modules
        /#include|#define/,            // C/C++
        /\bSELECT\b.*\bFROM\b/i,      // SQL
        /<[a-zA-Z][^>]*>/,             // HTML
        /^\s*\$\s+|^\s*>\s+/m,        // Shell
    ];
    return indicators.some(re => re.test(content));
}

/**
 * Detect code language from content (heuristic).
 * Returns a language key that matches CodeEditor's langMap, or null.
 */
export function detectCodeLanguage(content: string): string | null {
    const trimmed = content.trim();
    const lower = trimmed.toLowerCase();

    // JSON
    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) ||
        (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
        try { JSON.parse(trimmed); return 'json'; } catch { /* not JSON */ }
    }

    // HTML / XML
    if (/^<(!doctype|html|head|body|div|span|p\b|section|article|nav|header|footer)/im.test(trimmed)) return 'html';
    if (/^<\?xml/i.test(trimmed)) return 'xml';

    // SQL
    if (/\b(SELECT|INSERT|UPDATE|DELETE|CREATE\s+TABLE|ALTER\s+TABLE|DROP\s+TABLE)\b/i.test(trimmed) &&
        /\b(FROM|INTO|SET|VALUES|WHERE)\b/i.test(trimmed)) return 'sql';

    // Python
    if (/\bdef\s+\w+\s*\(.*\)\s*:/m.test(trimmed) || /\bclass\s+\w+.*:/m.test(trimmed) ||
        /^import\s+\w+/m.test(trimmed) && /\bprint\s*\(/m.test(lower)) return 'python';
    if (/\belif\b|\bself\./m.test(trimmed)) return 'python';

    // Rust
    if (/\bfn\s+\w+/m.test(trimmed) && (/\blet\s+mut\b/m.test(trimmed) || /\bimpl\b/m.test(trimmed) ||
        /\bpub\s+fn\b/m.test(trimmed) || /->/.test(trimmed))) return 'rust';

    // TypeScript (check before JS)
    if (/\binterface\s+\w+/m.test(trimmed) || /:\s*(string|number|boolean|void)\b/m.test(trimmed) ||
        /\bas\s+\w+/m.test(trimmed) && /\bconst\b|\blet\b/m.test(trimmed)) return 'typescript';

    // JavaScript / JSX / TSX
    if (/\bimport\b.*\bfrom\b/m.test(trimmed) || /\bexport\s+(default\s+)?/m.test(trimmed) ||
        /\bconst\b.*=.*=>/m.test(trimmed) || /\bfunction\s+\w+/m.test(trimmed) ||
        /\bconsole\.(log|error|warn)\b/m.test(trimmed)) {
        if (/<[A-Z]\w+/m.test(trimmed) || /className=/m.test(trimmed)) return 'tsx';
        return 'javascript';
    }

    // CSS
    if (/[.#@]\w+\s*\{/m.test(trimmed) && /:\s*[\w#]/m.test(trimmed)) return 'css';

    // PHP
    if (/^<\?php/m.test(trimmed) || /\$\w+\s*=/m.test(trimmed) && /\becho\b|\bfunction\b/m.test(trimmed)) return 'php';

    // C/C++
    if (/#include\s*[<"]/m.test(trimmed) || /#define\b/m.test(trimmed)) return 'cpp';

    // Java
    if (/\bpublic\s+(static\s+)?class\b/m.test(trimmed) || /\bSystem\.out\./m.test(trimmed)) return 'java';

    // Markdown
    if (/^#{1,6}\s+/m.test(trimmed) && /\[.*\]\(.*\)/m.test(trimmed)) return 'markdown';

    // Shell
    if (/^#!/m.test(trimmed) || /^\$\s+/m.test(trimmed)) return 'javascript'; // fallback to JS for basic highlighting

    return null;
}

