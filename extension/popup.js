// Clipnova Extension Popup
const BRIDGE_URL = 'http://localhost:21547';

// DOM Elements
const clipsList = document.getElementById('clipsList');
const emptyState = document.getElementById('emptyState');
const searchInput = document.getElementById('searchInput');
const statusDot = document.getElementById('statusDot');
const statusText = document.getElementById('statusText');
const clipCount = document.getElementById('clipCount');
const modalOverlay = document.getElementById('modalOverlay');
const modalContent = document.getElementById('modalContent');
const modalType = document.getElementById('modalType');
const modalMeta = document.getElementById('modalMeta');
const modalCopy = document.getElementById('modalCopy');
const modalClose = document.getElementById('modalClose');
const openAppBtn = document.getElementById('openAppBtn');

let allClips = [];
let currentClipId = null;
let i18n = {};
let currentLocale = 'en';

// ── Theme Definitions ──
// Matches the 20 themes from the main app
const THEME_COLORS = {
    'deep-space': { bg: '#0A0E1A', surface: 'rgba(255,255,255,0.04)', primary: '#00D4FF', text: '#e0e0e0', textMuted: 'rgba(255,255,255,0.45)', border: 'rgba(255,255,255,0.08)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    'obsidian': { bg: '#09090B', surface: 'rgba(255,255,255,0.04)', primary: '#A1A1AA', text: '#e0e0e0', textMuted: 'rgba(255,255,255,0.4)', border: 'rgba(255,255,255,0.06)', cardBg: 'rgba(255,255,255,0.02)', mode: 'dark' },
    'cyberpunk': { bg: '#0D0221', surface: 'rgba(255,255,255,0.04)', primary: '#FF2E97', text: '#e0e0e0', textMuted: 'rgba(255,255,255,0.45)', border: 'rgba(255,255,255,0.08)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    'tokyo-night': { bg: '#1A1B26', surface: 'rgba(255,255,255,0.04)', primary: '#7AA2F7', text: '#c0caf5', textMuted: 'rgba(255,255,255,0.4)', border: 'rgba(255,255,255,0.06)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    'dracula': { bg: '#282A36', surface: 'rgba(255,255,255,0.04)', primary: '#BD93F9', text: '#f8f8f2', textMuted: 'rgba(255,255,255,0.4)', border: 'rgba(255,255,255,0.08)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    'aurora': { bg: '#0B1120', surface: 'rgba(255,255,255,0.04)', primary: '#22D3EE', text: '#e0e0e0', textMuted: 'rgba(255,255,255,0.45)', border: 'rgba(255,255,255,0.08)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    'monokai': { bg: '#272822', surface: 'rgba(255,255,255,0.04)', primary: '#A6E22E', text: '#f8f8f2', textMuted: 'rgba(255,255,255,0.4)', border: 'rgba(255,255,255,0.08)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    'cloud-nine': { bg: '#F8FAFC', surface: 'rgba(0,0,0,0.03)', primary: '#3B82F6', text: '#1e293b', textMuted: 'rgba(0,0,0,0.45)', border: 'rgba(0,0,0,0.08)', cardBg: 'rgba(0,0,0,0.02)', mode: 'light' },
    'snowfall': { bg: '#FAFAFA', surface: 'rgba(0,0,0,0.03)', primary: '#6366F1', text: '#1e293b', textMuted: 'rgba(0,0,0,0.45)', border: 'rgba(0,0,0,0.08)', cardBg: 'rgba(0,0,0,0.02)', mode: 'light' },
    'sakura': { bg: '#FFF5F7', surface: 'rgba(0,0,0,0.03)', primary: '#EC4899', text: '#1e293b', textMuted: 'rgba(0,0,0,0.45)', border: 'rgba(0,0,0,0.08)', cardBg: 'rgba(0,0,0,0.02)', mode: 'light' },
    'daylight': { bg: '#FFFFFF', surface: 'rgba(0,0,0,0.03)', primary: '#0EA5E9', text: '#1e293b', textMuted: 'rgba(0,0,0,0.45)', border: 'rgba(0,0,0,0.08)', cardBg: 'rgba(0,0,0,0.02)', mode: 'light' },
    'cream': { bg: '#FFFBEB', surface: 'rgba(0,0,0,0.03)', primary: '#D97706', text: '#1e293b', textMuted: 'rgba(0,0,0,0.4)', border: 'rgba(0,0,0,0.08)', cardBg: 'rgba(0,0,0,0.02)', mode: 'light' },
    'sunset': { bg: '#1A0A2E', surface: 'rgba(255,255,255,0.04)', primary: '#F97316', text: '#e0e0e0', textMuted: 'rgba(255,255,255,0.45)', border: 'rgba(255,255,255,0.08)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    'ocean': { bg: '#0C1222', surface: 'rgba(255,255,255,0.04)', primary: '#06B6D4', text: '#e0e0e0', textMuted: 'rgba(255,255,255,0.45)', border: 'rgba(255,255,255,0.08)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    'forest': { bg: '#0A1A0A', surface: 'rgba(255,255,255,0.04)', primary: '#22C55E', text: '#e0e0e0', textMuted: 'rgba(255,255,255,0.45)', border: 'rgba(255,255,255,0.08)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    'synthwave': { bg: '#120024', surface: 'rgba(255,255,255,0.04)', primary: '#FF00FF', text: '#e0e0e0', textMuted: 'rgba(255,255,255,0.45)', border: 'rgba(255,255,255,0.08)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    'matrix': { bg: '#000000', surface: 'rgba(0,255,65,0.04)', primary: '#00FF41', text: '#00FF41', textMuted: 'rgba(0,255,65,0.45)', border: 'rgba(0,255,65,0.08)', cardBg: 'rgba(0,255,65,0.03)', mode: 'dark' },
    'hologram': { bg: '#0A0A1F', surface: 'rgba(255,255,255,0.04)', primary: '#A78BFA', text: '#e0e0e0', textMuted: 'rgba(255,255,255,0.45)', border: 'rgba(255,255,255,0.08)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    'lava': { bg: '#1A0A00', surface: 'rgba(255,255,255,0.04)', primary: '#FF6B35', text: '#e0e0e0', textMuted: 'rgba(255,255,255,0.45)', border: 'rgba(255,255,255,0.08)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    'ice-crystal': { bg: '#0F172A', surface: 'rgba(255,255,255,0.04)', primary: '#67E8F9', text: '#e0e0e0', textMuted: 'rgba(255,255,255,0.45)', border: 'rgba(255,255,255,0.08)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    // ── Community themes ──
    'catppuccin-latte': { bg: '#EFF1F5', surface: 'rgba(0,0,0,0.03)', primary: '#8839EF', text: '#4C4F69', textMuted: 'rgba(0,0,0,0.4)', border: 'rgba(0,0,0,0.08)', cardBg: 'rgba(0,0,0,0.02)', mode: 'light' },
    'catppuccin-frappe': { bg: '#303446', surface: 'rgba(255,255,255,0.04)', primary: '#CA9EE6', text: '#C6D0F5', textMuted: 'rgba(255,255,255,0.4)', border: 'rgba(255,255,255,0.06)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    'catppuccin-macchiato': { bg: '#24273A', surface: 'rgba(255,255,255,0.04)', primary: '#C6A0F6', text: '#CAD3F5', textMuted: 'rgba(255,255,255,0.4)', border: 'rgba(255,255,255,0.06)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    'catppuccin-mocha': { bg: '#1E1E2E', surface: 'rgba(255,255,255,0.04)', primary: '#CBA6F7', text: '#CDD6F4', textMuted: 'rgba(255,255,255,0.4)', border: 'rgba(255,255,255,0.06)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    'nord': { bg: '#2E3440', surface: 'rgba(255,255,255,0.04)', primary: '#88C0D0', text: '#ECEFF4', textMuted: 'rgba(255,255,255,0.4)', border: 'rgba(255,255,255,0.06)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    'gruvbox-dark': { bg: '#282828', surface: 'rgba(255,255,255,0.04)', primary: '#FABD2F', text: '#EBDBB2', textMuted: 'rgba(255,255,255,0.4)', border: 'rgba(255,255,255,0.08)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    'gruvbox-light': { bg: '#FBF1C7', surface: 'rgba(0,0,0,0.03)', primary: '#B57614', text: '#3C3836', textMuted: 'rgba(0,0,0,0.4)', border: 'rgba(0,0,0,0.08)', cardBg: 'rgba(0,0,0,0.02)', mode: 'light' },
    'one-dark': { bg: '#282C34', surface: 'rgba(255,255,255,0.04)', primary: '#61AFEF', text: '#ABB2BF', textMuted: 'rgba(255,255,255,0.4)', border: 'rgba(255,255,255,0.06)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    'rose-pine': { bg: '#191724', surface: 'rgba(255,255,255,0.04)', primary: '#C4A7E7', text: '#E0DEF4', textMuted: 'rgba(255,255,255,0.4)', border: 'rgba(255,255,255,0.06)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    'solarized-dark': { bg: '#002B36', surface: 'rgba(255,255,255,0.04)', primary: '#268BD2', text: '#839496', textMuted: 'rgba(255,255,255,0.4)', border: 'rgba(255,255,255,0.06)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
    'solarized-light': { bg: '#FDF6E3', surface: 'rgba(0,0,0,0.03)', primary: '#268BD2', text: '#657B83', textMuted: 'rgba(0,0,0,0.4)', border: 'rgba(0,0,0,0.08)', cardBg: 'rgba(0,0,0,0.02)', mode: 'light' },
    'everforest': { bg: '#2D353B', surface: 'rgba(255,255,255,0.04)', primary: '#A7C080', text: '#D3C6AA', textMuted: 'rgba(255,255,255,0.4)', border: 'rgba(255,255,255,0.06)', cardBg: 'rgba(255,255,255,0.03)', mode: 'dark' },
};

// ── Init ──
document.addEventListener('DOMContentLoaded', init);

let refreshInterval = null;

async function init() {
    // Connect port to background to reset badge
    chrome.runtime.connect({ name: 'popup' });

    const connected = await checkConnection();
    if (connected) {
        await loadPrefs();
    } else {
        await loadLocale('en');
    }
    await loadClips();
    setupEventListeners();
    // Re-apply connection status after i18n is loaded
    await checkConnection();
    // Auto-refresh clips every 5 seconds while popup is open
    refreshInterval = setInterval(() => {
        loadClips();
    }, 5000);
}

function setupEventListeners() {
    searchInput.addEventListener('input', handleSearch);
    modalClose.addEventListener('click', closeModal);
    modalCopy.addEventListener('click', copyCurrentClip);
    modalOverlay.addEventListener('click', (e) => {
        if (e.target === modalOverlay) closeModal();
    });
    openAppBtn.addEventListener('click', openApp);
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeModal();
    });

    // Token settings toggle (click status dot/text)
    const statusArea = document.querySelector('.header__status');
    const tokenSettings = document.getElementById('tokenSettings');
    const tokenInput = document.getElementById('tokenInput');
    const tokenSave = document.getElementById('tokenSave');

    if (statusArea && tokenSettings) {
        statusArea.style.cursor = 'pointer';
        statusArea.addEventListener('click', async () => {
            const visible = tokenSettings.style.display !== 'none';
            tokenSettings.style.display = visible ? 'none' : 'block';
            if (!visible) {
                // Load current token
                const stored = await chrome.storage.local.get('clipnova_ws_token');
                tokenInput.value = stored.clipnova_ws_token || '';
                tokenInput.type = 'text'; // Show token temporarily
                tokenInput.focus();
                tokenInput.select();
            }
        });
    }

    if (tokenSave && tokenInput) {
        tokenSave.addEventListener('click', async () => {
            const token = tokenInput.value.trim();
            if (!token) return;
            await chrome.storage.local.set({ clipnova_ws_token: token });
            tokenInput.type = 'password';
            tokenSettings.style.display = 'none';
            showToast('🔑 Token saved — reconnecting...');
            // Tell background to reconnect
            chrome.runtime.sendMessage({ type: 'clipnova-reconnect' });
        });

        tokenInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') tokenSave.click();
        });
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
            currentLocale = locale;
            applyLocale();
        }
    } catch {
        // Fallback to English
        try {
            const resp = await fetch('locales/en.json');
            if (resp.ok) i18n = await resp.json();
        } catch { }
    }
}

function applyLocale() {
    // Translate all elements with data-i18n attribute (textContent)
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        const translated = t(key);
        if (translated && translated !== key) el.textContent = translated;
    });
    // Translate all elements with data-i18n-placeholder attribute
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
        const key = el.getAttribute('data-i18n-placeholder');
        const translated = t(key);
        if (translated && translated !== key) el.placeholder = translated;
    });
    // Translate all elements with data-i18n-title attribute
    document.querySelectorAll('[data-i18n-title]').forEach(el => {
        const key = el.getAttribute('data-i18n-title');
        const translated = t(key);
        if (translated && translated !== key) el.title = translated;
    });
}

// ── Theme ──

async function loadPrefs() {
    try {
        // Try chrome.storage first (set by WebSocket bridge)
        const stored = await chrome.storage.local.get(['clipnova_theme_tokens', 'clipnova_locale']);
        if (stored.clipnova_theme_tokens) {
            applyTokensTheme(stored.clipnova_theme_tokens);
            await loadLocale(stored.clipnova_locale || 'en');
            return;
        }
    } catch { }

    // Fallback to HTTP prefs
    try {
        const resp = await fetch(`${BRIDGE_URL}/prefs`, { signal: AbortSignal.timeout(2000) });
        if (resp.ok) {
            const prefs = await resp.json();
            applyTheme(prefs.theme_id || 'deep-space');
            await loadLocale(prefs.locale || 'en');
        }
    } catch {
        await loadLocale('en');
    }
}

// Apply theme using CSS variable tokens from Nova (via WebSocket)
function applyTokensTheme(tokens) {
    const root = document.documentElement;
    // Map Nova CSS vars → popup CSS vars
    if (tokens['--bg-main']) root.style.setProperty('--bg', tokens['--bg-main']);
    if (tokens['--bg-panel']) root.style.setProperty('--surface', tokens['--bg-panel']);
    if (tokens['--accent-1']) root.style.setProperty('--primary', tokens['--accent-1']);
    if (tokens['--text-main']) root.style.setProperty('--text', tokens['--text-main']);
    if (tokens['--text-muted']) root.style.setProperty('--text-muted', tokens['--text-muted']);
    if (tokens['--border']) root.style.setProperty('--border', tokens['--border']);
    if (tokens['--bg-editor']) root.style.setProperty('--card-bg', tokens['--bg-editor']);

    // Compute glow from accent
    const primaryHex = tokens['--accent-1'];
    if (primaryHex) {
        const rgb = hexToRgb(primaryHex.trim());
        if (rgb) {
            root.style.setProperty('--primary-glow', `rgba(${rgb.r},${rgb.g},${rgb.b},0.2)`);
        }
    }
}

// Fallback: apply theme from hardcoded THEME_COLORS map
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

    if (colors.mode === 'light') {
        root.style.setProperty('--success', '#16a34a');
    }
}

// Listen for live theme changes from WS bridge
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
        // Check WS auth state from background
        const wsStatus = await new Promise((resolve) => {
            chrome.runtime.sendMessage({ type: 'clipnova-ws-status' }, (resp) => {
                resolve(resp || {});
            });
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
    } catch (e) { }

    // Fallback: check HTTP health
    try {
        const resp = await fetch(`${BRIDGE_URL}/health`, { signal: AbortSignal.timeout(2000) });
        if (resp.ok) {
            setConnectionState('connected');
            return true;
        }
    } catch (e) { }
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
        authenticating: i18n.popup?.authenticating || 'Authenticating...',
        auth_failed: i18n.popup?.auth_failed || '🔑 Auth Failed — click to update token',
    };
    statusDot.className = dotClasses[state] || dotClasses.disconnected;
    statusText.textContent = textKeys[state] || textKeys.disconnected;

    // Auto-open token settings on auth failure
    if (state === 'auth_failed') {
        const tokenSettings = document.getElementById('tokenSettings');
        if (tokenSettings) tokenSettings.style.display = 'block';
    }
}

// ── Load Clips ──

async function loadClips() {
    try {
        const resp = await fetch(`${BRIDGE_URL}/clips?limit=20`, { signal: AbortSignal.timeout(3000) });
        if (!resp.ok) throw new Error('Failed to fetch clips');
        allClips = await resp.json();
        clipCount.textContent = allClips.length;
        renderClips(allClips);
    } catch (e) {
        clipsList.innerHTML = `<div class="clips-list__empty"><div class="empty-icon">⚡</div><p>${t('popup.disconnected')}</p><p class="text-muted">${t('popup.noClipsHint')}</p></div>`;
    }
}

function renderClips(clips) {
    if (clips.length === 0) {
        clipsList.innerHTML = `<div class="clips-list__empty"><div class="empty-icon">📋</div><p>${t('popup.noClips')}</p><p class="text-muted">${t('popup.noClipsHint')}</p></div>`;
        return;
    }

    clipsList.innerHTML = clips.map(clip => {
        const icon = getTypeIcon(clip.content_type);
        const preview = clip.content_type === 'image'
            ? `🖼️ ${t('popup.image')}`
            : escapeHtml(clip.preview || '').slice(0, 200);
        const timeAgo = formatTimeAgo(clip.created_at);
        const source = clip.source_url
            ? `<span class="clip-item__source clip-item__source--url">${shortenUrl(clip.source_url)}</span>`
            : clip.source_app
                ? `<span class="clip-item__source">${escapeHtml(clip.source_app)}</span>`
                : '';
        const category = clip.ai_category
            ? `<span class="clip-item__category">${escapeHtml(clip.ai_category)}</span>`
            : '';
        const pinned = clip.pinned ? '<span class="clip-item__pinned">📌</span>' : '';

        return `
            <div class="clip-item" data-id="${clip.id}">
                <div class="clip-item__icon clip-item__icon--${clip.content_type}">${icon}</div>
                <div class="clip-item__body">
                    <div class="clip-item__preview">${preview}</div>
                    <div class="clip-item__meta">
                        <span>${timeAgo}</span>
                        ${source}
                        ${category}
                        ${pinned}
                    </div>
                </div>
                <div class="clip-item__actions">
                    <button class="clip-item__action-btn clip-item__action-btn--copy" data-action="copy" data-id="${clip.id}" title="${t('popup.copy')}">📋</button>
                    <button class="clip-item__action-btn clip-item__action-btn--pin ${clip.pinned ? 'clip-item__action-btn--active' : ''}" data-action="pin" data-id="${clip.id}" title="${t('popup.pin')}">📌</button>
                    <button class="clip-item__action-btn clip-item__action-btn--danger" data-action="delete" data-id="${clip.id}" title="${t('popup.delete')}">🗑</button>
                </div>
            </div>
        `;
    }).join('');

    // Clip body click → preview
    clipsList.querySelectorAll('.clip-item__body').forEach(el => {
        el.addEventListener('click', () => openClipPreview(el.closest('.clip-item').dataset.id));
    });
    clipsList.querySelectorAll('.clip-item__icon').forEach(el => {
        el.addEventListener('click', () => openClipPreview(el.closest('.clip-item').dataset.id));
    });

    // Action buttons
    clipsList.querySelectorAll('.clip-item__action-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const action = btn.dataset.action;
            const id = btn.dataset.id;
            if (action === 'copy') copyClipById(id);
            else if (action === 'pin') togglePinClip(id);
            else if (action === 'delete') deleteClipById(id);
        });
    });
}

// ── Search ──

function handleSearch() {
    const query = searchInput.value.toLowerCase().trim();
    if (!query) {
        renderClips(allClips);
        return;
    }
    const filtered = allClips.filter(c =>
        (c.preview || '').toLowerCase().includes(query) ||
        (c.source_app || '').toLowerCase().includes(query) ||
        (c.source_url || '').toLowerCase().includes(query) ||
        (c.ai_category || '').toLowerCase().includes(query) ||
        (c.tags || []).some(t => t.toLowerCase().includes(query))
    );
    renderClips(filtered);
}

// ── Clip Preview Modal ──

async function openClipPreview(id) {
    currentClipId = id;
    try {
        const resp = await fetch(`${BRIDGE_URL}/clip/${id}`);
        const clip = await resp.json();

        modalType.textContent = clip.content_type.toUpperCase();

        if (clip.content_type === 'image') {
            modalContent.innerHTML = `<img src="${clip.content}" alt="Clipboard image" style="max-width:100%; border-radius:8px">`;
        } else {
            modalContent.textContent = clip.content;
        }

        const meta = [];
        if (clip.source_app) meta.push(`📱 ${clip.source_app}`);
        if (clip.source_url) meta.push(`🔗 ${shortenUrl(clip.source_url)}`);
        if (clip.ai_category) meta.push(`🏷️ ${clip.ai_category}`);
        meta.push(`🕐 ${formatTimeAgo(clip.created_at)}`);
        modalMeta.textContent = meta.join('  •  ');

        modalOverlay.style.display = 'flex';
    } catch (e) {
        console.error('Failed to load clip:', e);
    }
}

function closeModal() {
    modalOverlay.style.display = 'none';
    currentClipId = null;
}

async function copyCurrentClip() {
    if (!currentClipId) return;
    try {
        const resp = await fetch(`${BRIDGE_URL}/clip/${currentClipId}`);
        const clip = await resp.json();
        if (clip.content_type === 'image') {
            showToast(t('popup.openImageHint'));
            return;
        }
        await navigator.clipboard.writeText(clip.content);
        showToast(t('popup.copied'));
    } catch (e) {
        showToast(t('popup.copyFailed'));
    }
}

// ── Open App ──

async function openApp() {
    try {
        await fetch(`${BRIDGE_URL}/focus-app`, { method: 'POST' });
    } catch (e) {
        showToast(t('popup.disconnected'));
    }
}

// ── Helpers ──

function getTypeIcon(type) {
    const icons = { text: 'T', image: '🖼', link: '🔗', code: '⟨⟩', file: '📄' };
    return icons[type] || 'T';
}

function formatTimeAgo(timestamp) {
    const now = Date.now();
    const diff = now - timestamp;
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return t('popup.justNow');
    if (mins < 60) return t('popup.minsAgo').replace('{n}', mins);
    const hours = Math.floor(mins / 60);
    if (hours < 24) return t('popup.hoursAgo').replace('{n}', hours);
    const days = Math.floor(hours / 24);
    return t('popup.daysAgo').replace('{n}', days);
}

function shortenUrl(url) {
    try {
        const u = new URL(url);
        return u.hostname.replace('www.', '');
    } catch {
        return url.slice(0, 30);
    }
}

function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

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

// ── Clip Actions ──

async function copyClipById(id) {
    try {
        const resp = await fetch(`${BRIDGE_URL}/clip/${id}`);
        const clip = await resp.json();
        if (clip.content_type === 'image') {
            showToast(t('popup.openImageHint'));
            return;
        }
        await navigator.clipboard.writeText(clip.content);
        showToast(t('popup.copied'));
    } catch (e) {
        showToast(t('popup.copyFailed'));
    }
}

async function togglePinClip(id) {
    try {
        await fetch(`${BRIDGE_URL}/clip/${id}/pin`, { method: 'POST' });
        await loadClips();
        showToast('📌');
    } catch (e) {
        showToast(t('popup.disconnected'));
    }
}

async function deleteClipById(id) {
    try {
        await fetch(`${BRIDGE_URL}/clip/${id}`, { method: 'DELETE' });
        allClips = allClips.filter(c => c.id !== id);
        clipCount.textContent = allClips.length;
        renderClips(allClips);
        showToast(t('popup.deleted') || 'Deleted');
    } catch (e) {
        showToast(t('popup.disconnected'));
    }
}

// ── Screenshot Capture ──
const captureBtn = document.getElementById('captureBtn');
if (captureBtn) {
    captureBtn.addEventListener('click', async () => {
        captureBtn.disabled = true;
        captureBtn.querySelector('span').textContent = t('popup.capturing') || 'Capturing...';
        try {
            // Get the active tab
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            if (!tab?.id) throw new Error('No active tab');

            // Capture the visible area
            const dataUrl = await chrome.tabs.captureVisibleTab(null, { format: 'png', quality: 95 });
            const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');

            // Send to Clipnova bridge
            const response = await fetch(`${BRIDGE_URL}/screenshot`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    image: base64,
                    url: tab.url || '',
                    title: tab.title || 'Screenshot',
                }),
                signal: AbortSignal.timeout(5000),
            });

            if (response.ok) {
                showToast(`📸 ${t('popup.screenshotOk') || 'Screenshot captured!'}`);
            } else {
                // Fallback: copy data URL to clipboard
                await navigator.clipboard.writeText(dataUrl);
                showToast(`📋 ${t('popup.screenshotCopied') || 'Screenshot copied to clipboard'}`);
            }
        } catch (e) {
            console.error('[Clipnova] Screenshot failed:', e);
            showToast(`❌ ${t('popup.screenshotFailed') || 'Capture failed'}`);
        } finally {
            captureBtn.disabled = false;
            captureBtn.querySelector('span').textContent = t('popup.capture') || 'Screenshot';
        }
    });
}
