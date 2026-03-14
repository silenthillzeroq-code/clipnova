// Clipnova Background Service Worker
// Manages connection status badge, periodic health checks, and context menu

const BRIDGE_URL = 'http://localhost:21547';
let isConnected = false;

// Create context menu for saving text selection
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

        if (response.ok) {
            // Show a brief notification via the content script
            if (tab?.id) {
                chrome.tabs.sendMessage(tab.id, { type: 'clipnova-toast', message: '✅ Saved to Clipnova' }).catch(() => {});
            }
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

// Track new clips count for badge
let lastClipCount = 0;
async function updateClipBadge() {
    if (!isConnected) return;
    try {
        const res = await fetch(`${BRIDGE_URL}/clips?limit=1`, { signal: AbortSignal.timeout(2000) });
        if (res.ok) {
            const data = await res.json();
            const total = data.total || 0;
            if (lastClipCount === 0) { lastClipCount = total; return; }
            const newCount = total - lastClipCount;
            if (newCount > 0) {
                chrome.action.setBadgeText({ text: String(newCount) });
                chrome.action.setBadgeBackgroundColor({ color: '#00e5ff' });
            }
        }
    } catch { /* */ }
}
setInterval(updateClipBadge, 15000);

// Check connection on startup
checkHealth();

// Periodic health check every 30 seconds
setInterval(checkHealth, 30000);

async function checkHealth() {
    try {
        const response = await fetch(`${BRIDGE_URL}/health`, {
            signal: AbortSignal.timeout(2000)
        });
        if (response.ok) {
            if (!isConnected) {
                isConnected = true;
                updateBadge(true);
            }
        } else {
            setDisconnected();
        }
    } catch (e) {
        setDisconnected();
    }
}

function setDisconnected() {
    if (isConnected) {
        isConnected = false;
        updateBadge(false);
    }
}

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
