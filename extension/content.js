// Clipnova Content Script
// Listens for copy events and sends the current page URL to the Clipnova bridge

const BRIDGE_URL = 'http://localhost:21547';

// Listen for messages from background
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
});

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

document.addEventListener('copy', () => {
    const selectedText = window.getSelection()?.toString()?.trim() ?? '';
    const url = window.location.href;
    const title = document.title;
    const favicon = getFaviconUrl();

    console.log('[Clipnova] Copy detected on:', url);
    console.log('[Clipnova] Selected text:', selectedText.substring(0, 80));

    // Delay 1.5s to let Rust clipboard monitor (polls every 800ms) save the clip first
    setTimeout(() => {
        sendPageUrl(selectedText, url, title, favicon, 0);
    }, 1500);
});

function getFaviconUrl() {
    const iconLink = document.querySelector("link[rel~='icon']")
        || document.querySelector("link[rel='shortcut icon']");
    return iconLink?.href ?? `${window.location.origin}/favicon.ico`;
}

// Simple hash for content matching (same algo as Rust backend: SHA-256)
async function hashText(text) {
    if (!text) return '';
    const encoder = new TextEncoder();
    const data = encoder.encode(text);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

async function sendPageUrl(selectedText, url, title, favicon, attempt) {
    if (attempt >= 5) {
        console.log('[Clipnova] URL attach: gave up after 5 attempts');
        return;
    }

    try {
        const contentHash = await hashText(selectedText);

        const payload = {
            url,
            title,
            favicon,
            content_hash: contentHash,
            selected_text: selectedText.substring(0, 200)
        };

        console.log(`[Clipnova] Sending URL (attempt ${attempt + 1}):`, JSON.stringify(payload).substring(0, 200));

        const response = await fetch(`${BRIDGE_URL}/clip-url`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(3000)
        });

        if (response.ok) {
            const data = await response.json();
            if (data.ok) {
                console.log('[Clipnova] ✅ URL attached to clip:', data.clip_id);
                return;
            }
            // Clip not found yet — retry with back-off
            if (data.reason === 'no recent clip found') {
                console.log(`[Clipnova] Clip not found yet, retrying in ${(attempt + 1)}s...`);
                const delay = 1000 * (attempt + 1);
                setTimeout(() => sendPageUrl(selectedText, url, title, favicon, attempt + 1), delay);
            }
        } else {
            console.error('[Clipnova] HTTP error:', response.status, await response.text());
        }
    } catch (e) {
        console.error('[Clipnova] Fetch error:', e.message);
        if (attempt < 2) {
            setTimeout(() => sendPageUrl(selectedText, url, title, favicon, attempt + 1), 2000);
        }
    }
}
