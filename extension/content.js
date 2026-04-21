// Clipnova Content Script
// Collects rich metadata on copy events and sends via WebSocket bridge

const BRIDGE_URL = 'http://localhost:21547';

const DEFAULT_UI_THEME = {
    bgMain: '#1c242d',
    bgPanel: '#26313d',
    bgEditor: '#1a222b',
    border: '#8fa5b8',
    textMain: '#d7e2ec',
    textMuted: '#94a7b8',
    accent: '#8fb7da',
    accentText: '#0f1a22',
    fontUi: '"IBM Plex Sans", "Segoe UI", sans-serif',
};

let contentLocale = 'en';
let contentMessages = {};
let contentTheme = { ...DEFAULT_UI_THEME };
let formFillHideTimer = null;

// ──── Content UI Preferences ────

void refreshContentPrefs();

if (chrome?.storage?.onChanged?.addListener) {
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        if (changes.clipnova_theme_tokens?.newValue) {
            contentTheme = resolveThemeTokens(changes.clipnova_theme_tokens.newValue);
        }
        if (changes.clipnova_locale?.newValue) {
            void loadContentLocale(changes.clipnova_locale.newValue);
        }
    });
}

async function refreshContentPrefs() {
    try {
        const stored = await chrome.storage.local.get(['clipnova_theme_tokens', 'clipnova_locale']);
        contentTheme = resolveThemeTokens(stored.clipnova_theme_tokens || null);
        await loadContentLocale(stored.clipnova_locale || 'en');
    } catch {
        contentTheme = { ...DEFAULT_UI_THEME };
        await loadContentLocale('en');
    }
}

function resolveThemeTokens(tokens) {
    if (!tokens || typeof tokens !== 'object') {
        return { ...DEFAULT_UI_THEME };
    }
    return {
        bgMain: tokens['--bg-main'] || DEFAULT_UI_THEME.bgMain,
        bgPanel: tokens['--bg-panel'] || DEFAULT_UI_THEME.bgPanel,
        bgEditor: tokens['--bg-editor'] || DEFAULT_UI_THEME.bgEditor,
        border: tokens['--border'] || DEFAULT_UI_THEME.border,
        textMain: tokens['--text-main'] || DEFAULT_UI_THEME.textMain,
        textMuted: tokens['--text-muted'] || DEFAULT_UI_THEME.textMuted,
        accent: tokens['--accent-1'] || DEFAULT_UI_THEME.accent,
        accentText: tokens['--accent-1-text'] || DEFAULT_UI_THEME.accentText,
        fontUi: tokens['--font-ui'] || DEFAULT_UI_THEME.fontUi,
    };
}

async function loadContentLocale(locale) {
    const target = locale || 'en';
    try {
        const response = await fetch(chrome.runtime.getURL(`locales/${target}.json`));
        if (!response.ok) throw new Error(String(response.status));
        contentMessages = await response.json();
        contentLocale = target;
    } catch {
        if (target !== 'en') {
            await loadContentLocale('en');
            return;
        }
        contentMessages = {};
        contentLocale = 'en';
    }
}

function getMessageValue(key) {
    return key.split('.').reduce((acc, part) => acc?.[part], contentMessages);
}

function interpolate(text, replacements = {}) {
    return Object.entries(replacements).reduce(
        (result, [key, value]) => result.replaceAll(`{${key}}`, String(value)),
        text,
    );
}

function t(key, fallback, replacements) {
    const template = getMessageValue(key);
    return interpolate(typeof template === 'string' ? template : fallback, replacements);
}

function formatRelativeTime(timestamp) {
    const diff = Math.max(0, Date.now() - Number(timestamp || 0));
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return t('content.justNow', 'Just now');
    if (mins < 60) return t('content.minsAgo', '{n}m ago', { n: mins });
    const hours = Math.floor(mins / 60);
    if (hours < 24) return t('content.hoursAgo', '{n}h ago', { n: hours });
    const days = Math.floor(hours / 24);
    return t('content.daysAgo', '{n}d ago', { n: days });
}

// ──── UI Layer ────

function ensureUiStyles() {
    let style = document.getElementById('clipnova-inline-ui-style');
    if (style) return;

    style = document.createElement('style');
    style.id = 'clipnova-inline-ui-style';
    style.textContent = `
      [data-clipnova-ui] {
        position: fixed;
        z-index: 2147483647;
        font-family: var(--cn-font-ui);
        color: var(--cn-text-main);
      }
      [data-clipnova-ui] * {
        box-sizing: border-box;
        font-family: inherit;
      }
      .clipnova-ui__surface {
        min-width: 260px;
        background: var(--cn-bg-panel);
        border: 2px solid var(--cn-border);
        box-shadow: 8px 8px 0 var(--cn-bg-main);
      }
      .clipnova-ui__toast {
        padding: 10px 14px;
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.02em;
      }
      .clipnova-ui__panel {
        width: 320px;
        padding: 10px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .clipnova-ui__row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }
      .clipnova-ui__title {
        font-size: 12px;
        font-weight: 800;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--cn-text-main);
      }
      .clipnova-ui__muted {
        font-size: 11px;
        line-height: 1.4;
        color: var(--cn-text-muted);
      }
      .clipnova-ui__actions {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
      }
      .clipnova-ui__button {
        appearance: none;
        border: 2px solid var(--cn-border);
        background: transparent;
        color: var(--cn-text-main);
        padding: 8px 10px;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        cursor: pointer;
      }
      .clipnova-ui__button--primary {
        background: var(--cn-accent);
        color: var(--cn-accent-text);
        border-color: var(--cn-accent-text);
      }
      .clipnova-ui__button--ghost {
        min-width: 34px;
        padding: 8px 8px;
      }
      .clipnova-ui__list {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .clipnova-ui__option {
        width: 100%;
        text-align: left;
        display: flex;
        flex-direction: column;
        gap: 4px;
        background: var(--cn-bg-editor);
      }
      .clipnova-ui__option-head {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        align-items: baseline;
      }
      .clipnova-ui__option-title {
        font-size: 12px;
        font-weight: 700;
        color: var(--cn-text-main);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .clipnova-ui__option-score {
        font-size: 10px;
        font-weight: 800;
        color: var(--cn-accent);
      }
      .clipnova-ui__meta {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        font-size: 10px;
        color: var(--cn-text-muted);
      }
      .clipnova-ui__chip {
        padding: 2px 6px;
        border: 1px solid var(--cn-border);
      }
    `;
    document.documentElement.appendChild(style);
}

function applyUiTheme(host) {
    ensureUiStyles();
    host.style.setProperty('--cn-bg-main', contentTheme.bgMain);
    host.style.setProperty('--cn-bg-panel', contentTheme.bgPanel);
    host.style.setProperty('--cn-bg-editor', contentTheme.bgEditor);
    host.style.setProperty('--cn-border', contentTheme.border);
    host.style.setProperty('--cn-text-main', contentTheme.textMain);
    host.style.setProperty('--cn-text-muted', contentTheme.textMuted);
    host.style.setProperty('--cn-accent', contentTheme.accent);
    host.style.setProperty('--cn-accent-text', contentTheme.accentText);
    host.style.setProperty('--cn-font-ui', contentTheme.fontUi);
}

function mountUiHost(id, { bottom = '20px', right = '20px' } = {}) {
    const existing = document.getElementById(id);
    if (existing) existing.remove();

    const host = document.createElement('div');
    host.id = id;
    host.dataset.clipnovaUi = 'true';
    host.style.bottom = bottom;
    host.style.right = right;
    applyUiTheme(host);
    document.documentElement.appendChild(host);
    return host;
}

function createButton(label, { primary = false, ghost = false, onClick, title } = {}) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `clipnova-ui__button${primary ? ' clipnova-ui__button--primary' : ''}${ghost ? ' clipnova-ui__button--ghost' : ''}`;
    button.textContent = label;
    if (title) button.title = title;
    if (onClick) button.addEventListener('click', onClick);
    return button;
}

function showPageToast(text, kind = 'info') {
    const host = mountUiHost('clipnova-toast');
    const toast = document.createElement('div');
    toast.className = 'clipnova-ui__surface clipnova-ui__toast';
    toast.textContent = text;
    if (kind === 'success') {
        toast.style.borderColor = contentTheme.accent;
    } else if (kind === 'error') {
        toast.style.borderColor = '#d97c7c';
    }
    host.appendChild(toast);

    setTimeout(() => {
        host.remove();
    }, 2200);
}

// ──── Copy Event → CLIP_META via WebSocket ────

document.addEventListener('copy', () => {
    void dispatchCopyMeta();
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
        canonical_url: getCanonicalUrl(),
        structured_data: getStructuredData(),
        content_type_hint: getContentTypeHint(),
    };
}

function getCanonicalUrl() {
    const canonical = document.querySelector('link[rel="canonical"]');
    return canonical?.href || null;
}

function getStructuredData() {
    try {
        const scripts = document.querySelectorAll('script[type="application/ld+json"]');
        for (const script of scripts) {
            const data = JSON.parse(script.textContent);
            const item = Array.isArray(data) ? data[0] : data;
            if (!item) continue;
            const result = {};
            if (item['@type']) result.type = String(item['@type']);
            if (item.name) result.name = String(item.name).slice(0, 120);
            if (item.author) {
                const author = typeof item.author === 'string'
                    ? item.author
                    : item.author?.name || '';
                if (author) result.author = String(author).slice(0, 80);
            }
            if (item.publisher?.name) result.publisher = String(item.publisher.name).slice(0, 80);
            if (item.datePublished) result.datePublished = String(item.datePublished).slice(0, 30);
            if (Object.keys(result).length > 0) return result;
        }
    } catch { /* ignore parse errors */ }
    // Fallback: try meta tags
    const siteName = getMetaContent('og:site_name');
    const author = getMetaNameContent('author');
    if (siteName || author) {
        const result = {};
        if (siteName) result.publisher = siteName;
        if (author) result.author = author;
        return result;
    }
    return null;
}

function getContentTypeHint() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    try {
        const range = sel.getRangeAt(0);
        const container = range.commonAncestorContainer;
        const el = container.nodeType === Node.ELEMENT_NODE ? container : container.parentElement;
        if (!el) return null;
        const closest = el.closest('pre, code, .highlight, .code-block, [class*="code"]');
        if (closest) return 'code';
        if (el.closest('table, [role="grid"]')) return 'table';
        if (el.closest('li, ul, ol, [role="list"]')) return 'list';
        if (el.closest('h1, h2, h3, h4, h5, h6, [role="heading"]')) return 'heading';
        if (el.closest('blockquote, [role="blockquote"]')) return 'quote';
    } catch { /* ignore */ }
    return null;
}

function normalizeCopiedText(value) {
    return (value || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 240);
}

async function hashCopiedText(value) {
    if (!value || !globalThis.crypto?.subtle) {
        return null;
    }

    try {
        const bytes = new TextEncoder().encode(value);
        const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
        return Array.from(new Uint8Array(digest))
            .map((byte) => byte.toString(16).padStart(2, '0'))
            .join('');
    } catch {
        return null;
    }
}

async function dispatchCopyMeta() {
    const copiedAt = Date.now();
    const selectedText = getCopiedTextSnapshot();

    // Collect rich metadata from the page
    const meta = collectPageMeta();
    meta.copied_at = copiedAt;
    if (selectedText) {
        meta.selected_text = selectedText;
        const selectedHash = await hashCopiedText(selectedText);
        if (selectedHash) {
            meta.selected_hash = selectedHash;
        }
    }

    // Send via background WS (primary channel)
    chrome.runtime.sendMessage({
        type: 'clipnova-clip-meta',
        ...meta,
    }).catch(() => { });

    // Also send via HTTP as fallback (in case WS is not connected)
    fetch(`${BRIDGE_URL}/save-meta`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(meta),
        signal: AbortSignal.timeout(2000),
    }).catch(() => { });
}

function getCopiedTextSnapshot() {
    const active = document.activeElement;
    if (
        active instanceof HTMLTextAreaElement
        || (active instanceof HTMLInputElement
            && !['button', 'submit', 'checkbox', 'radio', 'file', 'hidden'].includes((active.type || '').toLowerCase()))
    ) {
        const start = typeof active.selectionStart === 'number' ? active.selectionStart : 0;
        const end = typeof active.selectionEnd === 'number' ? active.selectionEnd : 0;
        if (end > start) {
            const fromInput = normalizeCopiedText(active.value.slice(start, end));
            if (fromInput) return fromInput;
        }
    }

    const selection = normalizeCopiedText(window.getSelection()?.toString() || '');
    return selection || '';
}

function getFaviconUrl() {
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
    return `${window.location.origin}/favicon.ico`;
}

function getMetaContent(property) {
    const el = document.querySelector(`meta[property="${property}"]`);
    if (el?.content) return el.content;
    const el2 = document.querySelector(`meta[name="${property}"]`);
    return el2?.content || null;
}

function getMetaNameContent(name) {
    const el = document.querySelector(`meta[name="${name}"]`);
    return el?.content || null;
}

function getPageLanguage() {
    const htmlLang = document.documentElement.lang;
    if (htmlLang) return htmlLang;
    const meta = document.querySelector('meta[http-equiv="content-language"]');
    return meta?.content || null;
}

// ──── Message Handler (from background) ────

chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'clipnova-toast' && msg.message) {
        showPageToast(msg.message, 'success');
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
            if (res.ok) showPageToast(t('content.selectionSaved', 'Saved to Clipnova'), 'success');
        }).catch(() => { });
    }

    if (msg.type === 'clipnova-get-page-content') {
        const meta = collectPageMeta();
        const content = extractPageText();
        chrome.runtime.sendMessage({
            type: 'clipnova-save-page',
            content,
            ...meta,
        }).catch(() => { });
        showPageToast(t('content.pageSaved', 'Page saved to Clipnova'), 'success');
    }

    if (msg.type === 'clipnova-form-response') {
        showFormMemoryPanel(msg.sessions || []);
    }

    if (msg.type === 'clipnova-form-save-ack') {
        if (msg.ok) {
            showPageToast(t('content.formSaved', 'Form saved'), 'success');
        } else {
            const reason = String(msg.reason || '');
            const message = reason.toLowerCase().includes('blocked')
                ? t('content.formBlocked', 'Form Memory is blocked for this site')
                : reason.toLowerCase().includes('disabled')
                    ? t('content.formDisabled', 'Form Memory is currently disabled')
                    : t('content.formSaveFailed', 'Could not save form');
            showPageToast(message, 'error');
        }
    }
});

// ──── Page Text Extraction ────

function extractPageText() {
    const article = document.querySelector('article');
    if (article) return cleanText(article.innerText);

    const main = document.querySelector('main');
    if (main) return cleanText(main.innerText);

    const body = document.body.cloneNode(true);
    const remove = body.querySelectorAll('script, style, nav, footer, header, aside, [role="navigation"], [role="banner"]');
    remove.forEach(el => el.remove());
    return cleanText(body.innerText);
}

function cleanText(text) {
    if (!text) return '';
    return text.replace(/\n{3,}/g, '\n\n').replace(/[ \t]+/g, ' ').trim().substring(0, 10000);
}

// ──── Form Memory: Capture / Match / Fill ────

const FORM_SKIP_NAMES = new Set([
    'csrf', 'csrfmiddlewaretoken', '_token', 'authenticity_token',
    'captcha', 'g-recaptcha-response', 'h-captcha-response',
    '__requestverificationtoken', '_csrf',
]);

const FORM_SKIP_TYPES = new Set([
    'password', 'hidden', 'file', 'submit', 'button', 'image', 'reset',
]);

function normalizeFieldName(value) {
    return (value || '')
        .trim()
        .toLowerCase()
        .replace(/[\[\].:]/g, '_')
        .split('_')
        .filter(Boolean)
        .join('_');
}

function deriveFormName(form) {
    const direct = [
        form.getAttribute('data-clipnova-form-name'),
        form.getAttribute('aria-label'),
        form.name,
        form.id,
    ].find(Boolean);
    if (direct) return String(direct).trim();

    const legend = form.querySelector('legend, h1, h2, h3, [role="heading"]');
    if (legend?.textContent?.trim()) {
        return legend.textContent.trim().slice(0, 80);
    }

    const submit = form.querySelector('button[type="submit"], input[type="submit"]');
    if (submit?.textContent?.trim()) {
        return submit.textContent.trim().slice(0, 80);
    }
    if (submit?.value?.trim()) {
        return submit.value.trim().slice(0, 80);
    }
    return '';
}

function collectSubmittableFields(form) {
    const fields = [];
    const inputs = form.querySelectorAll('input, select, textarea');

    for (const el of inputs) {
        const name = (el.name || el.id || '').trim();
        if (!name) continue;

        const type = (el.type || 'text').toLowerCase();
        if (FORM_SKIP_TYPES.has(type)) continue;
        if (FORM_SKIP_NAMES.has(name.toLowerCase())) continue;

        let value = '';
        if (el.tagName === 'SELECT') {
            value = el.options[el.selectedIndex]?.text || el.value;
        } else if (el.type === 'checkbox' || el.type === 'radio') {
            if (!el.checked) continue;
            value = el.value || 'on';
        } else {
            value = el.value || '';
        }

        if (value.trim()) {
            fields.push({ name, value, field_type: type });
        }
    }

    return fields;
}

function getBridgeTimeoutSignal(timeoutMs) {
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
        return AbortSignal.timeout(timeoutMs);
    }
    return undefined;
}

async function postBridgeJson(path, payload, timeoutMs = 2500) {
    const response = await fetch(`${BRIDGE_URL}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: getBridgeTimeoutSignal(timeoutMs),
    });

    let data = {};
    try {
        data = await response.json();
    } catch {
        data = {};
    }

    return { response, data };
}

function mapFormSaveReason(reason) {
    const normalized = String(reason || '').toLowerCase();
    if (!normalized) return null;
    if (normalized.includes('blocked')) {
        return t('content.formBlocked', 'Form Memory is blocked for this site');
    }
    if (normalized.includes('disabled')) {
        return t('content.formDisabled', 'Form Memory is currently disabled');
    }
    return t('content.formSaveFailed', 'Could not save form');
}

async function saveFormCapture(url, formName, fields) {
    const requestId = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;

    try {
        const response = await chrome.runtime.sendMessage({
            type: 'clipnova-form-submit',
            request_id: requestId,
            url,
            form_name: formName,
            fields,
        });
        if (response?.ok) {
            return { ok: true, transport: 'ws', requestId, reason: null, sessionId: null };
        }
    } catch {
        // Fall through to HTTP bridge fallback.
    }

    try {
        const { response, data } = await postBridgeJson('/form-save', {
            request_id: requestId,
            url,
            form_name: formName,
            fields,
        }, 3000);

        if (response.ok && data?.ok !== false) {
            return {
                ok: true,
                transport: 'http',
                requestId,
                reason: null,
                sessionId: data?.session_id || null,
            };
        }

        return {
            ok: false,
            transport: 'http',
            requestId,
            reason: typeof data?.reason === 'string' ? data.reason : null,
            sessionId: null,
        };
    } catch {
        return {
            ok: false,
            transport: 'none',
            requestId,
            reason: null,
            sessionId: null,
        };
    }
}

async function requestSavedForms(url, forms) {
    const requestId = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;

    try {
        const response = await chrome.runtime.sendMessage({
            type: 'clipnova-form-request',
            request_id: requestId,
            url,
            forms,
        });
        if (response?.ok) {
            return { ok: true, transport: 'ws', requestId, sessions: [] };
        }
    } catch {
        // Fall through to HTTP bridge fallback.
    }

    try {
        const { response, data } = await postBridgeJson('/form-request', {
            request_id: requestId,
            url,
            forms,
        }, 3000);

        return {
            ok: response.ok && data?.ok !== false,
            transport: response.ok ? 'http' : 'none',
            requestId,
            sessions: Array.isArray(data?.sessions) ? data.sessions : [],
        };
    } catch {
        return { ok: false, transport: 'none', requestId, sessions: [] };
    }
}

function describePageForms(root = document) {
    return Array.from(root.querySelectorAll('form')).map((form) => {
        const fieldNames = Array.from(form.querySelectorAll('input, select, textarea'))
            .map((el) => (el.name || el.id || '').trim())
            .filter(Boolean);

        return {
            form_name: deriveFormName(form),
            field_names: fieldNames,
        };
    });
}

function scoreFormAgainstSession(form, session) {
    const requestFieldNames = new Set(
        Array.from(form.querySelectorAll('input, select, textarea'))
            .map((el) => normalizeFieldName(el.name || el.id || ''))
            .filter(Boolean),
    );
    const sessionFieldNames = new Set(
        (session.fields || []).map((field) => normalizeFieldName(field.name)),
    );

    const matchedFields = Array.from(requestFieldNames).filter((name) => sessionFieldNames.has(name)).length;
    const requestName = deriveFormName(form).trim().toLowerCase();
    const sessionName = (session.form_name || '').trim().toLowerCase();
    const formNameMatch = requestName && sessionName
        ? requestName === sessionName || requestName.includes(sessionName) || sessionName.includes(requestName)
        : false;

    let score = matchedFields * 6;
    if (formNameMatch) score += 20;
    return { score, matchedFields, formNameMatch };
}

function pickBestFormElement(session, root = document) {
    const forms = Array.from(root.querySelectorAll('form'));
    if (forms.length === 0) return null;

    let best = null;
    let bestScore = -1;
    for (const form of forms) {
        const { score } = scoreFormAgainstSession(form, session);
        if (score > bestScore) {
            best = form;
            bestScore = score;
        }
    }
    return best;
}

function findFillTarget(root, fieldName) {
    const escaped = CSS.escape(fieldName);
    return root.querySelector(`input[name="${escaped}"], textarea[name="${escaped}"], select[name="${escaped}"]`)
        || root.querySelector(`input#${escaped}, textarea#${escaped}, select#${escaped}`);
}

function applySessionToRoot(session, root = document) {
    if (!session || !Array.isArray(session.fields)) return 0;
    const targetRoot = pickBestFormElement(session, root) || root;
    let filled = 0;

    for (const field of session.fields) {
        let el = findFillTarget(targetRoot, field.name);
        if (!el && targetRoot !== root) {
            el = findFillTarget(root, field.name);
        }
        if (!el) continue;

        if (el.tagName === 'SELECT') {
            for (const opt of el.options) {
                if (opt.text === field.value || opt.value === field.value) {
                    opt.selected = true;
                    el.dispatchEvent(new Event('change', { bubbles: true }));
                    filled++;
                    break;
                }
            }
        } else if (el.type === 'checkbox' || el.type === 'radio') {
            if (el.value === field.value || field.value === 'on') {
                el.checked = true;
                el.dispatchEvent(new Event('change', { bubbles: true }));
                filled++;
            }
        } else {
            el.value = field.value;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
            filled++;
        }
    }

    return filled;
}

document.addEventListener('submit', (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;

    const fields = collectSubmittableFields(form);
    if (fields.length === 0) return;

    void saveFormCapture(window.location.href, deriveFormName(form), fields).then((result) => {
        if (result.ok && result.transport === 'http') {
            showPageToast(t('content.formSaved', 'Form saved'), 'success');
            return;
        }

        const errorMessage = mapFormSaveReason(result.reason);
        if (errorMessage) {
            showPageToast(errorMessage, 'error');
        }
    });
}, true);

function clearFormMemoryPanel() {
    if (formFillHideTimer) {
        clearTimeout(formFillHideTimer);
        formFillHideTimer = null;
    }
    document.getElementById('clipnova-form-fill')?.remove();
}

function renderSessionMeta(session) {
    const parts = [];
    if (session.form_name) parts.push(session.form_name);
    if (typeof session.matched_fields === 'number' && session.matched_fields > 0) {
        parts.push(t('content.formMatchedFields', '{n} matching fields', { n: session.matched_fields }));
    }
    parts.push(formatRelativeTime(session.updated_at));
    return parts;
}

function showFormMemoryPanel(sessions) {
    clearFormMemoryPanel();
    if (!Array.isArray(sessions) || sessions.length === 0) return;

    const host = mountUiHost('clipnova-form-fill', { bottom: '56px', right: '20px' });
    const panel = document.createElement('div');
    panel.className = 'clipnova-ui__surface clipnova-ui__panel';

    const header = document.createElement('div');
    header.className = 'clipnova-ui__row';
    const title = document.createElement('div');
    title.className = 'clipnova-ui__title';
    title.textContent = sessions.length === 1
        ? t('content.formFillReady', 'Saved form ready')
        : t('content.formChooseTitle', 'Choose saved form');

    const close = createButton('×', {
        ghost: true,
        title: t('content.close', 'Close'),
        onClick: () => clearFormMemoryPanel(),
    });
    header.append(title, close);

    const summary = document.createElement('div');
    summary.className = 'clipnova-ui__muted';
    summary.textContent = sessions.length === 1
        ? t('content.formFillSingle', 'Fill {n} saved fields', {
            n: sessions[0].total_fields || sessions[0].fields?.length || 0,
        })
        : t('content.formFillMultiple', '{n} saved forms available for this page', { n: sessions.length });

    panel.append(header, summary);

    const list = document.createElement('div');
    list.className = 'clipnova-ui__list';

    sessions.forEach((session, index) => {
        const option = createButton('', {
            primary: index === 0 && sessions.length === 1,
            onClick: () => {
                const filled = applySessionToRoot(session);
                showPageToast(
                    t('content.formFilled', 'Filled {n} fields', { n: filled }),
                    filled > 0 ? 'success' : 'error',
                );
                clearFormMemoryPanel();
            },
        });
        option.classList.add('clipnova-ui__option');
        if (index === 0 && sessions.length > 1) {
            option.classList.add('clipnova-ui__button--primary');
        }

        const optionHead = document.createElement('div');
        optionHead.className = 'clipnova-ui__option-head';

        const optionTitle = document.createElement('div');
        optionTitle.className = 'clipnova-ui__option-title';
        optionTitle.textContent = session.form_name || session.url || t('content.formFallbackTitle', 'Saved form');

        const optionScore = document.createElement('div');
        optionScore.className = 'clipnova-ui__option-score';
        optionScore.textContent = session.match_score
            ? t('content.formScore', 'Score {n}', { n: session.match_score })
            : t('content.formFillAction', 'Fill');

        optionHead.append(optionTitle, optionScore);

        const meta = document.createElement('div');
        meta.className = 'clipnova-ui__meta';
        renderSessionMeta(session).forEach((part) => {
            const chip = document.createElement('div');
            chip.className = 'clipnova-ui__chip';
            chip.textContent = part;
            meta.appendChild(chip);
        });

        option.append(optionHead, meta);
        list.appendChild(option);
    });

    panel.appendChild(list);
    host.appendChild(panel);

    formFillHideTimer = setTimeout(() => {
        clearFormMemoryPanel();
    }, sessions.length > 1 ? 15000 : 12000);
}

// On page load: if page has forms, ask backend for matching data
setTimeout(() => {
    const forms = describePageForms();
    if (forms.length > 0) {
        void requestSavedForms(window.location.href, forms).then((result) => {
            if (result.ok && result.transport === 'http') {
                showFormMemoryPanel(result.sessions || []);
            }
        });
    }
}, 1500);

// ──── Test hooks (used by Vitest via dynamic import) ────

globalThis.__clipnovaFormMemoryTestApi = {
    collectSubmittableFields,
    describePageForms,
    scoreFormAgainstSession,
    pickBestFormElement,
    applySessionToRoot,
    deriveFormName,
    saveFormCapture,
    requestSavedForms,
};
