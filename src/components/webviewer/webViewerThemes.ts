// webViewerThemes.ts — CSS templates for web viewer display modes

/**
 * Dark mode CSS — inverts the entire page, then double-inverts
 * images/video/canvas so they look normal.
 */
export function getDarkCSS(): string {
    return `
html {
    filter: invert(1) hue-rotate(180deg) !important;
    background: #111 !important;
}
img, video, svg, canvas, picture,
[style*="background-image"],
.emoji, [role="img"] {
    filter: invert(1) hue-rotate(180deg) !important;
}
    `.trim();
}

/**
 * Themed mode CSS — override page colors with ClipNova theme variables.
 * Reads current CSS custom properties from the document.
 */
export function getThemedCSS(): string {
    const root = document.documentElement;
    const style = getComputedStyle(root);

    const bg = style.getPropertyValue('--surface-1').trim() || '#1a1a2e';
    const text = style.getPropertyValue('--text-1').trim() || '#e0e0e0';
    const accent = style.getPropertyValue('--accent-1').trim() || '#00ff88';
    const fontMono = style.getPropertyValue('--font-mono').trim() || "'JetBrains Mono', monospace";

    return `
body {
    background: ${bg} !important;
    color: ${text} !important;
    font-family: ${fontMono} !important;
}
a, a:visited {
    color: ${accent} !important;
}
h1, h2, h3, h4, h5, h6 {
    color: ${text} !important;
}
input, textarea, select, button {
    background: ${bg} !important;
    color: ${text} !important;
    border-color: ${accent} !important;
}
pre, code {
    background: rgba(0,0,0,0.3) !important;
    color: ${text} !important;
}
    `.trim();
}

/**
 * Reader mode CSS — clean, readable typography.
 * Applied when the page content has been extracted via readability.
 */
export function getReaderCSS(): string {
    const root = document.documentElement;
    const style = getComputedStyle(root);

    const bg = style.getPropertyValue('--surface-1').trim() || '#1a1a2e';
    const text = style.getPropertyValue('--text-1').trim() || '#e0e0e0';
    const accent = style.getPropertyValue('--accent-1').trim() || '#00ff88';

    return `
body {
    max-width: 680px;
    margin: 24px auto;
    padding: 0 20px;
    background: ${bg} !important;
    color: ${text} !important;
    font-family: 'Georgia', 'Times New Roman', serif;
    font-size: 18px;
    line-height: 1.7;
}
h1, h2, h3 {
    font-family: 'Inter', 'Segoe UI', sans-serif;
    color: ${text} !important;
    margin-top: 1.5em;
}
a {
    color: ${accent} !important;
    text-decoration: underline;
}
img {
    max-width: 100%;
    height: auto;
    border-radius: 4px;
}
pre, code {
    background: rgba(0,0,0,0.3) !important;
    padding: 2px 6px;
    border-radius: 3px;
    font-size: 14px;
}
blockquote {
    border-left: 3px solid ${accent};
    padding-left: 16px;
    margin-left: 0;
    opacity: 0.85;
}
    `.trim();
}
