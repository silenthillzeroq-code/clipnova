// Clipnova Background Service Worker
// Manages WebSocket connection to Nova, context menu, badge, and message relay

const BRIDGE_URL = 'http://localhost:21547';
const WS_URL = 'ws://localhost:59210';
const WS_TOKEN_KEY = 'clipnova_ws_token';
const WS_AUTH_FAILED_KEY = 'clipnova_auth_failed';
const WS_AUTH_FAILED_TOKEN_KEY = 'clipnova_auth_failed_token';

let ws = null;
let isConnected = false;
let authState = 'disconnected'; // disconnected | connecting | authenticating | connected | auth_failed
let reconnectDelay = 1000;
const MAX_RECONNECT_DELAY = 30000;
let pingInterval = null;
const pendingFormRequests = new Map();
const pendingFormSaves = new Map();
let currentAuthToken = '';
const messageQueue = []; // Buffer messages during reconnect

// ──── WebSocket Connection ────

function setAuthFailedState(title) {
    isConnected = false;
    authState = 'auth_failed';
    updateBadge(false);
    chrome.action.setBadgeText({ text: '!' });
    chrome.action.setBadgeBackgroundColor({ color: '#ff4444' });
    chrome.action.setTitle({ title });
}

async function clearAuthFailureFlags() {
    await chrome.storage.local.remove([WS_AUTH_FAILED_KEY, WS_AUTH_FAILED_TOKEN_KEY]);
}

async function readWsAuthState() {
    const stored = await chrome.storage.local.get([
        WS_TOKEN_KEY,
        WS_AUTH_FAILED_KEY,
        WS_AUTH_FAILED_TOKEN_KEY,
    ]);
    const token = (stored[WS_TOKEN_KEY] || '').trim();
    const failed = Boolean(stored[WS_AUTH_FAILED_KEY]);
    const failedToken = (stored[WS_AUTH_FAILED_TOKEN_KEY] || '').trim();
    return { token, failed, failedToken };
}

async function connectWS(options = {}) {
    const { force = false } = options;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        return;
    }

    const { token, failed, failedToken } = await readWsAuthState();
    currentAuthToken = token;

    if (!force) {
        if (!token) {
            setAuthFailedState('Clipnova - token required in extension settings');
            return;
        }

        if (failed && failedToken && failedToken === token) {
            setAuthFailedState('Clipnova - auth failed (update token in extension settings)');
            return;
        }
    }

    if (token && (!failed || failedToken !== token || force)) {
        await clearAuthFailureFlags();
    }

    try {
        ws = new WebSocket(WS_URL);
        authState = 'connecting';
        updateBadge(false);
    } catch (e) {
        console.error('[Clipnova WS] Failed to create WebSocket:', e);
        scheduleReconnect();
        return;
    }

    ws.onopen = async () => {
        console.log('[Clipnova WS] Connected, sending AUTH...');
        reconnectDelay = 1000; // Reset backoff

        const { token } = await readWsAuthState();
        currentAuthToken = token;
        if (!token) {
            setAuthFailedState('Clipnova - token required in extension settings');
            ws.close();
            return;
        }

        authState = 'authenticating';
        ws.send(JSON.stringify({
            type: 'AUTH',
            token: token,
        }));

        // HELLO will be sent after WELCOME is received (AUTH accepted)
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
        if (authState !== 'auth_failed') {
            scheduleReconnect();
        }
    };

    ws.onerror = (error) => {
        console.error('[Clipnova WS] Error:', error);
        cleanup();
        if (authState !== 'auth_failed') {
            scheduleReconnect();
        }
    };
}

function cleanup() {
    isConnected = false;
    if (authState !== 'auth_failed') {
        authState = 'disconnected';
    }
    pendingFormRequests.clear();
    pendingFormSaves.clear();
    updateBadge(false);
    clearInterval(pingInterval);
    pingInterval = null;
}

function scheduleReconnect() {
    const delaySec = Math.max(1, Math.ceil(reconnectDelay / 1000));
    console.log(`[Clipnova WS] Reconnecting in ${delaySec}s via alarm...`);
    chrome.alarms.create('clipnova-reconnect', { delayInMinutes: reconnectDelay / 60000 });
    reconnectDelay = Math.min(reconnectDelay * 2, MAX_RECONNECT_DELAY);
}

chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === 'clipnova-reconnect') {
        connectWS();
    }
});

// ──── WS Message Handling ────

function handleWSMessage(msg) {
    switch (msg.type) {
        case 'WELCOME':
            console.log('[Clipnova WS] AUTH accepted, WELCOME received');
            isConnected = true;
            authState = 'connected';
            reconnectDelay = 1000; // Reset backoff on successful auth
            updateBadge(true);
            chrome.storage.local.remove('clipnova_auth_failed');

            const browserInfo = detectBrowser();
            sendToWS({
                type: 'HELLO',
                browser: browserInfo.name,
                version: browserInfo.version,
            });

            // Flush queued messages
            while (messageQueue.length > 0) {
                const queued = messageQueue.shift();
                sendToWS(queued);
            }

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

        case 'AUTH_FAILED':
            console.error('[Clipnova WS] AUTH failed — wrong token');
            setAuthFailedState('Clipnova - auth failed (check token in extension settings)');
            chrome.storage.local.set({
                [WS_AUTH_FAILED_KEY]: true,
                [WS_AUTH_FAILED_TOKEN_KEY]: currentAuthToken,
            });
            // Cancel pending reconnect alarm
            chrome.alarms.clear('clipnova-reconnect');
            break;

        case 'FORM_RESPONSE':
            {
                const requestId = msg.request_id || null;
                const targetTabId = requestId ? pendingFormRequests.get(requestId) : null;
                if (requestId) pendingFormRequests.delete(requestId);

                if (targetTabId) {
                    chrome.tabs.sendMessage(targetTabId, {
                        type: 'clipnova-form-response',
                        sessions: msg.sessions || [],
                    }).catch(() => { });
                } else {
                    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                        if (tabs[0]?.id) {
                            chrome.tabs.sendMessage(tabs[0].id, {
                                type: 'clipnova-form-response',
                                sessions: msg.sessions || [],
                            }).catch(() => { });
                        }
                    });
                }
            }
            break;

        case 'FORM_SAVE_ACK':
            {
                const requestId = msg.request_id || null;
                const targetTabId = requestId ? pendingFormSaves.get(requestId) : null;
                if (requestId) pendingFormSaves.delete(requestId);
                if (targetTabId) {
                    chrome.tabs.sendMessage(targetTabId, {
                        type: 'clipnova-form-save-ack',
                        ok: !!msg.ok,
                        reason: msg.reason || null,
                        sessionId: msg.session_id || null,
                    }).catch(() => { });
                }
            }
            break;

        case 'PONG':
            // Expected response to our PING — nothing to do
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
    // Queue important messages during reconnect
    if (message.type === 'CLIP_META' || message.type === 'FORM_SAVE') {
        if (messageQueue.length < 50) {
            messageQueue.push(message);
        }
    }
    console.warn('[Clipnova WS] Not connected, message queued/dropped:', message.type);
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
        sendResponse({ connected: isConnected, authState: authState });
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
            selected_text: msg.selected_text,
            selected_hash: msg.selected_hash,
            canonical_url: msg.canonical_url,
            structured_data: msg.structured_data,
            content_type_hint: msg.content_type_hint,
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
    // Force reconnect (after token update from popup)
    if (msg.type === 'clipnova-reconnect') {
        void clearAuthFailureFlags();
        chrome.alarms.clear('clipnova-reconnect');
        if (ws) {
            ws.close();
        }
        setTimeout(() => { void connectWS({ force: true }); }, 500);
        sendResponse({ ok: true });
        return false;
    }

    // Forward FORM_SAVE from content script
    if (msg.type === 'clipnova-form-submit') {
        const requestId = msg.request_id || (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
        if (sender.tab?.id) {
            pendingFormSaves.set(requestId, sender.tab.id);
        }
        const ok = sendToWS({
            type: 'FORM_SAVE',
            request_id: requestId,
            url: msg.url,
            form_name: msg.form_name,
            fields: msg.fields,
        });
        if (!ok) {
            pendingFormSaves.delete(requestId);
        }
        sendResponse({ ok, requestId });
        return false;
    }

    // Forward FORM_REQUEST from content script
    if (msg.type === 'clipnova-form-request') {
        const requestId = msg.request_id || (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
        if (sender.tab?.id) {
            pendingFormRequests.set(requestId, sender.tab.id);
        }
        const ok = sendToWS({
            type: 'FORM_REQUEST',
            request_id: requestId,
            url: msg.url,
            forms: msg.forms || [],
        });
        if (!ok) {
            pendingFormRequests.delete(requestId);
        }
        sendResponse({ ok, requestId });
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
            }).catch(() => { });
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
        chrome.tabs.sendMessage(tab.id, { type: 'clipnova-save-selection' }).catch(() => { });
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

chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || !changes[WS_TOKEN_KEY]) {
        return;
    }

    const nextToken = (changes[WS_TOKEN_KEY].newValue || '').trim();
    const prevToken = (changes[WS_TOKEN_KEY].oldValue || '').trim();
    currentAuthToken = nextToken;

    if (nextToken === prevToken) {
        return;
    }

    void clearAuthFailureFlags();
    if (ws) {
        ws.close();
    }
    setTimeout(() => { void connectWS({ force: Boolean(nextToken) }); }, 250);
});

// ──── Startup ────

void connectWS();
