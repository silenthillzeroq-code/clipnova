// Clipnova Background Service Worker
// Manages WebSocket connection to Nova, context menu, badge, and message relay

const BRIDGE_URL = 'http://localhost:21547';
const WS_URL = 'ws://localhost:59210';

let ws = null;
let isConnected = false;
let reconnectTimer = null;
let reconnectDelay = 1000; // Start at 1s, exponential backoff up to 30s
const MAX_RECONNECT_DELAY = 30000;
let pingInterval = null;

// ──── WebSocket Connection ────

function connectWS() {
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        return;
    }

    try {
        ws = new WebSocket(WS_URL);
    } catch (e) {
        console.error('[Clipnova WS] Failed to create WebSocket:', e);
        scheduleReconnect();
        return;
    }

    ws.onopen = () => {
        console.log('[Clipnova WS] Connected');
        isConnected = true;
        reconnectDelay = 1000; // Reset backoff
        updateBadge(true);

        // Send HELLO with browser info
        const browserInfo = detectBrowser();
        ws.send(JSON.stringify({
            type: 'HELLO',
            browser: browserInfo.name,
            version: browserInfo.version,
        }));

        // Start ping keepalive (every 25s to stay alive in service worker)
        clearInterval(pingInterval);
        pingInterval = setInterval(() => {
            if (ws && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'PING' }));
            }
        }, 25000);
    };

    ws.onmessage = (event) => {
        try {
            const msg = JSON.parse(event.data);
            handleWSMessage(msg);
        } catch (e) {
            console.error('[Clipnova WS] Parse error:', e);
        }
    };

    ws.onclose = (event) => {
        console.log('[Clipnova WS] Disconnected:', event.code, event.reason);
        cleanup();
        scheduleReconnect();
    };

    ws.onerror = (error) => {
        console.error('[Clipnova WS] Error:', error);
        cleanup();
        scheduleReconnect();
    };
}

function cleanup() {
    isConnected = false;
    updateBadge(false);
    clearInterval(pingInterval);
    pingInterval = null;
}

function scheduleReconnect() {
    if (reconnectTimer) return;
    console.log(`[Clipnova WS] Reconnecting in ${reconnectDelay / 1000}s...`);
    reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connectWS();
    }, reconnectDelay);
    reconnectDelay = Math.min(reconnectDelay * 2, MAX_RECONNECT_DELAY);
}

// ──── WS Message Handling ────

function handleWSMessage(msg) {
    switch (msg.type) {
        case 'WELCOME':
            console.log('[Clipnova WS] WELCOME received');
            // Cache theme tokens for popup
            if (msg.tokens) {
                chrome.storage.local.set({ clipnova_theme_tokens: msg.tokens });
            }
            if (msg.locale) {
                chrome.storage.local.set({ clipnova_locale: msg.locale });
            }
            break;

        case 'THEME_CHANGE':
            console.log('[Clipnova WS] Theme changed');
            if (msg.tokens) {
                chrome.storage.local.set({ clipnova_theme_tokens: msg.tokens });
            }
            break;

        case 'CLIP_NEW':
            // Increment badge count for new clips
            incrementBadge();
            break;

        case 'CLIP_UPDATED':
            // Could notify popup if open — handled via storage events
            break;

        case 'PING':
            if (ws && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'PONG' }));
            }
            break;

        default:
            console.log('[Clipnova WS] Unknown message:', msg.type);
    }
}

// ──── Send to WS ────

function sendToWS(message) {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(message));
        return true;
    }
    console.warn('[Clipnova WS] Not connected, message dropped:', message.type);
    return false;
}

// Expose for popup and content scripts
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === 'clipnova-ws-send') {
        const ok = sendToWS(msg.payload);
        sendResponse({ ok });
        return false;
    }

    if (msg.type === 'clipnova-ws-status') {
        sendResponse({ connected: isConnected });
        return false;
    }

    // Forward CLIP_META from content script
    if (msg.type === 'clipnova-clip-meta') {
        sendToWS({
            type: 'CLIP_META',
            copied_at: msg.copied_at,
            url: msg.url,
            title: msg.title,
            favicon: msg.favicon,
            og_image: msg.og_image,
            og_description: msg.og_description,
            page_language: msg.page_language,
        });
        sendResponse({ ok: true });
        return false;
    }

    // Forward SAVE_PAGE from popup
    if (msg.type === 'clipnova-save-page') {
        sendToWS({
            type: 'SAVE_PAGE',
            content: msg.content,
            url: msg.url,
            title: msg.title,
            favicon: msg.favicon,
            og_image: msg.og_image,
            og_description: msg.og_description,
        });
        sendResponse({ ok: true });
        return false;
    }

    // Forward QUICK_CLIP from popup
    if (msg.type === 'clipnova-quick-clip') {
        sendToWS({
            type: 'QUICK_CLIP',
            content: msg.content,
            url: msg.url,
            title: msg.title,
        });
        sendResponse({ ok: true });
        return false;
    }

    return false;
});

// ──── Context Menu ────

chrome.contextMenus.create({
    id: 'clipnova-save-selection',
    title: 'Save to Clipnova',
    contexts: ['selection'],
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    if (info.menuItemId !== 'clipnova-save-selection') return;
    const text = info.selectionText?.trim();
    if (!text) return;

    try {
        const response = await fetch(`${BRIDGE_URL}/save-selection`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                text,
                url: tab?.url || '',
                title: tab?.title || '',
                favicon: tab?.favIconUrl || '',
            }),
            signal: AbortSignal.timeout(5000),
        });

        if (response.ok && tab?.id) {
            chrome.tabs.sendMessage(tab.id, {
                type: 'clipnova-toast',
                message: '✅ Saved to Clipnova',
            }).catch(() => {});
        }
    } catch (e) {
        console.error('[Clipnova] Save selection failed:', e);
    }
});

// Handle keyboard shortcut commands
chrome.commands.onCommand.addListener(async (command) => {
    if (command === 'save-selection') {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.id) return;
        chrome.tabs.sendMessage(tab.id, { type: 'clipnova-save-selection' }).catch(() => {});
    }
});

// ──── Badge ────

let badgeCount = 0;

function incrementBadge() {
    badgeCount++;
    chrome.action.setBadgeText({ text: String(badgeCount) });
    chrome.action.setBadgeBackgroundColor({ color: '#00e5ff' });
}

// Reset badge when popup opens
chrome.runtime.onConnect.addListener((port) => {
    if (port.name === 'popup') {
        badgeCount = 0;
        chrome.action.setBadgeText({ text: '' });
    }
});

function updateBadge(connected) {
    if (connected) {
        chrome.action.setBadgeText({ text: '' });
        chrome.action.setBadgeBackgroundColor({ color: '#00e5ff' });
        chrome.action.setTitle({ title: 'Clipnova — Connected' });
    } else {
        chrome.action.setBadgeText({ text: '!' });
        chrome.action.setBadgeBackgroundColor({ color: '#ff4444' });
        chrome.action.setTitle({ title: 'Clipnova — Disconnected (is the app running?)' });
    }
}

// ──── Browser Detection ────

function detectBrowser() {
    const ua = navigator.userAgent;
    if (ua.includes('Edg/')) {
        const m = ua.match(/Edg\/([\d.]+)/);
        return { name: 'Edge', version: m?.[1] || '0' };
    }
    if (ua.includes('OPR/') || ua.includes('Opera')) {
        const m = ua.match(/OPR\/([\d.]+)/);
        return { name: 'Opera', version: m?.[1] || '0' };
    }
    if (ua.includes('Brave')) {
        return { name: 'Brave', version: '0' };
    }
    if (ua.includes('Vivaldi')) {
        const m = ua.match(/Vivaldi\/([\d.]+)/);
        return { name: 'Vivaldi', version: m?.[1] || '0' };
    }
    if (ua.includes('Chrome/')) {
        const m = ua.match(/Chrome\/([\d.]+)/);
        return { name: 'Chrome', version: m?.[1] || '0' };
    }
    return { name: 'Unknown', version: '0' };
}

// ──── Startup ────

connectWS();
