// Clipnova Content Script
// Collects rich metadata on copy events and sends via WebSocket bridge

const BRIDGE_URL = 'http://localhost:21547';

// ──── Copy Event → CLIP_META via WebSocket ────

document.addEventListener('copy', () => {
    const copiedAt = Date.now();

    // Collect rich metadata from the page
    const meta = collectPageMeta();
    meta.copied_at = copiedAt;

    // Send via background WS (primary channel)
    chrome.runtime.sendMessage({
        type: 'clipnova-clip-meta',
        ...meta,
    }).catch(() => {});

    // Also send via HTTP as fallback (in case WS is not connected)
    fetch(`${BRIDGE_URL}/save-meta`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(meta),
        signal: AbortSignal.timeout(2000),
    }).catch(() => {});
});

// ──── Rich Metadata Collection ────

function collectPageMeta() {
    return {
        url: window.location.href,
        title: document.title || '',
        favicon: getFaviconUrl(),
        og_image: getMetaContent('og:image'),
        og_description: getMetaContent('og:description') || getMetaNameContent('description'),
        page_language: getPageLanguage(),
    };
}

function getFaviconUrl() {
    // Try various favicon link elements
    const selectors = [
        "link[rel='icon']",
        "link[rel='shortcut icon']",
        "link[rel='apple-touch-icon']",
        "link[rel~='icon']",
    ];
    for (const sel of selectors) {
        const el = document.querySelector(sel);
        if (el?.href) return el.href;
    }
    // Fallback to /favicon.ico
    return `${window.location.origin}/favicon.ico`;
}

function getMetaContent(property) {
    // Try property="..." (OpenGraph)
    const el = document.querySelector(`meta[property="${property}"]`);
    if (el?.content) return el.content;
    // Try name="..." variant
    const el2 = document.querySelector(`meta[name="${property}"]`);
    return el2?.content || null;
}

function getMetaNameContent(name) {
    const el = document.querySelector(`meta[name="${name}"]`);
    return el?.content || null;
}

function getPageLanguage() {
    // <html lang="en"> → "en"
    const htmlLang = document.documentElement.lang;
    if (htmlLang) return htmlLang;
    // <meta http-equiv="content-language" content="en">
    const meta = document.querySelector('meta[http-equiv="content-language"]');
    return meta?.content || null;
}

// ──── Message Handler (from background) ────

chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'clipnova-toast' && msg.message) {
        showPageToast(msg.message);
    }

    if (msg.type === 'clipnova-save-selection') {
        const text = window.getSelection()?.toString()?.trim();
        if (!text) return;

        fetch(`${BRIDGE_URL}/save-selection`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                text,
                url: window.location.href,
                title: document.title,
                favicon: getFaviconUrl(),
            }),
            signal: AbortSignal.timeout(5000),
        }).then(res => {
            if (res.ok) showPageToast('✅ Saved to Clipnova');
        }).catch(() => {});
    }

    // Save entire page content (triggered from popup)
    if (msg.type === 'clipnova-get-page-content') {
        const meta = collectPageMeta();
        // Get main text content from page
        const content = extractPageText();
        chrome.runtime.sendMessage({
            type: 'clipnova-save-page',
            content,
            ...meta,
        }).catch(() => {});
        showPageToast('📄 Page saved to Clipnova');
    }
});

// ──── Page Text Extraction ────

function extractPageText() {
    // Try <article> first, then <main>, then <body>
    const article = document.querySelector('article');
    if (article) return cleanText(article.innerText);

    const main = document.querySelector('main');
    if (main) return cleanText(main.innerText);

    // Fallback: get body text, excluding scripts/styles/nav/footer
    const body = document.body.cloneNode(true);
    const remove = body.querySelectorAll('script, style, nav, footer, header, aside, [role="navigation"], [role="banner"]');
    remove.forEach(el => el.remove());
    return cleanText(body.innerText);
}

function cleanText(text) {
    if (!text) return '';
    // Remove excess whitespace, limit to 10000 chars
    return text.replace(/\n{3,}/g, '\n\n').replace(/[ \t]+/g, ' ').trim().substring(0, 10000);
}

// ──── Toast Notification ────

function showPageToast(text) {
    const existing = document.getElementById('clipnova-toast');
    if (existing) existing.remove();

    const el = document.createElement('div');
    el.id = 'clipnova-toast';
    el.textContent = text;
    Object.assign(el.style, {
        position: 'fixed', bottom: '20px', right: '20px', zIndex: '2147483647',
        padding: '10px 18px', borderRadius: '8px',
        background: 'rgba(10,10,26,0.92)', color: '#e0e0e0',
        fontFamily: 'Inter, Segoe UI, sans-serif', fontSize: '13px', fontWeight: '600',
        boxShadow: '0 4px 16px rgba(0,0,0,0.4), 0 0 12px rgba(255,94,26,0.15)',
        border: '1px solid rgba(255,94,26,0.3)',
        transition: 'opacity 0.3s', opacity: '0',
    });
    document.body.appendChild(el);
    requestAnimationFrame(() => el.style.opacity = '1');
    setTimeout(() => {
        el.style.opacity = '0';
        setTimeout(() => el.remove(), 300);
    }, 2000);
}
