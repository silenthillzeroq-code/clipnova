// Clipnova Extension Popup — Metadata Companion
const BRIDGE_URL = 'http://localhost:21547';

const statusDot = document.getElementById('statusDot');
const statusText = document.getElementById('statusText');
const statusDetail = document.getElementById('statusDetail');
const statusCard = document.getElementById('statusCard');
const pairPanel = document.getElementById('pairPanel');
const pairBtn = document.getElementById('pairBtn');
const pairStatus = document.getElementById('pairStatus');
const manualTokenLink = document.getElementById('manualTokenLink');
const tokenSettings = document.getElementById('tokenSettings');
const tokenInput = document.getElementById('tokenInput');
const tokenSave = document.getElementById('tokenSave');
const metaStats = document.getElementById('metaStats');
const openAppBtn = document.getElementById('openAppBtn');
const captureBtn = document.getElementById('captureBtn');

let i18n = {};
let pairPollTimer = null;

// ── Theme Definitions ──
const THEME_COLORS = {
    'deep-space': { bg: '#0A0E1A', surface: 'rgba(255,255,255,0.04)', primary: '#00D4FF', text: '#e0e0e0', textMuted: 'rgba(255,255,255,0.45)', border: 'rgba(255,255,255,0.08)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    'obsidian': { bg: '#09090B', surface: 'rgba(255,255,255,0.04)', primary: '#A1A1AA', text: '#e0e0e0', textMuted: 'rgba(255,255,255,0.4)', border: 'rgba(255,255,255,0.06)', cardBg: 'rgba(255,255,255,0.02)', mode: 'dark' },
    'cyberpunk': { bg: '#0D0221', surface: 'rgba(255,255,255,0.04)', primary: '#FF2E97', text: '#e0e0e0', textMuted: 'rgba(255,255,255,0.45)', border: 'rgba(255,255,255,0.08)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    'tokyo-night': { bg: '#1A1B26', surface: 'rgba(255,255,255,0.04)', primary: '#7AA2F7', text: '#c0caf5', textMuted: 'rgba(255,255,255,0.4)', border: 'rgba(255,255,255,0.06)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    'dracula': { bg: '#282A36', surface: 'rgba(255,255,255,0.04)', primary: '#BD93F9', text: '#f8f8f2', textMuted: 'rgba(255,255,255,0.4)', border: 'rgba(255,255,255,0.08)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
};

// ── Init ──
document.addEventListener('DOMContentLoaded', init);

async function init() {
    // Wire up buttons FIRST — before any async that could fail
    setupEventListeners();

    try { chrome.runtime.connect({ name: 'popup' }); } catch (e) {
        console.error('[Clipnova Popup] connect failed:', e);
    }

    let connected = false;
    try {
        connected = await checkConnection();
        if (connected) {
            await loadPrefs();
        } else {
            await loadLocale('en');
        }
    } catch (e) {
        console.error('[Clipnova Popup] init error:', e);
        await loadLocale('en').catch(() => { });
    }
    setupUI(connected);

    // Re-check connection after i18n loaded
    try {
        const reconnected = await checkConnection();
        setupUI(reconnected);
    } catch { /* ignore */ }
}

function setupUI(connected) {
    if (connected) {
        pairPanel.style.display = 'none';
        tokenSettings.style.display = 'none';
        metaStats.style.display = 'block';
    } else {
        metaStats.style.display = 'none';
        // Check if we have a token
        chrome.storage.local.get('clipnova_ws_token', (stored) => {
            const hasToken = !!(stored.clipnova_ws_token || '').trim();
            if (hasToken) {
                // Has token but not connected — app might not be running
                pairPanel.style.display = 'none';
            } else {
                // No token — show pairing
                pairPanel.style.display = 'block';
            }
        });
    }
}

function setupEventListeners() {
    if (openAppBtn) openAppBtn.addEventListener('click', openApp);
    if (pairBtn) pairBtn.addEventListener('click', startPairing);

    if (manualTokenLink) {
        manualTokenLink.addEventListener('click', () => {
            if (pairPanel) pairPanel.style.display = 'none';
            if (tokenSettings) tokenSettings.style.display = 'block';
            if (tokenInput) tokenInput.focus();
        });
    }

    if (statusCard) {
        statusCard.addEventListener('click', async () => {
            try {
                const wsStatus = await new Promise((resolve) => {
                    chrome.runtime.sendMessage({ type: 'clipnova-ws-status' }, (resp) => resolve(resp || {}));
                });
                if (wsStatus.authState === 'auth_failed') {
                    if (pairPanel) pairPanel.style.display = 'block';
                    if (metaStats) metaStats.style.display = 'none';
                }
            } catch (e) { console.error('[Clipnova Popup] statusCard click:', e); }
        });
    }

    if (tokenSave && tokenInput) {
        tokenSave.addEventListener('click', async () => {
            const token = tokenInput.value.trim();
            if (!token) return;
            await chrome.storage.local.set({ clipnova_ws_token: token });
            tokenInput.type = 'password';
            if (tokenSettings) tokenSettings.style.display = 'none';
            showToast('🔑 Token saved — reconnecting...');
            chrome.runtime.sendMessage({ type: 'clipnova-reconnect' });
            setTimeout(async () => {
                const connected = await checkConnection();
                setupUI(connected);
            }, 2000);
        });
        tokenInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') tokenSave.click();
        });
    }

    console.log('[Clipnova Popup] Event listeners attached');
}

// ── One-Click Pairing ──

async function startPairing() {
    pairBtn.disabled = true;
    pairBtn.textContent = t('popup.pairing') || 'Pairing…';
    pairStatus.textContent = t('popup.pairWaiting') || 'Waiting for approval in the app…';
    pairStatus.style.display = 'block';

    try {
        // Detect browser info
        const ua = navigator.userAgent;
        let browser = 'Chrome';
        if (ua.includes('Edg/')) browser = 'Edge';
        else if (ua.includes('OPR/') || ua.includes('Opera')) browser = 'Opera';
        else if (ua.includes('Vivaldi')) browser = 'Vivaldi';
        else if (ua.includes('Brave')) browser = 'Brave';

        const resp = await fetch(`${BRIDGE_URL}/pair`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ browser }),
            signal: AbortSignal.timeout(5000),
        });

        if (!resp.ok) throw new Error('pair request failed');
        const data = await resp.json();
        const requestId = data.request_id;

        if (!requestId) throw new Error('no request_id');

        // Poll for approval (every 1.5s, up to 2 minutes)
        let attempts = 0;
        const maxAttempts = 80;
        pairPollTimer = setInterval(async () => {
            attempts++;
            if (attempts > maxAttempts) {
                clearInterval(pairPollTimer);
                pairPollTimer = null;
                pairBtn.disabled = false;
                pairBtn.textContent = t('popup.pairBtn') || 'Pair with App';
                pairStatus.textContent = t('popup.pairTimeout') || 'Timed out — try again';
                return;
            }

            try {
                const poll = await fetch(`${BRIDGE_URL}/pair/${requestId}`, {
                    signal: AbortSignal.timeout(3000),
                });
                if (!poll.ok) return;
                const result = await poll.json();

                if (result.status === 'approved' && result.token) {
                    clearInterval(pairPollTimer);
                    pairPollTimer = null;

                    // Save token and reconnect
                    await chrome.storage.local.set({ clipnova_ws_token: result.token });
                    chrome.runtime.sendMessage({ type: 'clipnova-reconnect' });

                    pairStatus.textContent = '✅ ' + (t('popup.pairSuccess') || 'Paired successfully!');
                    pairBtn.disabled = false;
                    pairBtn.textContent = t('popup.pairBtn') || 'Pair with App';

                    setTimeout(async () => {
                        const connected = await checkConnection();
                        setupUI(connected);
                    }, 1500);
                }
            } catch { /* continue polling */ }
        }, 1500);

    } catch (e) {
        pairBtn.disabled = false;
        pairBtn.textContent = t('popup.pairBtn') || 'Pair with App';
        pairStatus.textContent = t('popup.pairError') || 'Could not reach the app — is it running?';
        console.error('[Clipnova] Pairing failed:', e);
    }
}

// ── i18n ──

function t(key) {
    const keys = key.split('.');
    let val = i18n;
    for (const k of keys) {
        val = val?.[k];
    }
    return val || key;
}

async function loadLocale(locale) {
    try {
        const resp = await fetch(`locales/${locale}.json`);
        if (resp.ok) {
            i18n = await resp.json();
            applyLocale();
        }
    } catch {
        try {
            const resp = await fetch('locales/en.json');
            if (resp.ok) i18n = await resp.json();
        } catch { }
    }
}

function applyLocale() {
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        const translated = t(key);
        if (translated && translated !== key) el.textContent = translated;
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
        const key = el.getAttribute('data-i18n-placeholder');
        const translated = t(key);
        if (translated && translated !== key) el.placeholder = translated;
    });
    document.querySelectorAll('[data-i18n-title]').forEach(el => {
        const key = el.getAttribute('data-i18n-title');
        const translated = t(key);
        if (translated && translated !== key) el.title = translated;
    });
}

// ── Theme ──

async function loadPrefs() {
    let locale = 'en';

    // Always try to fetch fresh prefs from the app (theme_id + locale)
    try {
        const resp = await fetch(`${BRIDGE_URL}/prefs`, { signal: AbortSignal.timeout(2000) });
        if (resp.ok) {
            const prefs = await resp.json();
            locale = prefs.locale || 'en';
            // Store locale so content scripts can use it too
            chrome.storage.local.set({ clipnova_locale: locale });
            // Apply theme from prefs if no live tokens yet
            const stored = await chrome.storage.local.get('clipnova_theme_tokens');
            if (stored.clipnova_theme_tokens) {
                applyTokensTheme(stored.clipnova_theme_tokens);
            } else {
                applyTheme(prefs.theme_id || 'deep-space');
            }
        }
    } catch {
        // Offline — use stored values
        try {
            const stored = await chrome.storage.local.get(['clipnova_theme_tokens', 'clipnova_locale']);
            if (stored.clipnova_theme_tokens) applyTokensTheme(stored.clipnova_theme_tokens);
            locale = stored.clipnova_locale || 'en';
        } catch { }
    }

    await loadLocale(locale);
}

function applyTokensTheme(tokens) {
    const root = document.documentElement;
    if (tokens['--bg-main']) root.style.setProperty('--bg', tokens['--bg-main']);
    if (tokens['--bg-panel']) root.style.setProperty('--surface', tokens['--bg-panel']);
    if (tokens['--accent-1']) root.style.setProperty('--primary', tokens['--accent-1']);
    if (tokens['--text-main']) root.style.setProperty('--text', tokens['--text-main']);
    if (tokens['--text-muted']) root.style.setProperty('--text-muted', tokens['--text-muted']);
    if (tokens['--border']) root.style.setProperty('--border', tokens['--border']);
    if (tokens['--bg-editor']) root.style.setProperty('--card-bg', tokens['--bg-editor']);
    const primaryHex = tokens['--accent-1'];
    if (primaryHex) {
        const rgb = hexToRgb(primaryHex.trim());
        if (rgb) root.style.setProperty('--primary-glow', `rgba(${rgb.r},${rgb.g},${rgb.b},0.2)`);
    }
}

function applyTheme(themeId) {
    const colors = THEME_COLORS[themeId] || THEME_COLORS['deep-space'];
    const root = document.documentElement;
    root.style.setProperty('--bg', colors.bg);
    root.style.setProperty('--surface', colors.surface);
    root.style.setProperty('--primary', colors.primary);
    root.style.setProperty('--text', colors.text);
    root.style.setProperty('--text-muted', colors.textMuted);
    root.style.setProperty('--border', colors.border);
    root.style.setProperty('--card-bg', colors.cardBg);
    const primaryRgb = hexToRgb(colors.primary);
    if (primaryRgb) {
        root.style.setProperty('--primary-glow', `rgba(${primaryRgb.r},${primaryRgb.g},${primaryRgb.b},0.2)`);
    }
}

chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.clipnova_theme_tokens) {
        const tokens = changes.clipnova_theme_tokens.newValue;
        if (tokens) applyTokensTheme(tokens);
    }
});

function hexToRgb(hex) {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result ? {
        r: parseInt(result[1], 16),
        g: parseInt(result[2], 16),
        b: parseInt(result[3], 16)
    } : null;
}

// ── Connection ──

async function checkConnection() {
    try {
        const wsStatus = await new Promise((resolve) => {
            chrome.runtime.sendMessage({ type: 'clipnova-ws-status' }, (resp) => resolve(resp || {}));
        });
        if (wsStatus.authState === 'auth_failed') {
            setConnectionState('auth_failed');
            return false;
        }
        if (wsStatus.connected) {
            setConnectionState('connected');
            return true;
        }
        if (wsStatus.authState === 'authenticating' || wsStatus.authState === 'connecting') {
            setConnectionState('authenticating');
            return false;
        }
    } catch { }

    try {
        const resp = await fetch(`${BRIDGE_URL}/health`, { signal: AbortSignal.timeout(2000) });
        if (resp.ok) {
            setConnectionState('connected');
            return true;
        }
    } catch { }
    setConnectionState('disconnected');
    return false;
}

function setConnectionState(state) {
    const dotClasses = {
        connected: 'status-dot status-dot--connected',
        disconnected: 'status-dot status-dot--disconnected',
        authenticating: 'status-dot status-dot--authenticating',
        auth_failed: 'status-dot status-dot--disconnected',
    };
    const textKeys = {
        connected: i18n.popup?.connected || 'Connected',
        disconnected: i18n.popup?.disconnected || 'App not running',
        authenticating: i18n.popup?.authenticating || 'Authenticating…',
        auth_failed: i18n.popup?.auth_failed || '🔑 Auth Failed — click to reconnect',
    };
    const detailKeys = {
        connected: i18n.popup?.connectedDetail || 'Extension is synced with the app',
        disconnected: i18n.popup?.disconnectedDetail || 'Start the Clipnova desktop app to sync',
        authenticating: '',
        auth_failed: i18n.popup?.authFailedDetail || 'Try pairing again or enter token manually',
    };
    statusDot.className = dotClasses[state] || dotClasses.disconnected;
    statusText.textContent = textKeys[state] || textKeys.disconnected;
    statusDetail.textContent = detailKeys[state] || '';
}

// ── Open App ──

async function openApp() {
    try {
        const resp = await fetch(`${BRIDGE_URL}/focus-app`, {
            method: 'POST',
            signal: AbortSignal.timeout(3000),
        });
        if (resp.ok) {
            showToast(t('popup.connected') || 'App focused');
        } else {
            console.error('[Clipnova Popup] /focus-app responded:', resp.status);
            showToast(t('popup.disconnected') || 'App not running');
        }
    } catch (e) {
        console.error('[Clipnova Popup] openApp error:', e);
        showToast(t('popup.disconnected') || 'App not running');
    }
}

// ── Toast ──

function showToast(message) {
    const existing = document.querySelector('.toast');
    if (existing) existing.remove();
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    document.body.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('toast--visible'));
    setTimeout(() => {
        toast.classList.remove('toast--visible');
        setTimeout(() => toast.remove(), 300);
    }, 1500);
}

// ── Screenshot Capture ──
if (captureBtn) {
    captureBtn.addEventListener('click', async () => {
        captureBtn.disabled = true;
        const span = captureBtn.querySelector('span');
        if (span) span.textContent = t('popup.capturing') || 'Capturing…';
        try {
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            if (!tab?.id) throw new Error('No active tab');

            const dataUrl = await chrome.tabs.captureVisibleTab(null, { format: 'png', quality: 95 });
            const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');

            const response = await fetch(`${BRIDGE_URL}/screenshot`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    image: base64,
                    url: tab.url || '',
                    title: tab.title || 'Screenshot',
                }),
                signal: AbortSignal.timeout(10000),
            });

            if (response.ok) {
                showToast(`📸 ${t('popup.screenshotOk') || 'Screenshot saved!'}`);
            } else {
                await navigator.clipboard.writeText(dataUrl);
                showToast(`📋 ${t('popup.screenshotCopied') || 'Copied to clipboard'}`);
            }
        } catch (e) {
            console.error('[Clipnova] Screenshot failed:', e);
            showToast(`❌ ${t('popup.screenshotFailed') || 'Capture failed'}`);
        } finally {
            captureBtn.disabled = false;
            const span = captureBtn.querySelector('span');
            if (span) span.textContent = t('popup.capture') || 'Screenshot';
        }
    });
}
